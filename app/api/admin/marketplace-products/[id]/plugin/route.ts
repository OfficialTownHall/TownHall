import { handle, json, ApiError, readBody } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  defaultSettings, validatePluginDefinition, validateRecordData,
  validateSettings,
} from "@/lib/plugin-runtime";

const db = prisma as never as {
  installedProduct: { findUnique: (a: unknown) => Promise<Record<string, unknown> | null> };
  pluginRecord: {
    findMany: (a: unknown) => Promise<unknown[]>;
    create: (a: unknown) => Promise<unknown>;
    deleteMany: (a: unknown) => Promise<unknown>;
  };
  pluginSetting: {
    findUnique: (a: unknown) => Promise<{ values: unknown } | null>;
    upsert: (a: unknown) => Promise<unknown>;
  };
};

async function load(idRaw: string) {
  const id = Number(idRaw);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(404, "Plugin not found");
  const row = await db.installedProduct.findUnique({ where: { id } });
  if (!row || row.kind !== "PLUGIN") throw new ApiError(404, "Plugin not found");
  const manifest = (row.manifest || {}) as Record<string, unknown>;
  if (!manifest.pluginDefinition)
    throw new ApiError(400, "This plugin package has no plugin.json definition");
  // Re-validate on read: a hand-edited manifest row must not feed
  // unvalidated field keys/types into the admin UI.
  const def = validatePluginDefinition(
    manifest.pluginDefinition, String(row.slug));
  return { row, def, id };
}

/** Admin plugin runtime: settings + records for an installed plugin. */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, "manage_settings");
  const { row, def, id } = await load((await ctx.params).id);
  const [records, setting] = await Promise.all([
    db.pluginRecord.findMany({
      where: { installedProductId: id }, orderBy: { createdAt: "desc" }, take: 200,
    }),
    db.pluginSetting.findUnique({ where: { installedProductId: id } }),
  ]);
  return json({
    product: { id, slug: row.slug, name: row.name, status: row.status },
    definition: def,
    settings: {
      ...defaultSettings(def),
      ...((setting?.values as Record<string, unknown>) ?? {}),
    },
    records,
  });
});

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_settings");
  const { row, def, id } = await load((await ctx.params).id);
  const body = await readBody(req);
  if (body.action === "saveSettings") {
    const values = validateSettings(def, body.values);
    await db.pluginSetting.upsert({
      where: { installedProductId: id },
      create: { installedProductId: id, values },
      update: { values },
    });
    await audit(me.id, "admin.plugin.settings", String(row.slug), {}, req);
    return json({ ok: true, settings: values });
  }
  if (body.action === "createRecord") {
    const data = validateRecordData(def, body.data);
    const record = await db.pluginRecord.create({
      data: { installedProductId: id, data, source: "admin" },
    });
    return json({ ok: true, record }, 201);
  }
  if (body.action === "deleteRecord") {
    await db.pluginRecord.deleteMany({
      where: { id: Number(body.recordId), installedProductId: id },
    });
    return json({ ok: true });
  }
  throw new ApiError(400, "Unknown action");
});
