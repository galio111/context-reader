import test from "node:test";
import assert from "node:assert/strict";
import { protectApiRequest } from "../lib/requestSecurity";

test("long imports can localize images within the route limit while other guards stay intact", () => {
  const origin = "https://context-reader.com";
  const check = (size: number, path = "/api/article-images/localize", source = origin) =>
    protectApiRequest(new Request(origin + path, {
      method: "POST", headers: { Origin: source, "Sec-Fetch-Site": source === origin ? "same-origin" : "cross-site", "Content-Length": String(size) },
    }))?.status;
  assert.equal(check(129_706), undefined);
  assert.equal(check(4 * 1024 * 1024), undefined);
  assert.equal(check(4 * 1024 * 1024 + 1), 413);
  assert.equal(check(129_706, "/api/import-url"), 413);
  assert.equal(check(129_706, undefined, "https://example.org"), 403);
});
