/**
 * Member skills (profile "Add Skill" / Experience list).
 *
 * Skills are stored in the existing User.expertTags column (a JSON
 * array string, migration 12) so no migration is needed and every
 * existing consumer keeps working: the profile Experience list,
 * Find an Expert search, and the Subject Expert shield/link word
 * matching on blog posts and petitions all read the same list.
 * An entry is either a plain skill ("Web Hosting") or an Add Skill
 * label carrying its level/years ("Figma — Advanced · 5 years");
 * skillName() returns the plain name used for search and matching.
 *
 * Legacy fallback: Account Settings used to save its Subject Matter
 * Expert Tags into User.experience as a comma list. When expertTags
 * is empty and experience still looks like that comma list (short
 * parts, no sentence-ending period — seeded experience sentences
 * end with one), those entries are treated as the member's skills
 * until the next skills save writes them to expertTags.
 */
export function skillName(entry: string): string {
  return String(entry || "").split(/\s+—\s+/)[0].trim();
}

function parseStored(value: unknown): string[] {
  if (Array.isArray(value))
    return value.filter((t): t is string => typeof t === "string" && !!t.trim());
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed))
        return parsed.filter((t) => typeof t === "string" && t.trim());
    } catch {
      /* comma list fallback */
    }
    return value.split(",").map((t) => t.trim()).filter(Boolean);
  }
  return [];
}

export function parseSkills(expertTags: unknown, experience?: unknown): string[] {
  const skills = parseStored(expertTags);
  if (skills.length) return skills;
  if (typeof experience === "string") {
    const text = experience.trim();
    if (text && !text.endsWith(".")) {
      const parts = text.split(/[,;\n]/).map((t) => t.trim()).filter(Boolean);
      if (parts.length && parts.every((t) => t.length <= 40)) return parts;
    }
  }
  return [];
}

/** Validate + de-duplicate a skills list from a profile PATCH body. */
export function cleanSkills(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : String(raw ?? "").split(",");
  const seen = new Set<string>();
  const skills: string[] = [];
  for (const item of list) {
    const skill = String(item).trim();
    if (!skill) continue;
    const key = skillName(skill).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    skills.push(skill);
    if (skills.length >= 30) break;
  }
  return skills;
}
