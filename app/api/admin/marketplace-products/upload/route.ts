import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import {
  handle, json, ApiError, assertUploadSize, readFormDataCapped,
} from "@/lib/api";
import { requireAdmin, audit } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimitIp } from "@/lib/rate-limit";
import {
  MAX_PACKAGE_BYTES, normalizeKind, packageStorageDir,
  parsePackageZip, publicProduct,
} from "@/lib/marketplace-licensing";

/**
 * Upload a premium template/plugin package ZIP bought on the central
 * Marketplace. This upload exists ONLY here in the TownHall admin —
 * never in the Marketplace. The ZIP is the package alone: no API key
 * inside it (API-KEY.txt is rejected); the API key is pasted into
 * the Activate form afterwards.
 *
 * POST multipart: file (ZIP, 50 MB max) + kind (template|plugin,
 * the admin section uploading from). The product.json manifest kind
 * must match that section, so a plugin package cannot be installed
 * from Templates or vice versa. The ZIP is validated (zip-slip,
 * symlinks, encryption, manifest slug/kind/version) and stored in
 * private storage outside public/; package code/JS is not
 * extracted or executed (a template's sanitized pages/CSS/images
 * are stored in the manifest for the IA pass). Re-uploading a product replaces the package, returns
 * it to INSTALLED and clears the bound API key hash, so the new
 * version must be activated again with the API key pasted afresh.
 */
export const POST = handle(async (req: Request) => {
  const me = await requireAdmin(req, "manage_settings");
  assertUploadSize(req, MAX_PACKAGE_BYTES);
  rateLimitIp(req, "marketplace-package-upload", 30, 60 * 60_000, String(me.id));
  const form = await readFormDataCapped(req, MAX_PACKAGE_BYTES);
  const sectionKind = normalizeKind(form?.get("kind"));
  if (!sectionKind) {
    throw new ApiError(400, "Upload from Admin > Templates or Admin > Plugins");
  }
  const file = form?.get("file");
  if (!file || typeof file === "string") {
    throw new ApiError(400, `Choose the ${sectionKind} package ZIP you downloaded from the Marketplace`);
  }
  if (file.size === 0) throw new ApiError(400, "The uploaded package ZIP is empty");
  if (file.size > MAX_PACKAGE_BYTES) {
    throw new ApiError(413, "Package ZIP must be 50 MB or smaller");
  }
  if (!/\.zip$/i.test(file.name || "")) {
    throw new ApiError(400, "Upload the package ZIP file (.zip) from the Marketplace");
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const parsed = parsePackageZip(buf);
  const { manifest } = parsed;
  if (manifest.kind !== sectionKind) {
    throw new ApiError(400,
      `That package is a ${manifest.kind}, not a ${sectionKind}. Upload it from ` +
      `Admin > ${manifest.kind === "template" ? "Templates" : "Plugins"} instead.`);
  }

  const dir = packageStorageDir();
  await mkdir(dir, { recursive: true });
  const packageFile =
    `${manifest.kind}-${manifest.slug}-${manifest.version}-${randomUUID()}.zip`;
  const packagePath = path.join(dir, packageFile);
  await writeFile(packagePath, buf, { mode: 0o600 });

  const kindEnum = manifest.kind.toUpperCase() as never;
  const existing = await prisma.installedProduct.findUnique({
    where: { kind_slug: { kind: kindEnum, slug: manifest.slug } },
  }).catch(() => null);

  let row;
  try {
    row = await prisma.installedProduct.upsert({
      where: { kind_slug: { kind: kindEnum, slug: manifest.slug } },
      create: {
        slug: manifest.slug, kind: kindEnum, name: manifest.name,
        version: manifest.version, description: manifest.description,
        author: manifest.author, status: "INSTALLED",
        packageFile, packageSha256: parsed.sha256,
        packageSize: buf.length, entryCount: parsed.entryCount,
        manifest: { ...manifest, pluginDefinition: parsed.pluginDefinition, templateDefinition: parsed.templateDefinition, templatePages: parsed.templatePages } as never, installedById: me.id,
      },
      update: {
        name: manifest.name, version: manifest.version,
        description: manifest.description, author: manifest.author,
        status: "INSTALLED", packageFile, packageSha256: parsed.sha256,
        packageSize: buf.length, entryCount: parsed.entryCount,
        manifest: { ...manifest, pluginDefinition: parsed.pluginDefinition, templateDefinition: parsed.templateDefinition, templatePages: parsed.templatePages } as never, installedById: me.id,
        // New package = new activation: the previously bound API key
        // hash is cleared; paste the API key again to Activate.
        apiKeyHash: null, apiKeyLast4: null, verificationSource: null,
        verifiedAt: null, activatedAt: null, deactivatedAt: null,
        lastVerificationAt: null, lastVerificationError: null,
      },
    });
  } catch (e) {
    await unlink(packagePath).catch(() => {});
    throw e;
  }
  // Seed the declarative runtime. Plugin: sample records on first
  // install only (an update must not resurrect samples the admin
  // deleted). Settings (plugin + template): defaults on first
  // install; on re-upload/update saved values are kept and any
  // settings the new package adds get their defaults.
  const settingDefaults: Record<string, unknown> | null =
    parsed.pluginDefinition
      ? Object.fromEntries(
          parsed.pluginDefinition.settings.map((x) => [x.key, x.default]))
      : parsed.templateDefinition
        ? { ...parsed.templateDefinition.settings }
        : null;
  if (parsed.pluginDefinition && !existing &&
      parsed.pluginDefinition.sampleData.length) {
    await (prisma as never as {
      pluginRecord: { createMany: (a: unknown) => Promise<unknown> };
    }).pluginRecord.createMany({
      data: parsed.pluginDefinition.sampleData.map((data) => ({
        installedProductId: row.id, data, source: "sample",
      })),
    }).catch(() => undefined);
  }
  if (settingDefaults) {
    const settingsDb = (prisma as never as {
      pluginSetting: {
        findUnique: (a: unknown) => Promise<{ values: unknown } | null>;
        upsert: (a: unknown) => Promise<unknown>;
      };
    }).pluginSetting;
    const saved = await settingsDb.findUnique({
      where: { installedProductId: row.id },
    }).catch(() => null);
    const savedValues = (saved?.values && typeof saved.values === "object"
      ? saved.values : {}) as Record<string, unknown>;
    await settingsDb.upsert({
      where: { installedProductId: row.id },
      create: { installedProductId: row.id, values: settingDefaults },
      update: { values: { ...settingDefaults, ...savedValues } },
    }).catch(() => undefined);
  }
  // Remove the replaced package file (basename only, inside storage).
  if (existing && existing.packageFile !== packageFile) {
    await unlink(path.join(dir, path.basename(existing.packageFile)))
      .catch(() => {});
  }
  await audit(me.id, "admin.marketplace_product.upload",
    `${manifest.kind}:${manifest.slug}`,
    { version: manifest.version, size: buf.length, entries: parsed.entryCount }, req);
  return json({
    product: publicProduct(row as unknown as Record<string, unknown>),
    message: `${manifest.name} ${manifest.version} uploaded.` +
      (existing
        ? " This replaced the previous package, so it must be activated again: "
        : " Now ") +
      `paste your API key from the Marketplace and click Activate.` +
      (manifest.kind === "template" && !parsed.templateDefinition
        ? " Note: this package has no template.json, so activating it will" +
          " not restyle the public site."
        : manifest.kind === "template" && !parsed.templatePages
          ? " Note: this package has no template pages, so activating it" +
            " will only restyle the public site, not replace its layout."
          : ""),
  }, existing ? 200 : 201);
});
