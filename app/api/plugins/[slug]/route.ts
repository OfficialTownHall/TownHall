import { handle, json, ApiError, readBody } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import {
  defaultSettings, validateRecordData, type PluginDefinition,
} from "@/lib/plugin-runtime";

const db = prisma as never as {
  installedProduct: { findFirst: (a: unknown) => Promise<Record<string, unknown> | null> };
  pluginRecord: {
    findMany: (a: unknown) => Promise<unknown[]>;
    create: (a: unknown) => Promise<unknown>;
  };
  pluginSetting: { findUnique: (a: unknown) => Promise<{ values: unknown } | null> };
};

async function loadActive(slug: string) {
  const row = await db.installedProduct.findFirst({
    where: { kind: "PLUGIN", slug, status: "ACTIVE" },
  });
  if (!row) throw new ApiError(404, "Plugin is not active on this TownHall");
  const def = ((row.manifest || {}) as Record<string, unknown>)
    .pluginDefinition as PluginDefinition | null;
  if (!def) throw new ApiError(404, "Plugin has no front-end definition");
  return { row, def };
}

/** Public front-end widget data for an ACTIVE plugin only. */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { row, def } = await loadActive((await ctx.params).slug);
  const [records, setting] = await Promise.all([
    // All records, not just seeded samples: records the admin adds
    // (and accepted public submissions) are the front-end content.
    // Sample rows stay labelled via their source.
    db.pluginRecord.findMany({
      where: { installedProductId: row.id }, orderBy: { createdAt: "desc" }, take: 100,
    }),
    db.pluginSetting.findUnique({ where: { installedProductId: row.id } }),
  ]);
  return json({
    slug: row.slug, name: row.name, purpose: def.purpose, cta: def.cta,
    recordLabel: def.recordLabel, fields: def.fields,
    publicSubmit: def.publicSubmit, palette: def.palette,
    // Allowlist, not denylist: only declared settings (minus
    // sensitive-looking keys) and declared non-email record fields
    // are served publicly, whatever is stored.
    settings: Object.fromEntries(def.settings
      .filter((s) => !/(key|secret|token|password|email)/i.test(s.key))
      .map((s) => [s.key,
        ((setting?.values as Record<string, unknown>) ?? {})[s.key] ??
        defaultSettings(def)[s.key]])),
    records: (records as Record<string, unknown>[]).map((r) => ({
      ...r,
      data: Object.fromEntries(def.fields
        .filter((f) => f.type !== "email")
        .filter((f) => ((r.data || {}) as Record<string, unknown>)[f.key] !== undefined)
        .map((f) => [f.key, ((r.data || {}) as Record<string, unknown>)[f.key]])),
    })),
  });
});

export const POST = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { row, def } = await loadActive((await ctx.params).slug);
  if (!def.publicSubmit)
    throw new ApiError(403, "This plugin does not accept public submissions");
  rateLimitIp(req, "plugin-public-submit", 20, 60 * 60_000, String(row.slug));
  const body = await readBody(req);
  const data = validateRecordData(def, body.data ?? body);
  const record = await db.pluginRecord.create({
    data: { installedProductId: row.id, data, source: "public" },
  });
  return json({ ok: true, record }, 201);
});
