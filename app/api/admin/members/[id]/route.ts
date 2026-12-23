import { prisma } from "@/lib/prisma";
import { handle, json, readBody, str, idParam, ApiError } from "@/lib/api";
import { requireAdmin, audit, publicUser, ADMIN_ROLES } from "@/lib/auth";
import { sendEmailVerification } from "@/lib/email-verification";

const ROLES = ["ADMIN", "BOARD", "MODERATOR", "MEMBER"];
const STATUSES = ["ACTIVE", "SUSPENDED", "DEACTIVATED"];

export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, "manage_members");
  const id = idParam((await ctx.params).id);
  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      settings: true,
      votes: { include: { petition: { select: { id: true, title: true } } }, orderBy: { createdAt: "desc" } },
      _count: { select: { votes: true, petitions: true, comments: true } },
    },
  });
  if (!user) throw new ApiError(404, "Member not found");
  return json({
    member: { ...publicUser(user), settings: user.settings, voteCount: user._count.votes, petitionCount: user._count.petitions },
    votingHistory: user.votes.map((v) => ({ id: v.id, choice: v.choice, createdAt: v.createdAt, petition: v.petition })),
  });
});

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_members");
  const id = idParam((await ctx.params).id);
  const body = await readBody(req);
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw new ApiError(404, "Member not found");
  const data: Record<string, unknown> = {};
  // Convenience actions from the admin UI.
  const action = str(body.action);
  if (action === "suspend") data.status = "SUSPENDED";
  if (action === "reinstate" || action === "activate") data.status = "ACTIVE";
  if (action === "promote") data.role = target.role === "MEMBER" ? "MODERATOR" : target.role;
  if (body.role !== undefined) {
    const role = str(body.role).toUpperCase();
    if (!ROLES.includes(role)) throw new ApiError(400, "Invalid role");
    data.role = role;
  }
  if (body.status !== undefined) {
    const status = str(body.status).toUpperCase();
    if (!STATUSES.includes(status)) throw new ApiError(400, "Invalid status");
    data.status = status;
  }
  for (const k of ["title", "bio", "experience", "location"] as const) {
    if (body[k] !== undefined) data[k] = str(body[k]) || null;
  }
  // Name + email (Admin > Members > Edit). Email is the sign-in name and
  // has a DB unique constraint: validate format, normalise case, and turn
  // duplicates (including a race hitting the constraint) into a 409.
  if (body.name !== undefined) {
    const name = str(body.name);
    if (!name) throw new ApiError(400, "Name is required");
    if (name.length > 120) throw new ApiError(400, "Name must be 120 characters or fewer");
    data.name = name;
  }
  if (body.email !== undefined) {
    const email = str(body.email).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 191)
      throw new ApiError(400, "Enter a valid email address");
    if (target.role === "ADMIN" && me.role !== "ADMIN" && target.id !== me.id)
      throw new ApiError(403, "Only an admin can change another admin's email");
    if (email !== target.email) {
      const clash = await prisma.user.findUnique({ where: { email } });
      if (clash && clash.id !== id)
        throw new ApiError(409, "An account with that email already exists");
    }
    data.email = email;
  }
  // Self-safeguards: you cannot demote or suspend yourself, and the last
  // admin cannot be demoted/suspended by anyone.
  if (data.role && data.role !== "MEMBER" && target.role !== data.role && me.role !== "ADMIN") {
    throw new ApiError(403, "Only an admin can grant an admin-panel role");
  }
  if ((ADMIN_ROLES as readonly string[]).includes(target.role) && me.role !== "ADMIN" && target.id !== me.id &&
      Object.keys(data).length > 0) {
    throw new ApiError(403, "Only an admin can modify another admin-panel account");
  }
  if (id === me.id && (data.role && data.role !== me.role || data.status && data.status !== "ACTIVE")) {
    throw new ApiError(400, "You cannot change your own role or suspend yourself");
  }
  if (target.role === "ADMIN" && (data.role && data.role !== "ADMIN" || data.status && data.status !== "ACTIVE")) {
    const admins = await prisma.user.count({ where: { role: "ADMIN", status: "ACTIVE" } });
    if (admins <= 1) throw new ApiError(400, "Cannot demote or suspend the last admin");
  }
  let user;
  try {
    user = await prisma.user.update({ where: { id }, data });
  } catch (e) {
    // Unique-constraint race on email (checked above, but be safe).
    if ((e as { code?: string })?.code === "P2002")
      throw new ApiError(409, "An account with that email already exists");
    throw e;
  }
  if (data.status === "SUSPENDED" || data.status === "DEACTIVATED") {
    await prisma.loginSession.updateMany({
      where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() },
    });
  }
  if (typeof data.email === "string" && data.email !== target.email) {
    await prisma.user.update({ where: { id }, data: { emailVerifiedAt: null } as never }).catch(() => undefined);
    void sendEmailVerification(req, { id, email: data.email });
  }
  await audit(me.id, "admin.member.update", `user:${id}`, data, req);
  return json({ member: publicUser(user) });
});
