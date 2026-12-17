import { CONSENT_VERSION } from '@/lib/consent';

import { supabaseServer } from './server';

function consentQuery<Columns extends string>(email: string, columns: Columns) {
  return supabaseServer
    .from('users')
    .select(columns)
    .ilike('email', email.replace(/[\\%_]/g, '\\$&'))
    .eq('member_consents.version', CONSENT_VERSION)
    .single();
}

function hasRequiredConsents(rows: { consent_type: string }[]) {
  return ['terms', 'privacy'].every((type) =>
    rows.some((row) => row.consent_type === type),
  );
}

export async function memberAccess(email: string) {
  const { data, error } = await consentQuery(
    email,
    'id, role, member_consents(consent_type)',
  );
  if (error || !data) return null;
  return {
    agreed: hasRequiredConsents(data.member_consents),
    memberId: data.id as number,
    isAdmin: data.role === 'ADMIN',
  };
}

export async function memberConsent(email: string) {
  const { data, error } = await consentQuery(
    email,
    'baptismal_name, parish_id, member_consents(consent_type)',
  );
  if (error || !data) return null;
  return {
    agreed: hasRequiredConsents(data.member_consents),
    hasSensitiveInfo: Boolean(
      data.baptismal_name?.trim() || data.parish_id != null,
    ),
  };
}
