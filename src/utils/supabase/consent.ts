import { CONSENT_VERSION } from '@/lib/consent';

import { supabaseServer } from './server';

export async function memberConsent(email: string) {
  const { data, error } = await supabaseServer
    .from('users')
    .select('baptismal_name, parish_id, member_consents(consent_type)')
    .ilike('email', email.replace(/[\\%_]/g, '\\$&'))
    .eq('member_consents.version', CONSENT_VERSION)
    .single();
  if (error || !data) return null;
  return {
    agreed: ['terms', 'privacy'].every((type) =>
      data.member_consents.some((row) => row.consent_type === type),
    ),
    hasSensitiveInfo: Boolean(
      data.baptismal_name?.trim() || data.parish_id != null,
    ),
  };
}
