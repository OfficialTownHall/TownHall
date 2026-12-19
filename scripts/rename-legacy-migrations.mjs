#!/usr/bin/env node
/*
 * One-time migration rename shim (2026-12-18 bug fix).
 *
 * Migrations 0-9 were originally named without zero-padding
 * (0_init, 1_toggles, ..., 9_user_social_urls), so Prisma applied
 * them in lexicographic order (0, 1, 10, 11, ..., 19, 2, 3, ...)
 * and a fresh `prisma migrate deploy` failed at
 * 15_forum_moderation (ForumThread, created by 4_forum_thread,
 * did not exist yet). The directories are now zero-padded
 * (00_init ... 09_user_social_urls) so lexicographic order is the
 * intended order.
 *
 * Existing databases record the old names in _prisma_migrations.
 * Run this BEFORE `prisma migrate deploy` on an existing database
 * to rename those rows to the padded names (migration.sql contents
 * and checksums are unchanged, so Prisma then sees them as applied).
 * On a fresh database (no _prisma_migrations table yet) it is a
 * no-op. Safe to re-run.
 *
 * It also creates the database itself when it does not exist yet:
 * the graphical installer creates it during its connection test
 * (when a MySQL client is present), but the CLI installers do not,
 * and `prisma migrate deploy` cannot create it with a
 * database-scoped user (P1010, denied access on `mysql`).
 *
 * Usage: DATABASE_URL=mysql://... node scripts/rename-legacy-migrations.mjs
 * (DATABASE_URL is also read from ./.env when not in the environment,
 * matching Prisma's behaviour.)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RENAMES = [
  ["0_init", "00_init"],
  ["1_toggles", "01_toggles"],
  ["2_recovery_email_notifications", "02_recovery_email_notifications"],
  ["3_forum", "03_forum"],
  ["4_forum_thread", "04_forum_thread"],
  ["5_zoom", "05_zoom"],
  ["6_petition_delete_unlink_roadmap", "06_petition_delete_unlink_roadmap"],
  ["7_petition_voting_window", "07_petition_voting_window"],
  ["8_password_reset_tokens", "08_password_reset_tokens"],
  ["9_user_social_urls", "09_user_social_urls"],
];

/* DATABASE_URL from .env file text. Deliberately a small local copy
 * of parseDatabaseUrl in scripts/apply-install-settings.mjs rather
 * than an import: this shim must stay standalone (it runs before
 * `prisma migrate deploy`, including on old installs where the
 * applier may be absent or broken), so it must not depend on that
 * module loading. Keep the semantics in step with the applier:
 * last occurrence wins (like dotenv), an optional `export` prefix,
 * one layer of single/double quotes stripped, and unescaping of
 * only `\$` (plus `\n`/`\r` inside double quotes); every other
 * backslash is preserved. */
function parseDatabaseUrl(envText) {
  let out = "";
  for (const line of String(envText || "").split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?DATABASE_URL\s*=(.*)$/.exec(line);
    if (!m) continue;
    let v = m[1].trim();
    if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
      v = v.slice(1, -1).replace(/\\(.)/g,
        (s, c) => c === "n" ? "\n" : c === "r" ? "\r" : c === "$" ? "$" : s);
    } else if (v.length >= 2 &&
        ((v.startsWith("'") && v.endsWith("'")) ||
         (v.startsWith("`") && v.endsWith("`")))) {
      v = v.slice(1, -1).replace(/\\\$/g, "$");
    } else {
      v = v.replace(/\\\$/g, "$");
    }
    out = v;
  }
  return out;
}

if (!process.env.DATABASE_URL) {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  try {
    const fromEnvFile = parseDatabaseUrl(
      fs.readFileSync(path.join(root, ".env"), "utf8"));
    if (fromEnvFile) process.env.DATABASE_URL = fromEnvFile;
  } catch { /* no .env — PrismaClient will report the missing URL */ }
}

const { PrismaClient } = await import("@prisma/client");

// Create the database first if it does not exist yet (see header).
// Connect at server level (URL path "/": no database selected — a
// URL with no path makes Prisma fall back to the `mysql` system
// database, which a database-scoped user cannot access). Failure
// here is not fatal by itself: if the database already exists and
// the user can use it, the rename check below still succeeds; if
// it truly is missing/inaccessible, that check surfaces the error.
try {
  const url = new URL(process.env.DATABASE_URL);
  const dbName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (/^[A-Za-z0-9_$-]+$/.test(dbName)) {
    url.pathname = "/";
    // Keep the query string: options such as sslaccept=strict must
    // apply to this server-level connection too, not just to the
    // database-scoped one below.
    const server = new PrismaClient({ datasources: { db: { url: url.toString() } } });
    try {
      await server.$executeRawUnsafe(
        "CREATE DATABASE IF NOT EXISTS `" + dbName.replace(/`/g, "``") +
        "` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    } catch (e) {
      console.log("Note: could not create database `" + dbName + "` (" +
        String(e.message || e).split("\n").filter(Boolean).pop() +
        ") — continuing; it may already exist.");
    } finally {
      await server.$disconnect();
    }
  }
} catch { /* unparseable DATABASE_URL — PrismaClient below reports it */ }

const prisma = new PrismaClient();
try {
  const tables = await prisma.$queryRawUnsafe(
    "SELECT COUNT(*) AS n FROM information_schema.TABLES " +
    "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '_prisma_migrations'");
  if (!tables[0] || Number(tables[0].n) === 0) {
    console.log("No _prisma_migrations table yet (fresh database) — nothing to rename.");
  } else {
    let renamed = 0;
    for (const [oldName, newName] of RENAMES) {
      // Only rename when the new name is not already recorded, so a
      // partially-updated database never ends up with duplicates.
      const n = await prisma.$executeRawUnsafe(
        "UPDATE `_prisma_migrations` SET `migration_name` = ? " +
        "WHERE `migration_name` = ? AND NOT EXISTS (" +
        "  SELECT 1 FROM (SELECT `migration_name` FROM `_prisma_migrations`) AS t " +
        "  WHERE t.`migration_name` = ?)",
        newName, oldName, newName);
      renamed += Number(n) || 0;
    }
    console.log(renamed
      ? `Renamed ${renamed} legacy migration record(s) to zero-padded names.`
      : "No legacy migration names found — nothing to rename.");
  }
} finally {
  await prisma.$disconnect();
}
