// Shared setup for the API tests. Require this before any handler: it swaps the real database for a fake.
const assert = require("node:assert/strict");

// Stand-in for the Neon client so tests never open a database connection. It records every query's
// parameters and answers with whatever rows the test queued (default: none).
const database = { queries: [], results: [] };
function fakeSql(_strings, ...values) {
  database.queries.push(values);
  return Promise.resolve(database.results.shift() || []);
}
fakeSql.transaction = (queries) => Promise.all(queries);
const dbPath = require.resolve("../api/_lib/db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: { getSql: () => (process.env.DATABASE_URL ? fakeSql : null) },
};

const authHandler = require("../api/_lib/routes/auth");

function createResponse() {
  return {
    body: null,
    headers: {},
    statusCode: 200,
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.body = value;
      return this;
    },
    end() {
      return this;
    },
  };
}

function cookieHeader(setCookie) {
  return setCookie.split(";", 1)[0];
}

const TEST_ENV = {
  DATABASE_URL: "postgresql://user:pass@example.com/tracker?sslmode=require",
  TRACKER_SESSION_SECRET: "test-session-secret-with-more-than-32-bytes",
  TRACKER_PUBLIC_ORIGIN: "https://tracker.example",
  TRACKER_GOOGLE_CLIENT_ID: "google-client-id",
  TRACKER_GOOGLE_CLIENT_SECRET: "google-client-secret",
  TRACKER_OWNER_GOOGLE_EMAIL: "owner@example.com",
};

// Swaps process.env for the duration of one test.
function useEnvironment(t, environment) {
  const original = process.env;
  process.env = environment;
  t.after(() => {
    process.env = original;
  });
}

function useTestEnvironment(t) {
  useEnvironment(t, { ...process.env, ...TEST_ENV });
  database.queries = [];
  database.results = [];
}

function mockProvider(t, profile) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url: String(url), options });
    const body = /\/token$|\/access_token$/.test(String(url)) ? { access_token: "provider-access-token" } : profile;
    return { ok: true, status: 200, json: async () => body };
  });
  return calls;
}

async function startSignIn() {
  const response = createResponse();
  await authHandler({ method: "GET", query: { provider: "google" }, headers: {} }, response);
  const location = new URL(response.headers.location);
  return { response, location, stateCookie: cookieHeader(response.headers["set-cookie"][0]) };
}

async function finishSignIn(stateCookie, query) {
  const response = createResponse();
  await authHandler({ method: "GET", query, headers: { cookie: stateCookie } }, response);
  return response;
}

// Runs the whole flow for one provider profile and returns the session cookie it was given.
async function signInAs(t, profile) {
  mockProvider(t, profile);
  const { location, stateCookie } = await startSignIn();
  const response = await finishSignIn(stateCookie, { code: "auth-code", state: location.searchParams.get("state") });
  assert.equal(response.headers.location, "/tracker/");
  return cookieHeader(response.headers["set-cookie"][0]);
}

// The id each sign-in was provisioned under is the first parameter of the account-creation queries.
function provisionedUserIds() {
  return Array.from(new Set(database.queries.map((values) => values[0])));
}

module.exports = {
  TEST_ENV,
  authHandler,
  cookieHeader,
  createResponse,
  database,
  finishSignIn,
  mockProvider,
  provisionedUserIds,
  signInAs,
  startSignIn,
  useEnvironment,
  useTestEnvironment,
};
