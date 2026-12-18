/** Profile-address route tests. Run: npm run test:profile-url
 *  Prisma is stubbed with an in-memory user store, so the real
 *  catch-all route handler (app/[...slug]/route.ts) and the real
 *  PATCH /api/me/profile are exercised without a database:
 *  /<profileUrl> and /<username> serve that member's profile
 *  template with their identity painted server-side, unknown and
 *  deactivated slugs 404, signed-out visitors are sent to login
 *  with `next` back to the slug, private profiles withhold the
 *  real name, and duplicate/reserved/cross-column slug saves are
 *  rejected. Changing the slug moves the route (old slug 404s). */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "crypto";
import { readFileSync } from "fs";
import path from "path";
import { prisma } from "../lib/prisma";
import { GET as catchAll } from "../app/[...slug]/route";
import { PATCH as patchProfile } from "../app/api/me/profile/route";
import {
  isProfileRouteCandidate, isReservedProfileSlug,
  canonicalProfileSlug, applyProfileIdentityToHtml,
} from "../lib/profile-url";

type FakeUser = Record<string, unknown> & { id: number; email: string };
const users: FakeUser[] = [];
const TOKEN = "profile-url-test-token";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const read = (rel: string) =>
  readFileSync(path.join(process.cwd(), rel), "utf8");

function page(seg: string, signedIn = true) {
  return catchAll(
    new Request(`http://localhost/${seg}`, {
      headers: signedIn ? { cookie: `th_session=${TOKEN}` } : {},
    }),
    { params: Promise.resolve({ slug: [seg] }) },
  );
}
function patch(body: unknown) {
  return patchProfile(new Request("http://localhost/api/me/profile", {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      cookie: `th_session=${TOKEN}`,
    },
    body: JSON.stringify(body),
  }));
}

before(() => {
  const base = {
    title: null, bio: null, experience: null, location: null,
    website: null, twoFactorEnabled: false,
    createdAt: new Date("2024-01-15"),
    settings: {
      profileVisibility: "public", profilePublic: true,
      showRealName: true,
    },
  };
  users.push(
    { ...base, id: 1, name: "Brian Modansky", email: "admin@townhall.local",
      username: "DavinciEffect", profileUrl: "brian-modansky",
      role: "ADMIN", status: "ACTIVE",
      avatar: "/images/avatars/davincieffect.png", coverPhoto: null },
    { ...base, id: 6, name: "Emily Chen", email: "emily@townhall.local",
      username: "emily.chen", profileUrl: "emily-chen",
      role: "MEMBER", status: "ACTIVE",
      avatar: "/images/avatars/emily.chen.png", coverPhoto: null },
    { ...base, id: 7, name: "Private Pete", email: "pete@example.com",
      username: "pete", profileUrl: "pete-private",
      role: "MEMBER", status: "ACTIVE", avatar: null, coverPhoto: null,
      settings: {
        profileVisibility: "private", profilePublic: false,
        showRealName: false,
      } },
    { ...base, id: 8, name: "Dana Gone", email: "dana@example.com",
      username: "dana", profileUrl: "dana-gone",
      role: "MEMBER", status: "DEACTIVATED",
      avatar: null, coverPhoto: null },
  );
  const p = prisma as unknown as Record<string, Record<string, unknown>>;
  p.user.findUnique = async ({ where }: {
    where: { id?: number; email?: string; username?: string;
      profileUrl?: string };
  }) => users.find((u) =>
    (where.id !== undefined && u.id === where.id) ||
    (where.email !== undefined &&
      u.email.toLowerCase() === where.email.toLowerCase()) ||
    (where.username !== undefined &&
      String(u.username ?? "").toLowerCase() ===
        where.username.toLowerCase()) ||
    (where.profileUrl !== undefined &&
      String(u.profileUrl ?? "").toLowerCase() ===
        where.profileUrl.toLowerCase()),
  ) ?? null;
  p.user.update = async ({ where, data }: {
    where: { id: number }; data: Record<string, unknown>;
  }) => {
    const user = users.find((u) => u.id === where.id)!;
    Object.assign(user, data);
    return user;
  };
  p.loginSession.findUnique = async ({ where }: {
    where: { tokenHash: string };
  }) => where.tokenHash === sha256(TOKEN)
    ? {
        id: 99, userId: 6, revokedAt: null,
        expiresAt: new Date(Date.now() + 86_400_000),
        lastSeenAt: new Date(),
        user: users.find((u) => u.id === 6),
      }
    : null;
  p.loginSession.update = async () => ({});
  p.siteSetting.findUnique = async () => null;
  p.auditLog.create = async () => ({});
});

test("slug helpers: candidates, reserved words, canonical slug", () => {
  assert.equal(isProfileRouteCandidate("brian-modansky"), true);
  assert.equal(isProfileRouteCandidate("emily.chen"), true);
  assert.equal(isProfileRouteCandidate("DavinciEffect"), true);
  assert.equal(isProfileRouteCandidate("ab"), false);
  assert.equal(isProfileRouteCandidate("member-profile.html"), false);
  assert.equal(isProfileRouteCandidate("a..b"), false);
  assert.equal(isReservedProfileSlug("Admin"), true);
  assert.equal(isReservedProfileSlug("security"), true);
  assert.equal(isReservedProfileSlug("emily-chen"), false);
  assert.equal(canonicalProfileSlug(
    { profileUrl: "emily-chen", username: "emily.chen" }), "emily-chen");
  assert.equal(canonicalProfileSlug(
    { profileUrl: null, username: "emily.chen" }), "emily.chen");
  assert.equal(canonicalProfileSlug({}), null);
});

