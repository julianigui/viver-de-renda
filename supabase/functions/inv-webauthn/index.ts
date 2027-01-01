import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "npm:@simplewebauthn/server@13";

const RP_ID = "julianigui.github.io";
const RP_NAME = "Viver de renda";
const ALLOWED_ORIGIN = "https://julianigui.github.io";
const CHALLENGE_TTL_MS = 3 * 60 * 1000;
const CODE_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_IP = 8;
const RATE_MAX_GLOBAL = 24;

function corsHeaders(_req: Request): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
}

function jsonResp(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

function bytesToB64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64UrlToBytes(str: string): Uint8Array {
  let s = str.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function sha256Hex(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

function extractJwtSessionId(accessToken: string): string | null {
  try {
    const parts = accessToken.split(".");
    if (parts.length < 2) return null;
    const payload = JSON.parse(new TextDecoder().decode(b64UrlToBytes(parts[1])));
    return typeof payload?.session_id === "string" ? payload.session_id : null;
  } catch {
    return null;
  }
}

function getBearer(req: Request): string {
  const h = (req.headers.get("authorization") || "").trim();
  return h.toLowerCase().startsWith("bearer ") ? h.slice(7).trim() : "";
}

function getClientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const partes = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (partes.length) return partes[partes.length - 1];
  }
  return "desconhecido";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }
  if (req.method !== "POST") {
    return jsonResp(req, { error: "Método não permitido" }, 405);
  }
  const origin = (req.headers.get("origin") || "").replace(/\/$/, "");
  if (origin && origin !== ALLOWED_ORIGIN) {
    return jsonResp(req, { error: "Origem não permitida" }, 403);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return jsonResp(req, { error: "Configuração do servidor incompleta" }, 500);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const anon = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let corpo: Record<string, any> = {};
  try {
    corpo = (await req.json()) || {};
  } catch {
    return jsonResp(req, { error: "JSON inválido" }, 400);
  }
  const action = String(corpo.action || "");
  const ipHash = (await sha256Hex(getClientIp(req))).slice(0, 24);

  async function checarLimite(escopo: string, checarGlobal = true): Promise<boolean> {
    const limiteIso = new Date(Date.now() - RATE_WINDOW_MS).toISOString();
    await admin.from("inv_passkey_tentativas").delete().lt("criado_em", limiteIso);
    const { count: cIp } = await admin
      .from("inv_passkey_tentativas")
      .select("id", { count: "exact", head: true })
      .eq("chave", `${escopo}:${ipHash}`)
      .gte("criado_em", limiteIso);
    if ((cIp || 0) >= RATE_MAX_IP) return false;
    if (!checarGlobal) return true;
    const { count: cGlob } = await admin
      .from("inv_passkey_tentativas")
      .select("id", { count: "exact", head: true })
      .eq("chave", `${escopo}:global`)
      .gte("criado_em", limiteIso);
    return (cGlob || 0) < RATE_MAX_GLOBAL;
  }

  async function registrarFalha(escopo: string, incluirGlobal = true): Promise<void> {
    const linhas = [{ chave: `${escopo}:${ipHash}` }];
    if (incluirGlobal) linhas.push({ chave: `${escopo}:global` });
    await admin.from("inv_passkey_tentativas").insert(linhas);
  }

  async function usuarioAutenticado(): Promise<{ id: string; email: string; sessionId: string } | null> {
    const token = getBearer(req);
    if (!token) return null;
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user?.email) return null;
    const email = data.user.email.toLowerCase();
    const { data: acc } = await admin
      .from("inv_acesso")
      .select("email")
      .ilike("email", email)
      .maybeSingle();
    if (!acc) return null;
    const sessionId = extractJwtSessionId(token);
    if (!sessionId) return null;
    // Exige sempre sessão emitida via passkey e ainda ativa em inv_passkey_sessoes
    const { data: sess } = await admin
      .from("inv_passkey_sessoes")
      .select("session_id")
      .eq("session_id", sessionId)
      .eq("user_id", data.user.id)
      .gt("expira_em", new Date().toISOString())
      .maybeSingle();
    if (!sess) return null;
    return { id: data.user.id, email, sessionId };
  }

  async function validarCodigo(codigo: string, consumir: boolean): Promise<{ user_id: string; email: string } | null> {
    const limpo = String(codigo || "").trim().toLowerCase();
    if (!limpo) return null;
    const hash = await sha256Hex(limpo);
    const agoraIso = new Date().toISOString();
    await admin.from("inv_passkey_codigos").delete().lt("expira_em", agoraIso);
    if (consumir) {
      const { data } = await admin
        .from("inv_passkey_codigos")
        .update({ usado_em: agoraIso })
        .eq("hash", hash)
        .is("usado_em", null)
        .gt("expira_em", agoraIso)
        .select("user_id, email")
        .maybeSingle();
      return data || null;
    }
    const { data } = await admin
      .from("inv_passkey_codigos")
      .select("user_id, email")
      .eq("hash", hash)
      .is("usado_em", null)
      .gt("expira_em", agoraIso)
      .maybeSingle();
    return data || null;
  }

  async function emitirSessao(userId: string, email: string) {
    const { data: acc } = await admin.from("inv_acesso").select("email").ilike("email", email).maybeSingle();
    if (!acc) throw new Error("Usuário não autorizado.");
    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
    });
    if (linkErr || !linkData?.properties?.hashed_token) {
      throw new Error("Não consegui gerar a sessão.");
    }
    const { data: otpData, error: otpErr } = await anon.auth.verifyOtp({
      token_hash: linkData.properties.hashed_token,
      type: "magiclink",
    });
    if (otpErr || !otpData?.session?.access_token) {
      throw new Error("Não consegui abrir a sessão.");
    }
    const session = otpData.session;
    const sessionId = extractJwtSessionId(session.access_token);
    if (!sessionId) throw new Error("Sessão sem identificador.");
    const agoraIso = new Date().toISOString();
    const expiraIso = new Date(Date.now() + SESSION_TTL_MS).toISOString();
    await admin.from("inv_passkey_sessoes").delete().lt("expira_em", agoraIso);
    const { error: insErr } = await admin.from("inv_passkey_sessoes").insert({
      session_id: sessionId,
      user_id: userId,
      expira_em: expiraIso,
    });
    if (insErr) throw new Error("Falha ao registrar sessão.");
    return {
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      email,
    };
  }

  try {
    if (action === "estado") {
      const { count } = await admin.from("inv_passkeys").select("id", { count: "exact", head: true });
      return jsonResp(req, { cadastrada: (count || 0) > 0 });
    }

    if (action === "sair") {
      const token = getBearer(req);
      if (token) {
        const { data } = await admin.auth.getUser(token);
        const sessionId = extractJwtSessionId(token);
        if (data?.user?.id && sessionId) {
          await admin
            .from("inv_passkey_sessoes")
            .delete()
            .eq("session_id", sessionId)
            .eq("user_id", data.user.id);
          await admin.auth.admin.signOut(token, "local").catch(() => {});
        }
      }
      return jsonResp(req, { ok: true });
    }

    if (action === "login_opcoes") {
      const { data: creds } = await admin.from("inv_passkeys").select("cred_id, transports");
      if (!creds || !creds.length) {
        return jsonResp(req, { error: "Ainda não há digital cadastrada." }, 409);
      }
      const opcoes = await generateAuthenticationOptions({
        rpID: RP_ID,
        userVerification: "required",
        allowCredentials: creds.map((c: any) => ({
          id: c.cred_id,
          transports: Array.isArray(c.transports) && c.transports.length ? c.transports : undefined,
        })),
      });
      const desafioId = crypto.randomUUID();
      const agoraIso = new Date().toISOString();
      await admin.from("inv_passkey_desafios").delete().lt("expira_em", agoraIso);
      await admin.from("inv_passkey_desafios").insert({
        id: desafioId,
        tipo: "login",
        challenge: opcoes.challenge,
        expira_em: new Date(Date.now() + CHALLENGE_TTL_MS).toISOString(),
      });
      return jsonResp(req, { desafio: desafioId, opcoes });
    }

    if (action === "login_verificar") {
      if (!(await checarLimite("login", false))) {
        return jsonResp(req, { error: "Muitas tentativas. Aguarde alguns minutos e tente de novo." }, 429);
      }
      const desafioId = String(corpo.desafio || "");
      const credencial = corpo.credencial;
      if (!desafioId || !credencial?.id) {
        return jsonResp(req, { error: "Pedido de login incompleto." }, 400);
      }
      const agoraIso = new Date().toISOString();
      const { data: des } = await admin
        .from("inv_passkey_desafios")
        .delete()
        .eq("id", desafioId)
        .eq("tipo", "login")
        .gt("expira_em", agoraIso)
        .select("challenge")
        .maybeSingle();
      if (!des) {
        await registrarFalha("login", false);
        return jsonResp(req, { error: "O pedido expirou. Tente de novo." }, 400);
      }

      const { data: row } = await admin
        .from("inv_passkeys")
        .select("*")
        .eq("cred_id", credencial.id)
        .maybeSingle();
      if (!row) {
        await registrarFalha("login", false);
        return jsonResp(req, { error: "Essa digital não está cadastrada." }, 403);
      }

      const verification = await verifyAuthenticationResponse({
        response: credencial,
        expectedChallenge: des.challenge,
        expectedOrigin: ALLOWED_ORIGIN,
        expectedRPID: RP_ID,
        requireUserVerification: true,
        credential: {
          id: row.cred_id,
          publicKey: b64UrlToBytes(row.public_key),
          counter: Number(row.counter) || 0,
          transports: Array.isArray(row.transports) ? row.transports : undefined,
        },
      });
      if (!verification.verified) {
        await registrarFalha("login", false);
        return jsonResp(req, { error: "A digital não foi aceita." }, 403);
      }
      const { error: updErr } = await admin
        .from("inv_passkeys")
        .update({
          counter: verification.authenticationInfo.newCounter,
          ultimo_uso_em: agoraIso,
        })
        .eq("id", row.id);
      if (updErr) {
        return jsonResp(req, { error: "Falha ao atualizar contador da digital." }, 500);
      }
      const sessao = await emitirSessao(row.user_id, row.email);
      return jsonResp(req, { ok: true, ...sessao });
    }

    if (action === "cadastro_opcoes") {
      const user = await usuarioAutenticado();
      if (!user && !(await checarLimite("codigo"))) {
        return jsonResp(req, { error: "Muitas tentativas de código. Aguarde alguns minutos." }, 429);
      }
      const alvo = user
        ? { user_id: user.id, email: user.email }
        : await validarCodigo(corpo.codigo, false);
      if (!alvo) {
        await registrarFalha("codigo");
        return jsonResp(req, { error: "Código inválido ou expirado. Gere um novo código em 'Aparelhos' no dispositivo já conectado." }, 403);
      }
      const { data: existentes } = await admin
        .from("inv_passkeys")
        .select("cred_id, transports")
        .eq("user_id", alvo.user_id);

      const opcoes = await generateRegistrationOptions({
        rpName: RP_NAME,
        rpID: RP_ID,
        userID: new TextEncoder().encode(alvo.user_id),
        userName: alvo.email,
        userDisplayName: "Dono",
        attestationType: "none",
        excludeCredentials: (existentes || []).map((c: any) => ({
          id: c.cred_id,
          transports: Array.isArray(c.transports) && c.transports.length ? c.transports : undefined,
        })),
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          residentKey: "preferred",
          userVerification: "required",
        },
      });
      const desafioId = crypto.randomUUID();
      const agoraIso = new Date().toISOString();
      await admin.from("inv_passkey_desafios").delete().lt("expira_em", agoraIso);
      await admin.from("inv_passkey_desafios").insert({
        id: desafioId,
        tipo: "cadastro",
        challenge: opcoes.challenge,
        user_id: alvo.user_id,
        expira_em: new Date(Date.now() + CHALLENGE_TTL_MS).toISOString(),
      });
      return jsonResp(req, { desafio: desafioId, opcoes });
    }

    if (action === "cadastro_verificar") {
      const user = await usuarioAutenticado();
      if (!user && !(await checarLimite("codigo"))) {
        return jsonResp(req, { error: "Muitas tentativas de código. Aguarde alguns minutos." }, 429);
      }
      const desafioId = String(corpo.desafio || "");
      const credencial = corpo.credencial;
      const nome = String(corpo.nome || "Aparelho").trim().slice(0, 60) || "Aparelho";
      if (!desafioId || !credencial) {
        return jsonResp(req, { error: "Dados de cadastro incompletos." }, 400);
      }
      const alvoPre = user
        ? { user_id: user.id, email: user.email }
        : await validarCodigo(corpo.codigo, false);
      if (!alvoPre) {
        await registrarFalha("codigo");
        return jsonResp(req, { error: "Código inválido ou expirado." }, 403);
      }
      const agoraIso = new Date().toISOString();
      const { data: des } = await admin
        .from("inv_passkey_desafios")
        .delete()
        .eq("id", desafioId)
        .eq("tipo", "cadastro")
        .eq("user_id", alvoPre.user_id)
        .gt("expira_em", agoraIso)
        .select("challenge")
        .maybeSingle();
      if (!des) {
        await registrarFalha("codigo");
        return jsonResp(req, { error: "O pedido expirou. Tente de novo." }, 400);
      }

      const verification = await verifyRegistrationResponse({
        response: credencial,
        expectedChallenge: des.challenge,
        expectedOrigin: ALLOWED_ORIGIN,
        expectedRPID: RP_ID,
        requireUserVerification: true,
      });
      if (!verification.verified || !verification.registrationInfo) {
        await registrarFalha("codigo");
        return jsonResp(req, { error: "Não consegui validar a digital." }, 403);
      }
      if (!user) {
        const consumido = await validarCodigo(corpo.codigo, true);
        if (!consumido) {
          await registrarFalha("codigo");
          return jsonResp(req, { error: "Código já utilizado ou expirado." }, 403);
        }
      }
      const info = verification.registrationInfo;
      const cred = info.credential;
      const transports = Array.isArray(credencial.response?.transports)
        ? credencial.response.transports.filter((x: unknown) => typeof x === "string")
        : [];
      const { error: insErr } = await admin.from("inv_passkeys").upsert(
        {
          user_id: alvoPre.user_id,
          email: alvoPre.email,
          cred_id: cred.id,
          public_key: bytesToB64Url(cred.publicKey),
          counter: cred.counter || 0,
          transports,
          device_type: info.credentialDeviceType || null,
          backed_up: Boolean(info.credentialBackedUp),
          nome,
          ultimo_uso_em: agoraIso,
        },
        { onConflict: "cred_id" },
      );
      if (insErr) {
        console.error("Erro salvando passkey:", insErr);
        return jsonResp(req, { error: "Erro ao salvar digital." }, 500);
      }
      const sessao = await emitirSessao(alvoPre.user_id, alvoPre.email);
      return jsonResp(req, { ok: true, ...sessao });
    }

    if (action === "gerar_codigo") {
      const user = await usuarioAutenticado();
      if (!user) return jsonResp(req, { error: "Entre com a digital primeiro." }, 401);
      const codigo = randomCode();
      const hash = await sha256Hex(codigo);
      const agoraIso = new Date().toISOString();
      await admin.from("inv_passkey_codigos").delete().lt("expira_em", agoraIso);
      const { error: insErr } = await admin.from("inv_passkey_codigos").insert({
        hash,
        user_id: user.id,
        email: user.email,
        expira_em: new Date(Date.now() + CODE_TTL_MS).toISOString(),
      });
      if (insErr) return jsonResp(req, { error: "Falha ao gerar código." }, 500);
      return jsonResp(req, { codigo, expira_seg: Math.round(CODE_TTL_MS / 1000) });
    }

    if (action === "aparelhos") {
      const user = await usuarioAutenticado();
      if (!user) return jsonResp(req, { error: "Entre com a digital primeiro." }, 401);
      const { data: rows } = await admin
        .from("inv_passkeys")
        .select("id, nome, criado_em, ultimo_uso_em")
        .eq("user_id", user.id)
        .order("id", { ascending: true });
      return jsonResp(req, { aparelhos: rows || [] });
    }

    if (action === "remover_aparelho") {
      const user = await usuarioAutenticado();
      if (!user) return jsonResp(req, { error: "Entre com a digital primeiro." }, 401);
      const aid = Number(corpo.id);
      if (!Number.isInteger(aid) || aid <= 0) return jsonResp(req, { error: "ID inválido." }, 400);
      const { data: todos } = await admin.from("inv_passkeys").select("id").eq("user_id", user.id);
      if (!todos || todos.length <= 1) {
        return jsonResp(req, { error: "Mantenha pelo menos 1 aparelho cadastrado." }, 400);
      }
      // Remoção atômica no banco (FOR UPDATE) impede corrida que removeria o último aparelho
      const { data: removido, error: rpcErr } = await admin.rpc("inv_remover_passkey", {
        p_id: aid,
        p_user_id: user.id,
      });
      if (rpcErr) return jsonResp(req, { error: "Falha ao remover aparelho." }, 500);
      if (!removido) {
        return jsonResp(req, { error: "Mantenha pelo menos 1 aparelho cadastrado." }, 400);
      }
      return jsonResp(req, { ok: true });
    }

    return jsonResp(req, { error: "Ação desconhecida." }, 400);
  } catch (e: any) {
    console.error("inv-webauthn error:", e);
    return jsonResp(req, { error: e?.message || "Erro interno na autenticação." }, 500);
  }
});
