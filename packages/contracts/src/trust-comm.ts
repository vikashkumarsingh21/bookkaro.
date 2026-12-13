export type NotificationChannel = 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP' | 'PUSH';

export type DeliveryState =
  | 'QUEUED'
  | 'PROCESSING'
  | 'ACCEPTED_BY_VENDOR'
  | 'CONFIRMED_DELIVERED'
  | 'RETRYING'
  | 'PERMANENTLY_FAILED'
  | 'SUPPRESSED'
  | 'BLOCKED_BY_CONFIG'
  | 'AMBIGUOUS_RESULT';

export type SupportMessageAudience =
  | 'CUSTOMER_AND_SUPPORT'
  | 'PROVIDER_AND_SUPPORT'
  | 'SHARED_ALL_PARTIES'
  | 'INTERNAL_SUPPORT_ONLY';

export interface CreateReviewDto {
  rating: number;
  reviewText: string;
  authorAlias?: string;
}

export interface ReplyReviewDto {
  expectedReplyVersion: number;
  replyText: string;
}

export interface ReportReviewDto {
  reason: string;
}

export interface ModerateReviewDto {
  expectedVersion: number;
  action: 'HIDE' | 'RESTORE';
  reason: string;
}

export interface AppealReviewDto {
  reason: string;
}

export interface CreateTicketMessageDto {
  audience: SupportMessageAudience;
  body: string;
  attachmentObjectKey?: string | null;
}

export interface TrustActionDto {
  expectedVersion: number;
  reason: string;
}
