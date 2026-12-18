import { isVotingOpen, voteStatus, votingClosesAt } from "./voting";
/* Serializers shaping DB rows into the contract's API payloads. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

export function petitionOut(p: Row, myUserId?: number | null) {
  const votes: Row[] = p.votes ?? [];
  const yes = votes.filter((v) => v.choice === "YES").length;
  const no = votes.filter((v) => v.choice === "NO").length;
  const mine = myUserId ? votes.find((v) => v.userId === myUserId) : undefined;
  return {
    id: p.id, title: p.title, description: p.description, status: p.status,
    featured: Boolean(p.featured),
    category: p.category ? { id: p.category.id, name: p.category.name, slug: p.category.slug } : null,
    categoryId: p.categoryId,
    author: p.author ? { id: p.author.id, name: p.author.name, avatar: p.author.avatar ?? null, username: p.author.username ?? null, profileUrl: p.author.profileUrl ?? null } : null,
    authorId: p.authorId,
    yes, no, total: yes + no, myVote: mine ? mine.choice : null,
    myVoteAt: mine ? mine.createdAt ?? null : null,
    deadline: p.deadline, createdAt: p.createdAt, updatedAt: p.updatedAt,
    approvedAt: p.approvedAt ?? null,
    votingWindowMinutes: p.votingWindowMinutes ?? 60,
    votingCloseOverride: p.votingClosesAt ?? null,
    // Per-member countdown: closes one window after THIS member's
    // first vote; null (open to vote) until they vote.
    votingClosesAt: votingClosesAt(p, mine?.createdAt)?.toISOString() ?? null,
    votingOpen: isVotingOpen(p, mine?.createdAt),
    voteStatus: voteStatus(p, mine ? mine.choice : null, mine?.createdAt),
    commentCount: p._count?.comments ?? (p.comments ? p.comments.length : undefined),
  };
}

export const petitionInclude = {
  category: true,
  author: { select: { id: true, name: true, avatar: true, username: true, profileUrl: true } },
  votes: { select: { userId: true, choice: true, createdAt: true } },
  _count: { select: { comments: true } },
} as const;

export function commentOut(c: Row) {
  return {
    id: c.id, body: c.body, status: c.status, pinned: Boolean(c.pinned),
    author: c.author ? { id: c.author.id, name: c.author.name, avatar: c.author.avatar ?? null, username: c.author.username ?? null, profileUrl: c.author.profileUrl ?? null } : null,
    authorId: c.authorId, petitionId: c.petitionId, blogPostId: c.blogPostId,
    projectId: c.projectId, parentId: c.parentId, createdAt: c.createdAt,
  };
}
export const commentInclude = { author: { select: { id: true, name: true, avatar: true, username: true, profileUrl: true } } } as const;

export function blogOut(p: Row, withBody = false) {
  return {
    id: p.id, slug: p.slug, title: p.title, excerpt: p.excerpt, category: p.category,
    image: p.image, status: p.status, featured: Boolean(p.featured), views: p.views,
    author: p.author ? { id: p.author.id, name: p.author.name, avatar: p.author.avatar ?? null, username: p.author.username ?? null, profileUrl: p.author.profileUrl ?? null } : null, authorId: p.authorId,
    publishedAt: p.publishedAt, createdAt: p.createdAt, updatedAt: p.updatedAt,
    comments: p._count?.comments ?? (Array.isArray(p.comments) ? p.comments.length : 0),
    ...(withBody ? { body: p.body } : {}),
  };
}

export function meetingOut(
  m: Row, myUserId?: number | null, opts?: { admin?: boolean; host?: boolean },
) {
  const rsvps: Row[] = m.rsvps ?? [];
  const mine = myUserId ? rsvps.find((r) => r.userId === myUserId) : undefined;
  // Effective join link: API-created Zoom meeting wins over the manual one.
  const canJoin = Boolean(myUserId) || Boolean(opts?.admin);
  const joinUrl = canJoin ? (m.zoomJoinUrl || m.manualZoomJoinUrl || null) : null;
  return {
    id: m.id, title: m.title, startsAt: m.startsAt, endsAt: m.endsAt, location: m.location,
    agenda: m.agenda, minutes: m.minutes, status: m.status,
    rsvpCount: rsvps.filter((r) => r.status === "GOING").length,
    myRsvp: mine ? mine.status : null, createdAt: m.createdAt,
    zoomMeetingId: m.zoomMeetingId ?? null,
    zoomJoinUrl: canJoin ? (m.zoomJoinUrl ?? null) : null,
    manualZoomJoinUrl: canJoin ? (m.manualZoomJoinUrl ?? null) : null,
    joinUrl,
    // Host start link: admin payloads only, never the public meetings API.
    ...(opts?.admin && opts?.host ? { zoomStartUrl: m.zoomStartUrl ?? null } : {}),
  };
}

export function projectOut(p: Row) {
  return {
    id: p.id, name: p.name, description: p.description, status: p.status, progress: p.progress,
    owner: p.owner ? { id: p.owner.id, name: p.owner.name, avatar: p.owner.avatar ?? null, username: p.owner.username ?? null, profileUrl: p.owner.profileUrl ?? null } : null,
    ownerId: p.ownerId, ownerLabel: p.ownerLabel, sprintId: p.sprintId,
    tasks: (p.tasks ?? []).map((t: Row) => ({
      id: t.id, title: t.title, description: t.description, status: t.status, points: t.points,
      assignee: t.assignee ? { id: t.assignee.id, name: t.assignee.name, avatar: t.assignee.avatar ?? null, username: t.assignee.username ?? null, profileUrl: t.assignee.profileUrl ?? null } : null,
      assigneeId: t.assigneeId, sortOrder: t.sortOrder,
    })),
    milestones: (p.milestones ?? []).map((m: Row) => ({
      id: m.id, title: m.title, description: m.description, dueAt: m.dueAt,
      completedAt: m.completedAt, sortOrder: m.sortOrder,
    })),
    createdAt: p.createdAt, updatedAt: p.updatedAt,
  };
}
export const projectInclude = {
  owner: { select: { id: true, name: true, avatar: true, username: true, profileUrl: true } },
  tasks: { orderBy: { sortOrder: "asc" }, include: { assignee: { select: { id: true, name: true, avatar: true, username: true, profileUrl: true } } } },
  milestones: { orderBy: { sortOrder: "asc" } },
} as const;
