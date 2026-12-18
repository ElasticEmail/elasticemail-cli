/**
 * Minimal typings for the subset of the Elastic Email REST API v5 used by this
 * CLI. See https://docs.elasticemail.com/docs/api-reference/v5
 */

/**
 * Every successful v5 response is wrapped in this envelope; the client
 * unwraps `data` so commands only ever see the result.
 */
export interface Api5Envelope<T> {
  state?: string;
  data?: T;
  blockers?: unknown[];
  next_steps?: unknown[];
  agent_notes?: unknown[];
  locale?: string;
  meta?: unknown;
  /** Present on list responses. */
  page?: Api5Page;
  poll?: unknown;
}

export interface Api5Page {
  limit: number;
  offset: number;
  has_more: boolean;
  total?: number;
}

/** Body part of a transactional email (v5 EmailBodyType is mixed case). */
export type EmailBodyType = 'Html' | 'PlainText' | 'Amp';

export interface EmailBodyPart {
  ContentType: EmailBodyType;
  Content: string;
  Charset?: string;
}

/** Body part of a template (v5 TemplateBodyType stays upper case: HTML). */
export type TemplateBodyType = 'HTML' | 'PlainText' | 'AMP' | 'CSS';

export interface TemplateBodyPart {
  ContentType: TemplateBodyType;
  Content: string;
  Charset?: string;
}

export interface EmailMergeField {
  Name: string;
  Value?: string;
}

export interface EmailContent {
  Body?: EmailBodyPart[];
  From?: string;
  Subject?: string;
  ReplyTo?: string;
  /** Name of a saved template to use as the message content. */
  TemplateName?: string;
  Merge?: EmailMergeField[];
}

export interface EmailRecipients {
  To: string[];
  CC?: string[];
  BCC?: string[];
}

export interface EmailOptions {
  DelayMinutes?: number;
  PoolName?: string;
  ChannelName?: string;
  TrackOpens?: boolean;
  TrackClicks?: boolean;
}

/** Request body for POST /v5/emails/transactional (TransactionalEmail). */
export interface EmailMessageData {
  Recipients: EmailRecipients;
  Content: EmailContent;
  Options?: EmailOptions;
}

/** Result of an accepted send (EmailSendResult). */
export interface EmailSendResult {
  TransactionId?: string;
  /** Only present when the send has exactly one recipient. */
  MessageId?: string;
}

export type TemplateScope = 'Personal' | 'Global';

/** A single template as returned by GET /v5/templates. */
export interface Template {
  Name: string;
  Subject?: string;
  DateAdded?: string;
  TemplateType?: string;
  TemplateScope?: TemplateScope;
  [key: string]: unknown;
}

export interface ListTemplatesParams {
  limit?: number;
  offset?: number;
  scopeType?: TemplateScope;
  templateTypes?: string[];
}

/**
 * Template types that can be used as email content (`emails send --template`,
 * campaigns). These are also the only types API v5 lists.
 */
export const SENDABLE_TEMPLATE_TYPES = ['RawHTML', 'DragDropEditor', 'TemplateEditor'];

/**
 * Basic account information from GET /v3/account (API v5 has no account
 * endpoint). The response is much larger; we only type the fields we use.
 */
