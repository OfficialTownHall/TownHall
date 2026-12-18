import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// Regression (2026-12-18): migrations 0-9 were unpadded, so Prisma
// applied them lexicographically (0, 1, 10, ..., 19, 2, ...) and a
// fresh `prisma migrate deploy` failed at 15_forum_moderation.
// Directory names must sort lexicographically in numeric order.
test("migration directories are zero-padded and sort in numeric order", () => {
  const dir = path.join(process.cwd(), "prisma/migrations");
  const names = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory()).map((e) => e.name);
  assert.ok(names.length >= 20, `expected >=20 migrations, got ${names.length}`);
  for (const n of names) assert.match(n, /^\d{2}_/, `${n} is not zero-padded`);
  const lex = [...names].sort();
  const numeric = [...names].sort((a, b) => parseInt(a) - parseInt(b));
  assert.deepEqual(lex, numeric);
  // No duplicate numeric prefixes.
  assert.equal(new Set(names.map((n) => parseInt(n))).size, names.length);
});

// Regression (2026-12-18): CAST(... AS JSON) is MySQL-8-only syntax;
// MariaDB hosts rejected migrations 18/19. Keep migration SQL
// portable across MySQL 8 and MariaDB.
test("migration SQL avoids MySQL-only CAST AS JSON", () => {
  const dir = path.join(process.cwd(), "prisma/migrations");
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const sql = readFileSync(path.join(dir, e.name, "migration.sql"), "utf8");
    assert.doesNotMatch(sql, /CAST\s*\([^)]*AS\s+JSON\s*\)/i, e.name);
  }
});

// Existing databases recorded the old unpadded names; the installer
// paths must rename those records before migrate deploy.
test("installers run the legacy-migration rename shim before migrate deploy", () => {
  for (const f of ["installer/server.mjs", "install.sh", "install.ps1"]) {
    const s = readFileSync(path.join(process.cwd(), f), "utf8");
    const shim = s.indexOf("rename-legacy-migrations");
    const deploy = s.indexOf("migrate", shim);
    assert.ok(shim !== -1 && deploy > shim, `${f}: shim must precede migrate deploy`);
  }
  const shim = readFileSync(
    path.join(process.cwd(), "scripts/rename-legacy-migrations.mjs"), "utf8");
  assert.match(shim, /\["0_init", "00_init"\]/);
  assert.match(shim, /\["9_user_social_urls", "09_user_social_urls"\]/);
});

// Regression (2026-12-18 installer verification): on a server where
// the database itself does not exist yet, the shim crashed querying
// _prisma_migrations ("Database ... does not exist") and the CLI
// install died before migrate deploy — which also cannot create
// the database with a database-scoped user (P1010). The shim must
// create the database first (server-level connection, path "/").
test("rename shim creates the database when it does not exist yet", () => {
  const shim = readFileSync(
    path.join(process.cwd(), "scripts/rename-legacy-migrations.mjs"), "utf8");
  assert.match(shim, /CREATE DATABASE IF NOT EXISTS/);
  assert.match(shim, /url\.pathname = "\/"/);
});
