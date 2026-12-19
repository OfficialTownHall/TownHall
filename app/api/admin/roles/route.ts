import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import { handle, json, readBody, str, ApiError } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";

const ROLES = ["ADMIN", "BOARD", "MODERATOR", "MEMBER"];

export const GET = handle(async (req: Request) => {
  await requireAdmin(req, "manage_roles");
  const [permissions, counts] = await Promise.all([
    prisma.rolePermission.findMany({ orderBy: [{ permission: "asc" }, { role: "asc" }] }),
    prisma.user.groupBy({ by: ["role"], _count: { _all: true } }),
  ]);
  const matrix: Record<string, Record<string, boolean>> = {};
  for (const p of permissions) {
    matrix[p.permission] = matrix[p.permission] ?? {};
    matrix[p.permission][p.role] = p.allowed;
  }
  return json({
    permissions, matrix,
    roles: ROLES.map((role) => ({
      role, memberCount: counts.find((c) => c.role === role)?._count._all ?? 0,
    })),
  });
});

export const PATCH = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_roles");
  rateLimitIp(req, "admin-roles", 120, 60 * 60_000, String(me.id));
  if (me.role !== "ADMIN") throw new ApiError(403, "Only an admin can change role permissions");
  const body = await readBody(req);
  const role = str(body.role).toUpperCase();
  const permission = str(body.permission);
  const PERMISSIONS = ["vote","submit_petitions","comment","approve_petitions","moderate_comments","manage_members","publish_blog_posts","manage_meetings","manage_projects","view_reports","manage_tickets","manage_newsletter","manage_settings","manage_roles"];
  if (!ROLES.includes(role) || !PERMISSIONS.includes(permission) || typeof body.allowed !== "boolean") {
    throw new ApiError(400, "role, permission and allowed are required");
  }
  const ADMIN_PERMISSIONS = PERMISSIONS.slice(3);
  if (role === "MEMBER" && body.allowed && ADMIN_PERMISSIONS.includes(permission)) {
    throw new ApiError(400, "Members cannot be granted admin-panel permissions");
  }
  if (role === "ADMIN" && body.allowed === false) {
    throw new ApiError(400, "Admin permissions are locked on");
  }
  const row = await prisma.rolePermission.upsert({
    where: { role_permission: { role: role as never, permission } },
    create: { role: role as never, permission, allowed: body.allowed },
    update: { allowed: body.allowed },
  });
  await audit(me.id, "admin.role_permission.update", `role:${role}`, { permission, allowed: body.allowed }, req);
  return json({ permission: row });
});
