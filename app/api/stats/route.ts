import { prisma } from "@/lib/prisma";
import { handle, json } from "@/lib/api";

export const GET = handle(async () => {
  const [members, petitions, votes, posts, meetings, projects] = await Promise.all([
    prisma.user.count({ where: { status: { not: "DEACTIVATED" } } }),
    prisma.petition.count({ where: { status: { in: ["ACTIVE", "APPROVED", "CLOSED"] } } }),
    prisma.vote.count(),
    prisma.blogPost.count({ where: { status: "PUBLISHED", OR: [{ publishedAt: null }, { publishedAt: { lte: new Date() } }] } }),
    prisma.meeting.count(),
    prisma.project.count(),
  ]);
  return json({ members, petitions, votes, posts, meetings, projects });
});
