// ---------- controles, login e carga ----------
(function () {
  const $ = (id) => document.getElementById(id);
  const sb = window.VDR.sb;
  const telas = { login: $('tela-login'), app: $('tela-app') };
  const mostrar = (q) => Object.entries(telas).forEach(([k, el]) => { if (el) el.hidden = k !== q; });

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

  // ---------- login exclusivo por digital (passkey / WebAuthn, por aba) ----------
  const FN_URL = window.VDR_CONFIG.supabaseUrl + '/functions/v1/inv-webauthn';
  const FN_KEY = window.VDR_CONFIG.supabaseKey;
  let accessToken = '';   // guardado APENAS em RAM desta aba
  let temCadastrada = false;
  let carregado = false, carregando = false, geracao = 0;
  let timerOcioso = null, ocultouEm = 0;
  const INATIVIDADE_MS = 15 * 60 * 1000;
  const OCULTA_MS = 5 * 60 * 1000;

  const b64 = {
    para: (buf) => {
      let s = '';
      for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
      return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    de: (t) => {
      t = String(t).replace(/-/g, '+').replace(/_/g, '/');
      t += '='.repeat((4 - (t.length % 4)) % 4);
      return Uint8Array.from(atob(t), (c) => c.charCodeAt(0)).buffer;
    }
  };
  const nomePadraoAparelho = () => {
    const ua = navigator.userAgent || '';
    if (/Android/i.test(ua)) return 'Android';
    if (/iPhone/i.test(ua)) return 'iPhone';
    if (/iPad/i.test(ua)) return 'iPad';
    if (/Macintosh|Mac OS/i.test(ua)) return 'MacBook';
    return navigator.platform || 'Aparelho';
  };
  const lerOpcoes = (o) => {
    const c = Object.assign({}, o);
    c.challenge = b64.de(c.challenge);
    if (c.user) c.user = Object.assign({}, c.user, { id: b64.de(c.user.id) });
    ['excludeCredentials', 'allowCredentials'].forEach((k) => {
      if (Array.isArray(c[k])) c[k] = c[k].map((x) => Object.assign({}, x, { id: b64.de(x.id) }));
    });
    return c;
  };
  const msg = (t, ruim) => {
    const m = $('lg-msg');
    if (!m) return;
    m.textContent = t || '';
    m.style.color = ruim ? 'var(--color-bad)' : '';
  };
  const mostrarModo = (modo) => {
    $('lg-carregando').hidden = true;
    $('lg-entrar').hidden = modo !== 'entrar';
    $('lg-cadastrar').hidden = modo !== 'cadastrar';
    $('lg-btn-voltar').hidden = !temCadastrada;
    if (modo === 'cadastrar') {
      $('lg-cad-desc').textContent = temCadastrada
        ? 'Gere um código em "📱 Aparelhos" no dispositivo já conectado, digite abaixo e toque na sua digital.'
        : 'Primeiro acesso: digite o código de cadastro e toque na sua digital para autorizar este aparelho.';
      if (!$('lg-nome').value) $('lg-nome').value = nomePadraoAparelho();
    }
  };
  async function chamarWebAuthn(payload, keepalive) {
    const headers = { 'Content-Type': 'application/json', apikey: FN_KEY };
    if (accessToken) headers.Authorization = 'Bearer ' + accessToken;
    const r = await fetch(FN_URL, { method: 'POST', headers, body: JSON.stringify(payload), keepalive: !!keepalive });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401 && accessToken) {
      bloquear('Sessão expirada. Use a sua digital para entrar novamente.', false);
    }
    if (!r.ok) throw new Error(d.error || 'Erro ' + r.status);
    return d;
  }

  function resetarOcioso() {
    if (timerOcioso) clearTimeout(timerOcioso);
    if (!accessToken) return;
    timerOcioso = setTimeout(() => bloquear('Bloqueado por inatividade. Use a sua digital para continuar.', true), INATIVIDADE_MS);
  }
  async function bloquear(aviso, revogarServidor) {
    geracao++;
    if (timerOcioso) { clearTimeout(timerOcioso); timerOcioso = null; }
    const tk = accessToken;
    accessToken = '';
    carregado = false;
    carregando = false;
    const modal = $('modal-aparelhos');
    if (modal) { modal.hidden = true; modal.replaceChildren(); }
    if ($('mk-email')) $('mk-email').textContent = '';
    if ($('atualizado')) $('atualizado').textContent = '';
    dash.limpar();
    mostrar('login');
    mostrarModo(temCadastrada ? 'entrar' : 'cadastrar');
    msg(aviso || '', false);
    if (revogarServidor && tk) {
      fetch(FN_URL, {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', apikey: FN_KEY, Authorization: 'Bearer ' + tk },
        body: JSON.stringify({ action: 'sair' })
      }).catch(() => {});
    }
    try { await sb.auth.signOut(); } catch (e) { /* ok */ }
  }

  async function abrirSessao(resp) {
    accessToken = resp.access_token || '';
    const { error } = await sb.auth.setSession({ access_token: resp.access_token, refresh_token: resp.refresh_token });
    if (error) throw new Error('Não consegui abrir a sessão: ' + error.message);
    temCadastrada = true;
    msg('');
    mostrar('app');
    $('mk-email').textContent = resp.email || '';
    resetarOcioso();
    await carregarDados(resp.email || '');
  }

  async function entrarDigital(automatico) {
    msg('');
    if (!window.PublicKeyCredential) { msg('Este navegador não suporta digital (passkey).', true); return; }
    const btn = $('lg-btn-entrar');
    btn.disabled = true;
    try {
      const { desafio, opcoes } = await chamarWebAuthn({ action: 'login_opcoes' });
      const cred = await navigator.credentials.get({ publicKey: lerOpcoes(opcoes) });
      const resp = await chamarWebAuthn({
        action: 'login_verificar',
        desafio,
        credencial: {
          id: cred.id, rawId: b64.para(cred.rawId), type: cred.type,
          response: {
            clientDataJSON: b64.para(cred.response.clientDataJSON),
            authenticatorData: b64.para(cred.response.authenticatorData),
            signature: b64.para(cred.response.signature),
            userHandle: cred.response.userHandle ? b64.para(cred.response.userHandle) : null
          }
        }
      });
      await abrirSessao(resp);
    } catch (e) {
      if (automatico === true && e.name === 'NotAllowedError') return;
      msg(e.name === 'NotAllowedError' ? 'Cancelado. Toque em Entrar com a digital para tentar de novo.' : e.message, true);
    } finally { btn.disabled = false; }
  }

  async function cadastrarDigital() {
    msg('');
    if (!window.PublicKeyCredential) { msg('Este navegador não suporta digital (passkey).', true); return; }
    const codigo = $('lg-codigo').value.trim();
    const nome = $('lg-nome').value.trim() || nomePadraoAparelho();
    if (!codigo) { msg('Digite o código de cadastro.', true); return; }
    const btn = $('lg-btn-cadastrar');
    btn.disabled = true;
    try {
      const { desafio, opcoes } = await chamarWebAuthn({ action: 'cadastro_opcoes', codigo });
      const cred = await navigator.credentials.create({ publicKey: lerOpcoes(opcoes) });
      const resp = await chamarWebAuthn({
        action: 'cadastro_verificar',
        codigo, desafio, nome,
        credencial: {
          id: cred.id, rawId: b64.para(cred.rawId), type: cred.type,
          response: {
            clientDataJSON: b64.para(cred.response.clientDataJSON),
            attestationObject: b64.para(cred.response.attestationObject),
            transports: cred.response.getTransports ? cred.response.getTransports() : []
          }
        }
      });
      $('lg-codigo').value = '';
      await abrirSessao(resp);
    } catch (e) {
      msg(e.name === 'NotAllowedError' ? 'Cancelado. Tente de novo tocando na digital.' : e.message, true);
    } finally { btn.disabled = false; }
  }

  async function abrirModalAparelhos() {
    const modal = $('modal-aparelhos');
    if (!modal) return;
    const fechar = () => { modal.hidden = true; modal.replaceChildren(); };
    const mk = (tag, attrs, ...filhos) => {
      const e = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs || {})) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') e.className = v;
        else if (k === 'text') e.textContent = v;
        else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
        else e.setAttribute(k, v === true ? '' : v);
      }
      for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) e.append(f.nodeType ? f : document.createTextNode(f));
      return e;
    };
    const lista = mk('div', { class: 'lg-s', text: 'Carregando aparelhos…' });
    const areaCodigo = mk('div');

    async function atualizarLista() {
      try {
        const d = await chamarWebAuthn({ action: 'aparelhos' });
        if (!d.aparelhos.length) { lista.replaceChildren(mk('div', { class: 'lg-s', text: 'Nenhum aparelho listado.' })); return; }
        lista.replaceChildren(...d.aparelhos.map((a) => mk('div', { class: 'lg-ap-item' },
          mk('div', {}, mk('b', { text: a.nome }),
            a.criado_em ? mk('div', { class: 'mk-mute', text: 'Cadastrado em ' + new Date(a.criado_em).toLocaleDateString('pt-BR') }) : null),
          d.aparelhos.length > 1 ? mk('button', { type: 'button', class: 'mk-pill', onclick: async () => {
            if (!confirm('Remover a digital de "' + a.nome + '"?')) return;
            try { await chamarWebAuthn({ action: 'remover_aparelho', id: a.id }); atualizarLista(); }
            catch (e) { alert(e.message); }
          } }, 'Remover') : null)));
      } catch (e) { lista.replaceChildren(mk('div', { class: 'mk-bad', text: e.message })); }
    }

    const btnGerar = mk('button', { type: 'button', class: 'mk-pill on lg-btn', onclick: async () => {
      btnGerar.disabled = true;
      try {
        const r = await chamarWebAuthn({ action: 'gerar_codigo' });
        areaCodigo.replaceChildren(
          mk('div', { class: 'lg-codigo-box', text: r.codigo }),
          mk('div', { class: 'lg-s', text: 'No seu outro aparelho (MacBook ou Android), abra este site, toque em "Cadastrar este aparelho com código" e digite este código. Vale por 5 minutos (uso único).' })
        );
      } catch (e) { areaCodigo.replaceChildren(mk('div', { class: 'mk-bad', text: e.message })); }
      finally { btnGerar.disabled = false; }
    } }, '➕ Gerar código para novo aparelho (5 min)');

    const box = mk('div', { class: 'lg-modal-box' },
      mk('div', { class: 'lg-modal-cab' }, mk('h2', { text: '📱 Aparelhos autorizados' }),
        mk('button', { type: 'button', class: 'mk-pill', onclick: fechar }, '✕')),
      mk('p', { class: 'lg-s', text: 'Somente as digitais (passkeys) cadastradas abaixo podem abrir o Viver de Renda.' }),
      lista,
      mk('div', { style: 'margin-top:12px' }, btnGerar, areaCodigo));
    modal.replaceChildren(box);
    modal.onclick = (e) => { if (e.target === modal) fechar(); };
    modal.hidden = false;
    await atualizarLista();
  }

  $('lg-btn-entrar').addEventListener('click', () => entrarDigital(false));
  $('lg-btn-cadastrar').addEventListener('click', cadastrarDigital);
  $('lg-btn-novo').addEventListener('click', () => { msg(''); mostrarModo('cadastrar'); });
  $('lg-btn-voltar').addEventListener('click', () => { msg(''); mostrarModo('entrar'); });
  $('btn-aparelhos').addEventListener('click', abrirModalAparelhos);
  $('sair').addEventListener('click', () => bloquear('Aba bloqueada. Use a sua digital para entrar novamente.', true));

  ['pointerdown', 'keydown', 'scroll'].forEach((ev) => window.addEventListener(ev, resetarOcioso, { passive: true }));
  document.addEventListener('visibilitychange', () => {
    if (!accessToken) return;
    if (document.hidden) ocultouEm = Date.now();
    else if (ocultouEm && Date.now() - ocultouEm > OCULTA_MS) {
      ocultouEm = 0;
      bloquear('Aba bloqueada por segurança após ficar em segundo plano. Use a sua digital.', true);
    }
  });
  window.addEventListener('pagehide', () => {
    if (accessToken) {
      fetch(FN_URL, {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', apikey: FN_KEY, Authorization: 'Bearer ' + accessToken },
        body: JSON.stringify({ action: 'sair' })
      }).catch(() => {});
    }
  });
  // Aba restaurada do cache do navegador (Voltar/Avançar): a sessão já foi revogada no pagehide,
  // então limpa os dados da tela e exige a digital de novo.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) bloquear('Use a sua digital para continuar.', false);
  });

  // ---------- carga ----------
  async function carregarDados(email) {
    if (carregado || carregando) return;
    const g = geracao;
    carregando = true;
    try {
      const dados = await window.VDR.carregarTudo();
      if (g !== geracao || !accessToken) return;
      if (!dados.lancamentos.length) {
        dash.falhar('sem acesso');
        $('atualizado').textContent = 'Este e-mail ainda não tem acesso aos dados (' + email + ').';
        return;
      }
      carregado = true;
      dash.carregar(dados);
      if (dados._ultimo) $('atualizado').textContent = 'Última atualização dos dados da conta: ' + new Date(dados._ultimo).toLocaleString('pt-BR');
    } catch (err) {
      if (g !== geracao || !accessToken) return;
      console.error(err); dash.falhar(String(err)); $('atualizado').textContent = 'Não consegui ler o banco: ' + err.message;
    } finally {
      if (g === geracao) carregando = false;
    }
  }

  // Toda abertura de aba ou F5 exige a digital imediatamente
  (async () => {
    mostrar('login');
    try {
      const e = await chamarWebAuthn({ action: 'estado' });
      temCadastrada = !!e.cadastrada;
      mostrarModo(temCadastrada ? 'entrar' : 'cadastrar');
      if (temCadastrada) entrarDigital(true);
    } catch (err) {
      $('lg-carregando').hidden = true;
      msg('Não consegui conectar ao servidor de autenticação: ' + err.message, true);
    }
  })();
})();
