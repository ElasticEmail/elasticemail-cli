import {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from 'axios';
import { describe, expect, it } from 'vitest';
import { ElasticEmailClient, unwrapEnvelope } from '../src/api/client.js';
import { ApiError, extractApiProblem, formatApiError, toApiError } from '../src/api/errors.js';
import { toErrorPayload } from '../src/lib/error-json.js';

const BASE = 'https://api.example.test/v5';
const KEY = 'TESTKEY-00000000';

function envelope<T>(data: T, extra: Record<string, unknown> = {}) {
  return {
    state: 'Complete',
    data,
    blockers: [],
    next_steps: [],
    agent_notes: [],
    locale: 'en',
    meta: {},
    ...extra,
  };
}

interface Captured {
  config?: InternalAxiosRequestConfig;
}

/** Client whose axios instance answers from `respond` instead of the network. */
function clientWith(
  respond: (config: InternalAxiosRequestConfig) => { status: number; data: unknown },
  captured: Captured = {},
): ElasticEmailClient {
  const client = new ElasticEmailClient({ apiKey: KEY, baseUrl: BASE });
  const adapter: AxiosAdapter = async (config) => {
    captured.config = config;
    const { status, data } = respond(config);
    const response = { data, status, statusText: '', headers: {}, config, request: {} };
    if (status >= 400) {
      throw new AxiosError(`HTTP ${status}`, 'ERR_BAD_RESPONSE', config, {}, response);
    }
    return response;
  };
  (client as unknown as { http: { defaults: { adapter: AxiosAdapter } } }).http.defaults.adapter =
    adapter;
  return client;
}

const header = (config: InternalAxiosRequestConfig | undefined, name: string) =>
  AxiosHeaders.from(config?.headers ?? {}).get(name);

describe('unwrapEnvelope', () => {
  it('returns data of a v5 envelope', () => {
    expect(unwrapEnvelope(envelope({ TransactionId: 't1' }))).toEqual({ TransactionId: 't1' });
    expect(
      unwrapEnvelope(envelope([1, 2], { page: { limit: 2, offset: 0, has_more: true } })),
    ).toEqual([1, 2]);
  });

  it('returns undefined for a data-less envelope (e.g. a delete)', () => {
    expect(unwrapEnvelope(envelope(null))).toBeUndefined();
  });

  it('passes a non-envelope body through', () => {
    expect(unwrapEnvelope([{ a: 1 }])).toEqual([{ a: 1 }]);
    expect(unwrapEnvelope({ GeneralInfo: {} })).toEqual({ GeneralInfo: {} });
  });
});

describe('ElasticEmailClient (v5 wire format)', () => {
  it('sends X-Auth-Token and unwraps the send result', async () => {
    const captured: Captured = {};
    const client = clientWith(
      () => ({ status: 202, data: envelope({ TransactionId: 'tx', MessageId: 'msg' }) }),
      captured,
    );
    const result = await client.sendTransactional({
      Recipients: { To: ['a@example.com'] },
      Content: { From: 'me@example.com', Body: [{ ContentType: 'Html', Content: '<b>x</b>' }] },
    });
    expect(result).toEqual({ TransactionId: 'tx', MessageId: 'msg' });
    expect(captured.config?.method).toBe('post');
    expect(captured.config?.url).toBe('/emails/transactional');
    expect(header(captured.config, 'X-Auth-Token')).toBe(KEY);
    expect(header(captured.config, 'X-ElasticEmail-ApiKey')).toBeUndefined();
  });

  it('unwraps list envelopes and falls back to [] without data', async () => {
    const rows = [{ Name: 'a' }, { Name: 'b' }];
    expect(await clientWith(() => ({ status: 200, data: envelope(rows) })).listLists()).toEqual(
      rows,
    );
    expect(await clientWith(() => ({ status: 200, data: envelope(null) })).listLists()).toEqual([]);
  });

  it('posts contacts as { Contacts, ListNames } and returns the additions', async () => {
    const captured: Captured = {};
    const additions = [
      { Email: 'a@example.com', Outcome: 'Created', Contact: { Email: 'a@example.com' } },
    ];
    const client = clientWith(
      () => ({ status: 200, data: envelope({ Contacts: additions }) }),
      captured,
    );
    expect(await client.addContacts([{ Email: 'a@example.com' }], ['News'])).toEqual(additions);
    expect(JSON.parse(captured.config?.data as string)).toEqual({
      Contacts: [{ Email: 'a@example.com' }],
      ListNames: ['News'],
    });
    expect(captured.config?.params).toBeUndefined();
  });

  it('sends humanApproved=true on suppression delete only when approved', async () => {
    const captured: Captured = {};
    const client = clientWith(() => ({ status: 200, data: envelope({}) }), captured);
    await client.deleteSuppression('a@example.com', { humanApproved: true });
    expect(captured.config?.method).toBe('delete');
    expect(captured.config?.params).toEqual({ humanApproved: true });
    await client.deleteSuppression('a@example.com', { humanApproved: false });
    expect(captured.config?.params).toBeUndefined();
  });

  it('calls v3 /account with the v3 header only', async () => {
    const captured: Captured = {};
    const client = clientWith(
      () => ({ status: 200, data: { GeneralInfo: { UserName: 'me' } } }),
      captured,
    );
    expect(await client.getAccount()).toEqual({ GeneralInfo: { UserName: 'me' } });
    expect(captured.config?.url).toBe('https://api.example.test/v3/account');
    expect(header(captured.config, 'X-ElasticEmail-ApiKey')).toBe(KEY);
    expect(header(captured.config, 'X-Auth-Token')).toBeUndefined();
  });

  it('turns a problem+json response into an ApiError with code and detail', async () => {
    const client = clientWith(() => ({
      status: 400,
      data: {
        type: 'https://elasticemail.com/developers/api/errors/validation_failed',
        title: 'One or more request values are missing or invalid.',
        status: 400,
        detail: 'Subject is required.',
        code: 'validation_failed',
        request_id: 'r1',
        blockers: [],
        next_steps: [],
      },
    }));
    const err = await client.listLists().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 400,
      code: 'validation_failed',
      detail: 'Subject is required.',
    });
    expect(formatApiError(err)).toBe(
      'Elastic Email API returned HTTP 400. (validation_failed: Subject is required.)',
    );
  });

  it('never leaks the API key into the error', async () => {
    const client = clientWith(() => ({
      status: 401,
      data: { title: 'Bad key', code: 'unauthenticated' },
    }));
    const err = await client.testConnection().catch((e: unknown) => e);
    expect(JSON.stringify(err)).not.toContain(KEY);
    expect(formatApiError(err)).not.toContain(KEY);
  });
});

