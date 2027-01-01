// Mini "dash": guarda os dados carregados, roda os cálculos (calc) e redesenha os elementos com data-draw.
// Mantém a mesma interface do painel anterior (dash.calc, dash.draw, dash.data, dash.params, dash.setParams).
(function () {
  const calcs = {}, draws = {}, base = {}, cache = {};
  let ready = false, erro = null;
  const CHAVE = 'vdr-params';
  let params = {};
  try { params = JSON.parse(localStorage.getItem(CHAVE) || '{}') || {}; } catch (e) { params = {}; }

  const resolve = (nome, pilha) => {
    if (cache[nome]) return cache[nome];
    if (erro) return { status: 'error', error: erro };
    if (!ready) return { status: 'loading' };
    if (nome in base) return (cache[nome] = { status: 'ok', data: base[nome] });
    const c = calcs[nome];
    if (!c) return { status: 'error', error: 'fonte desconhecida: ' + nome };
    if (pilha.includes(nome)) return { status: 'error', error: 'ciclo' };
    const ins = c.inputs.map((i) => resolve(i, pilha.concat(nome)));
    const ruim = ins.find((x) => x.status !== 'ok');
    if (ruim) return ruim;
    try { cache[nome] = { status: 'ok', data: c.fn(...ins.map((x) => x.data)) }; }
    catch (e) { console.error('calc', nome, e); cache[nome] = { status: 'error', error: String(e) }; }
    return cache[nome];
  };

  const redesenhar = () => {
    document.querySelectorAll('[data-draw]').forEach((el) => {
      const f = draws[el.dataset.draw];
      if (!f) return;
      try { f(el); } catch (e) { console.error('draw', el.dataset.draw, e); }
    });
  };

  window.dash = {
    calc(nome, def) { calcs[nome] = def; },
    draw(nome, fn) { draws[nome] = fn; },
    data(nome) { return resolve(nome, []); },
    params() { return params; },
    setParams(p) {
      params = Object.assign({}, params, p);
      try { localStorage.setItem(CHAVE, JSON.stringify(params)); } catch (e) { /* sem armazenamento */ }
      Object.keys(cache).forEach((k) => delete cache[k]);
      redesenhar();
    },
    carregar(dados) { Object.assign(base, dados); ready = true; erro = null; Object.keys(cache).forEach((k) => delete cache[k]); redesenhar(); },
    limpar() { Object.keys(base).forEach((k) => delete base[k]); Object.keys(cache).forEach((k) => delete cache[k]); ready = false; erro = null; redesenhar(); },
    falhar(msg) { erro = msg; Object.keys(cache).forEach((k) => delete cache[k]); redesenhar(); },
    redesenhar
  };
})();

