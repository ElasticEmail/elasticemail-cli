import { AxiosError } from 'axios';

/**
 * Normalized API error. Carries only safe-to-display information — never the
 * request headers (which contain the API key) or the raw axios config.
 */
export class ApiError extends Error {
  readonly status?: number;
  readonly detail?: string;
  /**
   * Stable machine-readable reason from an API v5 problem+json body
   * (e.g. `validation_failed`, `rate_limited`). Absent for network errors and
   * for bodies without a code.
   */
  readonly code?: string;

  constructor(message: string, status?: number, detail?: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
    this.code = code;
  }
}

/**
 * Formats any error for display, appending the API's own error code and
 * message when available, e.g.
 * `Elastic Email API returned HTTP 400. (validation_failed: Subject is required.)`.
 */
export function formatApiError(err: unknown): string {
  if (err instanceof ApiError) {
    const extra = [err.code, err.detail].filter(Boolean).join(': ');
    return extra ? `${err.message} (${extra})` : err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

/**
 * Best-effort extraction of a human message and code from an error body.
 * API v5 returns RFC 9457 problem+json: the message is `detail`, then
 * `title`, and `code` is the stable reason. The older `Error` / `message`
 * shapes (the v3 call behind `account info`, proxies) are still read.
 */
export function extractApiProblem(data: unknown): { message?: string; code?: string } {
  if (typeof data === 'string') return { message: nonEmpty(data) };
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    return {
      message:
        nonEmpty(obj.detail) ??
        nonEmpty(obj.title) ??
        nonEmpty(obj.Error) ??
        nonEmpty(obj.error) ??
        nonEmpty(obj.message) ??
        nonEmpty(obj.Message),
      code: nonEmpty(obj.code),
    };
  }
  return {};
}

/**
 * Converts any thrown value from an axios call into a clean {@link ApiError}.
 * Deliberately avoids surfacing request headers/config so the API key is never
 * leaked into logs or error output.
 */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;

  if (err instanceof AxiosError) {
    const status = err.response?.status;
    const { message: apiMessage, code } = extractApiProblem(err.response?.data);

    // v5 also answers 403 for plan/sender limits (sender_not_verified,
    // daily_send_limit_reached, ...): only a 401, or a 403 without a more
    // specific code than `forbidden`, is a rejected key.
    if (status === 401 || (status === 403 && (!code || code === 'forbidden'))) {
      return new ApiError(
        'Authentication failed — the API key was rejected (HTTP ' + status + ').',
        status,
        apiMessage,
        code,
      );
    }
    if (status) {
      return new ApiError(`Elastic Email API returned HTTP ${status}.`, status, apiMessage, code);
    }
    // Network-level failure (DNS, timeout, connection refused, ...).
    return new ApiError(`Request to Elastic Email failed: ${err.code ?? err.message}`);
  }

  if (err instanceof Error) {
    return new ApiError(err.message);
  }
  return new ApiError('Unknown error while contacting Elastic Email.');
}
