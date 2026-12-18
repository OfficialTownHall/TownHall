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

if (!process.env.DATABASE_URL) {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  try {
    const env = fs.readFileSync(path.join(root, ".env"), "utf8");
    const m = /^DATABASE_URL\s*=\s*"?([^"\n]+)"?\s*$/m.exec(env);
    if (m) process.env.DATABASE_URL = m[1].trim();
  } catch { /* no .env — PrismaClient will report the missing URL */ }
}

const { PrismaClient } = await import("@prisma/client");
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