// ---------- leitura do banco, no mesmo formato de linhas que o painel usa ----------
window.VDR = (function () {
  const cfg = window.VDR_CONFIG;
  // Remove qualquer sessão antiga salva no localStorage: a entrada agora é só por digital (passkey) em memória
  try {
    Object.keys(localStorage).forEach((k) => { if (/^sb-.*-auth-token/i.test(k)) localStorage.removeItem(k); });
  } catch (e) { /* sem armazenamento */ }
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  const ym = (d) => String(d).slice(0, 7);
  const br = (d) => { if (!d) return ''; const [y, m, dd] = String(d).slice(0, 10).split('-'); return dd + '/' + m + '/' + y; };
  const n = (x) => (x === null || x === undefined ? null : Number(x));

  // o banco devolve no máximo 1000 linhas por pedido: busca em páginas
  async function tudo(tabela, ordem) {
    const out = []; const passo = 1000;
    for (let i = 0; ; i += passo) {
      let q = sb.from(tabela).select('*').range(i, i + passo - 1);
      (ordem || []).forEach((o) => { q = q.order(o, { ascending: true }); });
      const { data, error } = await q;
      if (error) throw new Error(tabela + ': ' + error.message);
      out.push(...data);
      if (data.length < passo) break;
    }
    return out;
  }

  async function carregarTudo() {
    const [res, idx, flx, crt, cfgs, pos, lan, div] = await Promise.all([
      tudo('inv_v_resumo', ['titular', 'moeda', 'mes']), tudo('inv_indices', ['mes']), tudo('inv_fluxo', ['data', 'id']),
      tudo('inv_cartao', ['fatura', 'id']), tudo('inv_config'), tudo('inv_posicoes', ['mes']), tudo('inv_v_lancamentos', ['mes']), tudo('inv_dividendos', ['data', 'id'])
    ]);
    const resumo = res.map((r) => ({ carteira: r.titular, moeda: r.moeda, mes: ym(r.mes), renda_real: n(r.renda_real_brl) || 0, aportes_ret: n(r.aportes_ret_brl) || 0, patrimonio: n(r.patrimonio_brl) || 0, ganho: n(r.ganho_brl) || 0 }))
      .filter((r) => r.patrimonio || r.aportes_ret);
    const inflacao = idx.map((r) => ({ mes: ym(r.mes), ipca: n(r.ipca), cpi: n(r.cpi), ptax: n(r.ptax) }));
    const fluxo = flx.map((r) => ({ mes: ym(r.mes), data: br(r.data), conta: r.conta, descricao: r.descricao, valor: n(r.valor) || 0, forma: r.forma || '', tipo: r.tipo || '', categoria: r.categoria || '', item: r.item || '', hora: r.hora || null, forn: r.fornecedor || '' }));
    const cartao = crt.map((r) => ({ fatura: ym(r.fatura), data: br(r.data), cartao: r.cartao, descricao: r.descricao, valor: n(r.valor) || 0, parcela: r.parcela || '', categoria: r.categoria || 'Sem categoria', hora: r.hora || null, forn: r.fornecedor || '', item: r.item || '' }));
    const orc = cfgs.find((r) => r.chave === 'orcamento_mensal');
    const orcamento = [{ orcamento_mensal: orc ? Number(orc.valor) : null }];
    const posicoes = pos.map((r) => ({ mes: ym(r.mes), id: r.ativo_id, ativo: r.ativo, isin: r.isin || '', classe: r.classe || '', moeda: r.moeda || '', qtd: n(r.quantidade), custo: n(r.custo), preco: n(r.preco), valor: n(r.valor), ganho: n(r.ganho), rent_mes: n(r.rent_mes) }));
    const lancamentos = lan.map((r) => ({ mes: ym(r.mes), id: r.ativo_id, titular: r.titular, inst: r.instituicao || '', nome: r.nome || '', classe: r.classe || '', moeda: r.moeda, finalidade: r.finalidade || '', casal: r.no_casal ? 'Sim' : 'Não', aportes: n(r.aportes) || 0, resgates: n(r.resgates) || 0, saldo_final: n(r.saldo_final), si: n(r.saldo_inicial) || 0, prov: n(r.proventos) || 0, estimativa: !!r.estimativa }));
    // conta que entra já com saldo inicial (sem extrato do mês anterior): cria o saldo do mês anterior a partir do saldo inicial
    const prim = {}; lancamentos.forEach((r) => { if (!prim[r.id] || r.mes < prim[r.id].mes) prim[r.id] = r; });
    Object.values(prim).forEach((r) => { if (r.si > 0) { const [y, mm] = r.mes.split('-').map(Number); const d = new Date(Date.UTC(y, mm - 2, 1)); lancamentos.push(Object.assign({}, r, { mes: d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'), aportes: 0, resgates: 0, saldo_final: r.si, sint: true })); } });
    const dividendos = div.map((r) => ({ data: br(r.data), mes: ym(r.data), titular: r.titular, id: r.ativo_id || '', ativo: r.ativo || '', tipo: r.tipo || '', moeda: r.moeda, valor: n(r.valor) || 0, brl: n(r.valor_brl) || 0, fonte: r.fonte || '' }));
    const ultimo = flx.reduce((m, r) => (r.criado_em > m ? r.criado_em : m), '');
    return { resumo, inflacao, fluxo, cartao, orcamento, posicoes, lancamentos, dividendos, _ultimo: ultimo };
  }

  return { sb, carregarTudo };
})();
