import { test } from "node:test";
import assert from "node:assert/strict";
import { isSameOriginRequest } from "../src/lib/request-origin.ts";

test("same-origin check accepts Next hostname normalization but rejects foreign origins", () => {
  const request = (origin, host = "127.0.0.1:3104") => new Request("http://localhost:3104/api/example", { headers: { ...(origin ? { origin } : {}), host } });
  assert.equal(isSameOriginRequest(request("http://127.0.0.1:3104")), true);
  assert.equal(isSameOriginRequest(request("http://localhost:3104")), true);
  for (const origin of [undefined, "null", "https://attacker.example", "http://127.0.0.1:3105", "http://127.0.0.1:3104/path", "garbage"]) assert.equal(isSameOriginRequest(request(origin)), false);
});
