import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios';
import { toApiError } from './errors.js';
import type {
  AccountInfo,
  AccountStatistics,
  Api5Envelope,
  Campaign,
  Contact,
  ContactAddition,
  ContactPayload,
  ContactsList,
  DomainDetail,
  EmailJobStatus,
  EmailMessageData,
  EmailSendResult,
  EmailStatusOptions,
  EmailValidationResult,
  ListContactChanges,
  ListEventsParams,
  ListPayload,
  ListSuppressionsParams,
  ListTemplatesParams,
  PaginationParams,
  RecipientEvent,
  Segment,
  StatisticsParams,
  Suppression,
  SuppressionType,
  Template,
  TemplateDetail,
  TemplatePayload,
} from './types.js';

export const DEFAULT_BASE_URL = 'https://api.elasticemail.com/v5';
/**
 * Undocumented override of the API base URL, for testing the CLI against a
 * local mock server. Not part of the public contract.
 */
const BASE_URL_ENV_VAR = 'ELASTIC_EMAIL_API_URL';
const API_KEY_HEADER = 'X-Auth-Token';
/** Header the legacy v3 API accepts; only used by getAccount(). */
const V3_API_KEY_HEADER = 'X-ElasticEmail-ApiKey';

export interface ElasticEmailClientOptions {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
}

/**
 * Returns the `data` of a v5 success envelope
 * (`{ state, data, blockers, next_steps, agent_notes, locale, meta, page? }`).
 * A body that is not an envelope is returned as is.
 */
export function unwrapEnvelope<T>(body: unknown): T | undefined {
  if (body && typeof body === 'object' && !Array.isArray(body) && 'data' in body) {
    return (body as Api5Envelope<T>).data ?? undefined;
  }
  return (body ?? undefined) as T | undefined;
}

/**
 * Thin, typed wrapper over the Elastic Email REST API v5 using axios.
 *
 * We use axios directly (rather than the generated `@elasticemail/elasticemail-client`)
 * for full control over error normalization and to guarantee that the API key
 * header is never echoed into logs or error output.
 */
export class ElasticEmailClient {
  private readonly http: AxiosInstance;
  private readonly apiKey: string;
  /** v3 base, derived from the v5 base — only used by getAccount(). */
  private readonly v3BaseUrl: string;

