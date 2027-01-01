// Run after npm run build with node --test tests/security-headers.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import next from "next";

test("production pages enforce browser privacy and embedding rules", async t => {
  const app = next({ dev: false });
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  t.after(async () => {
    server.close();
    server.closeAllConnections();
    await app.close();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  for (const route of ["/", "/login", "/identity", "/contacts", "/nfc"]) {
    const response = await fetch("http://127.0.0.1:" + server.address().port + route, { redirect: "manual" });
    await response.text();
    assert.equal(response.status, 200, route);
    const headers = response.headers;
    assert.equal(headers.has("x-powered-by"), false);
    assert.equal(headers.get("x-frame-options"), "DENY");
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("referrer-policy"), "no-referrer");
    assert.equal(headers.get("permissions-policy"), "microphone=(), geolocation=(), camera=(self)");
    const policy = headers.get("content-security-policy")?.split(";").map(s => s.trim());
    for (const rule of ["frame-ancestors 'none'", "base-uri 'none'", "object-src 'none'", "form-action 'self'"]) {
      assert.ok(policy?.includes(rule), route + " missing " + rule);
    }
  }
});
