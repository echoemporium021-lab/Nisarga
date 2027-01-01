import test from "node:test";
import assert from "node:assert/strict";
import {
  signIn,
  resendConfirmation,
  loadMyProfile,
} from "../src/lib/nisarga.ts";

test("unconfirmed login can request a fresh signup link without resending a password", async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push([url, JSON.parse(options.body)]);
    if (url.includes("token?"))
      return Response.json(
        { error_code: "email_not_confirmed" },
        { status: 400 },
      );
    return Response.json({});
  };
  await assert.rejects(
    signIn("owner@example.test", "fixture"),
    /Email not confirmed/,
  );
  await assert.rejects(resendConfirmation("bad"), /email/);
  await resendConfirmation(" owner@example.test ");
  assert.equal(calls.length, 2);
  assert.ok(calls[1][0].endsWith("/auth/v1/resend"));
  assert.deepEqual(calls[1][1], {
    type: "signup",
    email: "owner@example.test",
  });
  globalThis.fetch = async () => new Response(null, { status: 429 });
  await assert.rejects(
    resendConfirmation("owner@example.test"),
    /Too many attempts/,
  );
});
test("email quota errors never claim delivery or promise a one-minute reset", async () => {
  for (const body of [
    { error_code: "over_email_send_rate_limit" },
    { msg: "email rate limit exceeded" },
  ]) {
    globalThis.fetch = async () => Response.json(body, { status: 429 });
    await assert.rejects(
      resendConfirmation("owner@example.test"),
      /No new link was sent.*an hour/,
    );
  }
});
test("only a confirmed published profile produces a shareable slug", async () => {
  globalThis.window = {};
  globalThis.localStorage = {
    getItem: () => JSON.stringify({ user: { id: "test" }, access_token: "fixture" }),
  };
  for (const flag of [true, false, undefined]) {
    globalThis.fetch = async (url) =>
      Response.json(
        url.includes("profile_contact_details")
          ? []
          : [{ slug: "demo", is_public: flag }],
      );
    const data = await loadMyProfile({ user: { id: "test" } });
    assert.equal(data.slug, flag ? "demo" : "");
  }
});