  constructor(options: ElasticEmailClientOptions) {
    const baseUrl = options.baseUrl ?? process.env[BASE_URL_ENV_VAR] ?? DEFAULT_BASE_URL;
    this.apiKey = options.apiKey;
    this.v3BaseUrl = baseUrl.replace(/\/v5\/?$/, '/v3');
    this.http = axios.create({
      baseURL: baseUrl,
      timeout: options.timeoutMs ?? 30_000,
      headers: {
        [API_KEY_HEADER]: options.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
    });
  }

  /** Performs a request and returns the envelope's `data`. Errors become ApiError. */
  private async call<T>(config: AxiosRequestConfig): Promise<T | undefined> {
    try {
      const res = await this.http.request<unknown>(config);
      return unwrapEnvelope<T>(res.data);
    } catch (err) {
      throw toApiError(err);
    }
  }

  private async callList<T>(config: AxiosRequestConfig): Promise<T[]> {
    const data = await this.call<T[]>(config);
    return Array.isArray(data) ? data : [];
  }

  /** Sends a transactional email. POST /emails/transactional */
  async sendTransactional(data: EmailMessageData): Promise<EmailSendResult> {
    return (
      (await this.call<EmailSendResult>({
        method: 'POST',
        url: '/emails/transactional',
        data,
      })) ?? {}
    );
  }

  /** Lists templates. GET /templates */
  async listTemplates(params: ListTemplatesParams = {}): Promise<Template[]> {
    return this.callList<Template>({
      method: 'GET',
      url: '/templates',
      params: {
        limit: params.limit,
        offset: params.offset,
        // v5 lists both scopes when scopeType is omitted; the CLI keeps its
        // v4 behaviour of listing Personal templates unless asked otherwise.
        scopeType: params.scopeType ?? 'Personal',
        templateTypes: params.templateTypes,
      },
      // Arrays serialize as repeated params (templateTypes=A&templateTypes=B).
      paramsSerializer: { indexes: null },
    });
  }

  /**
   * Loads basic account information. This is the one v3 call in the CLI —
   * API v5 (like v4) has no account endpoint. The v3 base is derived from the
   * v5 base (`/v5` -> `/v3`), and v3 does not accept v5's X-Auth-Token, so
   * this request alone sends the key in the X-ElasticEmail-ApiKey header.
   * The v3 body is not a v5 envelope, so it is returned as is.
   */
  async getAccount(): Promise<AccountInfo> {
    try {
      const res = await this.http.get<AccountInfo>(`${this.v3BaseUrl}/account`, {
        transformRequest: [
          (data, headers) => {
            headers.delete(API_KEY_HEADER);
            headers.set(V3_API_KEY_HEADER, this.apiKey);
            return data;
          },
        ],
      });
      return res.data ?? {};
    } catch (err) {
      throw toApiError(err);
    }
  }

  /** Loads aggregate sending statistics. GET /statistics */
  async getStatistics(params: StatisticsParams): Promise<AccountStatistics> {
    return (
      (await this.call<AccountStatistics>({
        method: 'GET',
        url: '/statistics',
        params: { from: params.from, to: params.to },
      })) ?? {}
    );
  }

  /** Loads the delivery status of a send. GET /emails/{transactionId}/status */
  async getEmailStatus(
    transactionId: string,
    options: EmailStatusOptions = {},
  ): Promise<EmailJobStatus> {
    return (
      (await this.call<EmailJobStatus>({
        method: 'GET',
        url: `/emails/${encodeURIComponent(transactionId)}/status`,
        params: {
          includeRecipients: options.includeRecipients || undefined,
          includeMessageIds: options.includeMessageIds || undefined,
        },
      })) ?? {}
    );
  }

  /**
   * Lists contacts. GET /contacts. API v5 has no rule filter here, so a
   * segment's contacts cannot be listed (see `segments contacts`).
   */
  async listContacts(params: PaginationParams = {}): Promise<Contact[]> {
    return this.callList<Contact>({ method: 'GET', url: '/contacts', params });
  }

  /** Loads a single segment (name + rule). GET /segments/{segmentName} */
  async getSegment(name: string): Promise<Segment> {
    return (await this.call<Segment>({
      method: 'GET',
      url: `/segments/${encodeURIComponent(name)}`,
    })) as Segment;
  }

  /** Loads a single contact. GET /contacts/{email} */
  async getContact(email: string): Promise<Contact> {
    return (await this.call<Contact>({
      method: 'GET',
      url: `/contacts/${encodeURIComponent(email)}`,
    })) as Contact;
  }

  /**
   * Adds (or updates) contacts, optionally adding them to lists.
   * POST /contacts with body `{ Contacts, ListNames }`.
   */
  async addContacts(contacts: ContactPayload[], listNames?: string[]): Promise<ContactAddition[]> {
    const data = await this.call<{ Contacts?: ContactAddition[] }>({
      method: 'POST',
      url: '/contacts',
      data: {
        Contacts: contacts,
        ...(listNames && listNames.length > 0 ? { ListNames: listNames } : {}),
      },
    });
    return Array.isArray(data?.Contacts) ? data.Contacts : [];
  }

  /** Deletes a contact. DELETE /contacts/{email} */
  async deleteContact(email: string): Promise<void> {
    await this.call({ method: 'DELETE', url: `/contacts/${encodeURIComponent(email)}` });
  }

  /** Lists contact lists. GET /lists */
  async listLists(params: PaginationParams = {}): Promise<ContactsList[]> {
    return this.callList<ContactsList>({ method: 'GET', url: '/lists', params });
  }

  /** Creates a contact list. POST /lists — returns the list and per-address outcomes. */
  async createList(payload: ListPayload): Promise<ListContactChanges> {
    return (await this.call<ListContactChanges>({
      method: 'POST',
      url: '/lists',
      data: payload,
    })) as ListContactChanges;
  }

  /** Deletes a contact list. DELETE /lists/{listName} */
  async deleteList(name: string): Promise<void> {
    await this.call({ method: 'DELETE', url: `/lists/${encodeURIComponent(name)}` });
  }

  /** Lists sender domains. GET /domains */
  async listDomains(params: PaginationParams = {}): Promise<DomainDetail[]> {
    return this.callList<DomainDetail>({ method: 'GET', url: '/domains', params });
  }

  /** Loads a single domain with verification details. GET /domains/{domain} */
  async getDomain(domain: string): Promise<DomainDetail> {
    return (await this.call<DomainDetail>({
      method: 'GET',
      url: `/domains/${encodeURIComponent(domain)}`,
    })) as DomainDetail;
  }

  /** Lists suppressions, optionally narrowed to one type. GET /suppressions[/...] */
  async listSuppressions(params: ListSuppressionsParams = {}): Promise<Suppression[]> {
    const url = params.type ? `/suppressions/${params.type}` : '/suppressions';
    return this.callList<Suppression>({
      method: 'GET',
      url,
      params: {
        limit: params.limit,
        offset: params.offset,
        // `search` is only supported by the typed sub-lists.
        ...(params.type && params.search ? { search: params.search } : {}),
      },
    });
  }

  /** Adds addresses to a suppression list. POST /suppressions/{type} with `{ Emails }` */
  async addSuppressions(type: SuppressionType, emails: string[]): Promise<Suppression[]> {
    const data = await this.call<{ Items?: Suppression[] }>({
      method: 'POST',
      url: `/suppressions/${type}`,
      data: { Emails: emails },
    });
    return Array.isArray(data?.Items) ? data.Items : [];
  }

  /**
   * Removes an address from suppressions. DELETE /suppressions/{email}?humanApproved=true
   *
   * v5 refuses the removal (409 suppression_removal_requires_approval) unless
   * humanApproved=true. Pass `humanApproved: true` only after a person has
   * approved this removal; the API cannot verify it.
   */
  async deleteSuppression(email: string, options: { humanApproved: boolean }): Promise<void> {
    await this.call({
      method: 'DELETE',
      url: `/suppressions/${encodeURIComponent(email)}`,
      params: options.humanApproved ? { humanApproved: true } : undefined,
    });
  }

  /** Lists delivery events. GET /events */
  async listEvents(params: ListEventsParams = {}): Promise<RecipientEvent[]> {
    return this.callList<RecipientEvent>({ method: 'GET', url: '/events', params });
  }

  /** Lists segments. GET /segments */
  async listSegments(params: PaginationParams = {}): Promise<Segment[]> {
    return this.callList<Segment>({ method: 'GET', url: '/segments', params });
  }

  /** Lists the contacts belonging to a list. GET /lists/{listName}/contacts */
  async getListContacts(listName: string, params: PaginationParams = {}): Promise<Contact[]> {
    return this.callList<Contact>({
      method: 'GET',
      url: `/lists/${encodeURIComponent(listName)}/contacts`,
      params,
    });
  }

  /** Creates a template. POST /templates */
  async createTemplate(payload: TemplatePayload): Promise<TemplateDetail> {
    return (await this.call<TemplateDetail>({
      method: 'POST',
      url: '/templates',
      data: payload,
    })) as TemplateDetail;
  }

  /**
   * Creates a campaign. POST /campaigns. With Status 'Active' the campaign
   * starts sending immediately — this is how the CLI sends to a list/segment.
   */
  async createCampaign(campaign: Campaign): Promise<Campaign> {
    return (await this.call<Campaign>({
      method: 'POST',
      url: '/campaigns',
      data: campaign,
    })) as Campaign;
  }

  /** Loads a single template with its body. GET /templates/{templateName} */
  async getTemplate(name: string): Promise<TemplateDetail> {
    return (await this.call<TemplateDetail>({
      method: 'GET',
      url: `/templates/${encodeURIComponent(name)}`,
    })) as TemplateDetail;
  }

  /** Deletes a template. DELETE /templates/{templateName} */
  async deleteTemplate(name: string): Promise<void> {
    await this.call({ method: 'DELETE', url: `/templates/${encodeURIComponent(name)}` });
  }

  /** Lists past single-email verification results. GET /verifications */
  async listVerifications(params: PaginationParams = {}): Promise<EmailValidationResult[]> {
    return this.callList<EmailValidationResult>({ method: 'GET', url: '/verifications', params });
  }

  /** Verifies a single email address (synchronous). POST /verifications/{email} */
  async verifyEmail(email: string): Promise<EmailValidationResult> {
    return (
      (await this.call<EmailValidationResult>({
        method: 'POST',
        url: `/verifications/${encodeURIComponent(email)}`,
      })) ?? {}
    );
  }

  /**
   * Cheap connectivity/auth probe used by `auth status`. Requests a single
   * template; any 2xx means the key is valid and the API is reachable.
   */
  async testConnection(): Promise<boolean> {
    await this.call({ method: 'GET', url: '/templates', params: { limit: 1 } });
    return true;
  }
}

/** Convenience factory. */
export function createClient(apiKey: string, baseUrl?: string): ElasticEmailClient {
  return new ElasticEmailClient({ apiKey, baseUrl });
}
