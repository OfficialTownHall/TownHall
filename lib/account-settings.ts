import { createHash, randomInt } from "crypto";

/**
 * Shared validation for the account-settings pages
 * (account-settings.html + the security.html Account Recovery modal).
 * The browser wiring mirrors these rules for inline errors; the API
 * routes enforce them.
 */

// 3-30 chars, letters/digits plus . _ -, starting alphanumeric. The
// username forms the profile address (townhall.webhosting.coop/<name>)
// and is accepted as a sign-in identity, so "@" is not allowed.
export const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{2,29}$/;
export const USERNAME_MESSAGE =
  "Username must be 3-30 characters: letters, numbers, dots, underscores or dashes, starting with a letter or number.";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Digits with spaces, brackets, dashes, dots or a leading + (the
// account-settings.html tooltip), 7-20 characters, at least 7 digits.
export const PHONE_RE = /^\+?[\d\s().-]{7,20}$/;
export function isValidPhone(v: string): boolean {
  return PHONE_RE.test(v) && v.replace(/\D/g, "").length >= 7;
}

export const URL_RE = /^https?:\/\/\S+$/i;
export const URL_MESSAGE =
  "Enter a valid URL, starting with http:// or https://.";

export const RECOVERY_TYPES = ["email", "sms", "backup-codes"] as const;
export type RecoveryType = (typeof RECOVERY_TYPES)[number];

/** Derive a starting username from an email prefix (registration). */
export function usernameBaseFromEmail(email: string): string {
  let base = email
    .split("@")[0]
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[^a-z0-9]+/, "")
    .slice(0, 24)
    .replace(/[._-]+$/, "");
  if (base.length < 3) base = (base + "member").slice(0, 24);
  return base;
}

/* ---------------- backup recovery codes ----------------
 * Generated in the Account Recovery modal, shown once, and stored
 * only as sha256 hashes (RecoveryCode). Regenerating deletes the
 * previous set, so old codes stop working immediately. There is no
 * sign-in/recovery flow consuming them yet — email/SMS recovery and
 * code-based recovery activate when those transports are connected;
 * the hashes are ready for that check (hashRecoveryCode). */

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L

export function generateRecoveryCodes(count = 10): string[] {
  const codes: string[] = [];
  while (codes.length < count) {
    const groups: string[] = [];
    for (let g = 0; g < 3; g++) {
      let group = "";
      for (let i = 0; i < 4; i++)
        group += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      groups.push(group);
    }
    const code = groups.join("-");
    if (!codes.includes(code)) codes.push(code);
  }
  return codes;
}

/** Normalise (case/dashes/spaces-insensitive) then sha256. */
export function hashRecoveryCode(code: string): string {
  const normalised = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return createHash("sha256").update(normalised).digest("hex");
}