test("identity painting: member name/address in, authored demo out", () => {
  const html = applyProfileIdentityToHtml(
    read("templates/member-profile.html"),
    { displayName: "Emily Chen", profileHref: "/emily-chen",
      profileUrlText: "http://localhost/emily-chen",
      avatarSrc: "/images/avatars/emily.chen.png" });
  assert.match(html, /<title>Emily Chen — Member Profile \| TownHall<\/title>/);
  assert.match(html, />Emily Chen<\/h1>/);
  assert.match(html,
    /<a id="profile-url-link" href="\/emily-chen"[^>]*>http:\/\/localhost\/emily-chen<\/a>/);
  assert.match(html, /<link rel="canonical" href="\/emily-chen" \/>/);
  assert.doesNotMatch(html, /townhall\.webhosting\.coop\/DavinciEffect/);
  const noSlug = applyProfileIdentityToHtml(
    read("templates/member-profile.html"),
    { displayName: "Emily Chen", profileHref: null, profileUrlText: null });
  assert.match(noSlug, /<p class="mb-8 mt-2 hidden text-sm">/);
});

test("/<profileUrl> serves that member's profile", async () => {
  const res = await page("emily-chen");
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /<title>Emily Chen — Member Profile \| TownHall<\/title>/);
  assert.match(html, />Emily Chen<\/h1>/);
  assert.match(html, /href="\/emily-chen"/);
  assert.match(html, /"profileUserId":6/);
  assert.match(html, /"profileSlug":"emily-chen"/);
  assert.match(html, /"page":"member-profile\.html"/);
});

test("/<username> serves the same member, canonical is profileUrl", async () => {
  for (const seg of ["emily.chen", "brian-modansky", "DavinciEffect"]) {
    const res = await page(seg);
    assert.equal(res.status, 200, seg);
    const html = await res.text();
    assert.match(html, seg.startsWith("emily")
      ? />Emily Chen<\/h1>/ : />Brian Modansky<\/h1>/, seg);
  }
  const html = await (await page("emily.chen")).text();
  assert.match(html, /<link rel="canonical" href="\/emily-chen" \/>/);
});

test("unknown and deactivated slugs 404, signed in or not", async () => {
  assert.equal((await page("no-such-member-xyz")).status, 404);
  assert.equal((await page("no-such-member-xyz", false)).status, 404);
  assert.equal((await page("dana-gone")).status, 404);
  assert.equal((await page("dana")).status, 404);
});

test("signed-out visitor is sent to login, back to the slug", async () => {
  const res = await page("emily-chen", false);
  assert.equal(res.status, 307);
  assert.equal(res.headers.get("location"),
    "/login.html?next=%2Femily-chen");
});

test("explicit app routes still win over profile addresses", async () => {
  const register = await page("register", false);
  assert.equal(register.status, 307);
  assert.equal(register.headers.get("location"), "/register.html");
  const admin = await page("admin", false);
  assert.equal(admin.status, 200);
  assert.doesNotMatch(await admin.text(), /profileUserId/);
});

test("private profile withholds the real name at first paint", async () => {
  const res = await page("pete-private");
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, />TownHall Member<\/h1>/);
  assert.doesNotMatch(html, /Private Pete/);
});

test("duplicate, cross-column and reserved slug saves are rejected", async () => {
  // Another member's profileUrl.
  assert.equal((await patch({ profileUrl: "brian-modansky" })).status, 409);
  // Another member's username.
  assert.equal((await patch({ profileUrl: "DavinciEffect" })).status, 409);
  // Reserved site words.
  assert.equal((await patch({ profileUrl: "security" })).status, 400);
  assert.equal((await patch({ profileUrl: "blog" })).status, 400);
  // Username colliding with another member's profileUrl / reserved.
  assert.equal((await patch({ username: "brian-modansky" })).status, 409);
  assert.equal((await patch({ username: "admin" })).status, 400);
  // Own current values re-save fine.
  assert.equal((await patch({ profileUrl: "emily-chen" })).status, 200);
});

test("changing the profile URL moves the route", async () => {
  const res = await patch({ profileUrl: "emily-new-home" });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).user.profileUrl, "emily-new-home");
  const moved = await page("emily-new-home");
  assert.equal(moved.status, 200);
  assert.match(await moved.text(), />Emily Chen<\/h1>/);
  // The given-up slug no longer resolves; the username still does.
  assert.equal((await page("emily-chen")).status, 404);
  assert.equal((await page("emily.chen")).status, 200);
  // Restore for any later tests sharing this store.
  assert.equal((await patch({ profileUrl: "emily-chen" })).status, 200);
});

test("client links point at the profile route, not the example domain", () => {
  const cp = read("public/js/complete-profile.js");
  assert.match(cp, /urlLink\.href = bp\("\/" \+ encodeURIComponent\(slug\)\)/);
  assert.match(cp, /profileUserId/);
  assert.match(cp, /syncProfileRouteUrl/);
  const wiring = read("public/js/app-wiring.js");
  assert.match(wiring, /function profileHrefFor\(member\)/);
  assert.match(wiring, /profileHrefFor\(author\)/);
  assert.match(wiring, /TH\.profileUserId/);
  assert.doesNotMatch(wiring, /member-profile\.html\?id=/);
  const expert = read("public/js/expert-search.js");
  assert.match(expert, /member\.profileUrl \|\| member\.username/);
});