export interface AccountInfo {
  GeneralInfo?: {
    UserName?: string;
    ProductType?: string;
    SupportPlan?: string;
    DateCreated?: string;
    /** Maximum email size, in MB. */
    EmailSizeLimit?: number;
    [key: string]: unknown;
  };
  AdvancedOptions?: {
    /**
     * Account-wide BCC: the API silently BCCs every sent email to these
     * comma-separated address(es). Surfaced in `account info` so users know.
     */
    BccEmail?: string | null;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/** Aggregate sending statistics from GET /v5/statistics (StatisticsSummary). */
export interface AccountStatistics {
  Recipients?: number;
  EmailTotal?: number;
  SmsTotal?: number;
  Delivered?: number;
  Bounced?: number;
  InProgress?: number;
  Opened?: number;
  Clicked?: number;
  Unsubscribed?: number;
  Complaints?: number;
  Inbound?: number;
  ManualCancel?: number;
  NotDelivered?: number;
  [key: string]: number | undefined;
}

export interface StatisticsParams {
  /** RFC 3339 UTC date-time, e.g. 2026-01-01T00:00:00Z. */
  from: string;
  to?: string;
}

export interface PaginationParams {
  limit?: number;
  offset?: number;
}

/** A contact's value for one custom field (v5 sends these as a list). */
export interface ContactCustomField {
  Name: string;
  Value?: string;
}

/** A contact as returned by GET /v5/contacts (ContactDetails). */
export interface Contact {
  Email: string;
  Status?: string;
  FirstName?: string;
  LastName?: string;
  DateAdded?: string;
  DateUpdated?: string;
  StatusChangeDate?: string;
  Source?: string;
  CustomFields?: ContactCustomField[];
  [key: string]: unknown;
}

/** One contact in the POST /v5/contacts body (ContactToAdd). */
export interface ContactPayload {
  Email: string;
  FirstName?: string;
  LastName?: string;
  CustomFields?: ContactCustomField[];
}

/** What happened to one address in POST /v5/contacts (ContactAddition). */
export interface ContactAddition {
  Email: string;
  Outcome?: 'Created' | 'Updated' | 'StatusKept';
  Contact?: Contact;
}

/** A contact list as returned by GET /v5/lists (ListDetails). */
export interface ContactsList {
  Name: string;
  PublicListID?: string;
  DateAdded?: string;
  AllowUnsubscribe?: boolean;
  [key: string]: unknown;
}

/** Request body for POST /v5/lists (ListToAdd). */
export interface ListPayload {
  Name: string;
  AllowUnsubscribe?: boolean;
  Emails?: string[];
}

/** Response of POST /v5/lists (ListContactChanges). */
export interface ListContactChanges {
  List: ContactsList;
  Contacts?: { Email: string; Outcome?: string }[];
}

/** A sender domain as returned by GET /v5/domains (DomainDetails). */
export interface DomainDetail {
  Name: string;
  IsDefault?: boolean;
  RequiresVerification?: boolean;
  HasEverBeenVerified?: boolean;
  Dns?: {
    Spf?: boolean;
    Dkim?: boolean;
    Mx?: boolean;
    Dmarc?: boolean;
  };
  Tracking?: {
    /** None | Http | ExternalHttps | ManagedCertificateHttps | LetsEncryptHttps */
    Type?: string;
    /** Validated | NotValidated | Invalid | Broken */
    Status?: string;
    IsDomainValid?: boolean;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/** Path segment of the typed suppression lists. */
export type SuppressionType = 'bounces' | 'complaints' | 'unsubscribes';

/** A suppression entry as returned by the GET /v5/suppressions endpoints. */
export interface Suppression {
  Email?: string;
  /** Bounced | Unsubscribed | Complained */
  Type?: string;
  FriendlyErrorMessage?: string;
  ErrorCode?: number;
  DateUpdated?: string;
  [key: string]: unknown;
}

export interface ListSuppressionsParams extends PaginationParams {
  /** Narrow to a specific suppression list; omit for all suppressions. */
  type?: SuppressionType;
  /** Substring filter (only supported by the typed sub-lists). */
  search?: string;
}

/** A delivery event as returned by GET /v5/events (EventDetails). */
export interface RecipientEvent {
  TransactionId?: string;
  MessageId?: string;
  From?: string;
  To?: string;
  Subject?: string;
  Type?: string;
  Date?: string;
  ChannelName?: string;
  MessageCategory?: string;
  [key: string]: unknown;
}

export interface ListEventsParams extends PaginationParams {
  /** RFC 3339 UTC date-time ending in Z. */
  from?: string;
  to?: string;
  orderBy?: 'DateDescending' | 'DateAscending';
}

/** A segment as returned by GET /v5/segments. */
export interface Segment {
  Name: string;
  Rule?: string;
  [key: string]: unknown;
}

/** Request body for POST /v5/templates (TemplateToSave). */
export interface TemplatePayload {
  Name: string;
  Subject?: string;
  Body?: TemplateBodyPart[];
  TemplateScope: TemplateScope;
}

/** Recipient targeting for a campaign. */
export interface CampaignRecipientRef {
  ListNames?: string[];
  SegmentNames?: string[];
}

/** One content variant of a campaign (A/X split when multiple). */
export interface CampaignTemplate {
  From: string;
  ReplyTo?: string;
  TemplateName?: string;
  Subject?: string;
}

/**
 * Request body for POST /v5/campaigns (CampaignToSave). Creating a campaign
 * with Status 'Active' starts sending it immediately.
 */
export interface Campaign {
  Name: string;
  Status: 'Draft' | 'Active';
  Recipients: CampaignRecipientRef;
  Content?: CampaignTemplate[];
}

/** Full template detail from GET /v5/templates/{templateName}. */
export interface TemplateDetail extends Template {
  Body?: TemplateBodyPart[];
  [key: string]: unknown;
}

/** A recipient that was not delivered (EmailRecipientFailure). */
export interface EmailRecipientFailure {
  Address: string;
  /** Suppressed | NotDelivered */
  Reason?: string;
  Error?: string;
}

/** Delivery status of a send, from GET /v5/emails/{transactionId}/status. */
export interface EmailJobStatus {
  TransactionId?: string;
  /** Submitted | InProgress | Complete */
  Progress?: string;
  RecipientCount?: number;
  PendingCount?: number;
  DeliveredCount?: number;
  FailedCount?: number;
  OpenedCount?: number;
  ClickedCount?: number;
  UnsubscribedCount?: number;
  AbuseReportCount?: number;
  Failed?: EmailRecipientFailure[];
  /** Only with includeRecipients=true. */
  Recipients?: Record<string, string[]>;
  /** Only with includeMessageIds=true. */
  MessageIds?: string[];
  [key: string]: unknown;
}

export interface EmailStatusOptions {
  includeRecipients?: boolean;
  includeMessageIds?: boolean;
}

/** Result of a single email verification, POST /v5/verifications/{email}. */
export interface EmailValidationResult {
  Account?: string;
  Domain?: string;
  Email?: string;
  SuggestedSpelling?: string;
  /** None | Valid | Unknown | Risky | Invalid */
  Result?: string;
  Reason?: string;
  DateAdded?: string;
  [key: string]: unknown;
}
