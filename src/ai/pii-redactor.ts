export const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

/**
 * Matches Vietnamese and international phone numbers on a single line (never
 * crossing newlines) including `(+84) 912 345 678`, `+84 9 1234 5678`, and
 * `0987.654.321`. Non-phone numbers (dates, VND amounts) are filtered out.
 */
export const PHONE_REGEX =
  /(?<!\d)(?:\(\+\d{1,3}\)[ \t.-]?|\+\d{1,3}[ \t.-]?)?(?:\(?\d{1,4}\)?[ \t.-]?){2,5}\d{2,4}(?!\d)/g;

const THOUSANDS_GROUPED_REGEX = /^\d{1,3}(?:\.\d{3})+$/;
const DATE_RANGE_REGEX =
  /^(?:\d{4}\.\d{2}|\d{2}\.\d{4})\s*-\s*(?:\d{4}\.\d{2}|\d{2}\.\d{4})$/;

export function isLikelyPhoneNumber(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (
    THOUSANDS_GROUPED_REGEX.test(trimmed) ||
    DATE_RANGE_REGEX.test(trimmed)
  ) {
    return false;
  }
  const digits = trimmed.replaceAll(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
}

/**
 * Redacts email addresses and phone numbers before sending text to an external
 * LLM or embedding model (NFR-11).
 */
export function redactPii(text: string): string {
  const withoutEmails = text.replace(EMAIL_REGEX, '[EMAIL]');
  return withoutEmails.replace(PHONE_REGEX, (match) =>
    isLikelyPhoneNumber(match) ? '[PHONE]' : match,
  );
}
