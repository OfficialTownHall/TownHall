/**
 * TownHall seed. Content (petition / blog / category / member / project /
 * meeting titles) mined from templates/ in this rebuild only.
 * Idempotent-ish: wipes app tables and recreates the sample dataset.
 * Support tickets are the exception (see the ticket block below):
 * the 10 demo tickets are upserted by reference and tickets people
 * created themselves are never wiped by re-seeding.
 * Run: npm run db:seed
 * Seeded account passwords come from SEED_ADMIN_PASSWORD /
 * SEED_MEMBER_PASSWORD (set by install.sh / install.ps1, or export them
 * yourself). There are no built-in default passwords.
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "crypto";

const prisma = new PrismaClient();
const slug = (s: string) =>
  s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
/* Date-only seed values are noon UTC, not midnight: midnight UTC is
   the previous evening in US timezones, which plotted/displayed
   seeded records a day early (Admin Overview graph, 2026-12-18). */
const d = (iso: string) =>
  new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso + "T12:00:00Z" : iso);

async function main() {
  // Validate seed passwords BEFORE wiping anything.
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const memberPassword = process.env.SEED_MEMBER_PASSWORD;
  if (!adminPassword || !memberPassword) {
    throw new Error(
      "Set SEED_ADMIN_PASSWORD and SEED_MEMBER_PASSWORD before seeding " +
      "(install.sh prompts for them). No default seed passwords exist."
    );
  }
  if (adminPassword.length < 8 || memberPassword.length < 8) {
    throw new Error("Seed passwords must be at least 8 characters.");
  }
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || "admin@townhall.local").toLowerCase();
  // Clean (child tables first).
  await prisma.newsletterSubscriber.deleteMany();
  await prisma.mailchimpConfig.deleteMany();
  // Support tickets are NOT wiped here: re-seeding upserts the 10
  // demo tickets by reference and preserves user-created tickets
  // (their requester/assignee links null out with the wiped users,
  // but name/email/subject/messages survive). See ticket block.
  await prisma.forumReport.deleteMany();
  await prisma.forumHelpfulVote.deleteMany();
  await prisma.forumThreadRating.deleteMany();
  await prisma.forumReply.deleteMany();
  await prisma.forumThread.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.broadcast.deleteMany();
  await prisma.deactivationRequest.deleteMany();
  await prisma.loginSession.deleteMany();
  await prisma.vote.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.rsvp.deleteMany();
  await prisma.roadmapItem.deleteMany();
  await prisma.backlogItem.deleteMany();
  await prisma.task.deleteMany();
  await prisma.milestone.deleteMany();
  await prisma.project.deleteMany();
  await prisma.sprint.deleteMany();
  await prisma.release.deleteMany();
  await prisma.meeting.deleteMany();
  await prisma.blogPost.deleteMany();
  await prisma.petition.deleteMany();
  await prisma.category.deleteMany();
  await prisma.userSettings.deleteMany();
  await prisma.user.deleteMany();
  await prisma.notificationTemplate.deleteMany();
  await prisma.policyPage.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.siteSetting.deleteMany();

  const adminHash = await bcrypt.hash(adminPassword, 10);
  const memberHash = await bcrypt.hash(memberPassword, 10);

  const userDefs = [
    { name: "Brian Modansky", username: "DavinciEffect", email: adminEmail, role: "ADMIN", status: "ACTIVE", title: "Cooperative Founder", location: "Austin, TX", bio: "Founder of the TownHall cooperative and TownHall.", experience: "Web hosting, cooperative governance, and community building.", hash: adminHash, joined: "2026-01-15" },
    { name: "Sarah Lindqvist", username: "sarah.lindqvist", email: "sarah.lindqvist@example.com", role: "BOARD", status: "ACTIVE", title: "Board Member", location: "Denver, CO", bio: "Board member focused on transparency and member reporting.", experience: "Operations and financial reporting.", hash: memberHash, joined: "2026-02-10" },
    { name: "Marcus Webb", username: "marcus.webb", email: "marcus.webb@example.com", role: "MODERATOR", status: "ACTIVE", title: "Moderator", location: "Chicago, IL", bio: "Keeps TownHall discussion constructive and on topic.", experience: "Community moderation and member education.", hash: memberHash, joined: "2026-03-05" },
    { name: "Priya Nair", username: "priya.nair", email: "priya.nair@example.com", role: "MEMBER", status: "ACTIVE", title: "Web Developer", location: "Seattle, WA", bio: "Builds member sites and loves one-click installs.", experience: "WordPress, PHP, and front-end development.", hash: memberHash, joined: "2026-04-20" },
    { name: "Diego Alvarez", username: "diego.alvarez", email: "diego.alvarez@example.com", role: "MEMBER", status: "ACTIVE", title: "Site Owner", location: "Phoenix, AZ", bio: "Runs a small business site on the cooperative.", experience: "E-commerce and site migrations.", hash: memberHash, joined: "2026-05-12" },
    { name: "Emily Chen", username: "emily.chen", email: "emily@townhall.local", role: "MEMBER", status: "ACTIVE", title: "Community Member", location: "Portland, OR", bio: "Active TownHall voter and forum advocate.", experience: "Community forums and member support.", hash: memberHash, joined: "2026-06-18" },
    { name: "Tom Becker", username: "tom.becker", email: "tom.becker@example.com", role: "MEMBER", status: "SUSPENDED", title: "Member", location: "Columbus, OH", bio: "Member account currently suspended.", experience: "Email hosting.", hash: memberHash, joined: "2026-08-02" },
    { name: "Aisha Rahman", username: "aisha.rahman", email: "aisha.rahman@example.com", role: "MEMBER", status: "ACTIVE", title: "Sustainability Advocate", location: "Minneapolis, MN", bio: "Pushing for a greener server hall.", experience: "Renewable energy and efficient infrastructure.", hash: memberHash, joined: "2026-09-22" },
    { name: "Nora Fitzgerald", username: "nora.fitzgerald", email: "nora.fitzgerald@example.com", role: "MEMBER", status: "ACTIVE", title: "Security-Minded Member", location: "Boston, MA", bio: "Cares about account security for every member.", experience: "Authentication and account safety.", hash: memberHash, joined: "2026-11-09" },
    { name: "Ken Watanabe", username: "ken.watanabe", email: "ken.watanabe@example.com", role: "MEMBER", status: "ACTIVE", title: "Hardware Enthusiast", location: "San Jose, CA", bio: "Follows server hardware and networking.", experience: "Networking, IPv6, and GPU servers.", hash: memberHash, joined: "2026-12-10" },
  ] as const;

  // Filled demo profiles: every seeded user has a distinct profile
  // picture in public/images/avatars/ (Brian keeps his existing
  // avatar-brian.jpg) plus completed profile fields, so members never
  // render as blank initials / empty profiles anywhere they appear.
  const profileExtras: Record<string, Record<string, unknown>> = {
    "Brian Modansky": { avatar: "/images/avatar-brian.jpg", phone: "+1 (512) 555-0101",
      website: "https://webhosting.coop", githubUrl: "https://github.com/WebHostingCoopTeam/",
      facebookUrl: "https://facebook.com/webhostingcoop", xUrl: "https://x.com/webhostingcoop",
      linkedinUrl: "https://www.linkedin.com/company/webhostingcoop",
      redditUrl: "https://www.reddit.com/r/webhostingcoop",
      profileUrl: "brian-modansky", coverPhoto: "/images/member-profile-cover.jpg",
      experienceParagraph: "I founded TownHall so members own the hosting they depend on, and TownHall so every member gets a vote in how it runs.",
      expertTags: JSON.stringify(["Cooperative Governance", "Web Hosting", "Community Building"]),
      galleryPhotos: ["/images/hero-added-new-servers.jpg", "/images/blog-meeting.jpg"],
      portfolioUrl: "https://webhosting.coop" },
  };
  const demoTags: Record<string, string[]> = {
    "Sarah Lindqvist": ["Board Governance", "Financial Reporting", "Transparency"],
    "Marcus Webb": ["Moderation", "Member Education", "Community"],
    "Priya Nair": ["WordPress", "PHP", "Front-End Development"],
    "Diego Alvarez": ["E-Commerce", "Site Migrations", "Small Business"],
    "Emily Chen": ["Community Forums", "Member Support", "Advocacy"],
    "Tom Becker": ["Email Hosting", "Domains"],
    "Aisha Rahman": ["Sustainability", "Green Energy", "Infrastructure"],
    "Nora Fitzgerald": ["Account Security", "Authentication", "Privacy"],
    "Ken Watanabe": ["Networking", "IPv6", "Server Hardware"],
  };
  const users: Record<string, { id: number }> = {};
  for (const [ui, u] of userDefs.entries()) {
    users[u.name] = await prisma.user.create({
      data: {
        name: u.name, email: u.email, username: u.username,
        country: "United States of America", language: "English",
        avatar: `/images/avatars/${u.username.toLowerCase()}.png`,
        phone: `+1 (555) 010-01${String(ui).padStart(2, "0")}`,
        website: `https://${u.username.toLowerCase()}.example.com`,
        githubUrl: `https://github.com/${u.username.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`,
        facebookUrl: `https://facebook.com/${u.username.toLowerCase()}`,
        xUrl: `https://x.com/${u.username.toLowerCase().replace(/[^a-z0-9_]/g, "_")}`,
        linkedinUrl: `https://www.linkedin.com/in/${u.username.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`,
        redditUrl: `https://www.reddit.com/user/${u.username.toLowerCase().replace(/[^a-z0-9_-]/g, "_")}`,
        profileUrl: u.username.toLowerCase().replace(/[^a-z0-9-]/g, "-"),
        coverPhoto: "/images/member-profile-cover.jpg",
        experienceParagraph: `${u.bio} ${u.experience}`,
        expertTags: JSON.stringify(demoTags[u.name] ?? ["Web Hosting"]),
        galleryPhotos: ["/images/blog-servers-racks.jpg", "/images/hero-inside-server-hall.jpg"],
        portfolioUrl: `https://${u.username.toLowerCase()}.example.com/portfolio`,
        ...(profileExtras[u.name] ?? {}),
        passwordHash: u.hash,
        role: u.role as never, status: u.status as never,
        title: u.title, location: u.location, bio: u.bio, experience: u.experience,
        emailVerifiedAt: new Date(),
        twoFactorEnabled: false, // enrolled via Security page; flag alone is not 2FA
        createdAt: d(u.joined),
        settings: { create: { twoFactorEnabled: false, showWebsite: true, showLocation: true } },
      } as never, // username/country/language/githubUrl: migration 11
    });
  }
  const U = (name: string) => users[name].id;
  const activeUsers = userDefs.filter((u) => u.status === "ACTIVE").map((u) => U(u.name));

  const categoryDefs = [
    ["Featured", "Hand-picked petitions promoted on the TownHall homepage"],
    ["Web Hosting", "Servers, plans, performance, and infrastructure"],
    ["Cyber Security", "Account safety, abuse prevention, and hardening"],
    ["Development", "New features and improvements to TownHall itself"],
    ["AI", "AI assistants and automation for the cooperative"],
    ["Networking", "Bandwidth, peering, DNS, and connectivity"],
    ["Coop", "Governance, membership, and cooperative policy"],
    ["Innovation", "Experiments and longer-term ideas"],
  ] as const;
  const categories: Record<string, { id: number }> = {};
  for (const [i, [name, description]] of categoryDefs.entries()) {
    categories[name] = await prisma.category.create({
      data: { name, slug: slug(name), description, sortOrder: i, enabled: true },
    });
  }

  const petitionDefs = [
    { title: "I petition to add automatic daily backups for every member site", description: "Daily automatic backups would protect every member site from accidents and outages, with one-click restore when something goes wrong.", category: "Web Hosting", author: "Brian Modansky", status: "ACTIVE", featured: true, createdAt: "2026-12-02", votes: 0 },
    { title: "I petition to publish a public uptime report every month", description: "Members deserve to see the numbers. A monthly public uptime report would keep hosting performance transparent and accountable.", category: "Coop", author: "Sarah Lindqvist", status: "ACTIVE", featured: true, createdAt: "2026-12-04", votes: 0 },
    { title: "I petition to run free monthly web skills workshops for members", description: "Monthly workshops on building, securing, and growing a website would help every member get more from their hosting.", category: "Coop", author: "Marcus Webb", status: "ACTIVE", featured: false, createdAt: "2026-11-10", votes: 0 },
    { title: "I petition to add one-click WordPress installs for all members", description: "One-click WordPress would let members launch a site in minutes, with updates and backups handled by the cooperative.", category: "Development", author: "Priya Nair", status: "ACTIVE", featured: true, createdAt: "2026-11-28", votes: 0 },
    { title: "I petition to offer free site migration help for new members", description: "Free expert migration would move new members' sites to the cooperative without downtime or any technical headaches.", category: "Web Hosting", author: "Diego Alvarez", status: "ACTIVE", featured: false, createdAt: "2026-12-09", votes: 0 },
    { title: "I petition to create a member-run support forum", description: "A forum run by members, for members, would share hosting know-how faster than any ticket queue and strengthen the community.", category: "Coop", author: "Emily Chen", status: "ACTIVE", featured: false, createdAt: "2026-11-21", votes: 0 },
    { title: "I petition to offer free email hosting with every plan", description: "Email should come with hosting, not as a separate bill. Free email accounts for every member site would complete the package.", category: "Web Hosting", author: "Tom Becker", status: "ACTIVE", featured: false, createdAt: "2026-11-15", votes: 0 },
    { title: "I petition to fund a green-energy upgrade for the server hall", description: "Solar panels and efficient cooling would cut the server hall's carbon footprint and its power bill at the same time.", category: "Innovation", author: "Aisha Rahman", status: "ACTIVE", featured: true, createdAt: "2026-10-27", votes: 0 },
    { title: "I petition to hold quarterly open town hall meetings online", description: "Quarterly online meetings would let every member, wherever they live, ask questions and vote on the coop's direction.", category: "Coop", author: "Sarah Lindqvist", status: "ACTIVE", featured: false, createdAt: "2026-09-30", votes: 0 },
    { title: "I petition to require two-factor authentication for member accounts", description: "Optional authenticator-app codes on top of passwords would protect member accounts from credential stuffing and phishing.", category: "Cyber Security", author: "Nora Fitzgerald", status: "ACTIVE", featured: false, createdAt: "2026-12-10", votes: 0 },
    { title: "I petition to add an AI help assistant to the member dashboard", description: "An AI assistant in the dashboard could answer common hosting questions instantly and route harder problems to a human.", category: "AI", author: "Ken Watanabe", status: "ACTIVE", featured: false, createdAt: "2026-12-06", votes: 0 },
    { title: "I petition to enable IPv6 for all member sites", description: "Enabling IPv6 for every member site would future-proof the cooperative's network and improve reachability worldwide.", category: "Networking", author: "Ken Watanabe", status: "ACTIVE", featured: false, createdAt: "2026-12-08", votes: 0 },
    { title: "I petition to add website statistics to the member homepage", description: "Visitor traffic, page views, bandwidth and storage statistics on the homepage would help members understand and grow their sites.", category: "Web Hosting", author: "Brian Modansky", status: "ACTIVE", featured: false, createdAt: "2026-12-11", votes: 0 },
    { title: "I petition to include a free SSL certificate with every site", description: "Every member site should be secure by default, with a free SSL certificate issued and renewed automatically.", category: "Cyber Security", author: "Nora Fitzgerald", status: "ACTIVE", featured: false, createdAt: "2026-12-12", votes: 0 },
    { title: "I petition to publish plain-language summaries of board decisions", description: "A short plain-language summary after every board meeting would keep every member informed without reading full minutes.", category: "Coop", author: "Emily Chen", status: "ACTIVE", featured: false, createdAt: "2026-12-13", votes: 0 },
  ] as const;

  const petitions: { id: number }[] = [];
  let voteTotal = 0;
  for (const [i, p] of petitionDefs.entries()) {
    const petition = await prisma.petition.create({
      data: {
        title: p.title, description: p.description, status: p.status as never,
        categoryId: categories[p.category].id, authorId: U(p.author),
        featured: p.featured, createdAt: d(p.createdAt),
        // All petitions start Active at 0 votes / INCOMPLETE. There
        // is no global voting close: each member's hour countdown
        // starts when they cast their first vote.
        approvedAt: new Date(),
        deadline: d("2027-01-15T23:59:00"),
      },
    });
    petitions.push(petition);
    // No seeded votes: every petition starts at 0 (votes: 0 above).
    for (let v = 0; v < p.votes; v++) {
      const userId = activeUsers[(i + v) % activeUsers.length];
      const choice = (v + i) % 5 === 4 ? "NO" : "YES";
      await prisma.vote.create({
        data: { petitionId: petition.id, userId, choice: choice as never, createdAt: d(p.createdAt) },
      });
      voteTotal++;
    }
  }

  // Featured hero posts (Brian, 2026-12-13): real posts matching the
  // home-page thumbnail titles, most recent first, each with an image
  // relevant to its title (thumbnail and featured image are the same).
  // Temporary placeholder slides were replaced by these posts.
  const blogDefs = [
    { title: "TownHall Added New Servers", image: "/images/hero-added-new-servers.jpg", author: "Brian Modansky", category: "Web Hosting", status: "PUBLISHED", featured: true, views: 4820, publishedAt: "2026-12-12", excerpt: "New servers are online in the cooperative server hall, adding capacity and redundancy for every member site.", body: "We have added a new row of servers to the TownHall hall, and your sites will feel the difference. The new machines bring faster processors, more memory, and solid-state storage, so pages load quicker and traffic spikes are handled with room to spare.\n\nExtra capacity means new members can join without slowing anyone down, while redundant power and mirrored drives keep every site online if one machine fails. Workloads are balanced across the hall automatically, so a busy site no longer competes with its neighbours for the same hardware.\n\nIt is the cooperative investing in its infrastructure — owned by members, built for members, and ready for what comes next. Members approved this purchase in TownHall, and we will report back on performance once the new row has carried a full month of traffic." },
    { title: "Inside the Server Hall: Faster, Cooler, Quieter", image: "/images/hero-inside-server-hall.jpg", author: "Aisha Rahman", category: "Web Hosting", status: "PUBLISHED", featured: true, views: 640, publishedAt: "2026-12-11", excerpt: "Efficient cooling and new hardware are making the server hall faster while using less power.", body: "Step inside the hall where our members' sites live and see the hardware your membership pays for. New cooling keeps the racks running quietly and efficiently, while faster processors and solid-state storage cut page load times across the cooperative.\n\nEvery rack was chosen by the board, voted on by members, and installed by our own team. Hot-aisle containment and variable-speed fans mean the hall now uses measurably less power per hosted site than it did a year ago, even as traffic has grown.\n\nTake a look behind the doors at the blinking lights, the tidy cabling, and the upgrades that keep your website fast, cool, and reliable around the clock." },
    { title: "How Server Redundancy Keeps Your Site Online", image: "/images/hero-server-redundancy.jpg", author: "Brian Modansky", category: "Web Hosting", status: "PUBLISHED", featured: true, views: 0, publishedAt: "2026-12-10", excerpt: "When one server fails, another takes over in seconds — here is how redundancy protects every member site.", body: "When one server fails, another takes over in seconds, and your visitors never notice a thing. Redundancy is built into every layer of TownHall hosting, from mirrored drives and backup power to failover servers that step in the moment something goes wrong.\n\nWe walk through the systems that protect your site through hardware failures, power cuts, and busy traffic spikes: RAID storage, dual power feeds, automatic health checks, and load balancing that routes around a sick machine before it becomes an outage.\n\nA cooperative that owns its own infrastructure can keep your website online when a single server cannot — and because members vote on the hardware budget, you decide how much redundancy is enough." },
    { title: "Reading the Numbers: What Our Uptime Data Tells Us", image: "/images/hero-uptime-data.jpg", author: "Sarah Lindqvist", category: "Coop", status: "PUBLISHED", featured: true, views: 0, publishedAt: "2026-12-09", excerpt: "We publish our uptime numbers for every member to see — here is what the latest data says about reliability.", body: "We publish our uptime numbers for every member to see, because a cooperative should be honest about how it is doing. Here is what the latest data says about reliability across the cooperative — the months we sailed through without a hitch, the brief outages that taught us something, and the patterns hiding behind the percentages.\n\nThe charts break availability down by server hall and by cause, so you can see whether downtime came from hardware, network providers, or our own maintenance windows. Planned maintenance is reported separately from unplanned outages, never hidden inside the headline figure.\n\nWe also show where we are still improving, from faster incident response to better monitoring, so you can judge for yourself whether the numbers live up to the promise of hosting you can trust." },
    { title: "Why We Chose NVIDIA for Our Next Servers", image: "/images/blog-nvidia.jpg", author: "Ken Watanabe", category: "Innovation", status: "PUBLISHED", featured: true, views: 0, publishedAt: "2026-12-08", excerpt: "Our next servers needed serious horsepower for AI workloads — here is why the board voted for NVIDIA.", body: "Our next round of servers needed serious horsepower for AI workloads and modern sites, so the choice of hardware mattered. Here is why the board voted for NVIDIA, from the graphics processors that speed up machine learning to the energy efficiency that keeps running costs down for members.\n\nGPU acceleration makes image processing, search indexing, and AI-assisted tools dramatically faster, while mature drivers and a long support window reduce the maintenance burden on our small team. The alternative chips were cheaper up front but cost more per unit of work over their lifetime.\n\nWe explain what the upgrade means in practice — faster builds, smoother AI tools, and room to grow — and what members get from the investment, now and as new features arrive on the cooperative's platform." },
    { title: "How AI Is Changing the Way We Write Code", image: "/images/blog-php.jpg", author: "Priya Nair", category: "AI", status: "PUBLISHED", featured: true, views: 0, publishedAt: "2026-12-07", excerpt: "AI assistants now write boilerplate and review code alongside us — but they have not replaced judgement.", body: "AI assistants now write boilerplate, suggest fixes, and review code alongside us — but they have not replaced the judgement that makes software good. We look at how code completion and AI pair programmers are changing daily work for developers building on the coop, from faster prototypes to trickier debugging.\n\nThe skills that matter most are shifting: reading code critically, writing clear specifications, and testing thoroughly matter more when the machine writes the first draft. Generated code still needs a human who understands the system it lands in.\n\nThis post explores how to work with AI, not against it — and how the cooperative can help members learn these new tools together through workshops and shared practice." },
    { title: "What Members Decided at the Last Board Meeting", image: "/images/blog-meeting.jpg", author: "Emily Chen", category: "Coop", status: "PUBLISHED", featured: true, views: 0, publishedAt: "2026-12-06", excerpt: "Budgets, server purchases, and new member benefits — a plain-language rundown of the board's decisions.", body: "Budgets, server purchases, and new member benefits — a plain-language rundown of every decision the board made at the last meeting, and what happens next. Find out which proposals passed, which ones were sent back for more discussion, and how each vote affects your membership, your hosting, and the cooperative's plans for the year ahead.\n\nMembers approved the new server row, the GPU upgrade, and publishing a monthly uptime report. The workshops program was funded for another quarter, and the green-energy proposal returns next month with updated quotes.\n\nNo jargon, no minutes to wade through: just the decisions that matter, why the board made them, and when members can expect to see the results." },
    { title: "Voting System Comes Online", image: "/images/ballot-box.jpg", author: "Sarah Lindqvist", category: "Coop", status: "PUBLISHED", featured: false, views: 3915, publishedAt: "2026-11-24", excerpt: "TownHall voting is live: members can now submit petitions and vote on the cooperative's direction.", body: "The TownHall voting system is now online, and it puts the cooperative's direction in members' hands. Any member can submit a petition — from daily backups to new hardware — explain why it matters, and put it to a vote of the whole membership.\n\nVoting is simple: open a petition, read the proposal and the discussion, and cast your vote Yes or No. You have one hour after voting to change your mind, then your vote locks so results stay trustworthy. Every member's vote counts the same, whether you host one small site or run a busy store.\n\nPetitions that pass go to the board for implementation, and progress is reported back in TownHall. This is what makes TownHall different: you are not a customer of the hosting company, you are a part-owner of it — and now you have the ballot box to prove it." },
    { title: "The Future of Programming", image: "/images/blog-future-programming.jpg", author: "Marcus Webb", category: "Development", status: "PUBLISHED", featured: false, views: 3260, publishedAt: "2026-11-17", excerpt: "How AI-assisted development is changing the way small teams build and maintain software.", body: "Programming is changing faster than at any point in the last decade. AI assistants draft boilerplate, suggest fixes, and explain unfamiliar code, while low-code tools let non-programmers build things that once needed a developer. The barrier to building for the web has never been lower.\n\nWhat has not changed is the value of judgement. Someone still has to decide what to build, read the generated code critically, test it properly, and care about the people who will use it. The programmers who thrive will be the ones who combine the new tools with those older fundamentals — clear thinking, careful testing, and honest communication.\n\nFor the cooperative, this is good news. Small teams and individual members can now build and maintain sites that once needed an agency, and our workshops program is helping members learn the new workflow together. The future of programming is not fewer programmers — it is more people able to create." },
    { title: "What Is Next.js? Why We're Building the Coop Townhall with Next.js", image: "/images/hero-nextjs.jpg", author: "Brian Modansky", category: "Development", status: "PUBLISHED", featured: false, views: 5105, publishedAt: "2026-11-09", excerpt: "Next.js gives TownHall server rendering, API routes, and a modern React front end in one framework.", body: "What is Next.js, and why are we building the Coop Townhall with it? Next.js is a framework built on React that handles both sides of a web application: the pages members see in their browser, and the server code behind them that talks to the database.\n\nThat matters for TownHall. Petitions, votes, meetings, forums and the admin dashboard all need real data that is the same for every member, saved in a MySQL database and served through API routes. Next.js gives us server rendering for fast first pages, API routes in the same project, and a component model the whole team can share — one codebase instead of a separate front end and back end to keep in sync.\n\nWe considered the trade-offs: a plain static site is simpler but cannot share votes between members, and a hand-rolled server means maintaining more plumbing ourselves. Next.js was the pragmatic middle — modern, well supported, and straightforward to host on the cooperative's own servers. It is the foundation TownHall will grow on." },
    { title: "nVidea Comes Out With New Chip", image: "/images/blog-nvidia-new-chip.jpg", author: "Ken Watanabe", category: "Innovation", status: "PUBLISHED", featured: false, views: 2740, publishedAt: "2026-10-30", excerpt: "A look at the newest GPU silicon and what it could mean for cooperative hosting.", body: "A new generation of GPU chips has been announced, promising more performance per watt than the cards in our current server row. For a hosting cooperative, that efficiency number matters as much as raw speed: it lowers the power bill and the cooling load at the same time.\n\nFaster, more efficient GPUs would speed up the workloads members increasingly ask for — image processing, search indexing, and AI-assisted tools — without raising hosting prices. The question is always timing: new silicon is expensive at launch, and our current NVIDIA cards still have years of support left.\n\nWe will be testing the new chip against our real workloads and reporting the numbers to members before any purchase is proposed. If the efficiency gains hold up, expect a petition in TownHall so members can vote on whether the upgrade is worth it." },
    { title: "Monthly Meeting Coming Soon", image: "/images/about-meetings-laptop.jpg", author: "Emily Chen", category: "Coop", status: "PUBLISHED", featured: false, views: 310, publishedAt: "2026-12-08", excerpt: "The next board and member meetings are on the calendar — bring your questions and petitions.", body: "Our next monthly member meeting is coming soon, and every member is invited. It is your chance to hear what the board has been working on, ask questions in plain language, and raise the issues that matter to your site and your membership.\n\nOn the agenda: the new server row and how it is performing, the monthly uptime report, the workshops program, and the petitions members have submitted in TownHall this month. Anything that needs a member vote will be explained before the vote opens, never after.\n\nJoin from the Meetings page when the room opens — no special software needed. If you cannot make it live, the minutes are published in TownHall afterwards, and you can add your questions to the forum thread so they are answered on the record." },
    { title: "Daily Backups for Every Member Site Are Here", image: "/images/blog-daily-backups.jpg", author: "Priya Nair", category: "Web Hosting", status: "PUBLISHED", featured: false, views: 1840, publishedAt: "2026-12-05", excerpt: "Every member site is now backed up automatically every day, with one-click restore from the dashboard.", body: "Daily backups are now switched on for every member site, at no extra cost. Files and databases are copied automatically each night and kept on separate storage, so a bad update, an accidental deletion, or a hacked plugin no longer has to mean starting again.\n\nRestoring is one click from the dashboard: pick the date you want, preview what will change, and roll back. Backups you cannot restore are just decoration, so we test restores regularly and report the results to members in TownHall.\n\nThis was one of the most-voted petitions in TownHall history, and members approved the storage budget at the last board meeting. It is a good example of the cooperative model working exactly as intended: members asked, members voted, and the hosting got better for everyone." },
    { title: "Protect Your Account With Two-Factor Authentication", image: "/images/blog-two-factor-authentication.jpg", author: "Nora Fitzgerald", category: "Cyber Security", status: "PUBLISHED", featured: false, views: 1325, publishedAt: "2026-12-03", excerpt: "Authenticator-app codes add a second lock to your TownHall and hosting account. Here is how to turn them on.", body: "A password alone is one leaked database away from trouble. Two-factor authentication adds a second lock: after your password, TownHall asks for a short code from an authenticator app on your phone, so a stolen password by itself cannot get anyone into your account.\n\nTurning it on takes two minutes in Account Settings. Scan the QR code with your authenticator app, enter the six-digit code to confirm, and save your recovery codes somewhere safe. Board and admin accounts already require it; now every member can use it too.\n\nWe recommend it for everyone, and especially for anyone who reuses passwords or manages a busy site. Your vote in TownHall and your website both deserve the extra lock." },
    { title: "Free Site Migrations: Move to the Coop Without Downtime", image: "/images/blog-site-migrations.jpg", author: "Diego Alvarez", category: "Web Hosting", status: "PUBLISHED", featured: false, views: 2210, publishedAt: "2026-12-01", excerpt: "Our team will move your site, email, and domain settings to TownHall for free \u2014 with no downtime.", body: "Moving a website sounds simple until email stops arriving or a database import fails at midnight. So we do it for you: free site migrations are now available to every new member, handled by the cooperative team from start to finish.\n\nWe copy your files and databases, test the site on our servers, and only switch DNS once everything checks out \u2014 which means no downtime for your visitors and no lost email. If anything looks wrong, we roll back and try again, on our time, not yours.\n\nMembers voted for this because the hardest part of joining a cooperative should not be leaving your old host. Tell us where your site lives today, and we will bring it home." },
    { title: "Member Workshops: Build a Faster Website This Winter", image: "/images/blog-member-workshops.jpg", author: "Marcus Webb", category: "Coop", status: "PUBLISHED", featured: false, views: 960, publishedAt: "2026-11-28", excerpt: "Free monthly workshops on speed, security, and design \u2014 bring your site and leave with a plan.", body: "Our free monthly member workshops continue this winter, and the next sessions are all about speed: image sizes, caching, and the small changes that make a site feel instant. Bring your own website and work on it live, with help from the team and from other members.\n\nWorkshops are held online in the TownHall meeting room, recorded for members who cannot attend live, and followed by a forum thread where questions keep getting answered. Past sessions covered WordPress security, writing for the web, and reading your own analytics.\n\nNo experience is needed and no question is too basic. A cooperative that teaches its members is worth more than one that just rents them server space \u2014 come and learn something you can use the same evening." },
    { title: "Green Energy for the Server Hall: Our Next Big Vote", image: "/images/blog-green-energy-server-hall.jpg", author: "Aisha Rahman", category: "Innovation", status: "PUBLISHED", featured: false, views: 1715, publishedAt: "2026-11-20", excerpt: "Solar panels and efficient cooling could cut the server hall's footprint and its power bill. Members decide next.", body: "The server hall is the cooperative's biggest energy cost, and its biggest chance to do better. The green-energy proposal now in TownHall would add rooftop solar, replace the oldest cooling units, and shift flexible workloads to hours when renewable power is plentiful.\n\nThe numbers are published in full: what it costs, what it saves, and how long the payback takes. Efficient cooling alone cuts both the carbon footprint and the monthly bill, which means the upgrade partly pays for itself while making member hosting cleaner.\n\nThis is exactly the kind of decision members should make together. Read the proposal, ask questions in the forum, and cast your vote in TownHall \u2014 the server hall belongs to you." },
    { title: "IPv6 for Every Member Site: What Changes and Why", image: "/images/blog-ipv6-member-sites.jpg", author: "Ken Watanabe", category: "Networking", status: "PUBLISHED", featured: false, views: 1180, publishedAt: "2026-11-14", excerpt: "IPv6 is being enabled for all member sites. Here is what it means for reachability, speed, and the future.", body: "The internet ran out of spare IPv4 addresses years ago, and more networks every month are IPv6-first. Enabling IPv6 for every member site means your website stays reachable from everywhere \u2014 including mobile networks and countries where IPv4 is already scarce.\n\nFor most members, nothing changes: your site keeps its existing address, gains an IPv6 address alongside it, and visitors connect over whichever works best. We handle DNS, certificates, and monitoring, and we test every site before and after the switch.\n\nIt is unglamorous infrastructure work, but it future-proofs the cooperative's network for the next decade. Members asked for it in TownHall, and now it is rolling out hall by hall." },
    { title: "One-Click WordPress Installs, Managed by the Cooperative", image: "/images/blog-one-click-wordpress.jpg", author: "Priya Nair", category: "Development", status: "PUBLISHED", featured: false, views: 2640, publishedAt: "2026-11-06", excerpt: "Launch WordPress in minutes with updates, backups, and security handled by the coop team.", body: "One-click WordPress installs are live for every member. Pick a domain, choose a name for your site, and the cooperative sets up WordPress with sensible security defaults, automatic updates, and daily backups already switched on.\n\nManaged means the boring parts are handled: core and plugin updates are tested before they are applied, backups run every night, and our team watches for the vulnerabilities that catch self-managed sites out. You still own your site, your content, and your data \u2014 you just stop being its full-time caretaker.\n\nWhether it is a first blog or a busy store, members can now go from idea to published site in an afternoon. Start one from the dashboard and tell us what you build." },
    { title: "How TownHall Petitions Turn Ideas Into Board Decisions", image: "/images/blog-townhall-petitions.jpg", author: "Emily Chen", category: "Coop", status: "PUBLISHED", featured: false, views: 1490, publishedAt: "2026-10-26", excerpt: "From a member's idea to a funded project: the path a petition takes through TownHall, step by step.", body: "Every improvement in this blog started the same way: a member wrote a petition in TownHall. Daily backups, free migrations, workshops, two-factor authentication \u2014 each one began as a short proposal that other members could read, discuss, and vote on.\n\nThe path is simple. Submit your idea, explain why it matters, and the membership votes Yes or No. You have one hour to change your vote, then it locks so results stay trustworthy. Petitions that pass go to the board, which publishes a plan and reports progress back in TownHall until the work is done.\n\nNo member is too new and no idea is too small. If something about your hosting could be better, TownHall is where you say so \u2014 and where your vote actually changes it." },
    { title: "Email Hosting With Every Plan: What Members Asked For", image: "/images/blog-email-hosting.jpg", author: "Marcus Webb", category: "Web Hosting", status: "PUBLISHED", featured: false, views: 2055, publishedAt: "2026-10-20", excerpt: "Email at your own domain now comes with every hosting plan, with spam filtering and webmail included.", body: "Email should come with hosting, not as a separate bill from a separate company. That was the argument members made in TownHall, and they were right: email accounts at your own domain are now included with every TownHall plan.\n\nEach account gets spam and virus filtering, webmail, and standard IMAP and SMTP access for your phone and desktop apps. We handle SPF, DKIM, and DMARC records so your messages land in inboxes instead of spam folders, and support can help you move existing mail across.\n\nYour website, your email, and your vote, all under one cooperative roof. Set up your first mailbox from the dashboard today." },
    { title: "Meet the Members: Why We Own Our Hosting Together", image: "/images/blog-meet-the-members.jpg", author: "Sarah Lindqvist", category: "Coop", status: "PUBLISHED", featured: false, views: 1730, publishedAt: "2026-10-13", excerpt: "A shop owner, a developer, a board member, and a first-time blogger on what cooperative hosting means to them.", body: "TownHall is not a company with customers; it is a cooperative with members. This month we asked four of them what that difference feels like in practice \u2014 from a small-business owner whose store moved here with free migration help, to a developer who votes on the hardware her sites run on.\n\nThe answers share a theme: being heard. When members wanted daily backups, they petitioned and got them. When the board proposes new servers, members see the numbers and vote. Support answers come from people who answer to the membership, not to shareholders.\n\nIf you host with us, you own a piece of this. Come to a monthly meeting, join a workshop, or start a petition \u2014 the cooperative is better every time a member shows up." },
    { title: "Website Statistics on Your Homepage: Know Your Numbers", image: "/images/blog-analytics.jpg", author: "Brian Modansky", category: "Web Hosting", status: "PUBLISHED", featured: false, views: 875, publishedAt: "2026-12-14", excerpt: "Visitor traffic, page views, bandwidth and storage — the numbers that help you grow your site, now on the member homepage.", body: "You cannot improve what you cannot see. Website statistics on the member homepage put visitor traffic, page views, bandwidth usage and storage consumption in front of you every time you sign in, with no extra tools to install.\n\nThe numbers tell a story: which pages members and customers actually read, where visitors come from, and whether a slow week is your site or the whole internet. Paired with the monthly uptime report, they give every member the same honest picture the board sees.\n\nMembers asked for statistics in the forums and voted for them in TownHall. Check your homepage today, and tell us in the forum which numbers you would like to see next." },
  ] as const;
  const posts: { id: number }[] = [];
  for (const b of blogDefs) {
    posts.push(await prisma.blogPost.create({
      data: {
        slug: slug(b.title), title: b.title, excerpt: b.excerpt,
        body: b.body,
        category: b.category, image: b.image, status: b.status as never, featured: b.featured,
        views: b.views, authorId: U(b.author), publishedAt: d(b.publishedAt),
        createdAt: d(b.publishedAt),
      },
    }));
  }

  const meetingDefs = [
    { title: "Board of Directors Meeting", startsAt: "2026-12-16T19:00:00", location: "Online — TownHall video room", agenda: "Approve November meeting minutes\nVote: daily backups petition results\nQ1 server budget review", status: "SCHEDULED", minutes: null },
    { title: "Member Town Hall — Open Forum", startsAt: "2026-12-18T18:30:00", location: "Online — TownHall video room", agenda: "Member Q&A with the board\nWorkshops program kickoff\nNew member introductions", status: "SCHEDULED", minutes: null },
    { title: "Board of Directors Meeting", startsAt: "2027-01-13T19:00:00", location: "Online — TownHall video room", agenda: "Annual membership report\nGreen-energy upgrade timeline\nElection committee appointments", status: "SCHEDULED", minutes: null },
    { title: "Board of Directors Meeting", startsAt: "2026-11-18T19:00:00", location: "Online — TownHall video room", agenda: "Top 10 voting polls\nServer capacity update", status: "COMPLETED", minutes: "Minutes published. 4 of 5 motions passed, including publishing the monthly uptime report." },
    { title: "Board of Directors Meeting", startsAt: "2026-10-21T19:00:00", location: "Online — TownHall video room", agenda: "Green-energy upgrade proposal\nWorkshop budget", status: "COMPLETED", minutes: "Minutes published. 3 of 4 motions passed." },
    { title: "Board of Directors Meeting", startsAt: "2026-09-16T19:00:00", location: "Online — TownHall video room", agenda: "Quarterly open town hall planning\nMembership report", status: "COMPLETED", minutes: "Minutes published. 5 of 5 motions passed." },
  ] as const;
  const meetings: { id: number }[] = [];
  for (const m of meetingDefs) {
    meetings.push(await prisma.meeting.create({
      data: {
        title: m.title, startsAt: d(m.startsAt), location: m.location,
        agenda: m.agenda, minutes: m.minutes ?? undefined, status: m.status as never,
      },
    }));
  }
  for (const [i, userId] of activeUsers.slice(0, 6).entries()) {
    await prisma.rsvp.create({
      data: { meetingId: meetings[0].id, userId, status: (i === 5 ? "MAYBE" : "GOING") as never },
    });
  }

  const sprints = [];
  for (const s of [
    { name: "Release 1.1", goal: "Terms summary and statistics groundwork", status: "COMPLETED", startsAt: "2026-11-17", endsAt: "2026-11-28" },
    { name: "Release 1.2", goal: "Ship board-approved petition projects", status: "COMPLETED", startsAt: "2026-12-01", endsAt: "2026-12-14" },
    { name: "Release 1.3", goal: "Homepage statistics and DNS redundancy", status: "PLANNED", startsAt: "2026-12-15", endsAt: "2026-12-28" },
    { name: "Release 1.4", goal: "Daily backups and one-click restore for every member site", status: "COMPLETED", startsAt: "2026-11-30", endsAt: "2026-12-05" },
    { name: "Release 1.5", goal: "Two-factor authentication and account security hardening", status: "COMPLETED", startsAt: "2026-12-06", endsAt: "2026-12-12" },
    { name: "Release 1.6", goal: "Forum expansion: member threads in every category", status: "ACTIVE", startsAt: "2026-12-13", endsAt: "2026-12-27" },
    { name: "Release 1.7", goal: "Free site migrations and onboarding improvements", status: "PLANNED", startsAt: "2026-12-28", endsAt: "2027-01-10" },
    { name: "Release 1.8", goal: "Green-energy upgrade: solar and efficient cooling", status: "PLANNED", startsAt: "2027-01-11", endsAt: "2027-01-24" },
    { name: "Release 1.9", goal: "IPv6 rollout for all member sites", status: "PLANNED", startsAt: "2027-01-25", endsAt: "2027-02-07" },
    { name: "Release 2.0", goal: "One-click WordPress with managed updates", status: "PLANNED", startsAt: "2027-02-08", endsAt: "2027-02-21" },
    { name: "Release 2.1", goal: "Email hosting with every plan and deliverability checks", status: "PLANNED", startsAt: "2027-02-22", endsAt: "2027-03-07" },
    { name: "Release 2.2", goal: "Member workshops platform and recordings archive", status: "PLANNED", startsAt: "2027-03-08", endsAt: "2027-03-21" },
    { name: "Release 2.3", goal: "Homepage statistics dashboard and uptime reporting", status: "PLANNED", startsAt: "2027-03-22", endsAt: "2027-04-04" },
  ]) {
    sprints.push(await prisma.sprint.create({
      data: { ...s, status: s.status as never, startsAt: d(s.startsAt), endsAt: d(s.endsAt) },
    }));
  }

  const projectDefs = [
    { name: "Add website statistics to the homepage", description: "Make it easy to access website traffic reports from the homepage.", status: "IN_PROGRESS", progress: 65, owner: "Brian Modansky", ownerLabel: "Brian / Web Team", sprint: 1 },
    { name: "Upgrade RAM on all servers", description: "Reinvest funds to make server architecture faster and more redundant.", status: "ON_TRACK", progress: 40, owner: "Ken Watanabe", ownerLabel: "Infrastructure Team", sprint: 1 },
    { name: "Update to the TOS", description: "Terms of service approved to be made into an understandable video.", status: "IN_PROGRESS", progress: 55, owner: "Sarah Lindqvist", ownerLabel: "Board / Policy", sprint: 0 },
    { name: "Infrastructure and Financial Reporting", description: "Create detailed reports with diagrams explaining the network as well as its capital.", status: "PLANNING", progress: 15, owner: "Sarah Lindqvist", ownerLabel: "Finance Team", sprint: 2 },
    { name: "TownHall voting history export", description: "Let members export their voting history from their profile.", status: "PLANNING", progress: 10, owner: "Priya Nair", ownerLabel: "Web Team", sprint: 2 },
    { name: "Board meeting notes archive", description: "A searchable archive of board meeting notes and minutes.", status: "COMPLETED", progress: 100, owner: "Emily Chen", ownerLabel: "Secretary / Board", sprint: 0 },
    { name: "Daily backups with one-click restore", description: "Automatic nightly backups for every member site, restorable from the dashboard in one click.", status: "COMPLETED", progress: 100, owner: "Priya Nair", ownerLabel: "Web Team", sprint: 3 },
    { name: "Two-factor authentication for member accounts", description: "Optional authenticator-app codes on top of passwords, with recovery codes and admin enforcement options.", status: "COMPLETED", progress: 100, owner: "Nora Fitzgerald", ownerLabel: "Security Team", sprint: 4 },
    { name: "Forum threads for every category", description: "Seed and grow relevant member discussions in all six forum categories, with admin moderation tools.", status: "IN_PROGRESS", progress: 70, owner: "Emily Chen", ownerLabel: "Community Team", sprint: 5 },
    { name: "Free site migration service", description: "Move new members' sites, email, and DNS to the cooperative with no downtime.", status: "ON_TRACK", progress: 45, owner: "Diego Alvarez", ownerLabel: "Support Team", sprint: 6 },
    { name: "Green-energy server hall upgrade", description: "Rooftop solar, efficient cooling, and workload scheduling to cut the hall's footprint and power bill.", status: "PLANNING", progress: 20, owner: "Aisha Rahman", ownerLabel: "Infrastructure Team", sprint: 7 },
    { name: "IPv6 for all member sites", description: "Enable IPv6 alongside IPv4 for every member site, including DNS, certificates, and monitoring.", status: "PLANNING", progress: 15, owner: "Ken Watanabe", ownerLabel: "Network Team", sprint: 8 },
    { name: "One-click WordPress installs", description: "Launch managed WordPress in minutes with automatic updates, backups, and security defaults.", status: "IN_PROGRESS", progress: 35, owner: "Priya Nair", ownerLabel: "Web Team", sprint: 9 },
    { name: "Email hosting with every plan", description: "Mailboxes at members' own domains with spam filtering, webmail, and SPF/DKIM/DMARC handled.", status: "ON_TRACK", progress: 50, owner: "Marcus Webb", ownerLabel: "Support Team", sprint: 10 },
    { name: "Member workshops platform", description: "Monthly online workshops with recordings, forum follow-up, and a searchable archive.", status: "PLANNING", progress: 10, owner: "Marcus Webb", ownerLabel: "Community Team", sprint: 11 },
    { name: "Homepage statistics dashboard", description: "Visitor traffic, page views, bandwidth, and storage statistics on the member homepage.", status: "IN_PROGRESS", progress: 60, owner: "Brian Modansky", ownerLabel: "Brian / Web Team", sprint: 12 },
  ] as const;
  /* Explicit creation dates spread over Oct-Dec 2026: without them
     every project was stamped at seed/install time, so the Admin
     Overview Open Projects graph was one spike (then empty once the
     install was older than the selected timeframe). */
  const projectCreatedAt = [
    "2026-11-18", "2026-11-20", "2026-11-24", "2026-12-01",
    "2026-12-03", "2026-11-10", "2026-11-26", "2026-12-05",
    "2026-12-08", "2026-12-10", "2026-10-27", "2026-12-11",
    "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15",
  ];
  const projects: { id: number }[] = [];
  const taskTitles = ["Write a technical brief for the developers", "Build the first version", "Review with the board", "Ship and announce to members"];
  const milestoneTitles = ["Design approved", "Released to members"];
  for (const [i, p] of projectDefs.entries()) {
    const project = await prisma.project.create({
      data: {
        name: p.name, description: p.description, status: p.status as never,
        progress: p.progress, ownerId: U(p.owner), ownerLabel: p.ownerLabel,
        sprintId: sprints[p.sprint].id,
        createdAt: d(projectCreatedAt[i]),
      },
    });
    projects.push(project);
    for (const [j, title] of taskTitles.entries()) {
      await prisma.task.create({
        data: {
          projectId: project.id, title: `${title} — ${p.name}`,
          status: (p.progress === 100 || j === 0 ? "DONE" : j === 1 ? "IN_PROGRESS" : "TODO") as never,
          points: [8, 5, 3, 2][j], assigneeId: activeUsers[(i + j) % activeUsers.length],
          sprintId: sprints[p.sprint].id, sortOrder: j,
        },
      });
    }
    for (const [j, title] of milestoneTitles.entries()) {
      await prisma.milestone.create({
        data: {
          projectId: project.id, title, sortOrder: j,
          dueAt: d(j === 0 ? "2026-12-20" : "2027-01-31"),
          completedAt: p.progress === 100 || j === 0 && p.progress > 50 ? d("2026-12-01") : undefined,
        },
      });
    }
  }

  const backlogTitles = [
    "Make terms of service into an understandable video",
    "Write a technical brief for the developers",
    "Add extra RAM to all servers",
    "Add website statistics to the homepage",
    "Add global DNS redundancy — 100% uptime",
    "Build TownHall in Next.js and React",
    "Draft plain-language terms summary",
    "Member directory with expertise search",
    "Fund a community support fund",
    "IPv6 rollout plan for member sites",
  ];
  for (const [i, title] of backlogTitles.entries()) {
    await prisma.backlogItem.create({
      data: {
        title, status: (i < 3 ? "IN_SPRINT" : i === 9 ? "DONE" : "QUEUED") as never,
        points: [5, 8, 3, 5, 8, 13, 3, 5, 5, 8][i], priority: 10 - i,
        projectId: projects[i % projects.length].id,
        sprintId: i < 3 || i === 9 ? sprints[5].id : undefined, // active sprint (Release 1.6)
      },
    });
  }


  // One backlog item per new project, filed under that project's sprint,
  // so the backlog page groups work by sprint across the whole roadmap
  // and every project page's sprint has visible backlog work.
  for (const b of [
    { title: "Nightly backup job with restore testing", status: "DONE", points: 8, priority: 10, project: 6, sprint: 3 },
    { title: "Authenticator-app enrolment and recovery codes", status: "DONE", points: 5, priority: 9, project: 7, sprint: 4 },
    { title: "Seed relevant forum threads in every category", status: "IN_SPRINT", points: 5, priority: 10, project: 8, sprint: 5 },
    { title: "Migration checklist and DNS cutover runbook", status: "QUEUED", points: 8, priority: 8, project: 9, sprint: 6 },
    { title: "Solar and cooling quotes for board approval", status: "QUEUED", points: 5, priority: 7, project: 10, sprint: 7 },
    { title: "IPv6 addressing plan and DNS records", status: "QUEUED", points: 8, priority: 7, project: 11, sprint: 8 },
    { title: "Managed WordPress update pipeline", status: "QUEUED", points: 8, priority: 6, project: 12, sprint: 9 },
    { title: "Mailbox provisioning with SPF, DKIM and DMARC", status: "QUEUED", points: 5, priority: 6, project: 13, sprint: 10 },
    { title: "Workshop recordings archive and forum follow-up", status: "QUEUED", points: 3, priority: 5, project: 14, sprint: 11 },
    { title: "Homepage statistics widgets for members", status: "QUEUED", points: 8, priority: 9, project: 15, sprint: 12 },
  ] as const) {
    await prisma.backlogItem.create({
      data: {
        title: b.title, status: b.status as never, points: b.points,
        priority: b.priority, projectId: projects[b.project].id,
        sprintId: sprints[b.sprint].id,
      },
    });
  }

  for (const r of [
    { name: "Release 1.1", notes: "Terms summary and statistics groundwork.", status: "RELEASED", releasedAt: "2026-11-28" },
    { name: "Release 1.2", notes: "Board-approved petition projects.", status: "RELEASED", releasedAt: "2026-12-14" },
    { name: "Release 1.3", notes: "Homepage statistics and DNS redundancy.", status: "PLANNED", releasedAt: "2026-12-28" },
  ]) {
    await prisma.release.create({
      data: { name: r.name, notes: r.notes, status: r.status as never, releasedAt: d(r.releasedAt) },
    });
  }

  const roadmapDefs = [
    { title: "Add website statistics to the homepage", description: "Make it easy to access website traffic reports from the homepage", status: "IN_PROGRESS", timeframe: "Dec 2026", votes: 0, project: 0 },
    { title: "Upgrade RAM on all servers", description: "Reinvest funds to make server architecture faster and more redundant", status: "PLANNED", timeframe: "Dec 2026", votes: 0, project: 1 },
    { title: "Update to the TOS", description: "Turn the approved terms of service into an understandable video", status: "IN_PROGRESS", timeframe: "Dec 2026", votes: 0, project: 2 },
    { title: "Infrastructure and Financial Reporting", description: "Detailed reports with diagrams explaining the network and its capital", status: "PLANNED", timeframe: "Q1 2027", votes: 0, project: 3 },
    { title: "Fund a community support fund", description: "A member-funded pool for members facing hardship", status: "BACKLOG", timeframe: "Q1 2027", votes: 0, petition: 5 },
    { title: "Add two-factor authentication for member accounts", description: "Optional authenticator-app codes on top of passwords", status: "BACKLOG", timeframe: "Q1 2027", votes: 0, petition: 9 },
    { title: "Member directory with expertise search", description: "Find members by hosting, security, and development skills", status: "BACKLOG", timeframe: "Q2 2027", votes: 0, petition: 5 },
  ] as const;
  for (const [i, r] of roadmapDefs.entries()) {
    await prisma.roadmapItem.create({
      data: {
        title: r.title, description: r.description, status: r.status as never,
        timeframe: r.timeframe, votes: r.votes, rank: i + 1,
        projectId: "project" in r ? projects[r.project as number].id : undefined,
        petitionId: "petition" in r ? petitions[r.petition as number].id : undefined,
      },
    });
  }

  const commentDefs: [string, string, "petition" | "blog" | "project", number, string][] = [
    ["Emily Chen", "Daily backups saved my site once already — this should be standard for everyone.", "petition", 0, "APPROVED"],
    ["Priya Nair", "One-click restore is the key part. Backups you cannot restore are just decoration.", "petition", 0, "APPROVED"],
    ["Ken Watanabe", "Publishing the numbers every month keeps us honest. Fully support this.", "petition", 1, "APPROVED"],
    ["Marcus Webb", "Workshops are the fastest way to help new members feel at home here.", "petition", 2, "APPROVED"],
    ["Diego Alvarez", "One-click WordPress would have saved me a weekend when I joined.", "petition", 3, "APPROVED"],
    ["Aisha Rahman", "A member forum would share know-how faster than any ticket queue.", "petition", 5, "APPROVED"],
    ["Nora Fitzgerald", "Email with every plan completes the package, but spam filtering has to be solid.", "petition", 6, "APPROVED"],
    ["Brian Modansky", "The board has approved moving ahead with the green-energy upgrade planning.", "petition", 7, "APPROVED"],
    ["Sarah Lindqvist", "Quarterly online meetings mean every member can take part, wherever they live.", "petition", 8, "APPROVED"],
    ["Emily Chen", "An AI assistant for common questions, with humans for the hard ones — good balance.", "petition", 10, "APPROVED"],
    ["Priya Nair", "IPv6 is overdue. Glad to see this petition up for a vote.", "petition", 11, "APPROVED"],
    ["Marcus Webb", "Please keep discussion constructive and on topic, everyone.", "petition", 6, "FLAGGED"],
    ["Diego Alvarez", "Waiting on moderation review for this one.", "petition", 1, "PENDING"],
    ["Emily Chen", "Great news about the new servers — capacity was getting tight.", "blog", 0, "APPROVED"],
    ["Nora Fitzgerald", "Voting online makes the cooperative feel real. Thanks to everyone who built it.", "blog", 1, "APPROVED"],
    ["Ken Watanabe", "Next.js was the right call for TownHall.", "blog", 3, "APPROVED"],
    ["Sarah Lindqvist", "Statistics on the homepage will help members see the value at a glance.", "project", 0, "APPROVED"],
    ["Aisha Rahman", "RAM upgrades plus efficient cooling is a win for speed and power use.", "project", 1, "APPROVED"],
  ];
  const commentCreatedAt = [
    "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06",
    "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10",
    "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-16",
    "2026-12-17", "2026-12-12", "2026-12-13", "2026-12-14",
    "2026-12-14", "2026-12-15",
  ];
  for (const [ci, [author, body, kind, index, status]] of commentDefs.entries()) {
    await prisma.comment.create({
      data: {
        authorId: U(author), body, status: status as never,
        createdAt: d(commentCreatedAt[ci]),
        pinned: author === "Brian Modansky",
        petitionId: kind === "petition" ? petitions[index].id : undefined,
        blogPostId: kind === "blog" ? posts[index].id : undefined,
        projectId: kind === "project" ? projects[index].id : undefined,
      },
    });
  }

  for (const t of [
    ["new_petitions", "New Petitions", "Email + in-app", "Petition submitted"],
    ["petition_comments", "Petition Comments", "Email + in-app", "Comment posted on followed petition"],
    ["comment_replies", "Replies to My Comments", "Email + in-app", "Reply posted"],
    ["new_votes", "New Votes", "In-app", "Vote cast"],
    ["voting_deadlines", "Voting Deadlines", "Email", "24 hours before deadline"],
    ["board_decisions", "Board Decisions", "Email + in-app", "Decision recorded"],
    ["meeting_announcements", "Meeting Announcements", "Email + in-app", "Meeting scheduled"],
    ["roadmap_changes", "Roadmap Changes", "Email + in-app", "Roadmap priority changed"],
    ["project_updates", "Project Updates", "Email + in-app", "Project status changed"],
    ["member_mentions", "Member Mentions", "Email + in-app", "Member mentioned you"],
  ] as const) {
    await prisma.notificationTemplate.create({
      data: { key: t[0], name: t[1], channel: t[2], trigger: t[3], enabled: true, subject: t[1], body: `TownHall notification: ${t[1].toLowerCase()}.` },
    });
  }

  const policyBody = (title: string, intro: string) =>
    `${intro}\n\nTownHall is a member-owned cooperative. This ${title.toLowerCase()} explains how TownHall and the cooperative's hosting services work for members.\n\nMembers can raise questions about this policy in TownHall, and the board reviews policy pages regularly. Changes approved by the board are published here with an updated date.`;
  for (const p of [
    ["privacy", "Privacy Policy", "We collect only the information needed to run your account, TownHall voting, and cooperative hosting."],
    ["terms-of-service", "Terms of Service", "By using TownHall hosting and TownHall, members agree to these terms."],
    ["cookie-policy", "Cookie Policy", "TownHall uses a session cookie to keep you signed in and remembers your preferences."],
    ["community-guidelines", "Community Guidelines", "TownHall discussion should stay constructive, respectful, and on topic."],
  ] as const) {
    await prisma.policyPage.create({
      data: { slug: p[0], title: p[1], body: policyBody(p[1], p[2]), published: true },
    });
  }

  const permissions = [
    "vote", "submit_petitions", "comment", "approve_petitions", "moderate_comments",
    "manage_members", "publish_blog_posts", "manage_meetings", "manage_projects",
    "view_reports", "manage_tickets", "manage_newsletter", "manage_settings", "manage_roles",
  ];
  const roleAllowed: Record<string, string[]> = {
    ADMIN: permissions,
    // Least privilege by default (2026-12-26 audit): BOARD does not
    // get manage_members / manage_newsletter / manage_settings /
    // manage_roles on a fresh install; an ADMIN can grant them in
    // Admin > Roles. Existing installs keep their stored matrix.
    BOARD: ["vote", "submit_petitions", "comment", "approve_petitions",
      "moderate_comments", "publish_blog_posts", "manage_meetings",
      "manage_projects", "view_reports", "manage_tickets"],
    MODERATOR: ["vote", "submit_petitions", "comment", "approve_petitions", "moderate_comments", "view_reports", "manage_tickets"],
    MEMBER: ["vote", "submit_petitions", "comment"],
  };
  for (const role of Object.keys(roleAllowed)) {
    for (const permission of permissions) {
      await prisma.rolePermission.create({
        data: { role: role as never, permission, allowed: roleAllowed[role].includes(permission) },
      });
    }
  }

  const settings: Record<string, string> = {
    site_name: "TownHall", blog_posts_per_page: "5",
    // Demo From address so ticket/notification email works out of
    // the box in a seeded demo (change in Admin > Notifications or
    // Ticket System Settings). Real installs set their own domain.
    notification_from_email: adminEmail, notification_from_name: "TownHall", tagline: "Your Voice, Your Vote — Shape TownHall Together.",
    // No GitHub URL by default: the public top-bar GitHub link is
    // hidden until an admin saves one in Admin > Settings.
    github_url: "",
    maintenance_mode: "false", votes_required_to_pass: "50", petition_voting_window_days: "30", voting_window_minutes: "60",
    petition_review_required: "false", comment_moderation: "true",
    weekly_email_digest: "true", new_petition_alerts: "true", moderation_alerts: "true",
    two_factor_required_for_admins: "false", session_timeout_minutes: "480",
    login_alerts: "true", trusted_devices: "false", account_recovery: "true",
    // Support ticket system (Admin > SUPPORT): admin notification
    // email defaults to the seeded admin; editable in Ticket
    // System Settings. Keep in step with lib/tickets.ts defaults.
    ticket_system_settings: JSON.stringify({
          "enabled": true,
          "clientFormIntegration": true,
          adminNotificationEmail: adminEmail,
          "fromEmail": "",
          "fromName": "",
          "emailLogoMode": "default",
          "emailLogoUrl": "",
          "signature": "<p>Thank you,<br>{site_name} Support</p>",
          "notifyAdminOnCreate": true,
          "notifyRequesterOnCreate": true,
          "notifyRequesterOnReply": true,
          "autoReplyEnabled": true,
          "allowPublicSubmissions": true,
          "referencePrefix": "TH-",
          "departments": [
                "General Support",
                "Account Help",
                "Technical Support",
                "Billing",
                "Moderation"
          ],
          "defaultDepartment": "General Support",
          "defaultPriority": "NORMAL",
          "defaultStatus": "OPEN",
          "slaFirstResponseHours": 24,
          "slaResolutionHours": 72,
          "autoReplySubject": "We received your request [{ticket_reference}]",
          "autoReplyBody": "Hello {requester_name},\n\nThank you for contacting us. Your support ticket {ticket_reference} has been created and our team will reply as soon as possible. Please keep your reference number for your records.\n\nSubject: {subject}\nDepartment: {department}\nPriority: {priority}",
          "adminNotificationSubject": "New support ticket [{ticket_reference}] {subject}",
          "requesterConfirmationSubject": "Your support ticket [{ticket_reference}] {subject}",
          "replyNotificationSubject": "Reply to your support ticket [{ticket_reference}] {subject}",
          "emailTemplates": {
                "adminNewTicket": {
                      "enabled": true,
                      "subject": "New support ticket [{ticket_reference}] {subject}",
                      "body": "<p>A new support ticket was submitted through <strong>{form_name}</strong> on {site_name}.</p><p>{form_data}</p><p><a href=\"{ticket_url}\">Open this ticket in List Tickets</a></p><p>Replying to this email replies to {requester_name} &lt;{requester_email}&gt;.</p>"
                },
                "requesterConfirmation": {
                      "enabled": true,
                      "subject": "We received your request [{ticket_reference}]",
                      "body": "<p>Hello {requester_name},</p><p>Thank you for contacting {site_name}. Your support ticket <strong>{ticket_reference}</strong> has been created and our team will reply as soon as possible. Please keep your reference number for your records.</p><p>{form_data}</p>"
                },
                "requesterReply": {
                      "enabled": true,
                      "subject": "Reply to your support ticket [{ticket_reference}] {subject}",
                      "body": "<p>Hello {requester_name},</p><p>There is a reply to your support ticket <strong>{ticket_reference}</strong> ({subject}). Its status is now <strong>{status}</strong>.</p><blockquote>{message}</blockquote><p>To reply, use the reply form on the support page with your reference number and email address, or reply to this email.</p>"
                },
                "statusChange": {
                      "enabled": true,
                      "subject": "Your support ticket [{ticket_reference}] is now {status}",
                      "body": "<p>Hello {requester_name},</p><p>The status of your support ticket <strong>{ticket_reference}</strong> ({subject}) changed from <strong>{previous_status}</strong> to <strong>{status}</strong>.</p><p>{form_data}</p>"
                },
                "adminRequesterReply": {
                      "enabled": true,
                      "subject": "Member reply on ticket [{ticket_reference}] {subject}",
                      "body": "<p>{requester_name} &lt;{requester_email}&gt; replied to support ticket <strong>{ticket_reference}</strong> ({subject}), now <strong>{status}</strong>.</p><blockquote>{message}</blockquote><p><a href=\"{ticket_url}\">Open this ticket in List Tickets</a></p>"
                },
                "adminAssignment": {
                      "enabled": true,
                      "subject": "Ticket assigned to you [{ticket_reference}] {subject}",
                      "body": "<p>Hello {assignee},</p><p>{assigned_by} assigned support ticket <strong>{ticket_reference}</strong> ({subject}) to you on {site_name}.</p><p><strong>Member:</strong> {requester_name} &lt;{requester_email}&gt;<br><strong>Department:</strong> {department} &middot; <strong>Category:</strong> {category}<br><strong>Priority:</strong> {priority} &middot; <strong>Status:</strong> {status}</p><p><a href=\"{ticket_url}\">Open this ticket in List Tickets</a></p>"
                }
          }
    }),
    // Newsletter (Admin > NEWSLETTER): reply email defaults.
    // Keep in step with lib/newsletter.ts defaults. Mailchimp is
    // seeded disabled with no API key (MailchimpConfig below).
    newsletter_settings: JSON.stringify({
      enabled: true,
      replyEnabled: true,
      replySubject: "You're subscribed to the {site_name} newsletter",
      replyBody: "<p>Hello,</p><p>Thank you for subscribing to the <strong>{site_name}</strong> newsletter. We have added <strong>{email}</strong> to our email list, and you will now receive our latest news, announcements and updates by email.</p><p>You can unsubscribe at any time using the link below — no account or password is needed:</p><p><a href=\"{unsubscribe_url}\">Unsubscribe from the {site_name} newsletter</a></p><p>If you did not sign up for this newsletter, you can ignore this email or use the unsubscribe link above and we will remove your address.</p>",
    }),
    // Default logos = promotional townhall.software logos, both themes
    // (admin panel logo is permanently this logo). A Styles upload
    // replaces these URLs with /uploads/logo/<file> for the public site.
    style_settings: JSON.stringify({
      preset: "townhall-blue", primary: "#2e7cc0", accent: "#f59e0b",
      logoUrl: "/images/app-logo.svg",
      footerLogoUrl: "/images/app-logo-footer.svg",
      font: "poppins",
    }),
  };
  for (const [key, value] of Object.entries(settings)) {
    await prisma.siteSetting.create({ data: { key, value } });
  }

  await prisma.notification.createMany({
    data: [
      { userId: U("Brian Modansky"), type: "petition_submitted", title: "New petition submitted", body: petitionDefs[4].title, link: "/admin/petitions.html", createdAt: d("2026-12-09") },
      { userId: U("Brian Modansky"), type: "petition_submitted", title: "New petition submitted", body: petitionDefs[9].title, link: "/admin/petitions.html", createdAt: d("2026-12-10") },
      { userId: U("Emily Chen"), type: "comment", title: "New comment", body: "Aisha Rahman commented on your forum petition.", link: `/individual-petition-page.html?id=${petitions[5].id}`, createdAt: d("2026-12-16") },
      { userId: U("Emily Chen"), type: "meeting", title: "Meeting scheduled", body: "Member Town Hall — Open Forum, Dec 18.", link: "/board-meetings.html", createdAt: d("2026-12-17") },
    ],
  });
  await prisma.broadcast.create({
    data: { title: "TownHall voting is live", body: "Members can now submit petitions and vote in TownHall.", sentCount: activeUsers.length, createdById: U("Brian Modansky") },
  });
  const deactivationRequest = await prisma.deactivationRequest.create({
    data: { userId: U("Tom Becker"), reason: "Requested account closure while suspended.", status: "PENDING", createdAt: d("2026-12-15") },
  });
  await prisma.auditLog.createMany({
    data: [
      { userId: U("Brian Modansky"), action: "admin.petition.update", target: `petition:${petitions[7].id}`, details: JSON.stringify({ status: "APPROVED" }) },
      { userId: U("Marcus Webb"), action: "admin.comment.update", target: "comment", details: JSON.stringify({ status: "FLAGGED" }) },
      { userId: U("Brian Modansky"), action: "admin.broadcast.send", target: "broadcast:1", details: JSON.stringify({ title: "TownHall voting is live" }) },
    ],
  });

  // Support tickets (Admin > SUPPORT > List Tickets): exactly 10
  // demo tickets (Brian, 2026-12-19) filling the list at the
  // default 10 per page — open / in-progress / waiting-on-member
  // (answered, pending the member) / resolved / closed, every
  // priority and department, member + visitor submitters, assigned
  // + unassigned, and the real form sources (support page, Report
  // Abuse, account deactivation, admin panel, newsletter signup),
  // each with its original message plus public replies and/or
  // internal notes where the status implies them. The demo member
  // (Emily Chen) owns three of them — open, in progress (with an
  // employee reply + internal note) and resolved — so signing in
  // as her shows a populated client-side My Tickets list/detail.
  // Idempotent + non-destructive: demo tickets are upserted by
  // reference (TH-0001..TH-0010), so re-seeding refreshes them in
  // place instead of duplicating, and tickets people created
  // themselves are preserved — a reference already taken by a
  // non-demo ticket is left untouched (that demo ticket is skipped
  // with a warning). The two extra demo tickets from the earlier
  // 12-ticket seed (TH-0011/TH-0012, matched by reference AND
  // subject) are removed so a re-seeded database also shows 10.
  type TicketDef = {
    subject: string; description: string; status: string;
    priority: string; department: string; category: string;
    source: string; requester: string; email?: string;
    phone?: string; assignee: string | null; createdBy?: string;
    createdAt: string; pageUrl: string | null;
    formData?: Record<string, string>;
    // [kind, author, body, hours after creation]
    replies: [string, string, string, number][];
  };
  const ticketDefs: TicketDef[] = [
    { subject: "Report Abuse: Dedicated Hosting forum thread", description: "This thread contains repeated personal attacks against another member, including name-calling in the last three replies. Please review it before the discussion gets worse.", status: "OPEN", priority: "URGENT", department: "Moderation", category: "Abuse Report", source: "report-abuse", requester: "Nora Fitzgerald", assignee: "Marcus Webb", createdAt: "2026-12-18T15:20:00Z", pageUrl: "/forum-thread.html", formData: { "Forum thread": "Dedicated Hosting forum thread" }, replies: [["INTERNAL_NOTE", "Marcus Webb", "Reviewing the thread today; the two worst replies are hidden pending a decision on the posters.", 2]] },
    { subject: "Cannot sign in after changing my password", description: "I changed my password yesterday and now the login page says my details are incorrect, even with the new password. I can still open the password-reset email, but the reset link says it has expired. Can you check my account before tonight's vote closes?", status: "OPEN", priority: "HIGH", department: "Account Help", category: "Account Help", source: "support-page", requester: "Emily Chen", phone: "+1 (555) 010-0105", assignee: null, createdAt: "2026-12-17T14:05:00Z", pageUrl: "/support.html", formData: { "Preferred contact": "Phone" }, replies: [] },
    { subject: "Email forwarding stopped working", description: "Mail to my info@ address stopped forwarding to my inbox on Monday. Nothing changed at my end, and messages sent directly to my mailbox still arrive. Two members told me their emails bounced.", status: "IN_PROGRESS", priority: "NORMAL", department: "Technical Support", category: "Bug Report", source: "support-page", requester: "Aisha Rahman", assignee: "Marcus Webb", createdAt: "2026-12-16T10:40:00Z", pageUrl: "/support.html", replies: [["PUBLIC_REPLY", "Marcus Webb", "Thanks Aisha — we found the forwarder pointing at your old mailbox and are correcting it now. We will confirm here once a test message gets through.", 4], ["INTERNAL_NOTE", "Marcus Webb", "Forwarder target was stale after her mailbox move; DNS/MX records check out.", 5]] },
    { subject: "Website is slow in the evenings", description: "My site takes 8-10 seconds to load most evenings, especially around 8pm when members are voting. It is fine in the morning. Is something running on the server at night?", status: "IN_PROGRESS", priority: "NORMAL", department: "Technical Support", category: "Bug Report", source: "support-page", requester: "Emily Chen", phone: "+1 (555) 010-0105", assignee: "Brian Modansky", createdAt: "2026-12-15T21:15:00Z", pageUrl: "/support.html", replies: [["PUBLIC_REPLY", "Brian Modansky", "Thanks Emily — we are checking the evening load on your server, including the backup window, and will update you here.", 3], ["INTERNAL_NOTE", "Brian Modansky", "Evening backups overlap peak traffic; checking whether the backup window can move later.", 4], ["REQUESTER_MESSAGE", "Emily Chen", "Still slow at 8pm tonight — the homepage took about nine seconds. Mornings are still fine.", 24]] },
    { subject: "Account deactivation requested", description: "Requested account closure while suspended.", status: "WAITING_ON_REQUESTER", priority: "HIGH", department: "Account Help", category: "Account Deactivation", source: "account-deactivation", requester: "Tom Becker", assignee: "Sarah Lindqvist", createdAt: "2026-12-15T12:00:00Z", pageUrl: "/account-deactivation.html", replies: [["PUBLIC_REPLY", "Sarah Lindqvist", "Hello Tom — before we deactivate the account, please confirm you want it closed rather than paused, and that you have saved anything you need from it.", 5], ["INTERNAL_NOTE", "Sarah Lindqvist", "Matches the pending deactivation request in Admin > Security; verify identity before acting on a suspended account.", 6]] },
    { subject: "Question about my renewal invoice", description: "My renewal invoice is higher than last year. Can you explain what changed before I pay it? I do not want the site or email to lapse while we sort it out.", status: "WAITING_ON_REQUESTER", priority: "NORMAL", department: "Billing", category: "Billing Question", source: "support-page", requester: "Jordan Ellis", email: "jordan.ellis@example.com", phone: "+1 (555) 014-2201", assignee: "Sarah Lindqvist", createdAt: "2026-12-13T16:30:00Z", pageUrl: "/support.html", formData: { Invoice: "Renewal invoice (December)", "Preferred contact": "Email" }, replies: [["PUBLIC_REPLY", "Sarah Lindqvist", "Hello Jordan — the difference is the added email hosting. Could you confirm the invoice number so we can itemise it for you? Your site stays online while we do.", 6]] },
    { subject: "Newsletter signup", description: "maria.garcia@example.com subscribed to the newsletter using the form at the bottom of the website.", status: "RESOLVED", priority: "NORMAL", department: "General Support", category: "Newsletter Signup", source: "newsletter", requester: "Maria Garcia", email: "maria.garcia@example.com", assignee: "Sarah Lindqvist", createdAt: "2026-12-11T12:00:00Z", pageUrl: "/index.html", formData: { Form: "Newsletter signup (website footer)", Email: "maria.garcia@example.com" }, replies: [["INTERNAL_NOTE", "Sarah Lindqvist", "Welcome email sent and the address is on the email list (Admin > Newsletter); no further action needed.", 2]] },
    { subject: "How do I add a second domain?", description: "I would like to host a second domain on my account for a small project site. Where do I add it, does it cost extra, and will it get its own SSL certificate and backups?", status: "RESOLVED", priority: "LOW", department: "General Support", category: "General Question", source: "support-page", requester: "Emily Chen", assignee: "Brian Modansky", createdAt: "2026-12-10T11:10:00Z", pageUrl: "/support.html", replies: [["PUBLIC_REPLY", "Brian Modansky", "You can add it from your hosting control panel under Domains — there is no extra charge on your plan, and the SSL certificate and daily backups are set up automatically.", 6]] },
    { subject: "Two-factor codes arrive late", description: "Ken reported by phone that his two-factor codes arrive about five minutes late, so they have expired by the time he enters them. He can still sign in with a recovery code.", status: "OPEN", priority: "HIGH", department: "Account Help", category: "Account Help", source: "admin", requester: "Ken Watanabe", phone: "+1 (555) 010-0109", assignee: "Marcus Webb", createdBy: "Brian Modansky", createdAt: "2026-12-09T17:45:00Z", pageUrl: null, replies: [["INTERNAL_NOTE", "Brian Modansky", "Created from Ken's phone call. SMS gateway delays were reported by two other members this week; check provider status before asking him to re-enrol.", 1]] },
    { subject: "Where do I download my invoices?", description: "I need last year's invoices for my records and taxes. Where can I download them, and are they available as PDFs?", status: "CLOSED", priority: "LOW", department: "Billing", category: "General Question", source: "support-page", requester: "Sam Okafor", email: "sam.okafor@example.com", phone: "+1 (555) 014-2202", assignee: "Brian Modansky", createdAt: "2026-12-05T13:25:00Z", pageUrl: "/support.html", formData: { "Preferred contact": "Email" }, replies: [["PUBLIC_REPLY", "Brian Modansky", "Invoices are under Billing in your control panel — each one has a PDF download, including last year's.", 4], ["REQUESTER_MESSAGE", "Sam Okafor", "Found them, thank you — closing this out.", 9]] },
  ];
  // Subjects of the earlier 12-ticket demo seed, so re-seeding a
  // database from that seed recognises (and refreshes) its demo
  // tickets instead of mistaking them for user-created ones.
  const legacyDemoTicketSubjects = new Set([
    "Cannot sign in after changing my password",
    "Website is slow in the evenings",
    "Question about my renewal invoice",
    "How do I add a second domain?",
    "Report Abuse: Dedicated Hosting forum thread",
    "Email forwarding stopped working",
    "Can I pay annually instead of monthly?",
    "Profile photo will not upload",
    "Request: dark mode for the member area",
    "Two-factor codes arrive late",
    "Where do I download my invoices?",
    "Meeting link did not work on my phone",
  ]);
  const demoTicketIds: Record<string, number> = {};
  let ticketCount = 0;
  for (const [index, t] of ticketDefs.entries()) {
    const reference = `TH-${String(index + 1).padStart(4, "0")}`;
    const existing = await prisma.supportTicket.findUnique({
      where: { reference }, select: { id: true, subject: true },
    });
    if (existing && existing.subject !== t.subject &&
        !legacyDemoTicketSubjects.has(existing.subject)) {
      console.warn(
        `Seed: ${reference} already belongs to a user-created ticket ` +
        `("${existing.subject}"); preserving it and skipping that demo ticket.`);
      continue;
    }
    const requesterUser = userDefs.find((u) => u.name === t.requester);
    const requesterEmail = t.email ?? requesterUser!.email;
    const createdAt = d(t.createdAt);
    const at = (hours: number) =>
      new Date(createdAt.getTime() + hours * 60 * 60 * 1000);
    const messages = [
      { kind: "REQUESTER_MESSAGE" as never,
        authorId: requesterUser ? U(t.requester) : null,
        authorName: t.requester, authorEmail: requesterEmail,
        body: t.description, emailedToRequester: null, createdAt },
      ...t.replies.map(([kind, author, body, hours]) => ({
        kind: kind as never,
        authorId: users[author] ? U(author) : null,
        authorName: author,
        authorEmail: userDefs.find((u) => u.name === author)?.email ??
          (author === t.requester ? requesterEmail : null),
        body,
        emailedToRequester: kind === "PUBLIC_REPLY" ? true : null,
        createdAt: at(hours),
      })),
    ];
    const firstPublicReply = t.replies.find(([kind]) => kind === "PUBLIC_REPLY");
    const lastMessageAt = messages[messages.length - 1].createdAt;
    const data = {
      reference, subject: t.subject, description: t.description,
      status: t.status as never, priority: t.priority as never,
      department: t.department, category: t.category, source: t.source,
      requesterName: t.requester, requesterEmail,
      requesterPhone: t.phone ?? null,
      requesterUserId: requesterUser ? U(t.requester) : null,
      assigneeId: t.assignee ? U(t.assignee) : null,
      createdById: t.createdBy ? U(t.createdBy) : null,
      formData: (t.source === "account-deactivation"
        ? { "Deactivation request": `#${deactivationRequest.id}` }
        : t.formData ?? null) as never,
      pageUrl: t.pageUrl, ipAddress: null,
      // First response = first public reply (internal notes do not
      // count, matching the reply route); resolved/closed stamp the
      // last message so the timeline reads coherently.
      firstResponseAt: firstPublicReply ? at(firstPublicReply[3]) : null,
      resolvedAt: t.status === "RESOLVED" ? lastMessageAt : null,
      closedAt: t.status === "CLOSED" ? lastMessageAt : null,
      lastReplyAt: lastMessageAt,
      createdAt, updatedAt: lastMessageAt,
    };
    let ticket: { id: number };
    if (existing) {
      // Refresh the demo ticket in place: replace its demo messages
      // rather than appending a second copy on every re-seed.
      await prisma.ticketMessage.deleteMany({
        where: { ticketId: existing.id },
      });
      ticket = await prisma.supportTicket.update({
        where: { id: existing.id },
        data: { ...data, messages: { create: messages } },
      });
    } else {
      ticket = await prisma.supportTicket.create({
        data: { ...data, messages: { create: messages } },
      });
    }
    demoTicketIds[reference] = ticket.id;
    ticketCount++;
  }
  // Earlier seeds created 12 demo tickets; remove only the two
  // surplus demo rows (reference + subject must both match), never
  // anything a person created.
  await prisma.supportTicket.deleteMany({
    where: {
      OR: [
        { reference: "TH-0011", subject: "Where do I download my invoices?" },
        { reference: "TH-0012", subject: "Meeting link did not work on my phone" },
      ],
    },
  });

  // Newsletter subscribers (Admin > NEWSLETTER > View Email List):
  // 12 demo addresses (10 subscribed, 2 unsubscribed) so the list,
  // search, pagination, CSV export and print have data. Mailchimp
  // starts disabled with no API key — connect it in Newsletter
  // Settings. Unsubscribe tokens are random; only hashes are stored.
  await prisma.mailchimpConfig.create({
    data: { id: 1, enabled: false, doubleOptIn: false },
  });
  const newsletterDefs: [string, string, string][] = [
    ["emily@townhall.local", "SUBSCRIBED", "2026-12-18"],
    ["priya.nair@example.com", "SUBSCRIBED", "2026-12-17"],
    ["diego.alvarez@example.com", "SUBSCRIBED", "2026-12-16"],
    ["aisha.rahman@example.com", "SUBSCRIBED", "2026-12-15"],
    ["ken.watanabe@example.com", "SUBSCRIBED", "2026-12-14"],
    ["nora.fitzgerald@example.com", "SUBSCRIBED", "2026-12-13"],
    ["jordan.ellis@example.com", "SUBSCRIBED", "2026-12-12"],
    ["maria.garcia@example.com", "SUBSCRIBED", "2026-12-11"],
    ["sam.okafor@example.com", "SUBSCRIBED", "2026-12-10"],
    ["lena.fischer@example.com", "SUBSCRIBED", "2026-12-09"],
    ["old.subscriber@example.com", "UNSUBSCRIBED", "2026-12-08"],
    ["former.member@example.com", "UNSUBSCRIBED", "2026-12-07"],
  ];
  for (const [email, status, when] of newsletterDefs) {
    const member = userDefs.find((u) => u.email === email);
    await prisma.newsletterSubscriber.create({
      data: {
        email, status: status as never, source: "footer",
        pageUrl: "/index.html",
        userId: member ? U(member.name) : null,
        // Maria's footer signup is demo ticket TH-0007 above.
        ticketId: email === "maria.garcia@example.com"
          ? demoTicketIds["TH-0007"] ?? null : null,
        unsubscribeTokenHash: createHash("sha256")
          .update(randomBytes(32).toString("hex")).digest("hex"),
        subscribedAt: d(when), lastSignupAt: d(when),
        unsubscribedAt: status === "UNSUBSCRIBED" ? d("2026-12-18") : null,
        createdAt: d(when),
      },
    });
  }

  // Forum categories (forum.html, from Brian's forum.pdf): two sections,
  // mockup counts 417 threads / 423 posts, last post by Brian Modansky
  // yesterday 8:30am. Upserted by slug so re-seeding an existing database
  // adds them without duplicating; member-created categories are kept
  // (their threads cascade away with the wiped users above).
  // Base counts are below the drawn figures (416/421) because each
  // seeded category also gets one real thread and one real comment
  // below, so the displayed counts still read 417 / 423.
  const forumLastPostAt = new Date();
  forumLastPostAt.setDate(forumLastPostAt.getDate() - 1);
  forumLastPostAt.setHours(8, 30, 0, 0);
  const forumCategoryDefs = [
    { name: "TownHall Announcements", slug: "webhosting-coop-announcements", section: "announcements", description: "Stay informed about the latest TownHall announcements, including company news, hosting service updates, infrastructure, etc..." },
    { name: "Announcements & Company News", slug: "announcements-company-news", section: "announcements", description: "Official announcements, company updates, service changes, and important community news." },
    { name: "Shared Web Hosting", slug: "shared-web-hosting", section: "services", description: "Affordable and reliable hosting that allows multiple websites to share server resources while providing everything needed to establish..." },
    { name: "Cloud Hosting", slug: "cloud-hosting", section: "services", description: "Flexible, scalable hosting that distributes resources across multiple servers to deliver improved performance, reliability, and redundancy." },
    { name: "Dedicated Hosting", slug: "dedicated-hosting", section: "services", description: "Powerful hosting with an entire physical server dedicated to your website or applications, providing greater control, performance, and..." },
    { name: "Enterprise Hosting", slug: "enterprise-hosting", section: "services", description: "High-performance hosting solutions designed for organizations with demanding infrastructure requirements, advanced security needs...." },
  ] as const;
  const forumCategories: Record<string, { id: number }> = {};
  for (const [i, c] of forumCategoryDefs.entries()) {
    const data = {
      name: c.name, description: c.description, section: c.section,
      sortOrder: i, baseThreadCount: 416,
      basePostCount: 421,
      lastPostAuthorName: "Brian Modansky", lastPostAt: forumLastPostAt,
      createdById: U("Brian Modansky"),
    };
    forumCategories[c.slug] = await prisma.forumCategory.upsert({
      where: { slug: c.slug },
      create: { slug: c.slug, ...data },
      update: data,
    });
  }

  // Forum threads (forum-thread.html): every category title opens its
  // latest thread, so each seeded category gets one — Brian's statistics
  // thread from forum-thread2.pdf (June 15, 2009, 11 people found this
  // helpful) with John Smith's reply ("23 years ago", so dated 2003).
  // Brian asked (2026-12-13) that no category show placeholder welcome
  // content, so all six carry the PDF thread. Threads/replies are wiped
  // above and recreated, so re-seeding never duplicates them.
  const statisticsTitle = "Should Website Statistics Be Added To The Homepage?";
  const statisticsBody = "Adding website statistics to the homepage of a web hosting control panel is a great way to give customers immediate access to important information about their websites without requiring them to navigate through multiple sections. When customers log in, they should be able to quickly see how their websites are performing, including visitor traffic, page views, bandwidth usage, storage consumption, and other important metrics. Displaying this information directly on the homepage creates a more convenient and user-friendly experience while helping customers stay informed about their website activity.\n\nWebsite statistics also help customers make better decisions about managing and improving their websites. By providing a quick overview of traffic trends, visitor activity, and resource consumption, customers can identify potential problems, recognize growth opportunities, and determine whether they need to upgrade their hosting resources. For example, an increase in traffic could indicate growing popularity, while unusually high bandwidth or storage usage could alert customers to potential hosting limitations.\n\nUltimately, incorporating website statistics into the homepage makes the control panel more informative, transparent, and valuable. Rather than simply serving as a place to manage hosting accounts, the homepage becomes a central dashboard where customers can monitor website performance, understand their hosting usage, and make informed decisions. It also encourages customers to engage with their websites more frequently because the information they need is immediately visi-";
  const johnSmithBody = "I think adding website statistics to the homepage is an excellent idea. When members log into their hosting control panel, they should immediately be able to see how their websites are performing without having to navigate through several different sections. Having visitor traffic, page views, bandwidth usage, and storage statistics readily available would make the control panel much more useful and convenient.\n\nIt would also give members greater insight into their website's growth and help them identify potential issues before they become problems. Website statistics are valuable information, and making them accessible directly from the homepage would improve the overall user experience. I believe the homepage should serve as a central dashboard that provides members with the most important information about their hosting accounts at a glance.";
  const seedStatisticsThread = async (categoryId: number) => {
    const thread = await prisma.forumThread.create({
      data: {
        title: statisticsTitle,
        body: statisticsBody,
        categoryId,
        authorId: U("Brian Modansky"),
        baseHelpfulCount: 11,
        createdAt: d("2009-06-15T12:00:00Z"),
      },
    });
    await prisma.forumReply.create({
      data: {
        body: johnSmithBody,
        threadId: thread.id,
        authorName: "John Smith",
        createdAt: d("2003-06-15T12:00:00Z"),
      },
    });
  };
  for (const c of forumCategoryDefs) {
    await seedStatisticsThread(forumCategories[c.slug].id);
  }


  // Seven relevant member threads per category (2026-12-16), on top of the
  // PDF statistics thread each category already carries, so every
  // category lists eight real threads with replies (48 in total,
  // matching the demo). Dates are recent and
  // staggered, so each category's latest thread is a current discussion
  // and the Latest Threads section shows real member topics.
  const forumThreadDefs = [
      { category: "webhosting-coop-announcements", title: "New Server Row Is Live: What Members Should Notice", author: "Brian Modansky", createdAt: "2026-12-15T12:00:00Z", body: "The new server row announced on the blog is now carrying member sites. Pages should feel quicker at busy times, and we have headroom for new members without slowing anyone down.\n\nIf your site still feels slow, tell us here with your domain and what you were doing \u2014 real reports help us tune the load balancing.", replyAuthor: "Emily Chen", reply: "My shop pages are loading noticeably faster since the move. Thank you to everyone who voted for the upgrade." },
      { category: "webhosting-coop-announcements", title: "Scheduled Maintenance Window This Sunday Night", author: "Sarah Lindqvist", createdAt: "2026-12-10T12:00:00Z", body: "We will be applying security updates across the server hall this Sunday night. Each machine is drained and updated in turn, so sites should stay online throughout, but a brief slowdown is possible.\n\nWe will post here when the work starts and again when it finishes. No action is needed from members.", replyAuthor: "Marcus Webb", reply: "Thanks for the notice. Will email keep flowing during the window?" },
      { category: "webhosting-coop-announcements", title: "Daily Backups Are Now On for Every Member Site", author: "Priya Nair", createdAt: "2026-12-05T12:00:00Z", body: "Daily backups are switched on for every member site, with one-click restore from the dashboard. Files and databases are copied nightly to separate storage.\n\nTry a test restore on a staging copy if you have one, and ask here if anything is unclear.", replyAuthor: "Diego Alvarez", reply: "One-click restore saved my store after a bad plugin update yesterday. This is exactly what the petition asked for." },
      { category: "webhosting-coop-announcements", title: "Monthly Uptime Report: November Numbers Published", author: "Sarah Lindqvist", createdAt: "2026-12-02T12:00:00Z", body: "The November uptime report is published in TownHall. Availability was strong, planned maintenance is reported separately from unplanned outages, and the two brief incidents are explained in plain language.\n\nQuestions about the numbers are welcome in this thread.", replyAuthor: "Ken Watanabe", reply: "Appreciate that maintenance is not hidden inside the headline figure. The breakdown by cause is useful." },
      { category: "webhosting-coop-announcements", title: "Welcome to Our Newest Members: Start Here", author: "Emily Chen", createdAt: "2026-11-25T12:00:00Z", body: "A warm welcome to everyone who joined the cooperative this month. This thread collects the useful first steps: set up two-factor authentication, check your backups, and say hello in the forums.\n\nAsk anything here \u2014 there are no silly questions when you are new.", replyAuthor: "Nora Fitzgerald", reply: "Welcome all! Turning on two-factor authentication first is the best advice in this thread." },
      { category: "announcements-company-news", title: "Board Meeting Recap: Budgets, Servers, and Workshops", author: "Emily Chen", createdAt: "2026-12-14T12:00:00Z", body: "The board approved the server budget, funded the workshops program for another quarter, and agreed to publish the monthly uptime report. The green-energy proposal returns next month with updated quotes.\n\nThe full plain-language recap is on the blog; discussion and questions belong here.", replyAuthor: "Sarah Lindqvist", reply: "The workshops funding matters \u2014 the last session helped a dozen members speed up their sites." },
      { category: "announcements-company-news", title: "Green-Energy Upgrade: Updated Quotes and Vote Date", author: "Aisha Rahman", createdAt: "2026-12-08T12:00:00Z", body: "Updated quotes for rooftop solar and efficient cooling are in, and the member vote opens next week in TownHall. The proposal page shows costs, savings, and payback in full.\n\nPlease read it before voting and bring questions to this thread.", replyAuthor: "Brian Modansky", reply: "The cooling replacement alone pays for itself in power savings. Looking forward to the vote." },
      { category: "announcements-company-news", title: "Member Workshops Return This Winter: Topic Requests", author: "Marcus Webb", createdAt: "2026-12-01T12:00:00Z", body: "Free monthly workshops are back this winter, starting with website speed. Sessions are online, recorded, and followed by a forum thread for questions.\n\nTell us what topics would help you most \u2014 security, design, analytics, or something else.", replyAuthor: "Priya Nair", reply: "A session on image optimisation would help a lot of WordPress members I talk to." },
      { category: "announcements-company-news", title: "Quarterly Open Town Hall: Agenda and Questions", author: "Sarah Lindqvist", createdAt: "2026-11-27T12:00:00Z", body: "The quarterly open town hall is coming up online. Every member can ask questions and hear what the board is working on, wherever they live.\n\nAdd your questions here in advance so they are answered on the record even if you cannot attend live.", replyAuthor: "Emily Chen", reply: "Can we get an update on the IPv6 rollout during the town hall?" },
      { category: "announcements-company-news", title: "How Petitions Become Board Decisions: A Refresher", author: "Emily Chen", createdAt: "2026-11-20T12:00:00Z", body: "Newer members often ask how an idea becomes a funded project. Submit a petition, members discuss and vote, and passing petitions go to the board, which publishes a plan and reports progress in TownHall.\n\nThis thread walks through recent examples, from daily backups to free migrations.", replyAuthor: "Marcus Webb", reply: "The one-hour vote-change window is a nice touch \u2014 it keeps results trustworthy without trapping anyone." },
      { category: "shared-web-hosting", title: "Speeding Up a Shared Hosting Site: Where to Start", author: "Priya Nair", createdAt: "2026-12-13T12:00:00Z", body: "If your shared hosting site feels slow, start with images: resize them to the size they are displayed at and compress them. Then turn on caching and remove plugins you no longer use.\n\nShare your before-and-after numbers here so other members can learn from them.", replyAuthor: "Diego Alvarez", reply: "Resizing my product photos cut my homepage load time in half. Wish I had done it a year ago." },
      { category: "shared-web-hosting", title: "One-Click WordPress: Tips for a Clean First Install", author: "Priya Nair", createdAt: "2026-12-06T12:00:00Z", body: "One-click WordPress installs come with automatic updates, daily backups, and sensible security defaults. Pick a strong admin username, delete the sample content, and choose a lightweight theme.\n\nWhat did you build with your first install? Show it off here.", replyAuthor: "Emily Chen", reply: "Built my community newsletter site in an afternoon. The managed updates are the best part." },
      { category: "shared-web-hosting", title: "Email at Your Own Domain: Setup Questions Answered", author: "Marcus Webb", createdAt: "2026-11-29T12:00:00Z", body: "Email hosting is included with every plan, with spam filtering, webmail, and IMAP access for your phone. We handle SPF, DKIM, and DMARC so messages land in inboxes, not spam folders.\n\nAsk setup questions here and we will walk through them.", replyAuthor: "Nora Fitzgerald", reply: "The DKIM records being handled for us saved me an evening of DNS guesswork." },
      { category: "shared-web-hosting", title: "Migrating From Another Host Without Downtime", author: "Diego Alvarez", createdAt: "2026-11-22T12:00:00Z", body: "Free migrations copy your files and databases, test everything on our servers, and only switch DNS once it checks out \u2014 so visitors and email never notice the move.\n\nMembers who have migrated: what surprised you, and what should new members prepare?", replyAuthor: "Sarah Lindqvist", reply: "Having email moved as part of the migration made all the difference for our small team." },
      { category: "shared-web-hosting", title: "SSL Certificates: Why the Padlock Matters", author: "Nora Fitzgerald", createdAt: "2026-11-15T12:00:00Z", body: "Every member site gets an SSL certificate, so visitors see the padlock and data travels encrypted. If your site still loads over plain HTTP anywhere, force HTTPS and update old links.\n\nPost here if a certificate renewal ever looks stuck and we will check it.", replyAuthor: "Ken Watanabe", reply: "Forcing HTTPS also fixed my mixed-content warnings. Good reminder." },
      { category: "cloud-hosting", title: "When Does a Site Outgrow Shared Hosting?", author: "Ken Watanabe", createdAt: "2026-12-12T12:00:00Z", body: "Traffic spikes, a busy store, or heavy background jobs are signs a site may need cloud resources that scale with demand. The jump is about headroom, not status.\n\nDescribe your workload here and members can help judge whether cloud is worth it yet.", replyAuthor: "Priya Nair", reply: "Our workshop registration page survived a spike this month that would have flattened it last year." },
      { category: "cloud-hosting", title: "Scaling for a Product Launch: A Member Checklist", author: "Diego Alvarez", createdAt: "2026-12-04T12:00:00Z", body: "Launching something? Warm your cache, compress images, test checkout under load, and tell support your launch time so we can watch the graphs with you.\n\nAdd your own launch-day lessons to the checklist.", replyAuthor: "Emily Chen", reply: "Telling support the launch time in advance made our charity drive completely uneventful \u2014 in a good way." },
      { category: "cloud-hosting", title: "Load Balancing Explained in Plain Language", author: "Ken Watanabe", createdAt: "2026-11-26T12:00:00Z", body: "Load balancing spreads visitors across several machines so no single server becomes the bottleneck. If one machine gets sick, traffic routes around it before visitors notice.\n\nQuestions about how it works on the cooperative's cloud are welcome here.", replyAuthor: "Aisha Rahman", reply: "The health-check explanation finally made failover click for me. Thank you." },
      { category: "cloud-hosting", title: "Cloud Backups and Snapshots: What Is the Difference?", author: "Priya Nair", createdAt: "2026-11-19T12:00:00Z", body: "Daily backups protect your files and database; snapshots capture a whole machine state before a big change. Use backups for accidents and snapshots before upgrades.\n\nTell us how you test your restores \u2014 untested backups are just decoration.", replyAuthor: "Marcus Webb", reply: "I restore to a staging copy monthly now. It caught a missing uploads folder before it mattered." },
      { category: "cloud-hosting", title: "Monitoring Your Site: Alerts That Actually Help", author: "Sarah Lindqvist", createdAt: "2026-11-12T12:00:00Z", body: "Good monitoring tells you a site is down before your visitors do, without crying wolf every hour. Start with uptime checks and disk-space alerts, then add response-time graphs.\n\nWhich alerts have saved you, and which did you turn off?", replyAuthor: "Nora Fitzgerald", reply: "Disk-space alerts at 80 percent prevented a very bad Monday for me." },
      { category: "dedicated-hosting", title: "Choosing a Dedicated Server: Sizing Without Overspending", author: "Brian Modansky", createdAt: "2026-12-11T12:00:00Z", body: "A dedicated server gives one site the whole machine, but bigger is not always better. Match CPU and memory to your real traffic, and leave room to grow rather than buying for a spike that may never come.\n\nShare your workload here for sizing advice from members who run dedicated boxes.", replyAuthor: "Ken Watanabe", reply: "Right-sizing saved us real money \u2014 the mid-tier machine handles our peak easily." },
      { category: "dedicated-hosting", title: "GPU Servers for AI Workloads: Member Experiences", author: "Ken Watanabe", createdAt: "2026-12-03T12:00:00Z", body: "Our NVIDIA-powered servers speed up image processing, search indexing, and AI-assisted tools. Members running GPU workloads: what are you building, and how does performance compare with your old setup?\n\nBenchmarks and honest caveats both welcome.", replyAuthor: "Priya Nair", reply: "Image processing for our gallery is roughly four times faster than on CPU alone." },
      { category: "dedicated-hosting", title: "Server Security Hardening: The Basics That Matter", author: "Nora Fitzgerald", createdAt: "2026-11-24T12:00:00Z", body: "Key-based SSH logins, automatic security updates, a firewall that only opens what you use, and two-factor authentication on every account. The basics stop the overwhelming majority of attacks.\n\nAdd your own hardening checklist for dedicated-server members.", replyAuthor: "Marcus Webb", reply: "Disabling password SSH login ended the brute-force noise in my logs overnight." },
      { category: "dedicated-hosting", title: "Cooling and Power: Inside the Server Hall", author: "Aisha Rahman", createdAt: "2026-11-17T12:00:00Z", body: "Hot-aisle containment and variable-speed fans mean the hall uses less power per hosted site than a year ago, even as traffic grows. Dedicated members benefit from the same efficient cooling.\n\nAsk anything about how the hall is run.", replyAuthor: "Sarah Lindqvist", reply: "The power-per-site figure in the uptime report is a great transparency touch." },
      { category: "dedicated-hosting", title: "When to Add RAM and When to Optimise Code", author: "Priya Nair", createdAt: "2026-11-10T12:00:00Z", body: "More memory helps when you are swapping; it does not fix a slow database query. Check what is actually saturated before upgrading hardware.\n\nPost your graphs and members will help read them.", replyAuthor: "Diego Alvarez", reply: "It was a missing database index, not RAM. This thread saved me an upgrade fee." },
      { category: "enterprise-hosting", title: "Enterprise Hosting for Organisations: What to Ask First", author: "Brian Modansky", createdAt: "2026-12-09T12:00:00Z", body: "Organisations with demanding requirements should start with uptime needs, data residency, support hours, and who owns the infrastructure decisions. Cooperative ownership changes that last answer in members' favour.\n\nBring your requirements here for an honest discussion of fit.", replyAuthor: "Sarah Lindqvist", reply: "The governance question is the one most providers cannot answer. We can." },
      { category: "enterprise-hosting", title: "Redundancy and Failover: Planning for the Bad Day", author: "Ken Watanabe", createdAt: "2026-11-30T12:00:00Z", body: "Mirrored drives, dual power feeds, health checks, and failover servers keep enterprise sites online when hardware fails. The plan matters more than any single component.\n\nHow does your organisation test its failover? Share what works.", replyAuthor: "Nora Fitzgerald", reply: "We rehearse failover quarterly now. The first rehearsal found two surprises." },
      { category: "enterprise-hosting", title: "Compliance and Data Ownership in a Cooperative", author: "Sarah Lindqvist", createdAt: "2026-11-21T12:00:00Z", body: "Members own the cooperative that owns the servers, which makes data-ownership questions refreshingly direct. This thread covers backups, exports, and what happens to your data if you ever leave.\n\nAsk the awkward questions here \u2014 they deserve public answers.", replyAuthor: "Emily Chen", reply: "Being able to export everything without a support ticket is how it should work everywhere." },
      { category: "enterprise-hosting", title: "High-Traffic Campaigns: Capacity Planning Together", author: "Diego Alvarez", createdAt: "2026-11-14T12:00:00Z", body: "A big campaign should never be a surprise to your host. Share expected traffic early and we plan capacity, caching, and monitoring around your launch.\n\nMembers who have run campaigns: what numbers did you wish you had tracked?", replyAuthor: "Priya Nair", reply: "Cache hit rate during the spike told us more than raw visitor counts." },
      { category: "enterprise-hosting", title: "Support SLAs and Escalation: How It Works Here", author: "Marcus Webb", createdAt: "2026-11-07T12:00:00Z", body: "Enterprise members get priority support and a clear escalation path, but every member benefits from the same honest status reporting. This thread explains response targets and how incidents are communicated.\n\nTell us where communication during an incident could be better.", replyAuthor: "Aisha Rahman", reply: "The plain-language incident updates during the last outage were exactly right." },
      { category: "webhosting-coop-announcements", title: "Holiday Support Hours and Emergency Cover", author: "Emily Chen", createdAt: "2026-12-10T12:00:00Z", body: "Support cover over the holidays is confirmed: urgent outages are handled around the clock, and routine questions are answered the next working day.\n\nPost here if you are planning a launch over the break so we can keep an eye on it.", replyAuthor: "Marcus Webb", reply: "Thanks for publishing this early — planning a shop update and this helps." },
      { category: "webhosting-coop-announcements", title: "New Member Onboarding Checklist Published", author: "Sarah Lindqvist", createdAt: "2026-12-11T12:00:00Z", body: "The onboarding checklist now walks new members through domain setup, email, backups and two-factor authentication in order.\n\nTell us which step confused you and we will rewrite it in plainer language.", replyAuthor: "Diego Alvarez", reply: "Step three on email records could use a screenshot, otherwise excellent." },
      { category: "announcements-company-news", title: "Annual General Meeting Date Announced", author: "Brian Modansky", createdAt: "2026-12-12T12:00:00Z", body: "The annual general meeting will be held online, with board elections, the annual report and member petitions on the agenda.\n\nNominations for board seats open next week; every member may stand and vote.", replyAuthor: "Emily Chen", reply: "Will the meeting be recorded for members in other time zones?" },
      { category: "announcements-company-news", title: "Cooperative Finances: Quarterly Summary", author: "Sarah Lindqvist", createdAt: "2026-12-13T12:00:00Z", body: "The quarterly summary shows hosting income, server costs and the reserve fund in plain language, with charts.\n\nQuestions about any line item are welcome here and will be answered on the record.", replyAuthor: "Ken Watanabe", reply: "The reserve fund growth is reassuring. Thanks for the transparency." },
      { category: "shared-web-hosting", title: "Speeding Up a Shared Hosting Site: First Steps", author: "Priya Nair", createdAt: "2026-12-14T12:00:00Z", body: "Image sizes, caching and removing unused plugins fix most slow shared-hosting sites. This thread collects the checks in order of impact.\n\nShare your before-and-after load times to help other members.", replyAuthor: "Marcus Webb", reply: "Compressing images alone cut my load time in half." },
      { category: "shared-web-hosting", title: "Choosing a Plan: How Much Storage Do You Need?", author: "Diego Alvarez", createdAt: "2026-12-10T12:00:00Z", body: "Most member sites use far less storage than they expect. Here is how to check your real usage and pick the right plan size.\n\nAsk here with your site type and we will suggest a starting point.", replyAuthor: "Emily Chen", reply: "The usage chart in the dashboard made this decision easy." },
      { category: "cloud-hosting", title: "When Does Cloud Hosting Beat Shared Hosting?", author: "Ken Watanabe", createdAt: "2026-12-11T12:00:00Z", body: "Traffic spikes, separate resources and scaling are the usual reasons to move from shared to cloud hosting.\n\nDescribe your traffic pattern and members who made the move will share their experience.", replyAuthor: "Aisha Rahman", reply: "Our workshop registration spike handled beautifully on cloud." },
      { category: "cloud-hosting", title: "Scaling for a Product Launch: Checklist", author: "Priya Nair", createdAt: "2026-12-12T12:00:00Z", body: "Cache warm-up, database indexes and a load test before launch day prevent most scaling surprises.\n\nPost your launch date and we will help you sanity-check the plan.", replyAuthor: "Diego Alvarez", reply: "The load-test step caught a slow query before it mattered." },
      { category: "dedicated-hosting", title: "Dedicated Server Sizing for Busy Stores", author: "Ken Watanabe", createdAt: "2026-12-13T12:00:00Z", body: "CPU, memory and storage choices for a busy store, and how to read the graphs that tell you when to upgrade.\n\nShare your peak traffic and we will help size the machine.", replyAuthor: "Marcus Webb", reply: "The memory headroom advice saved us during a sale weekend." },
      { category: "dedicated-hosting", title: "Managed Updates on Dedicated Servers", author: "Nora Fitzgerald", createdAt: "2026-12-14T12:00:00Z", body: "How managed updates are tested and applied on dedicated servers, and what members need to do — usually nothing.\n\nQuestions about maintenance windows belong in this thread.", replyAuthor: "Sarah Lindqvist", reply: "Clear and reassuring. The rollback plan matters." },
      { category: "enterprise-hosting", title: "Enterprise Uptime Reporting and SLAs Explained", author: "Sarah Lindqvist", createdAt: "2026-12-10T12:00:00Z", body: "What the enterprise uptime report measures, how incidents are classified, and what service credits apply.\n\nEnterprise members: tell us which metrics your board asks for.", replyAuthor: "Brian Modansky", reply: "Monthly reporting keeps everyone honest, including us." },
      { category: "enterprise-hosting", title: "Security Reviews for Enterprise Members", author: "Nora Fitzgerald", createdAt: "2026-12-11T12:00:00Z", body: "Annual security reviews cover access control, backups, patching and two-factor coverage for your team.\n\nBook through support and bring your questions to this thread first.", replyAuthor: "Ken Watanabe", reply: "The access-control checklist found two stale accounts for us." },
  ] as const;
  let forumThreadCount = forumCategoryDefs.length;
  for (const t of forumThreadDefs) {
    const thread = await prisma.forumThread.create({
      data: {
        title: t.title, body: t.body,
        categoryId: forumCategories[t.category].id,
        authorId: U(t.author), createdAt: d(t.createdAt),
      },
    });
    forumThreadCount++;
    await prisma.forumReply.create({
      data: {
        body: t.reply, threadId: thread.id, authorId: U(t.replyAuthor),
        createdAt: new Date(d(t.createdAt).getTime() + 26 * 60 * 60 * 1000),
      },
    });
  }

  // Member-created categories survive re-seeding but their threads do
  // not (authors are wiped), so give any thread-less category the same
  // PDF thread — its title must always open a populated thread page,
  // never placeholder content.
  const threadless = await prisma.forumCategory.findMany({
    where: { threads: { none: {} } },
  });
  for (const c of threadless) {
    await seedStatisticsThread(c.id);
  }

  console.log(
    `Seeded: ${userDefs.length} users, ${categoryDefs.length} categories, ` +
    `${petitionDefs.length} petitions, ${voteTotal} votes, ${blogDefs.length} blog posts, ` +
    `${meetingDefs.length} meetings, ${sprints.length} sprints, ${projectDefs.length} projects, ${forumCategoryDefs.length} forum categories, ${forumThreadCount} forum threads, ${ticketCount} support tickets, ${newsletterDefs.length} newsletter subscribers.`,
  );
  console.log(`Logins: ${adminEmail} (ADMIN, SEED_ADMIN_PASSWORD), emily@townhall.local (MEMBER, SEED_MEMBER_PASSWORD)`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
