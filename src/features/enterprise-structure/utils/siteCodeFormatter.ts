// src/features/enterprise-structure/utils/siteCodeFormatter.ts
// Site code format/parse/validate utilities for Enterprise Structure (Module A1)

/**
 * Regex for valid site_code format: {CITY}-{AREA}-{SEQ}
 * - CITY: exactly 3 uppercase letters
 * - AREA: 1–20 alphanumeric characters
 * - SEQ: exactly 2 digits
 * Example: BKK-SILOM-01
 */
export const SITE_CODE_REGEX = /^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$/;

/**
 * Validates whether a given string matches the site_code format.
 */
export function isValidSiteCode(code: string): boolean {
  return SITE_CODE_REGEX.test(code);
}

/**
 * Parses a site_code string into its component parts.
 * Returns null if the code does not match the expected format.
 */
export function parseSiteCode(
  code: string
): { city: string; area: string; sequence: string } | null {
  if (!SITE_CODE_REGEX.test(code)) {
    return null;
  }

  const firstHyphen = code.indexOf('-');
  const lastHyphen = code.lastIndexOf('-');

  const city = code.substring(0, firstHyphen);
  const area = code.substring(firstHyphen + 1, lastHyphen);
  const sequence = code.substring(lastHyphen + 1);

  return { city, area, sequence };
}

/**
 * Formats a site_code from its component parts.
 * The sequence number is zero-padded to 2 digits.
 */
export function formatSiteCode(
  city: string,
  area: string,
  sequence: number
): string {
  const paddedSequence = String(sequence).padStart(2, '0');
  return `${city}-${area}-${paddedSequence}`;
}
