export type IntegrationCategory = 'email' | 'calendar' | 'billing' | 'search' | 'ai';

export interface IntegrationDescriptor {
  id: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  requiredEnvVars: string[];
  configured: boolean;
  setupGuide: string;
}

export interface EmailProviderAdapter {
  isConfigured(): boolean;
  sendEmail(params: { to: string; subject: string; body: string }): Promise<{
    accepted: boolean;
    message: string;
  }>;
}

export interface CalendarSyncAdapter {
  isConfigured(): boolean;
  providerName: string;
}

/**
 * Honest Email Adapter: Never fabricates email delivery when no provider credentials exist.
 */
export class UnconfiguredEmailAdapter implements EmailProviderAdapter {
  isConfigured(): boolean {
    return false;
  }

  async sendEmail(): Promise<{ accepted: boolean; message: string }> {
    return {
      accepted: false,
      message:
        'No external email provider (Gmail OAuth / Resend / Postmark) is configured. Interaction logged locally without claiming email delivery.',
    };
  }
}

export const INTEGRATION_CATALOG: IntegrationDescriptor[] = [
  {
    id: 'gmail_oauth',
    name: 'Gmail & Google Workspace Email',
    category: 'email',
    description: 'Two-way email synchronization and verified outbound messages via Google OAuth.',
    requiredEnvVars: ['GOOGLE_OAUTH_CLIENT_ID'],
    configured: false,
    setupGuide: 'Configure Google OAuth client with gmail.send and gmail.readonly scopes.',
  },
  {
    id: 'google_calendar',
    name: 'Google Calendar Sync',
    category: 'calendar',
    description: 'Sync scheduled CRM meetings and reminders with Google Calendar.',
    requiredEnvVars: ['GOOGLE_OAUTH_CLIENT_ID'],
    configured: false,
    setupGuide: 'Enable Google Calendar API and connect OAuth consent.',
  },
  {
    id: 'microsoft_outlook',
    name: 'Microsoft 365 / Outlook',
    category: 'calendar',
    description: 'Exchange Online calendar & mail synchronization via Microsoft Graph.',
    requiredEnvVars: ['MICROSOFT_CLIENT_ID', 'MICROSOFT_TENANT_ID'],
    configured: false,
    setupGuide: 'Register an Azure AD App with Calendars.ReadWrite and Mail.Send permissions.',
  },
  {
    id: 'resend_smtp',
    name: 'Transactional Email (Resend / SendGrid)',
    category: 'email',
    description: 'Deliver organization invitations, password alerts, and SLA escalations.',
    requiredEnvVars: ['EMAIL_PROVIDER_API_KEY', 'EMAIL_FROM_ADDRESS'],
    configured: false,
    setupGuide: 'Add server-side EMAIL_PROVIDER_API_KEY in hosting Secrets.',
  },
  {
    id: 'stripe_billing',
    name: 'Stripe Subscription & Billing',
    category: 'billing',
    description: 'Seat-based SaaS billing, customer portal, and webhook entitlement sync.',
    requiredEnvVars: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
    configured: false,
    setupGuide: 'Supply Stripe secret and webhook signing secret on server environment.',
  },
  {
    id: 'algolia_search',
    name: 'Dedicated Search Index (Algolia / Typesense)',
    category: 'search',
    description: 'Sub-20ms typo-tolerant multi-million record search scaling beyond Firestore queries.',
    requiredEnvVars: ['SEARCH_PROVIDER_APP_ID', 'SEARCH_PROVIDER_ADMIN_KEY'],
    configured: false,
    setupGuide: 'Provision search cluster and sync org-scoped records via server webhooks.',
  },
];
