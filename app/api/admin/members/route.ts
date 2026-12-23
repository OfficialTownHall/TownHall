import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { sendEmailVerification } from "@/lib/email-verification";
import { handle, json, readBody, str, rawStr, ApiError, enumVal, searchTerm } from "@/lib/api";
import { requireAdmin, audit, hashPassword, assertPasswordPolicy, publicUser } from "@/lib/auth";

/** ?limit=&offset= (aliases perPage/pageSize, or ?page= with limit). No limit = all rows. */
function pageParams(req: Request) {
  const url = new URL(req.url);
  const rawLimit = url.searchParams.get("limit") ?? url.searchParams.get("perPage") ?? url.searchParams.get("pageSize");
  const limitNum = rawLimit === null ? null : Number(rawLimit);
  const limit = limitNum !== null && Number.isFinite(limitNum)
    ? Math.min(500, Math.max(1, Math.floor(limitNum))) : null;
  const rawOffset = url.searchParams.get("offset");
  const rawPage = url.searchParams.get("page");
  let offset = rawOffset !== null && Number.isFinite(Number(rawOffset))
    ? Math.max(0, Math.floor(Number(rawOffset))) : 0;
  if (rawOffset === null && rawPage !== null && limit && Number.isFinite(Number(rawPage)))
    offset = Math.max(0, Math.floor(Number(rawPage)) - 1) * limit;
  return { url, limit, offset };
}
function pageArgs(limit: number | null, offset: number) {
  return { skip: offset, take: limit ?? 500 };
}
function pageMeta(total: number, limit: number | null, offset: number) {
  return {
    total, limit: limit ?? total, offset,
    page: limit ? Math.floor(offset / limit) + 1 : 1,
    totalPages: limit ? Math.max(1, Math.ceil(total / limit)) : 1,
  };
}

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_members");
  const { url, limit, offset } = pageParams(req);
  const q = url.searchParams.get("q")?.trim();
  const status = url.searchParams.get("status")?.trim().toUpperCase();
  const role = url.searchParams.get("role")?.trim().toUpperCase();
  const where: Record<string, unknown> = {};
  if (q) where.OR = [{ name: { contains: searchTerm(q) } }, { email: { contains: searchTerm(q) } }];
  if (status && status !== "ALL") where.status = status;
  if (role && role !== "ALL") where.role = role;
  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      include: { _count: { select: { votes: true, petitions: true, comments: true } } },
      orderBy: { createdAt: "asc" }, ...pageArgs(limit, offset),
    }),
    prisma.user.count({ where }),
  ]);
  return json({
    members: rows.map((u) => ({
      ...publicUser(u), lastLoginAt: u.lastLoginAt,
      voteCount: u._count.votes, petitionCount: u._count.petitions, commentCount: u._count.comments,
    })),
    total, pagination: pageMeta(total, limit, offset),
  });
});

export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_members");
  const body = await readBody(req);
  rateLimitIp(req, "admin-member-create", 60, 60 * 60_000, String(me.id));
  const name = str(body.name), email = str(body.email).toLowerCase();
  const generated = !rawStr(body.password);
  const password = rawStr(body.password) || randomBytes(12).toString("base64url");
  assertPasswordPolicy(password);
  const role = enumVal(body.role, ["ADMIN","BOARD","MODERATOR","MEMBER"], "MEMBER", "role");
  if (role !== "MEMBER" && me.role !== "ADMIN") throw new ApiError(403, "Only an admin can create an account with an admin-panel role");
  if (str(body.avatar) && !/^(\/(?!\/)|https:\/\/)/.test(str(body.avatar))) throw new ApiError(400, "Avatar must be a site path or https URL");
  if (!name || !email) throw new ApiError(400, "Name and email are required");
  if (name.length > 120) throw new ApiError(400, "Name must be 120 characters or fewer");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 191) throw new ApiError(400, "Enter a valid email address");
  if (await prisma.user.findUnique({ where: { email } })) {
    throw new ApiError(409, "An account with that email already exists");
  }
  const user = await prisma.user.create({
    data: {
      name, email, passwordHash: await hashPassword(password), avatar: str(body.avatar) || "/images/avatar-default.svg",
      role: role as never, settings: { create: {} },
    },
  });
  void sendEmailVerification(req, user);
  await audit(me.id, "admin.member.create", `user:${user.id}`, { email, role: user.role }, req);
  return json({ member: publicUser(user), ...(generated ? { temporaryPassword: password } : {}) }, 201);
});
