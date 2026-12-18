import { describe, expect, it } from 'vitest';
import { formatApiDate, toApiDateTime } from '../src/lib/dates.js';

describe('formatApiDate', () => {
  it('formats RFC 3339 UTC without milliseconds', () => {
    expect(formatApiDate(new Date('2026-01-02T03:04:05.678Z'))).toBe('2026-01-02T03:04:05Z');
  });
});

describe('toApiDateTime', () => {
  it('adds Z to a date-time without a zone', () => {
    expect(toApiDateTime('2026-06-01T00:00:00')).toBe('2026-06-01T00:00:00Z');
  });
  it('turns a bare date into midnight UTC', () => {
    expect(toApiDateTime('2026-06-01')).toBe('2026-06-01T00:00:00Z');
  });
  it('keeps a value that already has a zone', () => {
    expect(toApiDateTime('2026-06-01T00:00:00Z')).toBe('2026-06-01T00:00:00Z');
    expect(toApiDateTime('2026-06-01T00:00:00+02:00')).toBe('2026-06-01T00:00:00+02:00');
  });
});
