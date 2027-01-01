-- Tabelas e regra RLS para entrada exclusiva por digital (passkey / WebAuthn) no Viver de Renda.
-- Repositório público: nenhum dado pessoal, código ou chave secreta fica aqui.

CREATE TABLE IF NOT EXISTS public.inv_passkeys (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  cred_id text UNIQUE NOT NULL,
  public_key text NOT NULL,
  counter bigint NOT NULL DEFAULT 0,
  transports text[] NOT NULL DEFAULT '{}',
  device_type text,
  backed_up boolean NOT NULL DEFAULT false,
  nome text NOT NULL DEFAULT 'Aparelho',
  criado_em timestamptz NOT NULL DEFAULT now(),
  ultimo_uso_em timestamptz
);
CREATE INDEX IF NOT EXISTS idx_inv_passkeys_user_id ON public.inv_passkeys (user_id);

CREATE TABLE IF NOT EXISTS public.inv_passkey_desafios (
  id text PRIMARY KEY,
  tipo text NOT NULL CHECK (tipo IN ('login', 'cadastro')),
  challenge text NOT NULL,
  user_id uuid,
  expira_em timestamptz NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inv_passkey_desafios_expira ON public.inv_passkey_desafios (expira_em);

CREATE TABLE IF NOT EXISTS public.inv_passkey_codigos (
  hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  expira_em timestamptz NOT NULL,
  usado_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inv_passkey_codigos_expira ON public.inv_passkey_codigos (expira_em);

CREATE TABLE IF NOT EXISTS public.inv_passkey_sessoes (
  session_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expira_em timestamptz NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inv_passkey_sessoes_expira ON public.inv_passkey_sessoes (expira_em);

CREATE TABLE IF NOT EXISTS public.inv_passkey_tentativas (
  id bigserial PRIMARY KEY,
  chave text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inv_passkey_tentativas_chave_criado
  ON public.inv_passkey_tentativas (chave, criado_em);

ALTER TABLE public.inv_passkeys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inv_passkey_desafios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inv_passkey_codigos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inv_passkey_sessoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inv_passkey_tentativas ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.inv_passkeys, public.inv_passkey_desafios, public.inv_passkey_codigos, public.inv_passkey_sessoes, public.inv_passkey_tentativas FROM PUBLIC, anon, authenticated;

-- Remoção atômica de passkey: impede corrida que apagaria o último aparelho autorizado.
CREATE OR REPLACE FUNCTION public.inv_remover_passkey(p_id bigint, p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total integer;
  v_removidos integer;
BEGIN
  PERFORM id FROM public.inv_passkeys WHERE user_id = p_user_id FOR UPDATE;
  SELECT count(*) INTO v_total FROM public.inv_passkeys WHERE user_id = p_user_id;
  IF v_total <= 1 THEN
    RETURN false;
  END IF;
  DELETE FROM public.inv_passkeys WHERE id = p_id AND user_id = p_user_id;
  GET DIAGNOSTICS v_removidos = ROW_COUNT;
  RETURN v_removidos > 0;
END;
$$;
REVOKE ALL ON FUNCTION public.inv_remover_passkey(bigint, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inv_remover_passkey(bigint, uuid) TO service_role;

-- Quando houver ao menos 1 passkey cadastrada, inv_autorizado() exige que a sessão JWT
-- tenha sido emitida pela Edge Function inv-webauthn (presente e válida em inv_passkey_sessoes).
CREATE OR REPLACE FUNCTION public.inv_autorizado() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.inv_acesso a
    WHERE lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
  AND (
    NOT EXISTS (SELECT 1 FROM public.inv_passkeys)
    OR EXISTS (
      SELECT 1 FROM public.inv_passkey_sessoes s
      WHERE s.session_id::text = coalesce(auth.jwt() ->> 'session_id', '')
        AND s.expira_em > now()
    )
  );
$$;
REVOKE ALL ON FUNCTION public.inv_autorizado() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.inv_autorizado() TO authenticated;
