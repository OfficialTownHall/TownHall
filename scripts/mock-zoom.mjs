/**
 * Mock Zoom API for local testing ONLY (no real credentials).
 *   node scripts/mock-zoom.mjs            # listens on 127.0.0.1:8799
 *   ZOOM_OAUTH_BASE_URL=http://127.0.0.1:8799 \
 *   ZOOM_API_BASE_URL=http://127.0.0.1:8799/v2 npm run dev
 * Then in Admin > Settings > Zoom use Account ID "mock-account",
 * Client ID "mock-client", Client Secret "mock-secret", host
 * "host@example.com". Any other secret gets a 401 like real Zoom.
 */
import { createServer } from "node:http";

const port = Number(process.env.MOCK_ZOOM_PORT || 8799);
let seq = 0;

createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const send = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    console.log(req.method, url.pathname);
    if (req.method === "POST" && url.pathname === "/oauth/token") {
      const expected = "Basic " + Buffer.from("mock-client:mock-secret").toString("base64");
      if (req.headers.authorization !== expected ||
          url.searchParams.get("grant_type") !== "account_credentials" ||
          url.searchParams.get("account_id") !== "mock-account") {
        return send(401, { error: "invalid_client", error_description: "Invalid client_id or client_secret" });
      }
      return send(200, { access_token: "mock-access-token", token_type: "bearer", expires_in: 3600 });
    }
    if (req.headers.authorization !== "Bearer mock-access-token")
      return send(401, { code: 124, message: "Invalid access token." });
    if (req.method === "GET" && url.pathname === "/v2/users/me")
      return send(200, { id: "mock-user", email: "host@example.com" });
    const m = url.pathname.match(/^\/v2\/users\/(.+)\/meetings$/);
    if (req.method === "POST" && m) {
      const id = 88000000000 + ++seq;
      return send(201, {
        id,
        join_url: `https://zoom.us/j/${id}?pwd=mock`,
        start_url: `https://zoom.us/s/${id}?zak=mock`,
        topic: JSON.parse(raw || "{}").topic,
      });
    }
    return send(404, { code: 404, message: "Not found (mock)" });
  });
}).listen(port, "127.0.0.1", () => console.log(`mock Zoom on http://127.0.0.1:${port}`));
