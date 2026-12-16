/** Admin login endpoint tests. Run: npm run test:admin-login
 *  The Prisma singleton's model methods are stubbed with seeded-shape
 *  users (real bcrypt hashes of the seed passwords), so the real route
 *  handler, role gate, and session-cookie behaviour are exercised
 *  without a database. */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { POST } from "../app/api/auth/admin-login/route";
const ADMIN_PW = process.env.SEED_ADMIN_PASSWORD ?? "test-only-admin-pw";
const MEMBER_PW = process.env.SEED_MEMBER_PASSWORD ?? "test-only-member-pw";

type FakeUser = Record<string, unknown> & { email: string };
const users = new Map<string, FakeUser>();
let sessionsCreated = 0;
const audits: string[] = [];

function fakeUser(partial: Partial<FakeUser>): FakeUser {
  return {
    id: 1, name: "Test User", email: "x@townhall.local", role: "MEMBER",
    status: "ACTIVE", title: null, bio: null, experience: null,
    location: null, website: null, avatar: null, twoFactorEnabled: true,
    createdAt: new Date("2024-01-01"), passwordHash: "",
    ...partial,
  } as FakeUser;
}

before(async () => {
  const adminHash = await bcrypt.hash(ADMIN_PW, 10);
  const memberHash = await bcrypt.hash(MEMBER_PW, 10);
  for (const u of [
    fakeUser({ id: 1, name: "Brian Modansky", email: "admin@townhall.local", role: "ADMIN", passwordHash: adminHash }),
    fakeUser({ id: 2, name: "Sarah Lindqvist", email: "sarah.lindqvist@example.com", role: "BOARD", passwordHash: memberHash }),
    fakeUser({ id: 3, name: "Marcus Webb", email: "marcus.webb@example.com", role: "MODERATOR", passwordHash: memberHash }),
    fakeUser({ id: 6, name: "Emily Chen", email: "emily@townhall.local", role: "MEMBER", passwordHash: memberHash }),
    fakeUser({ id: 7, name: "Tom Becker", email: "tom.becker@example.com", role: "ADMIN", status: "SUSPENDED", passwordHash: memberHash }),
  ]) users.set(u.email, u);

  const p = prisma as unknown as Record<string, Record<string, unknown>>;
  p.user.findUnique = async ({ where }: { where: { email: string } }) =>
    users.get(where.email) ?? null;
  p.user.update = async () => ({});
  p.loginSession.create = async () => { sessionsCreated++; return {}; };
  p.userSettings.findUnique = async () => null;
  p.siteSetting.findUnique = async () => null;
  p.notification.create = async () => ({});
  p.auditLog.create = async ({ data }: { data: { action: string } }) => {
    audits.push(data.action); return {};
  };
});

function login(body: unknown): Promise<Response> {
  return POST(new Request("http://localhost/api/auth/admin-login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));
}

test("ADMIN seed login succeeds and sets a session cookie", async () => {
  const beforeCount = sessionsCreated;
  const res = await login({ email: "admin@townhall.local", password: ADMIN_PW });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.user.role, "ADMIN");
  assert.equal(data.redirect, "/admin/index.html");
  assert.match(res.headers.get("set-cookie") ?? "", /th_session=/);
  assert.equal(sessionsCreated, beforeCount + 1);
});

test("BOARD and MODERATOR may sign in to admin", async () => {
  for (const email of ["sarah.lindqvist@example.com", "marcus.webb@example.com"]) {
    const res = await login({ email, password: MEMBER_PW });
    assert.equal(res.status, 200, email);
    assert.match(res.headers.get("set-cookie") ?? "", /th_session=/);
  }
});

test("MEMBER with correct credentials is denied, no session issued", async () => {
  const beforeCount = sessionsCreated;
  const res = await login({ email: "emily@townhall.local", password: MEMBER_PW });
  assert.equal(res.status, 403);
  const data = await res.json();
  assert.match(data.error, /does not have administrator access/);
  assert.match(data.error, /member login/);
  assert.equal(res.headers.get("set-cookie"), null);
  assert.equal(sessionsCreated, beforeCount);
  assert.ok(audits.includes("auth.admin_login_denied"));
});

test("wrong password and unknown email get a generic 401", async () => {
  for (const body of [
    { email: "admin@townhall.local", password: "wrong" },
    { email: "nobody@townhall.local", password: ADMIN_PW },
    { email: "emily@townhall.local", password: "wrong" },
  ]) {
    const res = await login(body);
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error, "Invalid email/username or password");
    assert.equal(res.headers.get("set-cookie"), null);
  }
});

test("missing fields are a 400; suspended admin is a 403", async () => {
  assert.equal((await login({ email: "", password: "" })).status, 400);
  assert.equal((await login({})).status, 400);
  const res = await login({ email: "tom.becker@example.com", password: MEMBER_PW });
  assert.equal(res.status, 403);
  assert.match((await res.json()).error, /suspended/);
});
