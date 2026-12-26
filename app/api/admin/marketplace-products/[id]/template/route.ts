import { handle, json, ApiError, readBody } from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  defaultTemplateSettings, effectiveTemplatePalette,
  validateTemplateDefinition, validateTemplateSettings,
  type TemplateDefinition,
} from "@/lib/template-runtime";

const db = prisma as never as {
  installedProduct: { findUnique: (a: unknown) => Promise<Record<string, unknown> | null> };
  pluginSetting: {
    findUnique: (a: unknown) => Promise<{ values: unknown } | null>;
    upsert: (a: unknown) => Promise<unknown>;
  };
};

async function load(idRaw: string) {
  const id = Number(idRaw);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(404, "Template not found");
  const row = await db.installedProduct.findUnique({ where: { id } });
  if (!row || row.kind !== "TEMPLATE") throw new ApiError(404, "Template not found");
  const manifest = (row.manifest || {}) as Record<string, unknown>;
  const rawDef = manifest.templateDefinition as TemplateDefinition | null;
  if (!rawDef) {
    throw new ApiError(400,
      "This template package has no template.json definition, so it has no " +
      "palette, layout or content settings. Upload the current package ZIP " +
      "from the Marketplace to replace it.");
  }
  // Re-validate the stored definition before serving/saving against it.
  const def = validateTemplateDefinition(
    { ...rawDef, settings: rawDef.settings, nav: rawDef.nav, layout: rawDef.layout },
    String(row.slug),
  );
  return { row, def, id };
}

async function currentSettings(id: number, def: TemplateDefinition) {
  const saved = await db.pluginSetting.findUnique({
    where: { installedProductId: id },
  }).catch(() => null);
  const savedValues = (saved?.values && typeof saved.values === "object"
    ? saved.values : {}) as Record<string, unknown>;
  try {
    return validateTemplateSettings(def, {
      ...defaultTemplateSettings(def),
      ...Object.fromEntries(Object.entries(savedValues).filter(([k]) =>
        def.settingFields.some((f) => f.key === k))),
    });
  } catch {
    return defaultTemplateSettings(def);
  }
}

/**
 * Admin template runtime: palette/layout/typography/sections/nav
 * plus editable content settings for an installed template.
 * Settings can be viewed/edited before activation; they apply to
 * the public site while the template is Active (admin panel keeps
 * its permanent blue).
 */
export const GET = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, "manage_settings");
  const { row, def, id } = await load((await ctx.params).id);
  const settings = await currentSettings(id, def);
  return json({
    product: { id, slug: row.slug, name: row.name, status: row.status, version: row.version },
    definition: def,
    palette: effectiveTemplatePalette(def, settings),
    settings,
  });
});

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const me = await requireAdmin(req, "manage_settings");
  const { row, def, id } = await load((await ctx.params).id);
  const body = await readBody(req);
  if (body.action === "saveSettings") {
    const values = validateTemplateSettings(def, body.values);
    await db.pluginSetting.upsert({
      where: { installedProductId: id },
      create: { installedProductId: id, values },
      update: { values },
    });
    await audit(me.id, "admin.template.settings", String(row.slug), {}, req);
    return json({
      ok: true,
      settings: values,
      palette: effectiveTemplatePalette(def, values),
      message: row.status === "ACTIVE"
        ? "Template settings saved and applied to the public site."
        : "Template settings saved. They will apply when this template is Active.",
    });
  }
  throw new ApiError(400, "Unknown action");
});
