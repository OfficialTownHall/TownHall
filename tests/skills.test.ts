/** Profile skills tests. Run: npm run test:skills
 *  Add Skill replaced Subject Matter Expert Tags; skills are stored
 *  in the existing expertTags column (lib/skills.ts). Covers parsing
 *  stored values, the legacy Account Settings comma-list fallback in
 *  `experience`, skill-name extraction for search/matching, and
 *  de-duplication on save. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSkills, cleanSkills, skillName } from "../lib/skills";

test("parseSkills reads the stored JSON array", () => {
  assert.deepEqual(
    parseSkills(JSON.stringify(["Web Hosting", "Figma — Advanced · 5 years"])),
    ["Web Hosting", "Figma — Advanced · 5 years"]
  );
  assert.deepEqual(parseSkills(["WordPress"]), ["WordPress"]);
  assert.deepEqual(parseSkills("WordPress, PHP"), ["WordPress", "PHP"]);
  assert.deepEqual(parseSkills(null), []);
});

test("parseSkills falls back to the legacy account-settings comma list", () => {
  assert.deepEqual(parseSkills(null, "WordPress, Web Design"), [
    "WordPress",
    "Web Design",
  ]);
  // Seeded experience sentences are not skills.
  assert.deepEqual(
    parseSkills(null, "Web hosting, cooperative governance, and community building."),
    []
  );
  // Stored skills win over the legacy list.
  assert.deepEqual(parseSkills('["Figma"]', "WordPress, Web Design"), ["Figma"]);
});

test("skillName strips the level/years suffix for search and matching", () => {
  assert.equal(skillName("Figma — Advanced · 5 years"), "Figma");
  assert.equal(skillName("Web Hosting"), "Web Hosting");
});

test("cleanSkills trims and de-duplicates by skill name", () => {
  assert.deepEqual(
    cleanSkills([" Figma — Advanced ", "figma", "WordPress", ""]),
    ["Figma — Advanced", "WordPress"]
  );
  assert.deepEqual(cleanSkills("WordPress, PHP, wordpress"), ["WordPress", "PHP"]);
});
