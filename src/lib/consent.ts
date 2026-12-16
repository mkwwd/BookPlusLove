// Change whenever the terms presented to the member change.
export const CONSENT_VERSION = '1.2';

export type Consent = {
  termsConsent: boolean;
  privacyConsent: boolean;
  sensitiveConsent: boolean;
  consentVersion: string;
};