describe('problem+json parsing', () => {
  it('prefers detail, then title, then the old Error field', () => {
    expect(extractApiProblem({ detail: 'd', title: 't', code: 'c' })).toEqual({
      message: 'd',
      code: 'c',
    });
    expect(extractApiProblem({ title: 't' })).toEqual({ message: 't', code: undefined });
    expect(extractApiProblem({ Error: 'old' })).toEqual({ message: 'old', code: undefined });
    expect(extractApiProblem('plain text')).toEqual({ message: 'plain text' });
    expect(extractApiProblem(undefined)).toEqual({});
  });

  const axiosError = (status: number, data: unknown) =>
    new AxiosError(
      'x',
      'ERR',
      undefined,
      {},
      {
        status,
        data,
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
      },
    );

  it('treats 401 and a plain forbidden 403 as a rejected key', () => {
    expect(toApiError(axiosError(401, { code: 'unauthenticated' })).message).toContain(
      'Authentication failed',
    );
    expect(toApiError(axiosError(403, { code: 'forbidden' })).message).toContain(
      'Authentication failed',
    );
  });

  it('does not call a plan/sender 403 a rejected key', () => {
    const err = toApiError(axiosError(403, { code: 'sender_not_verified', detail: 'Verify it.' }));
    expect(err.message).toBe('Elastic Email API returned HTTP 403.');
    expect(formatApiError(err)).toContain('sender_not_verified: Verify it.');
  });

  it('keeps 429 a plain API error with its code', () => {
    const err = toApiError(
      axiosError(429, { code: 'rate_limited', title: 'Too many requests; wait before retrying.' }),
    );
    expect(err).toMatchObject({ status: 429, code: 'rate_limited' });
  });

  it('adds apiCode to the --json error body when the CLI error carries one', () => {
    const cliError = Object.assign(new Error('Elastic Email API returned HTTP 400.'), {
      oclif: { exit: 4 },
      apiCode: 'validation_failed',
    });
    expect(toErrorPayload(cliError)).toEqual({
      error: {
        code: 'api_error',
        exitCode: 4,
        message: 'Elastic Email API returned HTTP 400.',
        apiCode: 'validation_failed',
      },
    });
  });
});
