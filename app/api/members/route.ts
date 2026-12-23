import { prisma } from "@/lib/prisma";
import { handle, json } from "@/lib/api";
import { getSessionUser, ADMIN_ROLES } from "@/lib/auth";
import { parseSkills } from "@/lib/skills";

/**
 * GET /api/members?tag=<skill>&q=<name-or-skill>
 * Profile / expert search: members whose profile skills
 * (or name/username, for q) match. Privacy mirrors
 * GET /api/members/[id]: deactivated and private profiles are hidden
 * from other members, members-only profiles need a session, and the
 * real name is withheld when Display Real Name is off. Suspended
 * members are excluded from search results.
 */
export const GET = handle(async (req: Request) => {
  const me = await getSessionUser(req).catch(() => null);
  const url = new URL(req.url);
  const tag = (url.searchParams.get("tag") ?? "").trim().toLowerCase();
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const needle = tag || q;

  const users = await prisma.user.findMany({
    where: { status: { notIn: ["DEACTIVATED", "SUSPENDED"] } },
    include: { settings: true },
    orderBy: [{ name: "asc" }],
    take: 500,
  });

  const members = users.flatMap((user) => {
    const s = user.settings;
    const privileged = !!(
      me && (me.id === user.id || (ADMIN_ROLES as readonly string[]).includes(me.role))
    );
    const visibility =
      s?.profileVisibility ?? (s?.profilePublic === false ? "private" : "public");
    const canSeeProfile =
      privileged || visibility === "public" || (visibility === "members-only" && !!me);
    if (!canSeeProfile) return [];

    const extra = user as unknown as {
      username: string | null;
      profileUrl: string | null;
      expertTags: string | null;
    };
    const expertTags = privileged || (s?.showExperience !== false && s?.showBiography !== false) ? parseSkills(extra.expertTags, user.experience) : [];
    const displayName =
      privileged || s?.showRealName !== false ? user.name : "TownHall Member";
    if (needle) {
      const inTags = expertTags.some((t) => t.toLowerCase().includes(needle));
      const inName =
        displayName.toLowerCase().includes(needle) ||
        (extra.username ?? "").toLowerCase().includes(needle);
      if (!inTags && !(q && inName)) return [];
    }
    return [
      {
        id: user.id,
        name: displayName,
        username: extra.username ?? null,
        profileUrl: extra.profileUrl ?? null,
        role: user.role,
        title: user.title,
        avatar: user.avatar,
        expertTags,
        skills: expertTags,
      },
    ];
  });

  return json({ members, total: members.length });
});
