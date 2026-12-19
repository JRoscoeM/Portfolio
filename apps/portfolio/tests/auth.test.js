// Sign-in, sessions, and who ends up owning which data.
const test = require("node:test");
const assert = require("node:assert/strict");
const {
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
} = require("./helpers");

test("OAuth sign-in creates a session that authenticates and logs out", async (t) => {
  useTestEnvironment(t);
  const calls = mockProvider(t, { sub: "1001", email: "Owner@Example.com", email_verified: true });

  const { response: startResponse, location, stateCookie } = await startSignIn();
  assert.equal(startResponse.statusCode, 302);
  assert.equal(location.origin, "https://accounts.google.com");
  assert.equal(location.searchParams.get("client_id"), "google-client-id");
  assert.equal(location.searchParams.get("redirect_uri"), "https://tracker.example/api/tracker/auth");
  assert.equal(location.searchParams.get("code_challenge_method"), "S256");
  assert.match(startResponse.headers["set-cookie"][0], /HttpOnly; SameSite=Lax/);

  const callbackResponse = await finishSignIn(stateCookie, {
    code: "auth-code",
    state: location.searchParams.get("state"),
  });
  assert.equal(callbackResponse.statusCode, 302);
  assert.equal(callbackResponse.headers.location, "/tracker/");
  const [sessionSetCookie, clearedState] = callbackResponse.headers["set-cookie"];
  assert.match(sessionSetCookie, /HttpOnly/);
  assert.match(sessionSetCookie, /SameSite=Strict/);
  assert.match(clearedState, /^tracker_oauth_state=;.*Max-Age=0/);

  const tokenRequest = new URLSearchParams(calls[0].options.body);
  assert.equal(tokenRequest.get("code"), "auth-code");
  assert.equal(tokenRequest.get("client_secret"), "google-client-secret");
  assert.ok(tokenRequest.get("code_verifier"));
  assert.equal(calls[1].options.headers.Authorization, "Bearer provider-access-token");

  const sessionCookie = cookieHeader(sessionSetCookie);
  const statusResponse = createResponse();
  await authHandler({ method: "GET", headers: { cookie: sessionCookie } }, statusResponse);
  assert.deepEqual(statusResponse.body, { authenticated: true, providers: ["google"] });

  const logoutResponse = createResponse();
  await authHandler({ method: "DELETE", headers: { cookie: sessionCookie } }, logoutResponse);
  assert.equal(logoutResponse.body.authenticated, false);
  assert.match(logoutResponse.headers["set-cookie"], /Max-Age=0/);
});

test("the configured owner account keeps the original owner data", async (t) => {
  useTestEnvironment(t);
  await signInAs(t, { sub: "1001", email: "owner@example.com", email_verified: true });
  assert.deepEqual(provisionedUserIds(), ["owner"]);
});

test("any other account, or an unverified owner address, gets its own separate account", async (t) => {
  useTestEnvironment(t);
  await signInAs(t, { sub: "2002", email: "someone-else@example.com", email_verified: true });
  assert.deepEqual(provisionedUserIds(), ["google:2002"]);

  database.queries = [];
  await signInAs(t, { sub: "3003", email: "owner@example.com", email_verified: false });
  assert.deepEqual(provisionedUserIds(), ["google:3003"]);
});

test("the GitHub owner is matched by numeric account id, never by login", async (t) => {
  useEnvironment(t, {
    ...process.env,
    ...TEST_ENV,
    TRACKER_GITHUB_CLIENT_ID: "github-client-id",
    TRACKER_GITHUB_CLIENT_SECRET: "github-client-secret",
    TRACKER_OWNER_GITHUB_ID: "4242",
  });

  async function signInWithGitHub(profile) {
    database.queries = [];
    mockProvider(t, profile);
    const start = createResponse();
    await authHandler({ method: "GET", query: { provider: "github" }, headers: {} }, start);
    const state = new URL(start.headers.location).searchParams.get("state");
    await finishSignIn(cookieHeader(start.headers["set-cookie"][0]), { code: "auth-code", state });
    return provisionedUserIds();
  }

  assert.deepEqual(await signInWithGitHub({ id: 4242, login: "renamed-since" }), ["owner"]);
  // Someone who registers the owner's id as an all-digit login is still a different account.
  assert.deepEqual(await signInWithGitHub({ id: 9001, login: "4242" }), ["github:9001"]);
});

test("a sign-in without a provider account id is refused", async (t) => {
  t.mock.method(console, "error", () => {});
  useTestEnvironment(t);
  mockProvider(t, { email: "someone@example.com", email_verified: true });
  const { location, stateCookie } = await startSignIn();
  const response = await finishSignIn(stateCookie, { code: "auth-code", state: location.searchParams.get("state") });
  assert.equal(response.headers.location, "/tracker/?auth_error=failed");
  assert.equal(database.queries.length, 0);
});

test("OAuth callback rejects a missing or mismatched state without contacting the provider", async (t) => {
  useTestEnvironment(t);
  const calls = mockProvider(t, { sub: "1001", email: "owner@example.com", email_verified: true });

  const { stateCookie } = await startSignIn();
  const forged = await finishSignIn(stateCookie, { code: "auth-code", state: "attacker-chosen-state" });
  assert.equal(forged.headers.location, "/tracker/?auth_error=expired");

  const noCookie = createResponse();
  await authHandler({ method: "GET", query: { code: "auth-code", state: "anything" }, headers: {} }, noCookie);
  assert.equal(noCookie.headers.location, "/tracker/?auth_error=expired");
  assert.equal(calls.length, 0);
});

test("OAuth provider failures and unconfigured providers do not sign in", async (t) => {
  t.mock.method(console, "error", () => {});
  useTestEnvironment(t);
  t.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 400, json: async () => ({}) }));

  const { location, stateCookie } = await startSignIn();
  const failed = await finishSignIn(stateCookie, { code: "auth-code", state: location.searchParams.get("state") });
  assert.equal(failed.headers.location, "/tracker/?auth_error=failed");

  const unconfigured = createResponse();
  await authHandler({ method: "GET", query: { provider: "github" }, headers: {} }, unconfigured);
  assert.equal(unconfigured.statusCode, 404);
});

test("owner endpoints fail closed when tracker configuration is missing", async (t) => {
  const environment = { ...process.env };
  delete environment.DATABASE_URL;
  delete environment.TRACKER_SESSION_SECRET;
  useEnvironment(t, environment);

  const response = createResponse();
  await authHandler({ method: "GET", headers: {} }, response);
  assert.equal(response.statusCode, 503);
  assert.deepEqual(response.body, { error: "Tracker service is not configured." });
});
