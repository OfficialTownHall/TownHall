/**
 * Zoom integration tests with a mocked Zoom API (injected fetch — no
 * network, no real credentials). Run: npm run test:zoom
 */
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.ZOOM_CONFIG_ENCRYPTION_KEY = "test-only-encryption-key-for-unit-tests";

import {
  encryptZoomSecret, decryptZoomSecret, zoomConfigPublic, zoomCredentials,
  getZoomAccessToken, testZoomConnection, createZoomMeeting,
  validateManualZoomUrl, type FetchFn, type ZoomConfigRow,
} from "../lib/zoom";

const SECRET = "fake-test-secret-do-not-use";
function configRow(over: Partial<ZoomConfigRow> = {}): ZoomConfigRow {
  return {
    enabled: true,
    accountId: "acct-123",
    clientId: "client-abc",
    clientSecretEncrypted: encryptZoomSecret(SECRET),
    hostUserId: "host@example.com",
    defaultDuration: 60,
    defaultTimezone: "America/New_York",
    ...over,
  };
}

type Call = { url: string; init?: RequestInit };
function mockFetch(handler: (url: string, init?: RequestInit) => Response) {
  const calls: Call[] = [];
  const fn: FetchFn = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  return { fn, calls };
}
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

test("secret encrypts/decrypts and ciphertext does not contain plaintext", () => {
  const enc = encryptZoomSecret(SECRET);
  assert.ok(enc.startsWith("v1:"));
  assert.ok(!enc.includes(SECRET));
  assert.equal(decryptZoomSecret(enc), SECRET);
  assert.throws(() => decryptZoomSecret("v1:bad:bad:bad"), /re-enter/);
});

test("public config masks secret and never exposes it or ciphertext", () => {
  const pub = zoomConfigPublic(configRow());
  assert.equal(pub.clientSecretSet, true);
  assert.equal(pub.clientSecretMasked, "••••••••");
  assert.equal(pub.configured, true);
  const serialized = JSON.stringify(pub);
  assert.ok(!serialized.includes(SECRET));
  assert.ok(!serialized.includes("clientSecretEncrypted"));
  const empty = zoomConfigPublic(null);
  assert.equal(empty.clientSecretSet, false);
  assert.equal(empty.configured, false);
  assert.equal(empty.enabled, false);
});

test("unconfigured credentials raise a clear error", () => {
  assert.throws(() => zoomCredentials(null), /not configured/);
  assert.throws(() => zoomCredentials(configRow({ clientSecretEncrypted: null })), /not configured/);
});

test("token request: account_credentials grant + Basic auth", async () => {
  const { fn, calls } = mockFetch(() => jsonRes({ access_token: "tok-1", expires_in: 3600 }));
  const token = await getZoomAccessToken(zoomCredentials(configRow()), fn);
  assert.equal(token, "tok-1");
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.startsWith("https://zoom.us/oauth/token?"));
  assert.ok(calls[0].url.includes("grant_type=account_credentials"));
  assert.ok(calls[0].url.includes("account_id=acct-123"));
  const headers = calls[0].init?.headers as Record<string, string>;
  assert.equal(headers.Authorization,
    "Basic " + Buffer.from(`client-abc:${SECRET}`).toString("base64"));
});

test("token failure surfaces Zoom error without leaking secret", async () => {
  const { fn } = mockFetch(() =>
    jsonRes({ error: "invalid_client", error_description: "Invalid client_id or client_secret" }, 401));
  await assert.rejects(
    () => getZoomAccessToken(zoomCredentials(configRow()), fn),
    (e: Error) => {
      assert.match(e.message, /401/);
      assert.ok(!e.message.includes(SECRET));
      return true;
    });
});

test("test connection success (token + /users/me)", async () => {
  const { fn, calls } = mockFetch((url) =>
    url.includes("/oauth/token")
      ? jsonRes({ access_token: "tok-1" })
      : jsonRes({ id: "u1", email: "host@example.com" }));
  const result = await testZoomConnection(configRow(), fn);
  assert.equal(result.ok, true);
  assert.match(result.message, /successful/);
  assert.equal(result.host, "host@example.com");
  assert.ok(calls.some((c) => c.url === "https://api.zoom.us/v2/users/me"));
});

test("test connection still passes when /users/me scope is missing", async () => {
  const { fn } = mockFetch((url) =>
    url.includes("/oauth/token")
      ? jsonRes({ access_token: "tok-1" })
      : jsonRes({ code: 4711, message: "Invalid access token, does not contain scopes" }, 400));
  const result = await testZoomConnection(configRow(), fn);
  assert.equal(result.ok, true);
  assert.match(result.message, /Token OK/);
});

test("test connection failure + unconfigured path", async () => {
  const { fn } = mockFetch(() => jsonRes({ error: "invalid_client" }, 401));
  const failed = await testZoomConnection(configRow(), fn);
  assert.equal(failed.ok, false);
  assert.ok(!failed.message.includes(SECRET));
  const unconfigured = await testZoomConnection(null, fn);
  assert.equal(unconfigured.ok, false);
  assert.match(unconfigured.message, /not configured/);
});

test("create meeting posts to host meetings endpoint and maps URLs", async () => {
  const { fn, calls } = mockFetch((url) =>
    url.includes("/oauth/token")
      ? jsonRes({ access_token: "tok-1" })
      : jsonRes({
          id: 98765432101,
          join_url: "https://zoom.us/j/98765432101?pwd=abc",
          start_url: "https://zoom.us/s/98765432101?zak=xyz",
        }, 201));
  const created = await createZoomMeeting(zoomCredentials(configRow()), {
    topic: "Board Meeting",
    startsAt: new Date("2027-01-13T19:00:00Z"),
    agenda: "Minutes\nBudget",
  }, fn);
  assert.equal(created.zoomMeetingId, "98765432101");
  assert.equal(created.zoomJoinUrl, "https://zoom.us/j/98765432101?pwd=abc");
  assert.equal(created.zoomStartUrl, "https://zoom.us/s/98765432101?zak=xyz");
  const create = calls.find((c) => c.url.includes("/meetings"))!;
  assert.equal(create.url,
    "https://api.zoom.us/v2/users/host%40example.com/meetings");
  const body = JSON.parse(String(create.init?.body));
  assert.equal(body.topic, "Board Meeting");
  assert.equal(body.type, 2);
  assert.equal(body.duration, 60);
  assert.equal(body.timezone, "America/New_York");
  const headers = create.init?.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer tok-1");
});

test("create meeting API failure is a clear error, no secret leak", async () => {
  const { fn } = mockFetch((url) =>
    url.includes("/oauth/token")
      ? jsonRes({ access_token: "tok-1" })
      : jsonRes({ code: 1001, message: "User does not exist: host@example.com" }, 404));
  await assert.rejects(
    () => createZoomMeeting(zoomCredentials(configRow()), {
      topic: "X", startsAt: new Date(),
    }, fn),
    (e: Error) => {
      assert.match(e.message, /404/);
      assert.match(e.message, /User does not exist/);
      assert.ok(!e.message.includes(SECRET));
      return true;
    });
});

test("manual join link validation", () => {
  assert.equal(validateManualZoomUrl("https://zoom.us/j/123"),
    "https://zoom.us/j/123");
  assert.throws(() => validateManualZoomUrl("javascript:alert(1)"), /https/);
  assert.throws(() => validateManualZoomUrl("http://zoom.us/j/123"), /https/);
  assert.throws(() => validateManualZoomUrl("not a url"), /valid/);
});
