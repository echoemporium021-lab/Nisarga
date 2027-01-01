import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  api, getSession, setSession, loadMyProfile, loadPublicProfile,
  saveProfile, sendConnectionRequest,
} from "../src/lib/nisarga.ts";

const owner = {
  user: { id: "owner" }, access_token: "old", refresh_token: "refresh", expires_at: 1,
};
const profile = { name: "Owner", phone: "12345678", email: "owner@example.test" };
const fresh = { access_token: "new", refresh_token: "next", expires_in: 3600 };
const storage = new Map();
globalThis.window = {};
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
beforeEach(() => setSession(owner));

test("refresh outage stops the save before REST and leaves a working retry", async () => {
  const requests = [];
  let offline = true;
  globalThis.fetch = async (url, options) => {
    if (url.includes("/auth/"))
      return offline ? new Response(null, { status: 503 }) : Response.json(fresh);
    requests.push(options.headers.get("Authorization"));
    if (options.method && !options.headers.has("Authorization"))
      return Response.json({ message: "permission denied for table profiles" }, { status: 403 });
    return options.method ? new Response(null, { status: 201 }) : Response.json([]);
  };
  await assert.rejects(saveProfile(owner, profile), /session/i);
  assert.deepEqual(requests, []);
  assert.deepEqual(getSession(), owner);
  offline = false;
  await saveProfile(owner, profile);
  assert.deepEqual(requests, Array(3).fill("Bearer new"));
});

test("parallel contacts and inbox reads share a single refresh", async () => {
  let calls = 0;
  globalThis.fetch = async url => {
    if (!url.includes("/auth/")) return Response.json([]);
    calls++;
    return Response.json(fresh);
  };
  await Promise.all([api("connections"), api("connection_requests"), api("visitor_requests")]);
  assert.equal(calls, 1);
});

test("late refresh cannot undo sign-out or continue a write", async () => {
  globalThis.fetch = async url => {
    assert.match(url, /auth/);
    setSession(null);
    return Response.json(fresh);
  };
  await assert.rejects(sendConnectionRequest("other", ""), /session|sign in/i);
  assert.equal(getSession(), null);
});

test("account change between profile and contact writes stops the second write", async () => {
  setSession({ ...owner, expires_at: Date.now() + 60000 });
  const writes = [];
  globalThis.fetch = async (url, options) => {
    if (!options.method) return Response.json([]);
    writes.push(url);
    setSession({ user: { id: "other" }, access_token: "other" });
    return new Response(null, { status: 201 });
  };
  await assert.rejects(saveProfile(owner, profile), /published.*contact/i);
  assert.equal(writes.length, 1);
});

test("private reads and writes stop without a session, public profiles still load", async () => {
  setSession(null);
  globalThis.fetch = async (url, options) => {
    assert.match(url, /public_profiles/);
    assert.equal(options.headers.has("Authorization"), false);
    return Response.json([{ slug: "visible" }]);
  };
  await assert.rejects(loadMyProfile(owner), /sign in/i);
  await assert.rejects(api("connection_requests", { method: "PATCH" }), /sign in/i);
  assert.equal((await loadPublicProfile("visible")).slug, "visible");
});
