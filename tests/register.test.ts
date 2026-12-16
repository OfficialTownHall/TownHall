/** Registration endpoint tests. Run: npm run test:register
 *  Prisma model methods are stubbed with an in-memory user store, so the
 *  real route handler, hashing, duplicate handling, session cookie and
 *  the admin-login denial for a freshly registered MEMBER are exercised
 *  without a database. */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { POST as register } from "../app/api/auth/register/route";
import { POST as adminLogin } from "../app/api/auth/admin-login/route";
const ADMIN_PW = process.env.SEED_ADMIN_PASSWORD ?? "test-only-admin-pw";
const MEMBER_PW = process.env.SEED_MEMBER_PASSWORD ?? "test-only-member-pw";

type FakeUser = Record<string, unknown> & { id: number; email: string };
const users = new Map<string, FakeUser>();
let nextId = 100;
let sessionsCreated = 0;
let failCreateWithP2002 = false;

before(async () => {
  const memberHash = await bcrypt.hash(MEMBER_PW, 10);
  users.set("emily@townhall.local", {
    id: 6, name: "Emily Chen", email: "emily@townhall.local",
    role: "MEMBER", status: "ACTIVE", title: null, bio: null,
    experience: null, location: null, website: null, avatar: null,
    twoFactorEnabled: false, createdAt: new Date("2024-08-18"),
    passwordHash: memberHash,
  });

  const p = prisma as unknown as Record<string, Record<string, unknown>>;
  p.user.findUnique = async ({ where }: { where: { email: string } }) =>
    users.get(where.email) ?? null;
  p.user.create = async ({ data }: { data: Record<string, unknown> }) => {
    if (failCreateWithP2002) {
      failCreateWithP2002 = false;
      throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
    }
    const user: FakeUser = {
      id: nextId++, title: null, bio: null, experience: null,
      location: null, website: null, avatar: null,
      twoFactorEnabled: false, status: "ACTIVE",
      createdAt: new Date(), ...data,
      email: data.email as string,
    };
    delete user.settings;
    users.set(user.email, user);
    return user;
  };
  p.user.update = async () => ({});
  p.loginSession.create = async () => { sessionsCreated++; return {}; };
  p.userSettings.findUnique = async () => null;
  p.siteSetting.findUnique = async () => null;
  p.notification.create = async () => ({});
  p.auditLog.create = async () => ({});
});

function post(handler: (req: Request) => Promise<Response>, path: string, body: unknown) {
  return handler(new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));
}

test("register creates a MEMBER with a hashed password and signs them in", async () => {
  const res = await post(register, "/api/auth/register", {
    name: "New Member", email: "New@Example.com",
    password: "secret123", confirmPassword: "secret123",
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.user.role, "MEMBER");
  assert.equal(data.user.email, "new@example.com");
  assert.equal(data.user.passwordHash, undefined);
  assert.match(res.headers.get("set-cookie") ?? "", /th_session=/);
  assert.equal(sessionsCreated, 1);
  const stored = users.get("new@example.com");
  assert.ok(stored);
  assert.notEqual(stored.passwordHash, "secret123");
  assert.ok(await bcrypt.compare("secret123", stored.passwordHash as string));
});

test("a role in the request body cannot escalate the new account", async () => {
  const res = await post(register, "/api/auth/register", {
    name: "Sneaky", email: "sneaky@example.com", password: "secret123",
    confirmPassword: "secret123", role: "ADMIN", status: "ACTIVE",
  });
  assert.equal(res.status, 201);
  assert.equal((await res.json()).user.role, "MEMBER");
  assert.equal(users.get("sneaky@example.com")?.role, "MEMBER");
});

test("newly registered member is denied by admin login, no session", async () => {
  const beforeCount = sessionsCreated;
  const res = await post(adminLogin, "/api/auth/admin-login", {
    email: "new@example.com", password: "secret123",
  });
  assert.equal(res.status, 403);
  assert.match((await res.json()).error, /does not have administrator access/);
  assert.equal(res.headers.get("set-cookie"), null);
  assert.equal(sessionsCreated, beforeCount);
});

test("duplicate email is a 409 (existing account and insert race)", async () => {
  const dup = await post(register, "/api/auth/register", {
    name: "Emily Again", email: "emily@townhall.local",
    password: "secret123", confirmPassword: "secret123",
  });
  assert.equal(dup.status, 409);
  assert.match((await dup.json()).error, /already exists/);
  assert.equal(dup.headers.get("set-cookie"), null);

  failCreateWithP2002 = true;
  const race = await post(register, "/api/auth/register", {
    name: "Racer", email: "racer@example.com",
    password: "secret123", confirmPassword: "secret123",
  });
  assert.equal(race.status, 409);
  assert.match((await race.json()).error, /already exists/);
});

test("validation: missing fields, bad email, short password, mismatch", async () => {
  const cases: Array<[unknown, RegExp]> = [
    [{}, /required/],
    [{ name: "A", email: "not-an-email", password: "secret123" }, /valid email/],
    [{ name: "A", email: "a@example.com", password: "short" }, /at least 8/],
    [{
      name: "A", email: "a@example.com", password: "secret123",
      confirmPassword: "secret124",
    }, /do not match/],
  ];
  for (const [body, pattern] of cases) {
    const res = await post(register, "/api/auth/register", body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.match((await res.json()).error, pattern);
    assert.equal(res.headers.get("set-cookie"), null);
  }
  assert.equal(users.has("a@example.com"), false);
});
