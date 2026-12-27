// ---------- controles, login e carga ----------
(function () {
  const $ = (id) => document.getElementById(id);
  const sb = window.VDR.sb;
  const telas = { login: $('tela-login'), nova: $('tela-nova'), app: $('tela-app') };
  const mostrar = (q) => Object.entries(telas).forEach(([k, el]) => { el.hidden = k !== q; });

  // abas
  const marcarAba = (t) => {
    document.querySelectorAll('.mk-tab').forEach((b) => b.classList.toggle('on', b.dataset.tela === t));
    $('tela-geral').hidden = t !== 'geral'; $('tela-div').hidden = t !== 'div'; $('tela-desp').hidden = t !== 'desp'; $('tela-graf').hidden = t !== 'graf'; $('tela-ativos').hidden = t !== 'ativos';
    if (t === 'graf' || t === 'ativos') dash.redesenhar(); // os gráficos só são desenhados com a aba aberta
  };
  document.querySelectorAll('.mk-tab').forEach((b) => b.addEventListener('click', () => marcarAba(b.dataset.tela)));
  // período
  const marcar = () => { const per = dash.params().periodo || 'mes'; document.querySelectorAll('.mk-pill[data-periodo]').forEach((b) => b.classList.toggle('on', b.dataset.periodo === per)); };
  document.querySelectorAll('.mk-pill[data-periodo]').forEach((b) => b.addEventListener('click', () => { dash.setParams({ periodo: b.dataset.periodo }); marcar(); }));
  marcar();
  // mês
  $('sel-mes').addEventListener('change', (e) => dash.setParams({ mes: e.target.value }));
  // moeda (dividendos)
  document.querySelectorAll('.mk-pill2').forEach((b) => b.addEventListener('click', () => dash.setParams({ moeda: b.dataset.moeda })));
  // cores do mapa
  const ia = $('cor-a'), ib = $('cor-b');
  const pa = dash.params(); ia.value = pa.corA !== undefined ? pa.corA : 1; ib.value = pa.corB !== undefined ? pa.corB : 1.11;
  const ch = () => { const a = parseFloat(String(ia.value).replace(',', '.')), b = parseFloat(String(ib.value).replace(',', '.')); if (isFinite(a) && isFinite(b)) dash.setParams({ corA: a, corB: b }); };
  ia.addEventListener('change', ch); ib.addEventListener('change', ch);
  // carteira
  const cs = $('sel-carteira');
  const boxes = [...cs.querySelectorAll('input')]; const nomesC = { Casal: 'casal', Gui: 'Gui', Roberta: 'Roberta', Beatriz: 'Mãe' };
  const pintar = () => { const cur = String(dash.params().carteira || 'Casal').split(','); boxes.forEach((b) => { b.checked = cur.includes(b.value); }); $('sel-cart-txt').textContent = boxes.filter((b) => b.checked).map((b) => nomesC[b.value]).join(' + '); };
  boxes.forEach((b) => b.addEventListener('change', () => {
    let cur = boxes.filter((x) => x.checked).map((x) => x.value);
    if (b.checked) { if (b.value === 'Casal') cur = cur.filter((c) => c !== 'Gui' && c !== 'Roberta'); else if (b.value === 'Gui' || b.value === 'Roberta') cur = cur.filter((c) => c !== 'Casal'); }
    if (!cur.length) cur = ['Casal'];
    dash.setParams({ carteira: cur.join(',') }); pintar();
  }));
  pintar(); cs.addEventListener('vr-pintar', pintar);
  document.addEventListener('click', (e) => { if (!cs.contains(e.target)) cs.open = false; });

  // ---------- login ----------
  let modo = 'entrar';
  const msg = (t, ruim) => { const m = $('lg-msg'); m.textContent = t; m.style.color = ruim ? 'var(--color-bad)' : ''; };
  const ajustar = () => {
    $('lg-senha-l').hidden = modo === 'esqueci'; $('lg-senha').required = modo !== 'esqueci';
    $('lg-ok').textContent = modo === 'entrar' ? 'Entrar' : modo === 'criar' ? 'Criar senha' : 'Enviar link';
    $('lg-senha').autocomplete = modo === 'criar' ? 'new-password' : 'current-password';
    msg(modo === 'entrar' ? 'Entre com seu e-mail e senha.' : modo === 'criar' ? 'Escolha uma senha (mínimo 8 caracteres). Você vai receber um e-mail para confirmar.' : 'Vamos mandar um link para você criar uma nova senha.');
  };
  $('lg-criar').addEventListener('click', () => { modo = modo === 'criar' ? 'entrar' : 'criar'; $('lg-criar').textContent = modo === 'criar' ? 'Já tenho senha' : 'Primeiro acesso: criar senha'; ajustar(); });
  $('lg-esqueci').addEventListener('click', () => { modo = modo === 'esqueci' ? 'entrar' : 'esqueci'; ajustar(); });
  $('lg-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('lg-email').value.trim(), senha = $('lg-senha').value;
    const volta = location.origin + location.pathname;
    $('lg-ok').disabled = true;
    try {
      if (modo === 'entrar') {
        const { error } = await sb.auth.signInWithPassword({ email, password: senha });
        if (error) msg(/confirm/i.test(error.message) ? 'Confirme seu e-mail pelo link que enviamos e tente de novo.' : 'E-mail ou senha não conferem.', true);
      } else if (modo === 'criar') {
        const { error } = await sb.auth.signUp({ email, password: senha, options: { emailRedirectTo: volta } });
        msg(error ? 'Não deu: ' + error.message : 'Pronto. Abra o e-mail que enviamos, clique no link de confirmação e depois volte aqui para entrar.', !!error);
        if (!error) { modo = 'entrar'; $('lg-criar').textContent = 'Primeiro acesso: criar senha'; $('lg-ok').textContent = 'Entrar'; $('lg-senha-l').hidden = false; }
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: volta });
        msg(error ? 'Não deu: ' + error.message : 'Se este e-mail tiver acesso, o link chega em alguns minutos.', !!error);
      }
    } finally { $('lg-ok').disabled = false; }
  });
  $('nv-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: $('nv-senha').value });
    $('nv-msg').textContent = error ? 'Não deu: ' + error.message : 'Senha salva.';
    if (!error) setTimeout(() => entrar(), 600);
  });
  $('sair').addEventListener('click', async () => { await sb.auth.signOut(); mostrar('login'); });

  // ---------- carga ----------
  let carregado = false, carregando = false;
  async function entrar() {
    const { data } = await sb.auth.getSession();
    const s = data && data.session;
    if (!s) { mostrar('login'); ajustar(); return; }
    mostrar('app'); $('mk-email').textContent = s.user.email;
    if (carregado || carregando) return;
    carregando = true;
    try {
      const dados = await window.VDR.carregarTudo();
      if (!dados.lancamentos.length) { dash.falhar('sem acesso'); $('atualizado').textContent = 'Este e-mail ainda não tem acesso aos dados. Peça para liberar (' + s.user.email + ').'; return; }
      carregado = true;
      dash.carregar(dados);
      if (dados._ultimo) $('atualizado').textContent = 'Última atualização dos dados da conta: ' + new Date(dados._ultimo).toLocaleString('pt-BR');
    } catch (err) {
      console.error(err); dash.falhar(String(err)); $('atualizado').textContent = 'Não consegui ler o banco: ' + err.message;
    } finally { carregando = false; }
  }
  sb.auth.onAuthStateChange((ev) => {
    if (ev === 'PASSWORD_RECOVERY') { mostrar('nova'); return; }
    if (ev === 'SIGNED_IN') entrar();
    if (ev === 'SIGNED_OUT') { carregado = false; mostrar('login'); }
  });
  dash.redesenhar();
  entrar();
})();
