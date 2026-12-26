import { prisma } from "@/lib/prisma";
import { handle, json, idParam, ApiError, searchTerm } from "@/lib/api";
import { getSessionUser, ADMIN_ROLES } from "@/lib/auth";
import { petitionOut, petitionInclude } from "@/lib/serialize";
import { parseSkills } from "@/lib/skills";

export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = idParam((await ctx.params).id);
  const me = await getSessionUser(req);
  const user = await prisma.user.findUnique({ where: { id }, include: { settings: true } });
  if (!user || user.status === "DEACTIVATED" || (user.status === "SUSPENDED" && !(me && (me.id === id || (ADMIN_ROLES as readonly string[]).includes(me.role))))) throw new ApiError(404, "Member not found");
  const s = user.settings;
  const privileged = !!(me && (me.id === id || (ADMIN_ROLES as readonly string[]).includes(me.role)));
  // Privacy toggles/radios (privacy-settings.html) enforced per field.
  const visibility = s?.profileVisibility ?? (s?.profilePublic === false ? "private" : "public");
  const canSeeProfile = privileged || visibility === "public" ||
    (visibility === "members-only" && !!me);
  const displayName = privileged || s?.showRealName !== false ? user.name : "TownHall Member";
  // Account-settings fields (migration 11; cast until the generated
  // client catches up). Username is the public profile address;
  // GitHub is gated like the other website/social links; phone and
  // language are never exposed here, and country only surfaces as
  // the location (below) when Display Location is on.
  const extra = user as unknown as {
    username: string | null; githubUrl: string | null; country: string | null;
    profileUrl: string | null; coverPhoto: string | null;
    aboutVideo: string | null; experienceParagraph: string | null;
    expertTags: string | null; galleryPhotos: unknown; portfolioUrl: string | null; employmentHistory: unknown;
  };
  const showExperience = privileged || (s?.showExperience !== false && s?.showBiography !== false);
  const expertTags = showExperience ? parseSkills(extra.expertTags, user.experience) : [];
  const member = canSeeProfile
    ? {
        id: user.id, name: displayName, username: extra.username ?? null,
        role: user.role, title: user.title,
        bio: privileged || s?.showBiography !== false ? user.bio : null,
        experience: privileged || (s?.showExperience !== false && s?.showBiography !== false)
          ? user.experience : null,
        location: privileged || s?.showLocation
          ? user.location || extra.country || null : null,
        website: privileged || s?.showWebsite ? user.website : null,
        githubUrl: privileged || s?.showWebsite ? extra.githubUrl ?? null : null,
        facebookUrl: privileged || s?.showWebsite ? user.facebookUrl : null,
        xUrl: privileged || s?.showWebsite ? user.xUrl : null,
        linkedinUrl: privileged || s?.showWebsite ? user.linkedinUrl : null,
        redditUrl: privileged || s?.showWebsite ? user.redditUrl : null,
        avatar: user.avatar, createdAt: user.createdAt,
        profileUrl: extra.profileUrl ?? null,
        coverPhoto: privileged || s?.showBiography !== false ? extra.coverPhoto ?? null : null,
        aboutVideo: privileged || s?.showBiography !== false ? extra.aboutVideo ?? null : null,
        experienceParagraph: privileged ||
          (s?.showExperience !== false && s?.showBiography !== false)
          ? extra.experienceParagraph ?? null : null,
        expertTags,
        skills: expertTags,
        galleryPhotos: privileged || s?.showBiography !== false ? (Array.isArray(extra.galleryPhotos) ? extra.galleryPhotos : []) : [],
        employmentHistory: privileged || (s?.showExperience !== false && s?.showBiography !== false)
          ? (Array.isArray(extra.employmentHistory) ? extra.employmentHistory : []) : [],
        portfolioUrl: privileged || s?.showWebsite ? extra.portfolioUrl ?? null : null,
        ...(privileged || (me && s?.showEmail) ? { email: user.email } : {}),
        ...(privileged ? { status: user.status } : {}),
        ...(privileged || s?.showOnlineStatus !== false
          ? { lastLoginAt: user.lastLoginAt } : {}),
        allowProfileComments: s?.allowProfileComments ?? true,
        memberMessages: s?.memberMessages ?? "public",
      }
    : { id: user.id, name: displayName, username: extra.username ?? null, role: user.role };
  const voteVisibility = s?.voteHistoryVisibility ??
    (s?.showVotingHistory === false ? "private" : "public");
  const showVotes = privileged || (canSeeProfile &&
    (voteVisibility === "public" || (voteVisibility === "members-only" && !!me)));
  // Optional paging/search for the voting-history list:
  //   ?votesLimit=&votesOffset=&votesQ=  -> votingHistory slice + votingHistoryTotal
  //   ?petitionsLimit=&petitionsOffset=  -> petitions slice + petitionsTotal
  // Without them the full lists are returned as before (plus the totals).
  const url = new URL(req.url);
  const votesQ = (url.searchParams.get("votesQ") ?? "").trim();
  const votesWhere: Record<string, unknown> = { userId: id };
  if (votesQ) votesWhere.petition = { title: { contains: searchTerm(votesQ) } };
  const votesRawLimit = url.searchParams.get("votesLimit");
  const votesLimit =
    votesRawLimit === null
      ? null
      : Math.min(200, Math.max(1, Math.floor(Number(votesRawLimit)) || 10));
  const votesOffset = Math.max(
    0,
    Math.floor(Number(url.searchParams.get("votesOffset"))) || 0,
  );
  const petitionsRawLimit = url.searchParams.get("petitionsLimit");
  const petitionsLimit =
    petitionsRawLimit === null
      ? null
      : Math.min(200, Math.max(1, Math.floor(Number(petitionsRawLimit)) || 10));
  const petitionsOffset = Math.max(
    0,
    Math.floor(Number(url.searchParams.get("petitionsOffset"))) || 0,
  );
  const petitionsWhere: {
    authorId: number;
    status?: { in: ("ACTIVE" | "APPROVED" | "CLOSED")[] };
  } = {
    authorId: id,
    ...(privileged
      ? {}
      : { status: { in: ["ACTIVE", "APPROVED", "CLOSED"] } }),
  };
  const [votes, votingHistoryTotal, petitions, petitionsTotal] = await Promise.all([
    showVotes
      ? prisma.vote.findMany({
          where: votesWhere,
          include: { petition: { select: { id: true, title: true, status: true } } },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          ...(votesLimit !== null ? { skip: votesOffset, take: votesLimit } : { skip: 0, take: 500 }),
        })
      : Promise.resolve([]),
    showVotes ? prisma.vote.count({ where: votesWhere }) : Promise.resolve(0),
    canSeeProfile
      ? prisma.petition.findMany({
          where: petitionsWhere,
          include: petitionInclude,
          orderBy: { createdAt: "desc" },
          ...(petitionsLimit !== null
            ? { skip: petitionsOffset, take: petitionsLimit }
            : { skip: 0, take: 500 }),
        })
      : Promise.resolve([]),
    canSeeProfile
      ? prisma.petition.count({ where: petitionsWhere })
      : Promise.resolve(0),
  ]);
  return json({
    member,
    votingHistory: votes.map((v) => ({
      id: v.id, choice: v.choice, createdAt: v.createdAt,
      petition: v.petition, petitionId: v.petitionId,
    })),
    votingHistoryTotal,
    ...(votesLimit !== null
      ? {
          votingHistoryPage: Math.floor(votesOffset / votesLimit) + 1,
          votingHistoryPages: Math.max(1, Math.ceil(votingHistoryTotal / votesLimit)),
        }
      : {}),
    petitions: petitions.map((p) => petitionOut(p, me?.id)),
    petitionsTotal,
  });
});
