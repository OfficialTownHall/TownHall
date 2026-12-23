import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, rawStr, ApiError } from "@/lib/api";
import { rateLimitIp } from "@/lib/rate-limit";
import { hashPassword, assertPasswordPolicy, createSession, sessionCookieHeader, publicUser, audit, destroySession } from "@/lib/auth";
import { usernameBaseFromEmail } from "@/lib/account-settings";
import { isReservedProfileSlug } from "@/lib/profile-url";
import { sendEmailVerification } from "@/lib/email-verification";

/**
 * POST /api/auth/register { name, email, password, confirmPassword? }
 * (templates/register.html, linked from "Join Now" on login.html).
 *
 * Creates a MEMBER account — the role is fixed server-side and any
 * role/status in the request body is ignored, so self-registration can
 * never produce an admin-capable account (admin-login will deny it).
 * The password is bcrypt-hashed. On success the new member is signed
 * in immediately (session cookie, the pre-existing flow) and the page
 * redirects to their member profile.
 */
export const POST = handle(async (req: Request) => {
  const body = await readBody(req);
  const name = str(body.name), email = str(body.email).toLowerCase(), password = rawStr(body.password);
  const confirm = rawStr(body.confirmPassword);
  rateLimitIp(req, "register", 10, 60 * 60_000, email);
  if (!name || !email || !password) throw new ApiError(400, "Name, email and password are required");
  if (name.length > 120) throw new ApiError(400, "Name must be 120 characters or fewer");
  if (email.length > 191) throw new ApiError(400, "Enter a valid email address");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new ApiError(400, "Enter a valid email address");
  assertPasswordPolicy(password);
  if (confirm && confirm !== password) throw new ApiError(400, "Passwords do not match");
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new ApiError(409,
      "An account with that email already exists. Try logging in, or " +
      "use Forgot Password if you cannot sign in.");
  }
  // Starting username from the email prefix (uniquified with a
  // numeric suffix) so the new member can sign in by username and
  // the required Username field on account-settings.html is filled;
  // they can change it there.
  const base = usernameBaseFromEmail(email);
  let username = base;
  for (let n = 2; n < 100; n++) {
    // The username is the member's profile address (/<username>):
    // skip reserved site words and other members' profile URLs,
    // not just taken usernames.
    const taken = isReservedProfileSlug(username) ||
      await prisma.user.findUnique({
        where: { username } as never, select: { id: true },
      }).catch(() => null) ||
      await prisma.user.findUnique({
        where: { profileUrl: username } as never, select: { id: true },
      }).catch(() => null);
    if (!taken) break;
    username = `${base}${n}`.slice(0, 30);
  }
  let user;
  try {
    user = await prisma.user.create({
      data: {
        name, email, username,
        passwordHash: await hashPassword(password), avatar: "/images/avatar-default.svg",
        role: "MEMBER",
        settings: { create: {} },
      } as never, // username is migration 11 (see lib/auth.ts)
    });
  } catch (e) {
    // Unique-email race between the check above and the insert.
    if ((e as { code?: string })?.code === "P2002") {
      throw new ApiError(409,
        "An account with that email already exists. Try logging in, or " +
        "use Forgot Password if you cannot sign in.");
    }
    throw e;
  }
  // Prove ownership before this address can claim guest tickets
  // submitted under it (My Tickets email matching). Fire-and-forget:
  // registration/sign-in work even while mail is being configured.
  void sendEmailVerification(req, user);
  await destroySession(req).catch(() => undefined);
  const token = await createSession(user.id, req);
  await audit(user.id, "auth.register", `user:${user.id}`, undefined, req);
  return json({ user: publicUser(user), emailVerificationSent: true }, 201, { "Set-Cookie": sessionCookieHeader(token, req) });
});
