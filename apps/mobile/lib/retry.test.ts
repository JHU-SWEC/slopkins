import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "./request";
import { shouldRetry } from "./retry";

test("retries what another try could fix, twice at most", () => {
  assert.equal(shouldRetry(0, new ApiError("offline", "x")), true);
  assert.equal(shouldRetry(1, new Error("Network request failed")), true);
  assert.equal(shouldRetry(2, new ApiError("offline", "x")), false);
  assert.equal(shouldRetry(0, { status: 503 }), true);
  assert.equal(shouldRetry(0, { status: 429 }), true);
});

test("does not retry what would fail the same way", () => {
  assert.equal(shouldRetry(0, Object.assign(new Error("expired"), { status: 410 }) /* a PaginationError */), false);
  assert.equal(shouldRetry(0, { status: 401 }), false);
  assert.equal(shouldRetry(0, new ApiError("not_found" as never, "x")), false);
});
