import { unlink } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import { handle, json, readBody, optStr, str, ApiError } from "@/lib/api";
import { requireUser, getSession, publicUser, audit, verifyPassword } from "@/lib/auth";
import { petitionOut, petitionInclude } from "@/lib/serialize";
import {
  USERNAME_RE, USERNAME_MESSAGE, EMAIL_RE, isValidPhone, URL_RE, URL_MESSAGE,
} from "@/lib/account-settings";
import { cleanSkills } from "@/lib/skills";
import { rateLimitIp } from "@/lib/rate-limit";
import {
  PROFILE_SLUG_RE, isReservedProfileSlug,
} from "@/lib/profile-url";
import { sendEmailVerification } from "@/lib/email-verification";

// RecoveryCode is migration 11; the generated client in some sandboxes
// predates it (prisma generate needs network), so reach it via a cast.
type RecoveryCodeModel = {
  count: (args: { where: { userId: number; usedAt: null } }) => Promise<number>;
};
const recoveryCodes = () =>
  (prisma as unknown as { recoveryCode: RecoveryCodeModel }).recoveryCode;

export const GET = handle(async (req: Request) => {
  const me = await requireUser(req);
  const session = await getSession(req);
  const [user, settings, votes, notifications, sessions, petitions] = await Promise.all([
    prisma.user.findUnique({ where: { id: me.id } }),
    prisma.userSettings.upsert({ where: { userId: me.id }, create: { userId: me.id }, update: {} }),
    prisma.vote.findMany({
      where: { userId: me.id },
      include: { petition: { select: { id: true, title: true, status: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.notification.findMany({ where: { userId: me.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    prisma.loginSession.findMany({
      where: { userId: me.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.petition.findMany({ where: { authorId: me.id }, include: petitionInclude, orderBy: { createdAt: "desc" } }),
  ]);
  if (!user) throw new ApiError(404, "User not found");
  return json({
    user: publicUser(user), settings,
    // Unused backup recovery codes (security.html Account Recovery
    // modal); the codes themselves are only ever shown at generation.
    recoveryCodesRemaining: await recoveryCodes()
      .count({ where: { userId: me.id, usedAt: null } })
      .catch(() => 0),
    votingHistory: votes.map((v) => ({ id: v.id, choice: v.choice, createdAt: v.createdAt, petition: v.petition, petitionId: v.petitionId })),
    notifications,
    sessions: sessions.map((s) => ({
      id: s.id, userAgent: s.userAgent, ipAddress: s.ipAddress,
      createdAt: s.createdAt, lastSeenAt: s.lastSeenAt, expiresAt: s.expiresAt,
      current: session?.id === s.id,
    })),
    petitions: petitions.map((p) => petitionOut(p, me.id)),
    deactivation: await prisma.deactivationRequest.findFirst({
      where: { userId: me.id, status: "PENDING" }, orderBy: { createdAt: "desc" },
    }),
  });
});

/**
 * PATCH /api/me/profile — account-settings.html Save. Every field on
 * the page persists: name, username, about (bio), skills (stored in
 * the expertTags column; `skills` and the legacy `expertTags` body
 * keys are both accepted), website/GitHub/social URLs, email, phone, country
 * and language. Changing email or username changes the sign-in
 * identity (both are accepted at login); each must stay unique
 * (409 when another member already uses it). Phone/country/language
 * are private (country can surface as the profile location when
 * Display Location is on — see /api/members/:id).
 */
export const PATCH = handle(async (req: Request) => {
  const me = await requireUser(req);
  rateLimitIp(req, "profile-update", 120, 60 * 60_000, String(me.id));
  const body = await readBody(req);
  const data: Record<string, unknown> = {};
  for (const k of ["name", "bio", "experience", "title", "avatar", "location", "website", "githubUrl", "facebookUrl", "xUrl", "linkedinUrl", "redditUrl", "phone", "country", "language", "coverPhoto", "aboutVideo", "experienceParagraph", "portfolioUrl"] as const) {
    if (body[k] !== undefined) data[k] = optStr(body[k]) ?? null;
  }
  if (data.name === null) throw new ApiError(400, "Name cannot be empty");
  // Length caps (schema String = varchar(191); Text fields bounded too).
  for (const [k, max] of [["name",120],["title",191],["location",191],["website",191],["githubUrl",191],["facebookUrl",191],["xUrl",191],["linkedinUrl",191],["redditUrl",191],["portfolioUrl",191],["avatar",191],["coverPhoto",191],["aboutVideo",191],["bio",5000],["experience",5000]] as const) {
    const v = data[k];
    if (typeof v === "string" && v.length > max)
      throw new ApiError(400, `That ${k} value is too long.`);
  }
  for (const k of ["website", "githubUrl", "facebookUrl", "xUrl", "linkedinUrl", "redditUrl", "portfolioUrl"]) {
    const v = data[k];
    if (typeof v === "string" && v !== "" && !URL_RE.test(v))
      throw new ApiError(400, URL_MESSAGE);
  }
  if (typeof data.phone === "string" && !isValidPhone(data.phone))
    throw new ApiError(400, "Enter a valid phone number.");
  for (const k of ["country", "language"]) {
    if (typeof data[k] === "string" && (data[k] as string).length > 100)
      throw new ApiError(400, `That ${k} value is too long.`);
  }
  if (body.username !== undefined) {
    const username = str(body.username);
    if (!username) throw new ApiError(400, "Username is required.");
    if (!USERNAME_RE.test(username)) throw new ApiError(400, USERNAME_MESSAGE);
    // The username is a profile address (/<username>), so it may
    // not be a reserved site word, nor another member's profile
    // URL — one address must name exactly one member.
    if (isReservedProfileSlug(username))
      throw new ApiError(400, "That username is a reserved word. Choose another.");
    const taken = await prisma.user.findUnique({
      where: { username } as never,
      select: { id: true },
    }).catch(() => null);
    if (taken && taken.id !== me.id)
      throw new ApiError(409, "That username is already taken. Choose another.");
    const slugTaken = await prisma.user.findUnique({
      where: { profileUrl: username } as never,
      select: { id: true },
    }).catch(() => null);
    if (slugTaken && slugTaken.id !== me.id)
      throw new ApiError(409, "That username is already taken as a profile URL. Choose another.");
    data.username = username;
  }
  if (body.email !== undefined) {
    const email = str(body.email).toLowerCase();
    if (!email) throw new ApiError(400, "Email address is required.");
    if (!EMAIL_RE.test(email) || email.length > 191) throw new ApiError(400, "Enter a valid email address.");
    const taken = await prisma.user.findUnique({
      where: { email }, select: { id: true },
    }).catch(() => null);
    if (taken && taken.id !== me.id)
      throw new ApiError(409, "That email address is already in use by another account.");
    data.email = email;
  }

  // Complete Profile checklist fields (migration 12). The slug is
  // a real route (/<slug>, lib/profile-url.ts): reserved site
  // words are refused, and it may not collide with another
  // member's profile URL or username.
  if (body.profileUrl !== undefined) {
    const slug = str(body.profileUrl);
    if (!slug || !PROFILE_SLUG_RE.test(slug) || isReservedProfileSlug(slug))
      throw new ApiError(400, "Use 3-40 letters, numbers or dashes for your profile URL, and not a reserved word.");
    const taken = await prisma.user.findUnique({
      where: { profileUrl: slug } as never, select: { id: true },
    }).catch(() => null);
    if (taken && taken.id !== me.id)
      throw new ApiError(409, "That profile URL is already taken. Choose another.");
    const usernameTaken = await prisma.user.findUnique({
      where: { username: slug } as never, select: { id: true },
    }).catch(() => null);
    if (usernameTaken && usernameTaken.id !== me.id)
      throw new ApiError(409, "That profile URL is already taken as a username. Choose another.");
    data.profileUrl = slug;
  }
  if (body.skills !== undefined || body.expertTags !== undefined) {
    const skills = cleanSkills(body.skills !== undefined ? body.skills : body.expertTags);
    if (skills.some((t) => t.length > 60))
      throw new ApiError(400, "Each skill must be 60 characters or fewer.");
    data.expertTags = JSON.stringify(skills);
  }
  if (body.galleryPhotos !== undefined) {
    if (!Array.isArray(body.galleryPhotos) || body.galleryPhotos.length > 24 ||
        body.galleryPhotos.some((g) => typeof g !== "string" ||
          !(/^(\/uploads\/profile\/[A-Za-z0-9._-]+|https:\/\/[^\s"'<>]+)$/.test(g)) || g.length > 500))
      throw new ApiError(400, "Gallery photos must be uploaded image paths or https URLs (24 max).");
    data.galleryPhotos = body.galleryPhotos;
  }
  for (const k of ["coverPhoto", "aboutVideo"]) {
    const v = data[k];
    if (typeof v === "string" && v !== "" &&
        !(/^(\/uploads\/(profile|avatar)\/[A-Za-z0-9._-]+|https:\/\/[^\s"'<>]+)$/.test(v)))
      throw new ApiError(400, "That media value must be an uploaded file or a valid URL.");
  }
  if (body.employmentHistory !== undefined) {
    if (!Array.isArray(body.employmentHistory) || body.employmentHistory.length > 30)
      throw new ApiError(400, "Employment history must be a list of up to 30 positions.");
    data.employmentHistory = body.employmentHistory.map((job) => {
      const j = (job ?? {}) as Record<string, unknown>;
      const clean = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
      const entry = {
        company: clean(j.company, 200), title: clean(j.title, 200),
        location: clean(j.location, 200), startDate: clean(j.startDate, 40),
        endDate: clean(j.endDate, 40), current: j.current === true,
        responsibilities: clean(j.responsibilities, 5000),
      };
      if (!entry.company || !entry.title)
        throw new ApiError(400, "Each position needs a company and a job title.");
      return entry;
    });
  }
  if (typeof data.experienceParagraph === "string" &&
      data.experienceParagraph.length > 5000)
    throw new ApiError(400, "That experience paragraph is too long.");
  if (!Object.keys(data).length)
    throw new ApiError(400, "No recognised profile fields provided");
  // Changing the sign-in identity requires the current password, so a
  // borrowed/hijacked session cannot silently take over the account.
  const identityChanged =
    (typeof data.email === "string" && data.email !== me.email) ||
    (typeof data.username === "string" && data.username !== (me.username ?? ""));
  if (identityChanged) {
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    const row = await prisma.user.findUnique({ where: { id: me.id }, select: { passwordHash: true } });
    if (!currentPassword || !row || !(await verifyPassword(currentPassword, row.passwordHash))) {
      throw new ApiError(401, "Enter your current password to change your email or username");
    }
  }
  if (typeof data.avatar === "string" && data.avatar &&
      !(/^(\/uploads\/avatar\/[A-Za-z0-9._-]+|\/images\/[A-Za-z0-9._\/-]+|https:\/\/[^\s"'<>]+)$/.test(data.avatar))) {
    throw new ApiError(400, "Avatar must be an uploaded avatar, a site image, or an https URL");
  }
  let user;
  try {
    user = await prisma.user.update({ where: { id: me.id }, data });
  } catch (e) {
    // Unique username/email race between the checks above and the write.
    if ((e as { code?: string })?.code === "P2002")
      throw new ApiError(409, "That username, email address or profile URL is already in use.");
    throw e;
  }
  if (typeof data.email === "string" && data.email !== me.email) {
    // New address is unverified until its emailed link is used; it
    // cannot claim guest tickets under that address meanwhile.
    await prisma.user.update({ where: { id: me.id }, data: { emailVerifiedAt: null } as never })
      .catch(() => undefined);
    void sendEmailVerification(req, { id: me.id, email: data.email });
  }
  // Delete gallery uploads removed by this save, so clearing the
  // gallery cannot orphan files on disk repeatedly (audit 2026-12-22).
  if (Array.isArray(data.galleryPhotos)) {
    const before = Array.isArray((me as { galleryPhotos?: unknown }).galleryPhotos)
      ? ((me as unknown as { galleryPhotos: unknown[] }).galleryPhotos) : [];
    const keep = new Set(data.galleryPhotos as string[]);
    for (const old of before) {
      if (typeof old === "string" && !keep.has(old) &&
          new RegExp(`^/uploads/profile/gallery-${me.id}-`).test(old)) {
        await unlink(path.join(process.cwd(), "public", "uploads", "profile",
          path.basename(old))).catch(() => undefined);
      }
    }
  }
  await audit(me.id, "account.profile_update", `user:${me.id}`,
    { fields: Object.keys(data) }, req);
  return json({ user: publicUser(user) });
});
