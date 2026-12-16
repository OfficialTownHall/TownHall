/** Forgot/reset password endpoint tests. Run: npm run test:password-reset
 *  Prisma model methods are stubbed with in-memory stores, so the real
 *  route handlers, token hashing, expiry, single-use claim, session
 *  revocation and no-enumeration behaviour are exercised without a
 *  database or a mailer (email delivery is not wired yet — see
 *  lib/password-reset.ts). */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { POST as forgot } from "../app/api/auth/forgot-password/route";
import { POST as reset } from "../app/api/auth/reset-password/route";
import { POST as login } from "../app/api/auth/login/route";
const ADMIN_PW = process.env.SEED_ADMIN_PASSWORD ?? "test-only-admin-pw";
const MEMBER_PW = process.env.SEED_MEMBER_PASSWORD ?? "test-only-member-pw";

type FakeUser = Record<string, unknown> & { id: number; email: string };
type FakeToken = {
  id: number; userId: number; tokenHash: string;
  expiresAt: Date; usedAt: Date | null; createdAt: Date;
};
const users = new Map<string, FakeUser>();
const tokens: FakeToken[] = [];
let nextTokenId = 1;
let sessionsRevokedFor: number[] = [];

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

before(async () => {
  const memberHash = await bcrypt.hash(MEMBER_PW, 10);
  for (const u of [
    { id: 6, name: "Emily Chen", email: "emily@townhall.local", status: "ACTIVE" },
    { id: 7, name: "Tom Becker", email: "tom.becker@example.com", status: "SUSPENDED" },
  ]) {
    users.set(u.email, {
      role: "MEMBER", title: null, bio: null, experience: null,
      location: null, website: null, avatar: null,
      twoFactorEnabled: false, createdAt: new Date("2024-01-01"),
      passwordHash: memberHash, ...u,
    });
  }

  const p = prisma as unknown as Record<string, Record<string, unknown>>;
  p.user.findUnique = async ({ where }: { where: { email?: string; id?: number } }) => {
    if (where.email) return users.get(where.email) ?? null;
    return [...users.values()].find((u) => u.id === where.id) ?? null;
  };
  p.user.update = async ({ where, data }: {
    where: { id: number }; data: Record<string, unknown>;
  }) => {
    const user = [...users.values()].find((u) => u.id === where.id);
    if (user) Object.assign(user, data);
    return user ?? {};
  };
  p.passwordResetToken = {
    findFirst: async ({ where }: { where: { userId: number } }) =>
      tokens
        .filter((t) => t.userId === where.userId && !t.usedAt &&
          t.createdAt.getTime() > Date.now() - 60_000)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null,
    findUnique: async ({ where }: { where: { tokenHash: string } }) =>
      tokens.find((t) => t.tokenHash === where.tokenHash) ?? null,
    create: async ({ data }: { data: Omit<FakeToken, "id" | "usedAt" | "createdAt"> }) => {
      const row: FakeToken = {
        id: nextTokenId++, usedAt: null, createdAt: new Date(), ...data,
      };
      tokens.push(row);
      return row;
    },
    updateMany: async ({ where, data }: {
      where: { id?: number; userId?: number };
      data: { usedAt: Date };
    }) => {
      let count = 0;
      for (const t of tokens) {
        if (t.usedAt) continue;
        if (where.id !== undefined && t.id !== where.id) continue;
        if (where.userId !== undefined && t.userId !== where.userId) continue;
        t.usedAt = data.usedAt;
        count++;
      }
      return { count };
    },
  };
  p.loginSession.create = async () => ({});
  p.loginSession.updateMany = async ({ where }: { where: { userId: number } }) => {
    sessionsRevokedFor.push(where.userId);
    return { count: 1 };
  };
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

test("forgot-password: identical generic response, no token exposed", async () => {
  const bodies: unknown[] = [];
  for (const email of [
    "emily@townhall.local",        // real, active
    "nobody@example.com",          // unknown
    "tom.becker@example.com",      // suspended
    "not-an-email",                // malformed
    "",                            // missing
  ]) {
    const res = await post(forgot, "/api/auth/forgot-password", { email });
    assert.equal(res.status, 200, email);
    const data = await res.json();
    assert.equal(data.devResetUrl, undefined, email);
    assert.doesNotMatch(JSON.stringify(data), /token=/, email);
    bodies.push(data);
  }
  for (const body of bodies) assert.deepEqual(body, bodies[0]);
  // Only the active account got a token, stored hashed.
  assert.equal(tokens.length, 1);
  assert.equal(tokens[0].userId, 6);
  assert.match(tokens[0].tokenHash, /^[0-9a-f]{64}$/);
  assert.ok(tokens[0].expiresAt.getTime() > Date.now() + 59 * 60_000);
  assert.ok(tokens[0].expiresAt.getTime() <= Date.now() + 60 * 60_000);
});

test("repeat request inside a minute mints no second token", async () => {
  const res = await post(forgot, "/api/auth/forgot-password", {
    email: "emily@townhall.local",
  });
  assert.equal(res.status, 200);
  assert.equal(tokens.length, 1);
});

test("dev gate: token URL only with PASSWORD_RESET_DEV_TOKEN outside production", async () => {
  // Age the existing token past the cooldown so a new one is issued.
  tokens[0].createdAt = new Date(Date.now() - 61_000);
  process.env.PASSWORD_RESET_DEV_TOKEN = "1";
  try {
    const res = await post(forgot, "/api/auth/forgot-password", {
      email: "emily@townhall.local",
    });
    const data = await res.json();
    assert.match(data.devResetUrl ?? "", /\/reset-password\.html\?token=[0-9a-f]{64}$/);
    // The earlier token was invalidated by the new request.
    assert.ok(tokens[0].usedAt);
    assert.equal(tokens.length, 2);
    assert.equal(tokens[1].usedAt, null);
    // Stored value is the hash of the URL token, never the token itself.
    const raw = new URL(data.devResetUrl).searchParams.get("token") ?? "";
    assert.equal(tokens[1].tokenHash, sha256(raw));
    assert.notEqual(tokens[1].tokenHash, raw);
  } finally {
    delete process.env.PASSWORD_RESET_DEV_TOKEN;
  }
});

test("reset with a valid token: password changes, sessions revoked, single-use", async () => {
  // Mint a known token directly in the store.
  const raw = "a".repeat(64);
  tokens.push({
    id: nextTokenId++, userId: 6, tokenHash: sha256(raw),
    expiresAt: new Date(Date.now() + 60_000), usedAt: null,
    createdAt: new Date(),
  });
  sessionsRevokedFor = [];
  const res = await post(reset, "/api/auth/reset-password", {
    token: raw, password: "brandnew123", confirmPassword: "brandnew123",
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).redirect, "/login.html?reset=1");
  assert.equal(res.headers.get("set-cookie"), null);
  assert.deepEqual(sessionsRevokedFor, [6]);

  // Old password no longer works; the new one does.
  const oldLogin = await post(login, "/api/auth/login", {
    identity: "emily@townhall.local", password: MEMBER_PW,
  });
  assert.equal(oldLogin.status, 401);
  const newLogin = await post(login, "/api/auth/login", {
    identity: "emily@townhall.local", password: "brandnew123",
  });
  assert.equal(newLogin.status, 200);

  // Replay of the same token is refused.
  const replay = await post(reset, "/api/auth/reset-password", {
    token: raw, password: "another123", confirmPassword: "another123",
  });
  assert.equal(replay.status, 400);
  assert.match((await replay.json()).error, /invalid or has expired/);
});

test("reset rejects unknown, expired, and mismatched/short passwords", async () => {
  const expiredRaw = "b".repeat(64);
  tokens.push({
    id: nextTokenId++, userId: 6, tokenHash: sha256(expiredRaw),
    expiresAt: new Date(Date.now() - 1000), usedAt: null,
    createdAt: new Date(Date.now() - 61 * 60_000),
  });
  const cases: Array<[unknown, RegExp]> = [
    [{ token: "c".repeat(64), password: "brandnew123", confirmPassword: "brandnew123" },
      /invalid or has expired/],
    [{ token: expiredRaw, password: "brandnew123", confirmPassword: "brandnew123" },
      /invalid or has expired/],
    [{ token: "", password: "brandnew123", confirmPassword: "brandnew123" },
      /invalid or has expired/],
    [{ token: "d".repeat(64), password: "short", confirmPassword: "short" },
      /at least 8/],
    [{ token: "d".repeat(64), password: "brandnew123", confirmPassword: "brandnew124" },
      /do not match/],
  ];
  for (const [body, pattern] of cases) {
    const res = await post(reset, "/api/auth/reset-password", body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.match((await res.json()).error, pattern);
  }
});
