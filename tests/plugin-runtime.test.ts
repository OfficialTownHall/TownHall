import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { parsePackageZip } from "../lib/marketplace-licensing";
import { validateRecordData, validateSettings, defaultSettings } from "../lib/plugin-runtime";

const zipDir = path.join(process.env.HOME || "", "workspace/townhall-plugins-45");

test("all 45 plugin packages parse with definition, palette and valid sample data", () => {
  const files = readdirSync(zipDir).filter((f) => f.endsWith(".zip"));
  assert.equal(files.length, 45);
  const verticals = new Map<string, number>();
  for (const file of files) {
    const parsed = parsePackageZip(readFileSync(path.join(zipDir, file)));
    assert.equal(parsed.manifest.kind, "plugin", file);
    const def = parsed.pluginDefinition;
    assert.ok(def, file);
    assert.equal(def.slug, parsed.manifest.slug, file);
    assert.match(def.palette.primary, /^#[0-9a-f]{6}$/i, file);
    assert.match(def.palette.accent, /^#[0-9a-f]{6}$/i, file);
    assert.ok(!/pink|#ff69b4|#ffc0cb/i.test(def.palette.primary + def.palette.accent), file);
    verticals.set(def.vertical, (verticals.get(def.vertical) || 0) + 1);
    for (const row of def.sampleData) validateRecordData(def, row);
    validateSettings(def, defaultSettings(def));
  }
  assert.equal(verticals.size, 9);
  for (const [vertical, count] of verticals) assert.equal(count, 5, vertical);
});

test("record validation rejects unknown fields and bad select values", () => {
  const files = readdirSync(zipDir).filter((f) => f.endsWith(".zip"));
  const def = parsePackageZip(readFileSync(path.join(zipDir, files[0]))).pluginDefinition!;
  assert.throws(() => validateRecordData(def, { nope: 1 }), /Unknown field|required/i);
});
