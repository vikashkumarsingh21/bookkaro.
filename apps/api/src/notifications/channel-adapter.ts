import type { DeliveryState, NotificationChannel } from '@bookkaro/contracts';

export interface ExternalSendInput {
  logicalDeliveryKey: string;
  channel: NotificationChannel;
  recipientContact: string | null;
  title: string;
  body: string;
  correlationId: string;
}

export interface ExternalSendResult {
  state: Extract<
    DeliveryState,
    'ACCEPTED_BY_VENDOR' | 'RETRYING' | 'PERMANENTLY_FAILED' | 'BLOCKED_BY_CONFIG' | 'AMBIGUOUS_RESULT'
  >;
  vendorReference: string | null;
  errorClass: string | null;
}

export interface NotificationChannelAdapter {
  readonly channel: NotificationChannel;
  readonly configured: boolean;
  send(input: ExternalSendInput): Promise<ExternalSendResult>;
}

export class UnconfiguredChannelAdapter implements NotificationChannelAdapter {
  readonly configured = false;
  constructor(public readonly channel: NotificationChannel) {}

  async send(): Promise<ExternalSendResult> {
    return {
      state: 'BLOCKED_BY_CONFIG',
      vendorReference: null,
      errorClass: 'CHANNEL_NOT_CONFIGURED',
    };
  }
}

/**
 * Isolated local/sandbox transport for development & automated tests only.
 * Never treated as live SMS/email delivery.
 */
export class LocalSandboxTransport implements NotificationChannelAdapter {
  readonly configured = true;
  public readonly sentMessages: ExternalSendInput[] = [];

  constructor(public readonly channel: NotificationChannel) {}

  async send(input: ExternalSendInput): Promise<ExternalSendResult> {
    if (!input.recipientContact) {
      return {
        state: 'PERMANENTLY_FAILED',
        vendorReference: null,
        errorClass: 'MISSING_RECIPIENT_CONTACT',
      };
    }
    this.sentMessages.push(input);
    return {
      state: 'ACCEPTED_BY_VENDOR',
      vendorReference: `sandbox-${this.channel.toLowerCase()}-${this.sentMessages.length}`,
      errorClass: null,
    };
  }
}
