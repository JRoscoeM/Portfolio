// The row cap blocks adding to a full list, but never clearing it.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createResponse, database, signInAs, useTestEnvironment } = require("./helpers");
const router = require("../api/tracker/[resource]");
const { ROW_LIMITS } = require("../api/_lib/tracker-limits");

async function post(cookie, query) {
  // The write counter is read first, then (for additions) the row count.
  database.results = [[{ writes: 1 }], [{ n: ROW_LIMITS.shopping }]];
  const response = createResponse();
  await router({ method: "POST", query, headers: { cookie }, body: { name: "milk" } }, response);
  return response;
}

test("a full shopping list can still be cleared but not added to", async (t) => {
  useTestEnvironment(t);
  const cookie = await signInAs(t, { sub: "1001", email: "owner@example.com", email_verified: true });

  assert.equal((await post(cookie, { resource: "shopping" })).statusCode, 409);
  assert.equal((await post(cookie, { resource: "shopping", action: "clear", list: "groceries" })).statusCode, 200);
  // "action=clear" must not become a way around the cap elsewhere.
  assert.equal((await post(cookie, { resource: "notes", action: "clear" })).statusCode, 409);
});

test("deleting a habit removes it rather than archiving it", async (t) => {
  useTestEnvironment(t);
  const cookie = await signInAs(t, { sub: "1001", email: "owner@example.com", email_verified: true });
  const id = "11111111-1111-4111-8111-111111111111";
  database.queries = [];
  database.results = [[{ writes: 1 }], [{ id }]];
  const response = createResponse();
  await router({ method: "DELETE", query: { resource: "habits", id }, headers: { cookie } }, response);

  assert.deepEqual(response.body, { ok: true, id });
});
