// Testes de segurança da entrada exclusiva por digital (passkey / WebAuthn) por aba.
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const runtime = fs.readFileSync(path.join(raiz, 'js', 'runtime.js'), 'utf8');
const inicio = fs.readFileSync(path.join(raiz, 'js', 'inicio.js'), 'utf8');
const sql = fs.readFileSync(path.join(raiz, 'db', 'passkeys.sql'), 'utf8');
const edgeFn = fs.readFileSync(path.join(raiz, 'supabase', 'functions', 'inv-webauthn', 'index.ts'), 'utf8');

let falhas = 0;
const confere = (nome, ok, extra) => {
  console.log((ok ? 'ok     ' : 'FALHOU ') + nome + (ok ? '' : ' -> ' + extra));
  if (!ok) falhas++;
};

confere('index.html: remove login por senha e recuperação de senha',
  !/type="password"/i.test(html) && !/signInWithPassword/.test(inicio) && !/resetPasswordForEmail/.test(inicio),
  'ainda existe campo ou chamada de senha');
confere('index.html: contém botões de digital e pareamento de aparelhos',
  html.includes('id="lg-btn-entrar"') && html.includes('id="lg-btn-cadastrar"') && html.includes('id="btn-aparelhos"'));
confere('runtime.js: desativa persistSession/autoRefreshToken e limpa tokens antigos do localStorage',
  runtime.includes('persistSession: false') && runtime.includes('autoRefreshToken: false') && runtime.includes('sb-.*-auth-token'));
confere('runtime.js: expõe dash.limpar() apagando memória e redesenhando a tela',
  /limpar\(\)\s*\{[^}]*redesenhar\(\)/.test(runtime));
confere('inicio.js: usa Edge Function inv-webauthn, bloqueia ao sair/ocultar/fechar/bfcache, evita corrida e limpa cabeçalho',
  inicio.includes('/functions/v1/inv-webauthn') &&
  inicio.includes('visibilitychange') &&
  inicio.includes('pagehide') &&
  inicio.includes('pageshow') &&
  inicio.includes('e.persisted') &&
  inicio.includes('r.status === 401') &&
  inicio.includes('geracao++') &&
  inicio.includes('g !== geracao') &&
  inicio.includes("$('mk-email').textContent = ''") &&
  inicio.includes("$('atualizado').textContent = ''") &&
  inicio.includes('dash.limpar()'));
confere('db/passkeys.sql: habilita RLS, revoga acesso público e cria remoção atômica + rate limit',
  sql.includes('ENABLE ROW LEVEL SECURITY') &&
  sql.includes('REVOKE ALL ON public.inv_passkeys') &&
  sql.includes('inv_passkey_sessoes') &&
  sql.includes('inv_passkey_tentativas') &&
  sql.includes('inv_remover_passkey'));
confere('inv-webauthn/index.ts: usa apenas Deno.env, exige passkey/rate-limit/revogação e impede apagar último aparelho',
  edgeFn.includes('Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")') &&
  edgeFn.includes('inv_passkey_sessoes') &&
  edgeFn.includes('inv_passkey_tentativas') &&
  edgeFn.includes('inv_remover_passkey') &&
  edgeFn.includes('sha256Hex') &&
  edgeFn.includes('admin.auth.admin.signOut') &&
  edgeFn.includes('newCounter') &&
  edgeFn.includes('checarLimite("login", false)') &&
  edgeFn.includes('if (!user && !(await checarLimite("codigo")))') &&
  !/@gmail\.com/i.test(edgeFn) &&
  !/sb_secret_|eyJhbGci/i.test(edgeFn));

if (falhas) {
  console.error(falhas + ' teste(s) falharam');
  process.exit(1);
}
console.log('passkey.test.js: todos ok');
