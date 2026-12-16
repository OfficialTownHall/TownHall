/** Account-settings endpoint tests. Run: npm run test:account-settings
 *  Prisma model methods are stubbed with in-memory stores, so the real
 *  route handlers are exercised without a database: profile fields
 *  (username/email/phone/country/language/GitHub) with validation and
 *  uniqueness, sign-in by username, recovery settings + backup codes
 *  (hash-only storage, regeneration invalidates), password change
 *  revoking other sessions, avatar upload signature checks, and
 *  privacy gating on /api/members/:id. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "crypto";
import { existsSync } from "fs";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import bcrypt from "bcryptjs";
import { prisma } from "../lib/prisma";
import { PATCH as patchProfile, GET as getProfile } from "../app/api/me/profile/route";
import { PATCH as patchSettings } from "../app/api/me/settings/route";
import { POST as postAvatar } from "../app/api/me/avatar/route";
import { GET as getCodes, POST as postCodes } from "../app/api/me/recovery-codes/route";
import { POST as login } from "../app/api/auth/login/route";
import { POST as adminLogin } from "../app/api/auth/admin-login/route";
import { POST as changePassword } from "../app/api/auth/password/route";
import { GET as getMember } from "../app/api/members/[id]/route";
import { hashRecoveryCode } from "../lib/account-settings";
const ADMIN_PW = process.env.SEED_ADMIN_PASSWORD ?? "test-only-admin-pw";
const MEMBER_PW = process.env.SEED_MEMBER_PASSWORD ?? "test-only-member-pw";

type FakeUser = Record<string, unknown> & { id: number; email: string };
const users: FakeUser[] = [];
let settingsRow: Record<string, unknown> = { userId: 6 };
let codeRows: { userId: number; codeHash: string; usedAt: Date | null }[] = [];
let revokedWhere: Record<string, unknown> | null = null;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const TOKEN = "test-session-token";

function req(url: string, body?: unknown, method = "POST"): Request {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json", cookie: `th_session=${TOKEN}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const me = () => users.find((u) => u.id === 6)!;

before(async () => {
  const hash = await bcrypt.hash(MEMBER_PW, 10);
  const adminHash = await bcrypt.hash(ADMIN_PW, 10);
  users.push(
    {
      id: 1, name: "Brian Modansky", email: "admin@townhall.local",
      username: "DavinciEffect", role: "ADMIN", status: "ACTIVE",
      title: null, bio: null, experience: null, location: "Austin, TX",
      website: null, avatar: null, twoFactorEnabled: true,
      phone: null, country: "United States of America", language: "English",
      githubUrl: "https://github.com/WebHostingCoopTeam/",
      createdAt: new Date("2024-01-15"), passwordHash: adminHash,
    },
    {
      id: 6, name: "Emily Chen", email: "emily@townhall.local",
      username: "emily.chen", role: "MEMBER", status: "ACTIVE",
      title: null, bio: null, experience: null, location: null,
      website: null, avatar: null, twoFactorEnabled: false,
      phone: null, country: null, language: null, githubUrl: null,
      createdAt: new Date("2024-08-18"), passwordHash: hash,
    },
  );

  const p = prisma as unknown as Record<string, Record<string, unknown>>;
  p.user.findUnique = async ({ where, include }: {
    where: { id?: number; email?: string; username?: string };
    include?: { settings?: boolean };
  }) => {
    const user = users.find((u) =>
      (where.id !== undefined && u.id === where.id) ||
      (where.email !== undefined &&
        u.email.toLowerCase() === where.email.toLowerCase()) ||
      (where.username !== undefined &&
        String(u.username ?? "").toLowerCase() === where.username.toLowerCase()),
    );
    if (!user) return null;
    return include?.settings ? { ...user, settings: settingsRow } : user;
  };
  p.user.update = async ({ where, data }: {
    where: { id: number }; data: Record<string, unknown>;
  }) => {
    const user = users.find((u) => u.id === where.id)!;
    Object.assign(user, data);
    return user;
  };
  p.userSettings.upsert = async ({ create, update }: {
    create: Record<string, unknown>; update: Record<string, unknown>;
  }) => {
    settingsRow = { ...settingsRow, ...create, ...update };
    return settingsRow;
  };
  p.userSettings.findUnique = async () => settingsRow;
  p.siteSetting.findUnique = async () => null;
  p.notification.create = async () => ({});
  p.notification.findMany = async () => [];
  p.vote.findMany = async () => [];
  p.vote.count = async () => 0;
  p.petition.findMany = async () => [];
  p.petition.count = async () => 0;
  p.deactivationRequest.findFirst = async () => null;
  p.auditLog.create = async () => ({});
  p.loginSession.findUnique = async ({ where }: { where: { tokenHash: string } }) =>
    where.tokenHash === sha256(TOKEN)
      ? {
          id: 99, userId: 6, revokedAt: null,
          expiresAt: new Date(Date.now() + 86_400_000), user: me(),
        }
      : null;
  p.loginSession.findMany = async () => [];
  p.loginSession.create = async () => ({});
  p.loginSession.updateMany = async ({ where }: { where: Record<string, unknown> }) => {
    revokedWhere = where;
    return { count: 2 };
  };
  p.recoveryCode = {
    count: async ({ where }: { where: { userId: number } }) =>
      codeRows.filter((c) => c.userId === where.userId && !c.usedAt).length,
    deleteMany: async ({ where }: { where: { userId: number } }) => {
      const beforeCount = codeRows.length;
      codeRows = codeRows.filter((c) => c.userId !== where.userId);
      return { count: beforeCount - codeRows.length };
    },
    createMany: async ({ data }: {
      data: { userId: number; codeHash: string }[];
    }) => {
      codeRows.push(...data.map((d) => ({ ...d, usedAt: null })));
      return { count: data.length };
    },
  };
});

after(async () => {
  const avatar = me().avatar;
  if (typeof avatar === "string" && avatar.startsWith("/uploads/avatar/")) {
    await unlink(
      path.join(process.cwd(), "public", "uploads", "avatar", path.basename(avatar)),
    ).catch(() => {});
  }
});

test("profile PATCH saves every account-settings field", async () => {
  const res = await patchProfile(req("http://x/api/me/profile", {
    name: "Emily Chen", username: "emily.chen2",
    email: "emily.new@example.com", phone: "(561) 555-5555",
    country: "Canada", language: "French",
    website: "https://example.com", githubUrl: "https://github.com/emily",
    bio: "About Emily", experience: "WordPress, Design", currentPassword: MEMBER_PW,
  }, "PATCH"));
  assert.equal(res.status, 200);
  const { user } = await res.json();
  assert.equal(user.username, "emily.chen2");
  assert.equal(user.email, "emily.new@example.com");
  assert.equal(user.phone, "(561) 555-5555");
  assert.equal(user.country, "Canada");
  assert.equal(user.language, "French");
  assert.equal(user.githubUrl, "https://github.com/emily");
});

test("profile PATCH validation + uniqueness (409)", async () => {
  const bad = async (body: unknown, status: number) => {
    const res = await patchProfile(req("http://x/api/me/profile", body, "PATCH"));
    assert.equal(res.status, status, JSON.stringify(body));
    return (await res.json()).error as string;
  };
  assert.match(await bad({ username: "no spaces!" }, 400), /Username must be/);
  assert.match(await bad({ username: "" }, 400), /required/);
  // Case-insensitive clash with Brian's username.
  assert.match(await bad({ username: "davincieffect" }, 409), /already taken/);
  assert.match(await bad({ email: "not-an-email" }, 400), /valid email/);
  assert.match(await bad({ email: "admin@townhall.local" }, 409), /already in use/);
  assert.match(await bad({ phone: "call me" }, 400), /valid phone/);
  assert.match(await bad({ githubUrl: "github.com/emily" }, 400), /valid URL/);
  // Own current values are not a clash.
  const ok = await patchProfile(req("http://x/api/me/profile", {
    username: "emily.chen2", email: "emily.new@example.com",
  }, "PATCH"));
  assert.equal(ok.status, 200);
});

test("sign-in accepts username (any case) and the new email", async () => {
  for (const identity of ["EMILY.CHEN2", "emily.new@example.com"]) {
    const res = await login(req("http://x/api/auth/login", {
      identity, password: MEMBER_PW,
    }));
    assert.equal(res.status, 200, identity);
    assert.equal((await res.json()).user.username, "emily.chen2");
  }
  const wrong = await login(req("http://x/api/auth/login", {
    identity: "emily.chen2", password: "wrong-password",
  }));
  assert.equal(wrong.status, 401);
  // Admin sign-in by username too; member username denied there.
  const admin = await adminLogin(req("http://x/api/auth/admin-login", {
    identity: "davincieffect", password: ADMIN_PW,
  }));
  assert.equal(admin.status, 200);
  const member = await adminLogin(req("http://x/api/auth/admin-login", {
    identity: "emily.chen2", password: MEMBER_PW,
  }));
  assert.equal(member.status, 403);
});

test("recovery settings persist and validate", async () => {
  const res = await patchSettings(req("http://x/api/me/settings", {
    recoveryType: "backup-codes",
    recoveryEmail: "emily.recovery@example.com",
    recoveryPhone: "+1 561 555 5555",
  }, "PATCH"));
  assert.equal(res.status, 200);
  const { settings } = await res.json();
  assert.equal(settings.recoveryType, "backup-codes");
  assert.equal(settings.recoveryEmail, "emily.recovery@example.com");
  assert.equal(settings.recoveryPhone, "+1 561 555 5555");

  for (const body of [
    { recoveryType: "carrier-pigeon" },
    { recoveryEmail: "nope" },
    { recoveryPhone: "abc" },
  ]) {
    const badRes = await patchSettings(
      req("http://x/api/me/settings", body, "PATCH"));
    assert.equal(badRes.status, 400, JSON.stringify(body));
  }
});

test("backup codes: shown once, hash-only, regeneration invalidates", async () => {
  const first = await postCodes(req("http://x/api/me/recovery-codes", { currentPassword: MEMBER_PW }));
  assert.equal(first.status, 201);
  const { codes, remaining } = await first.json();
  assert.equal(codes.length, 10);
  assert.equal(remaining, 10);
  for (const code of codes) assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  // Only hashes are stored, matching the normalised code.
  assert.equal(codeRows.length, 10);
  assert.ok(codeRows.every((c) => /^[0-9a-f]{64}$/.test(c.codeHash)));
  assert.ok(codeRows.some((c) => c.codeHash === hashRecoveryCode(codes[0])));
  assert.ok(!codeRows.some((c) => codes.includes(c.codeHash)));

  const second = await postCodes(req("http://x/api/me/recovery-codes", { currentPassword: MEMBER_PW }));
  const secondCodes = (await second.json()).codes as string[];
  assert.equal(codeRows.length, 10, "old set replaced, not appended");
  assert.ok(!codeRows.some((c) => c.codeHash === hashRecoveryCode(codes[0])),
    "first set invalidated");
  assert.ok(codeRows.some((c) => c.codeHash === hashRecoveryCode(secondCodes[0])));

  const count = await getCodes(req("http://x/api/me/recovery-codes", undefined, "GET"));
  assert.equal((await count.json()).remaining, 10);
  const profile = await getProfile(req("http://x/api/me/profile", undefined, "GET"));
  assert.equal((await profile.json()).recoveryCodesRemaining, 10);
});

test("password change rejects wrong current, revokes other sessions", async () => {
  const wrong = await changePassword(req("http://x/api/auth/password", {
    currentPassword: "not-it", newPassword: "newpassword1",
  }));
  assert.equal(wrong.status, 401);

  const ok = await changePassword(req("http://x/api/auth/password", {
    currentPassword: MEMBER_PW, newPassword: "newpassword1",
  }));
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).revokedSessions, 2);
  // Every session except the current one (id 99) is revoked.
  assert.deepEqual(revokedWhere, {
    userId: 6, revokedAt: null, id: { not: 99 },
  });
  // New password signs in; the old one does not.
  assert.equal((await login(req("http://x/api/auth/login", {
    identity: "emily.chen2", password: "newpassword1",
  }))).status, 200);
  assert.equal((await login(req("http://x/api/auth/login", {
    identity: "emily.chen2", password: MEMBER_PW,
  }))).status, 401);
});

test("avatar upload: signature-checked, persisted, replaces old file", async () => {
  const upload = (bytes: Buffer, type: string, name: string) => {
    const form = new FormData();
    form.append("file", new File([new Uint8Array(bytes)], name, { type }));
    return postAvatar(new Request("http://x/api/me/avatar", {
      method: "POST", headers: { cookie: `th_session=${TOKEN}` }, body: form,
    }));
  };
  const text = await upload(Buffer.from("not an image"), "image/png", "x.png");
  assert.equal(text.status, 400);

  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from("fake-png-body"),
  ]);
  const first = await upload(png, "image/png", "me.png");
  assert.equal(first.status, 201);
  const firstUrl = (await first.json()).avatar as string;
  assert.match(firstUrl, /^\/uploads\/avatar\/avatar-6-.+\.png$/);
  assert.equal(me().avatar, firstUrl);
  const firstPath = path.join(
    process.cwd(), "public", "uploads", "avatar", path.basename(firstUrl));
  assert.ok(existsSync(firstPath));

  const second = await upload(png, "image/png", "me2.png");
  assert.equal(second.status, 201);
  assert.notEqual((await second.json()).avatar, firstUrl);
  assert.ok(!existsSync(firstPath), "replaced upload deleted");
});

test("members/:id privacy: username public, GitHub/location gated, phone private", async () => {
  settingsRow = {
    ...settingsRow, profileVisibility: "public", showRealName: true,
    showEmail: false, showLocation: true, showWebsite: false,
    showBiography: true, showExperience: true, showOnlineStatus: true,
  };
  const anon = new Request("http://x/api/members/6");
  const res = await getMember(anon, { params: Promise.resolve({ id: "6" }) });
  assert.equal(res.status, 200);
  const { member } = await res.json();
  assert.equal(member.username, "emily.chen2");
  assert.equal(member.githubUrl, null, "Display Website off hides GitHub");
  assert.equal(member.location, "Canada", "country surfaces as location");
  assert.equal(member.phone, undefined);
  assert.equal(member.language, undefined);
  assert.equal(member.email, undefined);

  settingsRow = { ...settingsRow, showWebsite: true, showLocation: false };
  const res2 = await getMember(
    new Request("http://x/api/members/6"),
    { params: Promise.resolve({ id: "6" }) });
  const member2 = (await res2.json()).member;
  assert.equal(member2.githubUrl, "https://github.com/emily");
  assert.equal(member2.location, null);
});
