export type TemplateEventType =
  | 'BookingRequested'
  | 'BookingConfirmed'
  | 'BookingDeclined'
  | 'BookingExpired'
  | 'BookingCancelled'
  | 'AmendmentProposed'
  | 'AmendmentApprovalRecorded'
  | 'BookingRescheduled'
  | 'BookingCompleted'
  | 'BookingNoShow';

export interface RenderedTemplate {
  templateVersion: string;
  locale: 'en-IN' | 'hi-IN';
  title: string;
  body: string;
}

export function escapeTemplateText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderNotificationTemplate(params: {
  eventType: TemplateEventType;
  locale?: string | null;
  bookingRef: string;
  businessName: string;
  scheduleSummary: string;
  deadlineLabel?: string;
}): RenderedTemplate {
  const locale: 'en-IN' | 'hi-IN' = params.locale === 'hi-IN' ? 'hi-IN' : 'en-IN';
  const ref = escapeTemplateText(params.bookingRef);
  const biz = escapeTemplateText(params.businessName);
  const sched = escapeTemplateText(params.scheduleSummary);
  const deadline = escapeTemplateText(params.deadlineLabel ?? 'configured deadline');

  if (locale === 'hi-IN') {
    switch (params.eventType) {
      case 'BookingRequested':
        return {
          templateVersion: 'v1-hi',
          locale,
          title: `अनुरोध प्राप्त (${ref})`,
          body: `${biz} के लिए आपका अनुरोध प्राप्त हुआ है और प्रदाता की पुष्टि की प्रतीक्षा है। प्रतिक्रिया समय-सीमा: ${deadline}। अभी कोई स्लॉट या कमरा आरक्षित नहीं है।`,
        };
      case 'BookingConfirmed':
        return {
          templateVersion: 'v1-hi',
          locale,
          title: `बुकिंग की पुष्टि हुई (${ref})`,
          body: `${biz} ने आपकी बुकिंग (${sched}) की पुष्टि कर दी है।`,
        };
      default:
        return {
          templateVersion: 'v1-hi',
          locale,
          title: `बुकिंग अपडेट (${ref})`,
          body: `${biz} (${sched}) की स्थिति अपडेट हुई है: ${params.eventType}।`,
        };
    }
  }

  switch (params.eventType) {
    case 'BookingRequested':
      return {
        templateVersion: 'v1-en',
        locale,
        title: `Request received — awaiting provider confirmation (${ref})`,
        body: `Your request for ${biz} (${sched}) is awaiting provider confirmation by ${deadline}. No room, table, or staff slot is reserved yet.`,
      };
    case 'BookingConfirmed':
      return {
        templateVersion: 'v1-en',
        locale,
        title: `Booking confirmed (${ref})`,
        body: `${biz} confirmed your booking (${sched}). Pay directly at the venue.`,
      };
    case 'BookingDeclined':
      return {
        templateVersion: 'v1-en',
        locale,
        title: `Request declined (${ref})`,
        body: `${biz} could not accept your request (${sched}). You can search other options in your city.`,
      };
    case 'BookingExpired':
      return {
        templateVersion: 'v1-en',
        locale,
        title: `Request expired (${ref})`,
        body: `Your request for ${biz} (${sched}) expired before confirmation. Submit a fresh request to try again.`,
      };
    case 'BookingCancelled':
      return {
        templateVersion: 'v1-en',
        locale,
        title: `Booking cancelled (${ref})`,
        body: `Your booking with ${biz} (${sched}) is cancelled. Direct-pay pilot bookings have no platform refund.`,
      };
    case 'AmendmentProposed':
      return {
        templateVersion: 'v1-en',
        locale,
        title: `Change proposed (${ref})`,
        body: `A schedule or selection change was proposed for ${biz}. Original booking remains active until applied.`,
      };
    case 'AmendmentApprovalRecorded':
      return {
        templateVersion: 'v1-en',
        locale,
        title: `Approval recorded (${ref})`,
        body: `Approval recorded for ${biz}. Note: approval alone does not guarantee new capacity until applied.`,
      };
    case 'BookingRescheduled':
      return {
        templateVersion: 'v1-en',
        locale,
        title: `Booking rescheduled (${ref})`,
        body: `Your confirmed booking with ${biz} has been rescheduled to ${sched}.`,
      };
    case 'BookingCompleted':
      return {
        templateVersion: 'v1-en',
        locale,
        title: `Service completed (${ref})`,
        body: `Your booking with ${biz} (${sched}) is marked completed. You may leave a verified review or contact support if needed.`,
      };
    case 'BookingNoShow':
      return {
        templateVersion: 'v1-en',
        locale,
        title: `Marked no-show (${ref})`,
        body: `${biz} recorded a no-show for ${sched}. You can open a challenge case from your booking details.`,
      };
  }
}
