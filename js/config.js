// Endereço do banco (Supabase) e chave pública. A autenticação é feita exclusivamente por digital (passkey / WebAuthn)
// via Edge Function inv-webauthn, e o banco só libera leitura para sessões emitidas por passkey (RLS em inv_autorizado).
window.VDR_CONFIG = {
  supabaseUrl: 'https://kszksajtuyvdvncdhevm.supabase.co',
  supabaseKey: 'sb_publishable_L2dl9F-u1pj7dAaz2ctelQ_nPJDM3Pr'
};
