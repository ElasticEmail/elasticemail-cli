/** Formats a Date as RFC 3339 UTC without milliseconds: `YYYY-MM-DDTHH:mm:ssZ`. */
export function formatApiDate(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Normalizes a user-given date for API v5, which takes RFC 3339 UTC
 * date-times ending in Z. A value without a time zone is taken as UTC and
 * gets a Z; a bare date (YYYY-MM-DD) becomes midnight UTC. A value that
 * already has a zone is passed through unchanged.
 */
export function toApiDateTime(value: string): string {
  const v = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v}T00:00:00Z`;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(v)) return v;
  return `${v}Z`;
}
