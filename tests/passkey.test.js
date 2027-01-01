// Testes de segurança da entrada exclusiva por digital (passkey / WebAuthn) por aba.
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const runtime = fs.readFileSync(path.join(raiz, 'js', 'runtime.js'), 'utf8');
const inicio = fs.readFileSync(path.join(raiz, 'js', 'inicio.js'), 'utf8');
const sql = fs.readFileSync(path.join(raiz, 'db', 'passkeys.sql'), 'utf8');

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
confere('runtime.js: expõe dash.limpar() para apagar dados da memória ao bloquear',
  runtime.includes('limpar()'));
confere('inicio.js: usa Edge Function inv-webauthn, bloqueia ao sair/ocultar/fechar aba',
  inicio.includes('/functions/v1/inv-webauthn') && inicio.includes('visibilitychange') && inicio.includes('pagehide') && inicio.includes('dash.limpar()'));
confere('db/passkeys.sql: habilita RLS e revoga acesso público das tabelas de passkey',
  sql.includes('ENABLE ROW LEVEL SECURITY') && sql.includes('REVOKE ALL ON public.inv_passkeys') && sql.includes('inv_passkey_sessoes'));

if (falhas) {
  console.error(falhas + ' teste(s) falharam');
  process.exit(1);
}
console.log('passkey.test.js: todos ok');
