// ---------- aba Despesas: cálculo (grade por categoria e mapa de horários) e desenhos ----------
(function () {
  const FORMAS = { todas: 'Todas', cartao: 'Cartão', pix: 'Pix', boleto: 'Boleto', outros: 'Outros' };
  const QUEM = { Casal: 'Casal', Gui: 'Guilherme', Roberta: 'Roberta', Beatriz: 'Beatriz' };
  const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const FAIXAS = { '7-23': [7, 23], '9-18': [9, 18], '0-23': [0, 23] };

  // hora e dia da semana no fuso de Brasília a partir do instante gravado (UTC)
  const fusoFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23', weekday: 'short' });
  const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const horaBR = (iso) => {
    if (!iso) return null; const d = new Date(iso); if (isNaN(d)) return null;
    const p = {}; fusoFmt.formatToParts(d).forEach((x) => { p[x.type] = x.value; });
    return { h: Number(p.hour) % 24, wd: WD[p.weekday], hm: new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(d) };
  };
  // cartão: o Itaú manda a hora já em Brasília, mas rotulada como UTC; troca o rótulo para virar o instante real
  const horaCartao = (iso) => iso ? String(iso).replace(/(Z|[+-]00(:?00)?)$/, '-03:00') : null;
  // agrupa descrições parecidas ("AMAZON PRIME*821R1" e "AMAZON PRIME*B02LP" viram "Amazon Prime")
  const normDesc = (s) => {
    let t = String(s || '').toUpperCase().replace(/\(US\$[^)]*\)/g, ' ').replace(/^(PIX (QRS|TRANSF)|PAG BOLETO|EC|MP|DL|IFD|PAG\*|INT PAG TIT)\s*\*?\s*/, '').replace(/[*]/g, ' ').replace(/[0-9]+\/[0-9]+/g, ' ').replace(/[^A-ZÀ-Ú ]/g, ' ').replace(/\s+/g, ' ').trim();
    t = t.split(' ').slice(0, 3).join(' ');
    return t ? t.charAt(0) + t.slice(1).toLowerCase() : 'Sem descrição';
  };
  const formaConta = (f) => { f = String(f || '').toUpperCase(); return f === 'PIX' ? 'pix' : f === 'BOLETO' ? 'boleto' : 'outros'; };
  const dIso = (br) => { const [d, m, y] = String(br).split('/'); return y + '-' + m + '-' + d; };

  window.vrDespRows = function (fluxo, cartao) {
    const out = [];
    fluxo.filter((r) => r.tipo === 'Despesa').forEach((r) => out.push({ mes: r.mes, data: r.data, iso: dIso(r.data), quem: window.vrDono(r.conta), forma: formaConta(r.forma), cat: r.categoria || 'Outros', forn: r.forn || normDesc(r.descricao), itemExp: r.item || '', item: r.item || r.forn || normDesc(r.descricao), desc: r.descricao, v: -r.valor, hora: r.hora || null, origem: r.conta }));
    cartao.forEach((r) => { const iso = dIso(r.data); out.push({ mes: iso.slice(0, 7), data: r.data, iso, quem: window.vrDono(r.cartao), forma: 'cartao', cat: r.categoria || 'Sem categoria', forn: r.forn || normDesc(r.descricao), itemExp: r.item || '', item: r.item || r.forn || normDesc(r.descricao), desc: r.descricao + (r.parcela ? ' (' + r.parcela + ')' : ''), v: r.valor, hora: horaCartao(r.hora), origem: 'Cartão ' + r.cartao }); });
    return out;
  };

  // extrato unificado dia a dia (estilo Itaú BR): todas as movimentações de conta corrente + compras/estornos de cartão
  const exFormaDe = (r) => {
    const t = String(r.tipo || '');
    if (t === 'Fatura cartão') return 'FATURA';
    if (t === 'Resgate investimento') return 'RESGATE';
    if (t === 'Aporte investimento' || t === 'Aplicação') return 'APORTE';
    if (t === 'Transferência') return 'TRANSF';
    const f = String(r.forma || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (f === 'PIX') return 'PIX';
    if (f === 'BOLETO') return 'BOLETO';
    if (f === 'DEBITO' || f === 'SAQUE') return 'DEBITO';
    if (f === 'PROVENTO') return 'PROVENTO';
    if (f === 'RESGATE') return 'RESGATE';
    if (f === 'TED' || f === 'DOC' || f === 'CREDITO') return 'CREDITO';
    return 'OUTROS';
  };

  window.vrExtratoRows = function (fluxo, cartao) {
    const out = [];
    let seq = 1;
    (fluxo || []).forEach((r) => {
      const iso = dIso(r.data);
      const grupo = r.tipo === 'Despesa' ? 'despesa' : r.tipo === 'Receita' ? 'entrada' : 'financeiro';
      const hb = horaBR(r.hora || null);
      const forn = r.forn || normDesc(r.descricao);
      out.push({
        id: 'f-' + (seq++),
        mes: r.mes || iso.slice(0, 7),
        data: r.data,
        iso,
        hora: r.hora || null,
        hm: hb ? hb.hm : '',
        quem: window.vrDono(r.conta),
        meio: r.conta || 'Conta corrente',
        exForma: exFormaDe(r),
        grupo,
        tipo: r.tipo || (r.valor < 0 ? 'Saída' : 'Entrada'),
        cat: r.categoria || (grupo === 'entrada' ? 'Outras receitas' : 'Outros'),
        itemExp: r.item || '',
        forn,
        desc: r.descricao || '',
        parcela: '',
        valor: Number(r.valor) || 0,
        editavel: grupo === 'despesa'
      });
    });
    (cartao || []).forEach((r) => {
      const iso = dIso(r.data);
      const h = horaCartao(r.hora);
      const hb = horaBR(h);
      const v = Number(r.valor) || 0;
      const forn = r.forn || normDesc(r.descricao);
      out.push({
        id: 'c-' + (seq++),
        mes: iso.slice(0, 7),
        data: r.data,
        iso,
        hora: h,
        hm: hb ? hb.hm : '',
        quem: window.vrDono(r.cartao),
        meio: 'Cartão ' + (r.cartao || ''),
        exForma: 'CARTAO',
        grupo: 'despesa',
        tipo: v < 0 ? 'Estorno cartão' : 'Compra cartão',
        cat: r.categoria || 'Sem categoria',
        itemExp: r.item || '',
        forn,
        desc: r.descricao || '',
        parcela: r.parcela || '',
        valor: -v,
        editavel: true
      });
    });
    out.sort((a, b) => (b.iso + ' ' + (b.hm || '00:00')).localeCompare(a.iso + ' ' + (a.hm || '00:00')) || (a.id < b.id ? 1 : -1));
    return out;
  };

  dash.calc('extrato', { inputs: ['fluxo', 'cartao'], fn: (fluxo, cartao) => {
    const p = dash.params();
    const sel = p.mes || window.vrMesAtual();
    const per = p.periodo || 'mes';
    const jan = window.vrMeses(sel, per);
    const carts = window.vrCarts();
    const ok = (q) => carts.some((c) => (c === 'Casal' ? q !== 'Beatriz' : q === c));
    const todas = window.vrExtratoRows(fluxo, cartao);
    const rows = todas.filter((r) => ok(r.quem) && jan.includes(r.mes));
    const todasCats = [...new Set(todas.filter((r) => r.grupo === 'despesa').map((r) => r.cat))].filter((c) => c && c !== 'Estorno').sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const itensPorCat = {};
    todas.forEach((r) => { if (r.itemExp) (itensPorCat[r.cat] = itensPorCat[r.cat] || new Set()).add(r.itemExp); });
    Object.keys(itensPorCat).forEach((k) => { itensPorCat[k] = [...itensPorCat[k]].sort((a, b) => a.localeCompare(b, 'pt-BR')); });
    const ultIso = rows.length ? rows[0].iso : '';
    return [{ sel, per, jan, carts, rows, todasCats, itensPorCat, ultIso }];
  }});

  // custo de vida por mês (visão "competência"). Antes de as compras do cartão estarem completas (menos de 20 no mês),
  // a soma das compras ficaria pela metade: nesses meses usa conta + fatura paga.
  window.vrCusto = function (fluxo, desp, ok) {
    const donos = [...new Set(desp.map((r) => r.quem))];
    const inicios = donos.map((q) => { const n = {}; desp.forEach((r) => { if (r.quem === q && r.forma === 'cartao') n[r.mes] = (n[r.mes] || 0) + 1; }); return Object.keys(n).filter((m) => n[m] >= 20).sort()[0]; }).filter(Boolean);
    const desde = inicios.length ? inicios.sort().pop() : desp.map((r) => r.mes).sort()[0] || null;
    const caixa = {}, mes = {};
    fluxo.filter((r) => ok(window.vrDono(r.conta)) && (r.tipo === 'Despesa' || r.tipo === 'Fatura cartão')).forEach((r) => { caixa[r.mes] = (caixa[r.mes] || 0) - r.valor; });
    desp.forEach((r) => { if (r.mes >= desde) mes[r.mes] = (mes[r.mes] || 0) + r.v; });
    Object.keys(caixa).forEach((m) => { if (!desde || m < desde) mes[m] = caixa[m]; });
    return { desde, caixa, mes };
  };

  dash.calc('despesas', { inputs: ['fluxo', 'cartao'], fn: (fluxo, cartao) => {
    const p = dash.params(); const sel = p.mes || window.vrMesAtual(); const per = p.periodo || 'mes';
    const forma = FORMAS[p.dforma] ? p.dforma : 'todas';
    const carts = window.vrCarts();
    const ok = (q) => carts.some((c) => (c === 'Casal' ? q !== 'Beatriz' : q === c));
    const todas = window.vrDespRows(fluxo, cartao).filter((r) => ok(r.quem) && (forma === 'todas' || r.forma === forma));
    const jan = window.vrMeses(sel, per);
    const cols = jan.length >= 6 ? jan : window.vrMeses(sel, '6m');
    const atual = window.vrMesAtual();
    const soma = (xs) => xs.reduce((s, x) => s + x.v, 0);
    const porMes = (xs) => cols.map((m) => soma(xs.filter((r) => r.mes === m)));

    // grade: categoria → item → lançamentos
    const naJanela = todas.filter((r) => cols.includes(r.mes));
    const cats = {};
    naJanela.forEach((r) => { (cats[r.cat] = cats[r.cat] || []).push(r); });
    const grade = Object.entries(cats).map(([cat, rs]) => {
      const its = {}; rs.forEach((r) => { (its[r.item] = its[r.item] || []).push(r); });
      const itens = Object.entries(its).map(([item, xs]) => ({ item, itemExp: xs[0].itemExp, forns: [...new Set(xs.map((x) => x.forn))], vals: porMes(xs), tot: soma(xs), tx: xs.slice().sort((a, b) => (b.iso + (b.hora || '')).localeCompare(a.iso + (a.hora || ''))) })).sort((a, b) => b.tot - a.tot);
      return { cat, vals: porMes(rs), tot: soma(rs), itens };
    }).sort((a, b) => b.tot - a.tot);
    const totais = porMes(naJanela);

    // cartões
    const totMes = (m) => soma(todas.filter((r) => r.mes === m));
    const mPer = jan.map(totMes); const totPer = mPer.reduce((a, b) => a + b, 0);
    const [ys, ms] = sel.split('-').map(Number);
    const ant = window.vrMeses(sel, '3m')[1];
    let proj = null, diaHoje = null;
    if (sel === atual) {
      const h = new Date();
      const dm = new Date(ys, ms, 0).getDate();
      const ultDiaDado = todas.filter((r) => r.mes === sel).reduce((mx, r) => Math.max(mx, Number(r.iso.slice(8, 10)) || 0), 0);
      diaHoje = ultDiaDado > 0 ? Math.min(ultDiaDado, h.getDate()) : h.getDate();
      proj = totMes(sel) / diaHoje * dm;
    }
    const custo = window.vrCusto(fluxo, window.vrDespRows(fluxo, cartao).filter((r) => ok(r.quem)), ok);
    const doze = window.vrMeses(sel === atual ? ant : sel, '12m').map((m) => (forma === 'todas' ? custo.mes[m] || 0 : forma === 'cartao' && m < custo.desde ? 0 : totMes(m))).filter((v) => v > 0);
    const ultData = todas.reduce((m, r) => (r.iso > m ? r.iso : m), '');

    // mapa de horários
    const faixa = FAIXAS[p.dhoras] || FAIXAS['7-23'];
    const horas = []; for (let h = faixa[0]; h <= faixa[1]; h++) horas.push(h);
    const comHora = (rs) => rs.map((r) => Object.assign({ hb: horaBR(r.hora) }, r)).filter((r) => r.hb);
    const doMes = todas.filter((r) => r.mes === sel);
    const hMes = comHora(doMes);
    const dmax = new Date(ys, ms, 0).getDate();
    const ultDia = sel === atual ? new Date().getDate() : sel < atual ? dmax : 0;
    const primeiroWd = new Date(ys, ms - 1, 1).getDay();
    const dias = []; for (let d = 1; d <= dmax; d++) {
      const rs = hMes.filter((r) => Number(r.data.slice(0, 2)) === d);
      dias.push({ d, futuro: d > ultDia, n: rs.length, v: soma(rs), h: horas.map((h) => { const x = rs.filter((r) => r.hb.h === h); return { n: x.length, v: soma(x), tx: x }; }) });
    }
    const hPer = comHora(todas.filter((r) => jan.includes(r.mes)));
    const semana = DIAS.map((_, w) => horas.map((h) => { const x = hPer.filter((r) => r.hb.wd === w && r.hb.h === h); return { n: x.length, v: soma(x), tx: x }; }));
    const porHora = {}; hPer.forEach((r) => { const k = r.hb.h; porHora[k] = porHora[k] || { n: 0, v: 0 }; porHora[k].n += 1; porHora[k].v += r.v; });
    const porDia = DIAS.map((_, w) => soma(hPer.filter((r) => r.hb.wd === w)));

    const tudo = window.vrDespRows(fluxo, cartao);
    const todasCats = [...new Set(tudo.map((r) => r.cat))].filter((c) => c && c !== 'Estorno').sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const itensPorCat = {}; tudo.forEach((r) => { if (r.itemExp) (itensPorCat[r.cat] = itensPorCat[r.cat] || new Set()).add(r.itemExp); });
    Object.keys(itensPorCat).forEach((k) => { itensPorCat[k] = [...itensPorCat[k]].sort((a, b) => a.localeCompare(b, 'pt-BR')); });
    return [{
      todasCats, itensPorCat, sel, per, forma, cols, jan, atual, grade, totais, totPer, medPer: totPer / jan.length,
      mesSel: totMes(sel), mesAnt: totMes(ant), ant, proj, diaHoje, med12: doze.length ? doze.reduce((a, b) => a + b, 0) / doze.length : null, n12: doze.length,
      ultData, vazio: !todas.length, soBeatriz: carts.length === 1 && carts[0] === 'Beatriz',
      horas, dias, primeiroWd, semana, porHora, porDia,
      nHora: hPer.length, nPer: todas.filter((r) => jan.includes(r.mes)).length, nHoraMes: hMes.length, nMes: doMes.length
    }];
  }});

  // ---------- desenhos ----------
  const n0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  const n1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const mil = (v) => (Math.abs(v) < 50 ? '–' : n1.format(v / 1e3));
  const brl = (v) => 'R$ ' + (Math.abs(v) >= 1e3 ? n1.format(v / 1e3) + ' mil' : n0.format(v));
  const curto = (v) => (v >= 1e3 ? n1.format(v / 1e3) + 'k' : n0.format(v));
  const mesTxt = (m) => MESES[Number(m.slice(5)) - 1] + '/' + m.slice(2, 4);
  const mesLongo = (m) => ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][Number(m.slice(5)) - 1];
  const E = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const pegar = () => { const d = dash.data('despesas'); return { d, r: d.status === 'ok' && d.data ? d.data[0] : null }; };
  const estado = (el, d) => { el.replaceChildren(E('div', 'mk-sub', d.status === 'loading' ? 'Carregando…' : d.status === 'error' ? 'Erro: ' + d.error : '—')); };
  const abertos = new Set();
  let editando = null, salvando = false, erroEd = '';
  async function salvarCat(forns, cat, item) {
    salvando = true; erroEd = ''; dash.redesenhar();
    try {
      const { data, error } = await window.VDR.sb.rpc('inv_recategorizar', { fornecedores: forns, categoria: cat, item: item || null });
      if (error) throw error;
      const dados = await window.VDR.carregarTudo();
      editando = null; salvando = false; dash.carregar(dados);
      const t = document.getElementById('dp-aviso'); if (t) { t.textContent = 'Agora em “' + cat + (item ? ' › ' + item : '') + '”: '  + data + ' lançamento(s) alterados. Os próximos de ' + forns.join(', ') + ' já entram assim.'; t.hidden = false; }
    } catch (e) { salvando = false; erroEd = 'Não deu para salvar: ' + (e.message || e); dash.redesenhar(); }
  }
  const editor = (it, cats, itensPorCat, ncols) => {
    const tr = E('tr', 'dp-ed'); const td = E('td'); td.colSpan = ncols;
    const box = E('div', 'dp-edbox');
    const curCat = it._cat; const curItem = it.itemExp || '';
    box.append(E('span', '', it.forns.join(', ') + ':'));
    const lc = E('label', 'dp-edl', 'Categoria ');
    const sel = E('select', 'dash-select'); cats.forEach((c) => sel.append(new Option(c, c))); sel.append(new Option('+ nova categoria…', '__nova'));
    if (cats.includes(curCat)) sel.value = curCat;
    const inp = E('input', 'dp-edin'); inp.placeholder = 'Nome da categoria'; inp.maxLength = 40; inp.hidden = true;
    lc.append(sel, inp);
    const li = E('label', 'dp-edl', 'Subgrupo ');
    const si = E('select', 'dash-select');
    const ii = E('input', 'dp-edin'); ii.placeholder = 'Nome do subgrupo'; ii.maxLength = 40; ii.hidden = true;
    const encherItens = (cat, valor) => {
      si.replaceChildren(new Option('(nenhum: mostra o nome do fornecedor)', ''));
      (itensPorCat[cat] || []).forEach((x) => si.append(new Option(x, x)));
      si.append(new Option('+ novo subgrupo…', '__novo'));
      si.value = [...si.options].some((o) => o.value === valor) ? valor : '';
      ii.hidden = true;
    };
    encherItens(curCat, curItem);
    li.append(si, ii);
    sel.addEventListener('change', () => { inp.hidden = sel.value !== '__nova'; if (!inp.hidden) inp.focus(); encherItens(sel.value, si.value); });
    si.addEventListener('change', () => { ii.hidden = si.value !== '__novo'; if (!ii.hidden) ii.focus(); });
    [sel, si, inp, ii].forEach((x) => x.addEventListener('click', (e) => e.stopPropagation()));
    const ok = E('button', 'mk-pill on', salvando ? 'Salvando…' : 'Salvar'); ok.type = 'button'; ok.disabled = salvando;
    const no = E('button', 'mk-pill', 'Cancelar'); no.type = 'button';
    const msg = E('span', 'dp-edmsg', erroEd);
    ok.addEventListener('click', (e) => {
      e.stopPropagation();
      const cat = sel.value === '__nova' ? inp.value.trim() : sel.value;
      const item = si.value === '__novo' ? ii.value.trim() : si.value;
      if (!cat) { msg.textContent = 'Escreva o nome da categoria.'; return; }
      if (si.value === '__novo' && !item) { msg.textContent = 'Escreva o nome do subgrupo.'; return; }
      if (cat === curCat && item === curItem) { editando = null; dash.redesenhar(); return; }
      salvarCat(it.forns, cat, item);
    });
    no.addEventListener('click', (e) => { e.stopPropagation(); editando = null; erroEd = ''; dash.redesenhar(); });
    box.append(lc, li, ok, no, msg);
    box.append(E('div', 'mk-sub', 'Muda todos os lançamentos desse fornecedor (de todas as pessoas e meses) e vale para os próximos que chegarem.'));
    td.append(box); tr.append(td); return tr;
  };

  dash.draw('dpPills', (el) => {
    const p = dash.params(); const carts = window.vrCarts();
    el.querySelectorAll('[data-quem]').forEach((b) => b.classList.toggle('on', carts.length === 1 && carts[0] === b.dataset.quem));
    el.querySelectorAll('[data-forma]').forEach((b) => b.classList.toggle('on', (FORMAS[p.dforma] ? p.dforma : 'todas') === b.dataset.forma));
    el.querySelectorAll('[data-vis]').forEach((b) => b.classList.toggle('on', (p.dvis || 'cal') === b.dataset.vis));
    el.querySelectorAll('[data-med]').forEach((b) => b.classList.toggle('on', (p.dmed || 'n') === b.dataset.med));
    const hs = el.querySelector('#dp-horas'); if (hs) hs.value = FAIXAS[p.dhoras] ? p.dhoras : '7-23';
  });

  const card = (lbl, val, note) => { const c = E('div', 'mk-card'); c.append(E('div', 'mk-lbl', lbl), E('div', 'mk-big', val), E('div', 'mk-note mk-mute', note)); return c; };
  dash.draw('dpCards', (el) => {
    const { d, r } = pegar(); if (!r) { estado(el, d); return; }
    el.replaceChildren();
    const ate = r.ultData ? ' · dado até ' + r.ultData.slice(8, 10) + '/' + r.ultData.slice(5, 7) : '';
    if (r.per === 'mes') el.append(card('Gasto em ' + mesLongo(r.sel), brl(r.mesSel), r.sel === r.atual ? 'mês em andamento' + ate : 'mês fechado'));
    else el.append(card('Gasto no período', brl(r.totPer), r.jan.length + ' meses · média ' + brl(r.medPer) + '/mês'));
    el.append(r.proj !== null ? card('Projeção de ' + mesLongo(r.sel), brl(r.proj), 'ritmo ' + brl(r.mesSel / r.diaHoje) + '/dia (até dia ' + r.diaHoje + ')') : card('Gasto em ' + mesLongo(r.sel), brl(r.mesSel), 'mês selecionado'));
    el.append(card('Mês anterior', brl(r.mesAnt), mesLongo(r.ant)));
    el.append(card('Média 12 meses', r.med12 === null ? '—' : brl(r.med12), r.n12 ? 'meses fechados com dado: ' + r.n12 : 'sem meses fechados'));
  });

  dash.draw('dpGrade', (el) => {
    const { d, r } = pegar(); if (!r) { estado(el, d); return; }
    el.replaceChildren();
    if (r.vazio) { el.append(E('div', 'mk-sub', r.soBeatriz ? 'Sem despesas da Beatriz: nenhuma conta ou cartão dela está ligado ao Open Finance ainda.' : 'Nenhuma despesa com esses filtros.')); return; }
    const wrap = E('div', 'dp-scroll'); const t = E('table', 'dp-t');
    const hr = E('tr'); hr.append(E('th', '', 'Categoria'));
    r.cols.forEach((m) => { const th = E('th', r.jan.includes(m) ? 'dp-per' : '', mesTxt(m) + (m === r.atual ? '*' : '')); hr.append(th); });
    hr.append(E('th', '', 'Total')); const th = E('thead'); th.append(hr); t.append(th);
    const tb = E('tbody');
    const linha = (cls, nome, vals, tot, nivel, onclick, aberto) => {
      const tr = E('tr', cls); const td = E('td');
      if (onclick) { td.append(E('span', 'dp-seta', aberto ? '▾' : '▸')); tr.addEventListener('click', onclick); tr.tabIndex = 0; tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onclick(); } }); }
      td.append(document.createTextNode(nome)); td.style.paddingLeft = (6 + nivel * 16) + 'px'; tr.append(td);
      vals.forEach((v, i) => tr.append(E('td', r.jan.includes(r.cols[i]) ? 'dp-per' : '', mil(v))));
      tr.append(E('td', 'dp-tot', mil(tot))); return tr;
    };
    const redraw = () => dash.redesenhar();
    r.grade.forEach((c) => {
      const kc = 'c|' + c.cat; const ac = abertos.has(kc);
      tb.append(linha('dp-cat', c.cat, c.vals, c.tot, 0, () => { ac ? abertos.delete(kc) : abertos.add(kc); redraw(); }, ac));
      if (!ac) return;
      c.itens.forEach((it) => {
        const ki = 'i|' + c.cat + '|' + it.item; const ai = abertos.has(ki);
        const li = linha('dp-item', it.item, it.vals, it.tot, 1, () => { ai ? abertos.delete(ki) : abertos.add(ki); redraw(); }, ai);
        const lp = E('button', 'dp-lapis', '✎'); lp.type = 'button'; lp.title = 'Editar categoria de ' + it.forns.join(', '); lp.setAttribute('aria-label', lp.title);
        lp.addEventListener('click', (e) => { e.stopPropagation(); editando = editando === ki ? null : ki; erroEd = ''; redraw(); });
        li.firstChild.append(lp); tb.append(li);
        if (editando === ki) { it._cat = c.cat; tb.append(editor(it, r.todasCats, r.itensPorCat, r.cols.length + 2)); }
        if (!ai) return;
        const tr = E('tr', 'dp-tx'); const td = E('td'); td.colSpan = r.cols.length + 2;
        it.tx.slice(0, 60).forEach((x) => {
          const hb = horaBR(x.hora);
          const l = E('div', 'dp-txl');
          l.append(E('span', 'dp-txd', x.data.slice(0, 5) + '/' + x.data.slice(8) + (hb ? ' ' + hb.hm : '')), E('span', 'dp-txf', FORMAS[x.forma]), E('span', 'dp-txn', x.desc + ' · ' + x.origem), E('span', 'dp-txv', 'R$ ' + n1.format(x.v).replace(/,0$/, '')));
          td.append(l);
        });
        if (it.tx.length > 60) td.append(E('div', 'mk-sub', '… e mais ' + (it.tx.length - 60) + ' lançamentos'));
        tr.append(td); tb.append(tr);
      });
    });
    t.append(tb);
    const tf = E('tfoot'); tf.append(linha('dp-total', 'Total', r.totais, r.totais.reduce((a, b) => a + b, 0), 0)); t.append(tf);
    wrap.append(t); el.append(wrap);
  });

  const cls = (c, max, futuro, med) => { if (futuro) return 'hz hzf'; const v = med === 'v' ? c.v : c.n; if (!c.n) return 'hz hz0'; const q = v / (max || 1); return 'hz ' + (q > 0.66 ? 'hz3' : q > 0.33 ? 'hz2' : 'hz1'); };
  const rot = (c, med) => (med === 'v' ? (c.n ? curto(c.v) : '0') : String(c.n));

  dash.draw('dpHeatCards', (el) => {
    const { d, r } = pegar(); if (!r) { estado(el, d); return; }
    const med = dash.params().dmed || 'n'; const sem = (dash.params().dvis || 'cal') === 'sem';
    el.replaceChildren();
    const top = Object.entries(r.porHora).sort((a, b) => (med === 'v' ? b[1].v - a[1].v : b[1].n - a[1].n)).slice(0, 3);
    const c1 = E('div', 'mk-box'); c1.append(E('div', 'mk-lbl', sem ? 'Transações com horário no período' : 'Transações com horário em ' + mesLongo(r.sel)), E('div', 'mk-big', n0.format(sem ? r.nHora : r.nHoraMes)), E('div', 'mk-note mk-mute', 'de ' + n0.format(sem ? r.nPer : r.nMes) + ' no total (débitos automáticos e boletos agendados não têm hora)'));
    const c2 = E('div', 'mk-box'); c2.append(E('div', 'mk-lbl', 'Horários com mais gastos (período)'));
    const pl = E('div', 'dp-chips'); top.forEach(([h, x]) => pl.append(E('span', 'dp-chip', String(h).padStart(2, '0') + ':00 · ' + (med === 'v' ? brl(x.v) : x.n)))); if (!top.length) pl.append(E('span', 'mk-mute', '—')); c2.append(pl);
    const wd = r.porDia.indexOf(Math.max(...r.porDia));
    const c3 = E('div', 'mk-box'); c3.append(E('div', 'mk-lbl', 'Dia da semana em que mais gasta (período)'), E('div', 'mk-big', r.nHora ? ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'][wd] : '—'), E('div', 'mk-note mk-mute', r.nHora ? brl(r.porDia[wd]) + ' com horário registrado' : ''));
    el.append(c1, c2, c3);
  });

  // clique numa célula do mapa abre a lista das transações daquele horário (como no painel do WhatsApp)
  let heatAberto = null;
  const DIAS_LONGO = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const celula = (c, max, futuro, med, chave, rotulo) => {
    const b = E('button', cls(c, max, futuro, med) + (heatAberto && heatAberto.chave === chave ? ' hz-on' : '')); b.type = 'button';
    if (futuro || !c.n) { b.disabled = true; return b; }
    b.title = rotulo + ': ' + c.n + ' transação(ões), ' + brl(c.v) + ' — clique para ver';
    b.addEventListener('click', () => { heatAberto = heatAberto && heatAberto.chave === chave ? null : { chave, rotulo, tx: c.tx }; dash.redesenhar(); });
    return b;
  };
  const painelHeat = () => {
    const a = heatAberto; const box = E('div', 'dp-hpainel');
    const tot = a.tx.reduce((s, x) => s + x.v, 0);
    const cab = E('div', 'dp-hcab'); cab.append(E('b', '', a.rotulo), E('span', 'mk-mute', a.tx.length + ' transação(ões) · ' + brl(tot)));
    const fechar = E('button', 'mk-pill', 'Fechar'); fechar.type = 'button'; fechar.addEventListener('click', () => { heatAberto = null; dash.redesenhar(); }); cab.append(fechar);
    box.append(cab);
    [...a.tx].sort((x, y) => (x.iso + x.hb.hm).localeCompare(y.iso + y.hb.hm)).forEach((x) => {
      const l = E('div', 'dp-txl dp-hl');
      l.append(E('span', 'dp-txd', x.data.slice(0, 5) + ' ' + DIAS[x.hb.wd] + ' ' + x.hb.hm), E('span', 'dp-txf', FORMAS[x.forma]), E('span', 'dp-txn', x.desc + ' · ' + x.cat + ' · ' + x.origem), E('span', 'dp-txv', 'R$ ' + n1.format(x.v).replace(/,0$/, '')));
      box.append(l);
    });
    return box;
  };

  dash.draw('dpHeat', (el) => {
    const { d, r } = pegar(); if (!r) { estado(el, d); return; }
    const p = dash.params(); const med = p.dmed || 'n';
    el.replaceChildren();
    if ((p.dvis || 'cal') === 'cal') {
      const max = Math.max(1, ...r.dias.flatMap((x) => x.h.map((c) => (med === 'v' ? c.v : c.n))));
      const g = E('div', 'dp-cal');
      DIAS.forEach((w) => g.append(E('div', 'dp-calh', w)));
      for (let i = 0; i < r.primeiroWd; i++) g.append(E('div'));
      r.dias.forEach((x) => {
        const c = E('div', 'dp-dia' + (x.futuro ? ' fut' : ''));
        const h = E('div', 'dp-diah'); h.append(E('span', '', String(x.d)), E('span', 'mk-mute', x.futuro ? '' : (med === 'v' ? brl(x.v) : x.n + ' tr'))); c.append(h);
        x.h.forEach((cel, i) => { const hh = String(r.horas[i]).padStart(2, '0'); const b = celula(cel, max, x.futuro, med, 'cal:' + r.sel + ':' + x.d + ':' + r.horas[i], x.d + '/' + r.sel.slice(5) + ' (' + DIAS[(r.primeiroWd + x.d - 1) % 7] + ') às ' + hh + 'h'); b.append(E('span', '', String(r.horas[i]).padStart(2, '0') + ':00'), E('span', '', x.futuro ? '' : rot(cel, med))); c.append(b); });
        g.append(c);
        const pos = r.primeiroWd + x.d - 1; const fimSemana = pos % 7 === 6 || x.d === r.dias.length;
        if (fimSemana && heatAberto && heatAberto.chave.startsWith('cal:' + r.sel + ':')) {
          const dA = Number(heatAberto.chave.split(':')[2]); const posA = r.primeiroWd + dA - 1;
          if (Math.floor(posA / 7) === Math.floor(pos / 7)) g.append(painelHeat());
        }
      });
      el.append(g);
      el.append(E('div', 'mk-foot', 'Calendário de ' + mesLongo(r.sel) + ' (mês escolhido no seletor). Clique num horário para ver as transações. Cor mais forte = mais ' + (med === 'v' ? 'dinheiro' : 'transações') + ' naquela hora; vermelho claro = nenhuma; cinza = ainda não chegou.'));
    } else {
      const max = Math.max(1, ...r.semana.flat().map((c) => (med === 'v' ? c.v : c.n)));
      const g = E('div', 'dp-sem'); g.append(E('div'));
      DIAS.forEach((w) => g.append(E('div', 'dp-calh', w)));
      r.horas.forEach((h, j) => {
        g.append(E('div', 'dp-semh', String(h).padStart(2, '0') + 'h'));
        r.semana.forEach((col, w) => { const b = celula(col[j], max, false, med, 'sem:' + r.jan.join(',') + ':' + w + ':' + h, DIAS_LONGO[w] + ' às ' + String(h).padStart(2, '0') + 'h (' + r.jan.map(mesTxt).join(', ') + ')'); b.style.justifyContent = 'center'; b.append(E('span', '', rot(col[j], med))); g.append(b); });
        if (heatAberto && heatAberto.chave.startsWith('sem:' + r.jan.join(',') + ':') && Number(heatAberto.chave.split(':').pop()) === h) g.append(painelHeat());
      });
      el.append(g);
      el.append(E('div', 'mk-foot', 'Semana típica: soma de todas as segundas, terças etc. dos meses do período escolhido (' + r.jan.map(mesTxt).join(', ') + '), ignorando o dia do mês. Clique num horário para ver as transações.'));
    }
  });

  // ---------- Extrato dia a dia (estilo Itaú BR) abaixo de "Quando vocês gastam" ----------
  const EX_TIPOS = [
    { id: 'TODOS', lbl: 'Tudo' },
    { id: 'DESPESAS', lbl: 'Só despesas' },
    { id: 'PIX', lbl: 'PIX' },
    { id: 'CARTAO', lbl: 'Cartão' },
    { id: 'BOLETO', lbl: 'Boleto' },
    { id: 'DEBITO', lbl: 'Débito / Saque' },
    { id: 'ENTRADA', lbl: 'Entradas / Proventos' },
    { id: 'FIN', lbl: 'Resgates / Faturas / Aportes' }
  ];
  const EX_FORMA_LBL = { PIX: 'PIX', CARTAO: 'Cartão', BOLETO: 'Boleto', DEBITO: 'Débito', PROVENTO: 'Provento', CREDITO: 'Crédito', RESGATE: 'Resgate', FATURA: 'Fatura', APORTE: 'Aporte', TRANSF: 'Transf.', OUTROS: 'Outros' };
  const n2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtBRL2 = (v, sign) => {
    const s = v < -0.005 ? '−' : (v > 0.005 && sign ? '+' : '');
    return s + 'R$ ' + n2.format(Math.abs(v));
  };
  const exState = { tipo: 'TODOS', subPer: 'all', dir: 'all', busca: '', mostrarFin: true, openId: null, collapsedDays: new Set(), showAllDays: false, mounted: false };

  const exFilterRows = (r) => {
    const q = exState.busca.trim().toLowerCase();
    let minIso = '';
    if (exState.subPer !== 'all' && r.ultIso) {
      const dias = Number(exState.subPer);
      const [y, m, d] = r.ultIso.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d - (dias - 1)));
      minIso = dt.toISOString().slice(0, 10);
    }
    return r.rows.filter((tx) => {
      if (!exState.mostrarFin && tx.grupo === 'financeiro') return false;
      if (exState.tipo === 'DESPESAS' && tx.grupo !== 'despesa') return false;
      if (exState.tipo === 'PIX' && tx.exForma !== 'PIX') return false;
      if (exState.tipo === 'CARTAO' && tx.exForma !== 'CARTAO') return false;
      if (exState.tipo === 'BOLETO' && tx.exForma !== 'BOLETO') return false;
      if (exState.tipo === 'DEBITO' && tx.exForma !== 'DEBITO') return false;
      if (exState.tipo === 'ENTRADA' && tx.grupo !== 'entrada') return false;
      if (exState.tipo === 'FIN' && tx.grupo !== 'financeiro') return false;
      if (exState.dir === 'out' && tx.valor >= 0) return false;
      if (exState.dir === 'in' && tx.valor <= 0) return false;
      if (minIso && tx.iso < minIso) return false;
      if (q) {
        const hay = (tx.desc + ' ' + tx.forn + ' ' + tx.cat + ' ' + tx.meio + ' ' + tx.quem + ' ' + tx.exForma + ' ' + tx.tipo + ' ' + Math.abs(tx.valor)).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  };

  dash.draw('dpExtrato', (el) => {
    const d = dash.data('extrato');
    if (d.status !== 'ok' || !d.data || !d.data[0]) { estado(el, d); exState.mounted = false; return; }
    const r = d.data[0];

    // monta estrutura fixa uma vez para não perder foco da busca ao digitar
    if (!exState.mounted || !el.querySelector('#ex-lista')) {
      exState.mounted = true;
      el.replaceChildren();

      const head = E('div', 'ex-head');
      const top = E('div', 'ex-head-top');
      const tl = E('div');
      const trw = E('div', 'ex-title-row');
      trw.append(E('span', 'ex-logo', 'Itaú'), E('h3', 'ex-title', 'Extrato dia a dia'), (() => { const s = E('span', 'ex-cnt'); s.id = 'ex-cnt'; return s; })());
      const sub = E('div', 'mk-sub', 'Todas as movimentações da conta e dos cartões em ordem cronológica (PIX, cartão, boleto, débito, saques/resgates, faturas, aportes e proventos). Clique em qualquer lançamento para ver detalhes ou recategorizar.');
      sub.style.marginTop = '4px';
      tl.append(trw, sub);

      const trActs = E('div', 'gr-pills-sm');
      const bTog = E('button', 'mk-pill', 'Recolher dias'); bTog.type = 'button'; bTog.id = 'ex-btn-tog';
      const bCsv = E('button', 'mk-pill', '↓ Exportar CSV'); bCsv.type = 'button'; bCsv.id = 'ex-btn-csv';
      trActs.append(bTog, bCsv);
      top.append(tl, trActs);

      const kpis = E('div', 'ex-kpis'); kpis.id = 'ex-kpis';
      head.append(top, kpis);

      const bar = E('div', 'ex-bar');
      const r1 = E('div', 'ex-bar-row');
      const inp = E('input', 'ex-search'); inp.type = 'search'; inp.id = 'ex-busca'; inp.placeholder = 'Buscar descrição, fornecedor, categoria, cartão ou valor…';
      const selPer = E('select', 'dash-select'); selPer.id = 'ex-subper';
      [['all', 'Todo o período selecionado'], ['2', 'Últimos 2 dias'], ['7', 'Últimos 7 dias'], ['15', 'Últimos 15 dias'], ['30', 'Últimos 30 dias']].forEach(([v, l]) => selPer.append(new Option(l, v)));
      const selDir = E('select', 'dash-select'); selDir.id = 'ex-dir';
      [['all', 'Entradas e saídas'], ['out', 'Só saídas (−)'], ['in', 'Só entradas (+)']].forEach(([v, l]) => selDir.append(new Option(l, v)));
      r1.append(inp, selPer, selDir);

      const r2 = E('div', 'ex-bar-row');
      r2.append(E('span', 'dp-lb', 'Tipo'));
      const pills = E('div', 'ex-pills'); pills.id = 'ex-pills';
      r2.append(pills);

      const r3 = E('div', 'ex-chk-row');
      const lbl = E('label', 'ex-chk');
      const chk = E('input'); chk.type = 'checkbox'; chk.id = 'ex-chk-fin'; chk.checked = exState.mostrarFin;
      lbl.append(chk, E('span', '', 'Mostrar também Faturas pagas, Resgates e Aportes (com selo informativo para não duplicar com as compras do cartão)'));
      const bLim = E('button', 'lg-link', 'Limpar filtros'); bLim.type = 'button'; bLim.id = 'ex-limpar';
      r3.append(lbl, bLim);

      bar.append(r1, r2, r3);

      const lista = E('div'); lista.id = 'ex-lista';
      const foot = E('div', 'ex-foot'); foot.id = 'ex-foot';

      el.append(head, bar, lista, foot);

      const rerender = () => dash.redesenhar();
      inp.addEventListener('input', (e) => { exState.busca = e.target.value; exState.showAllDays = false; rerender(); });
      selPer.addEventListener('change', (e) => { exState.subPer = e.target.value; exState.showAllDays = false; rerender(); });
      selDir.addEventListener('change', (e) => { exState.dir = e.target.value; exState.showAllDays = false; rerender(); });
      chk.addEventListener('change', (e) => { exState.mostrarFin = e.target.checked; rerender(); });
      bLim.addEventListener('click', () => {
        exState.tipo = 'TODOS'; exState.subPer = 'all'; exState.dir = 'all'; exState.busca = ''; exState.mostrarFin = true; exState.openId = null; exState.showAllDays = false;
        inp.value = ''; selPer.value = 'all'; selDir.value = 'all'; chk.checked = true;
        rerender();
      });
      bTog.addEventListener('click', () => {
        const cur = dash.data('extrato'); if (cur.status !== 'ok' || !cur.data || !cur.data[0]) return;
        const ds = [...new Set(exFilterRows(cur.data[0]).map((x) => x.iso))];
        const allCol = ds.length > 0 && ds.every((x) => exState.collapsedDays.has(x));
        if (allCol) exState.collapsedDays.clear(); else ds.forEach((x) => exState.collapsedDays.add(x));
        rerender();
      });
      bCsv.addEventListener('click', () => {
        const cur = dash.data('extrato'); if (cur.status !== 'ok' || !cur.data || !cur.data[0]) return;
        const xs = exFilterRows(cur.data[0]);
        const escCsv = (s) => '"' + String(s || '').replace(/"/g, '""') + '"';
        const header = 'Data;Hora;Titular;Conta_Cartao;Forma;Tipo;Categoria;Fornecedor;Descricao;Valor\n';
        const body = xs.map((x) => [x.data, x.hm, x.quem, x.meio, EX_FORMA_LBL[x.exForma] || x.exForma, x.tipo, x.cat, x.forn, x.desc, x.valor.toFixed(2).replace('.', ',')].map(escCsv).join(';')).join('\n');
        const blob = new Blob(['\uFEFF' + header + body], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = 'extrato-itau-' + cur.data[0].sel + '.csv'; a.click();
        URL.revokeObjectURL(url);
      });
    }

    // sincroniza controles e pílulas
    const pBox = el.querySelector('#ex-pills');
    pBox.replaceChildren(...EX_TIPOS.map((t) => {
      const b = E('button', 'ex-pill' + (exState.tipo === t.id ? ' on' : ''), t.lbl);
      b.type = 'button';
      b.addEventListener('click', () => {
        exState.tipo = t.id; exState.showAllDays = false;
        if (t.id === 'FIN') { exState.mostrarFin = true; const ck = el.querySelector('#ex-chk-fin'); if (ck) ck.checked = true; }
        dash.redesenhar();
      });
      return b;
    }));

    const rows = exFilterRows(r);
    const despRows = rows.filter((x) => x.grupo === 'despesa');
    const entRows = rows.filter((x) => x.grupo === 'entrada');
    const finRows = rows.filter((x) => x.grupo === 'financeiro');
    const sumDesp = despRows.reduce((s, x) => s + x.valor, 0);
    const sumEnt = entRows.reduce((s, x) => s + x.valor, 0);
    const sumFin = finRows.reduce((s, x) => s + x.valor, 0);
    const liq = sumEnt + sumDesp;

    el.querySelector('#ex-cnt').textContent = n0.format(rows.length) + (rows.length === 1 ? ' lançamento' : ' lançamentos');

    const mkK = (l, v, s, cls) => {
      const c = E('div', 'ex-kpi');
      c.append(E('div', 'ex-kpi-l', l), E('div', 'ex-kpi-v' + (cls ? ' ' + cls : ''), v), E('div', 'ex-kpi-s', s));
      return c;
    };
    const nPix = despRows.filter((x) => x.exForma === 'PIX').length;
    const nCrt = despRows.filter((x) => x.exForma === 'CARTAO').length;
    const nOut = despRows.length - nPix - nCrt;
    el.querySelector('#ex-kpis').replaceChildren(
      mkK('Despesas (PIX + Cartão + Bol. + Déb.)', fmtBRL2(sumDesp), despRows.length + ' saídas (' + nPix + ' PIX · ' + nCrt + ' cartão · ' + nOut + ' bol/déb)', sumDesp < 0 ? 'mk-bad' : ''),
      mkK('Entradas & Proventos', fmtBRL2(sumEnt, true), entRows.length + (entRows.length === 1 ? ' entrada' : ' entradas') + ' (PIX / proventos / receitas)', sumEnt > 0 ? 'mk-ok' : ''),
      mkK('Mov. financeiras (Resg./Fat./Aporte)', fmtBRL2(sumFin, true), finRows.length + ' mov. · não duplicam nas despesas', ''),
      mkK('Saldo líquido (Entradas − Despesas)', fmtBRL2(liq, true), liq >= 0 ? 'Entradas acima das despesas no filtro' : 'Saídas acima das entradas no filtro', liq >= 0 ? 'mk-ok' : 'mk-bad')
    );

    const byDay = new Map();
    rows.forEach((x) => { if (!byDay.has(x.iso)) byDay.set(x.iso, []); byDay.get(x.iso).push(x); });
    const allDays = [...byDay.keys()].sort((a, b) => b.localeCompare(a));
    const allCol = allDays.length > 0 && allDays.every((x) => exState.collapsedDays.has(x));
    el.querySelector('#ex-btn-tog').textContent = allCol ? 'Expandir dias' : 'Recolher dias';

    const listaEl = el.querySelector('#ex-lista');
    listaEl.replaceChildren();
    if (!allDays.length) {
      const v = E('div', 'mk-sub', 'Nenhuma movimentação encontrada neste período com esses filtros.');
      v.style.padding = '22px 16px'; v.style.textAlign = 'center';
      listaEl.append(v);
    } else {
      const LIMITE_DIAS = 35;
      const showDays = exState.showAllDays ? allDays : allDays.slice(0, LIMITE_DIAS);
      showDays.forEach((day) => {
        const list = byDay.get(day);
        const [yy, mm, dd] = day.split('-').map(Number);
        const wd = DIAS_LONGO[new Date(yy, mm - 1, dd).getDay()];
        const dtShort = String(dd).padStart(2, '0') + '/' + String(mm).padStart(2, '0');
        const dtFull = String(dd).padStart(2, '0') + ' de ' + mesLongo(day.slice(0, 7)) + ' de ' + yy;
        const collapsed = exState.collapsedDays.has(day);
        const dDesp = list.filter((x) => x.grupo === 'despesa').reduce((s, x) => s + x.valor, 0);
        const dEnt = list.filter((x) => x.grupo === 'entrada').reduce((s, x) => s + x.valor, 0);
        const dNet = dEnt + dDesp;

        const sec = E('div', 'ex-day');
        const hdr = E('button', 'ex-day-h'); hdr.type = 'button';
        const hl = E('div', 'ex-day-l');
        hl.append(E('span', 'dp-seta', collapsed ? '▸' : '▾'), E('span', 'ex-day-dt', dtShort), E('span', 'ex-day-w', wd + ', ' + dtFull), E('span', 'mk-mute', '· ' + list.length + ' mov.'));
        const hr = E('div', 'ex-day-r');
        if (dDesp < -0.005) hr.append(E('span', 'mk-bad', 'Saídas ' + fmtBRL2(dDesp)));
        if (dEnt > 0.005) hr.append(E('span', 'mk-ok', 'Entradas ' + fmtBRL2(dEnt, true)));
        hr.append(E('span', 'ex-day-net ' + (dNet > 0.005 ? 'mk-ok' : ''), 'Dia: ' + fmtBRL2(dNet, true)));
        hdr.append(hl, hr);
        hdr.addEventListener('click', () => { collapsed ? exState.collapsedDays.delete(day) : exState.collapsedDays.add(day); dash.redesenhar(); });
        sec.append(hdr);

        if (!collapsed) {
          list.forEach((tx) => {
            const isOpen = exState.openId === tx.id;
            const isFin = tx.grupo === 'financeiro';
            const valCls = isFin ? 'mk-mute' : (tx.valor < 0 ? 'mk-bad' : 'mk-ok');
            const rw = E('div', 'ex-row-wrap' + (isOpen ? ' open' : ''));
            const row = E('div', 'ex-row');

            const rl = E('div', 'ex-row-l');
            const hmCol = E('div', 'ex-hm-col');
            hmCol.append(E('span', 'ex-hm', tx.hm || '—'), E('span', 'ex-tag ex-t-' + tx.exForma, EX_FORMA_LBL[tx.exForma] || tx.exForma));

            const info = E('div', 'ex-info');
            const fr = E('div', 'ex-forn-row');
            fr.append(E('span', 'ex-forn', tx.forn));
            if (tx.parcela) fr.append(E('span', 'ex-chip', 'Parc. ' + tx.parcela));
            if (isFin) fr.append(E('span', 'ex-chip', 'não soma em despesas'));

            const mt = E('div', 'ex-meta');
            mt.append(
              E('span', 'ex-meta-q', tx.quem === 'Beatriz' ? 'Mãe' : tx.quem),
              E('span', '', '·'), E('span', '', tx.meio),
              E('span', '', '·'), E('span', 'ex-chip', tx.cat)
            );
            if (tx.desc) { mt.append(E('span', '', '·'), E('span', 'ex-meta-d', tx.desc)); }
            info.append(fr, mt);
            rl.append(hmCol, info);

            const rv = E('div', 'ex-val-col');
            rv.append(E('div', 'ex-val ' + valCls, fmtBRL2(tx.valor, true)), E('div', 'ex-tipo', tx.tipo));

            row.append(rl, rv);
            row.addEventListener('click', () => { exState.openId = isOpen ? null : tx.id; dash.redesenhar(); });
            rw.append(row);

            if (isOpen) {
              const det = E('div', 'ex-det');
              const card = E('div', 'ex-det-card');
              const dg = E('div', 'ex-det-grid');
              const c1 = E('div'); c1.append(E('div', 'mk-mute', 'Descrição no banco'), E('div', 'ex-det-code', tx.desc || '—'));
              const c2 = E('div'); c2.append(E('div', 'mk-mute', 'Conta / Cartão'), E('div', '', tx.meio + ' (' + (tx.quem === 'Beatriz' ? 'Beatriz / Mãe' : tx.quem) + ')'));
              const c3 = E('div'); c3.append(E('div', 'mk-mute', 'Data e hora (Brasília)'), E('div', '', tx.data + (tx.hm ? ' às ' + tx.hm : ' (sem horário — agendado/automático)')));
              dg.append(c1, c2, c3);
              card.append(dg);

              if (tx.editavel) {
                const ed = E('div', 'ex-det-ed');
                const lc = E('label', 'dp-edl', 'Categoria ');
                const selC = E('select', 'dash-select');
                r.todasCats.forEach((c) => selC.append(new Option(c, c)));
                if (!r.todasCats.includes(tx.cat)) selC.append(new Option(tx.cat, tx.cat));
                selC.append(new Option('+ nova categoria…', '__nova'));
                selC.value = tx.cat;
                const inpC = E('input', 'dp-edin'); inpC.placeholder = 'Nome da categoria'; inpC.maxLength = 40; inpC.hidden = true;
                lc.append(selC, inpC);

                const li = E('label', 'dp-edl', 'Subgrupo ');
                const selI = E('select', 'dash-select');
                const inpI = E('input', 'dp-edin'); inpI.placeholder = 'Nome do subgrupo'; inpI.maxLength = 40; inpI.hidden = true;
                const encher = (cat, val) => {
                  selI.replaceChildren(new Option('(nenhum)', ''));
                  (r.itensPorCat[cat] || []).forEach((x) => selI.append(new Option(x, x)));
                  selI.append(new Option('+ novo subgrupo…', '__novo'));
                  selI.value = [...selI.options].some((o) => o.value === val) ? val : '';
                  inpI.hidden = true;
                };
                encher(tx.cat, tx.itemExp || '');
                li.append(selI, inpI);
                selC.addEventListener('change', () => { inpC.hidden = selC.value !== '__nova'; if (!inpC.hidden) inpC.focus(); encher(selC.value, selI.value); });
                selI.addEventListener('change', () => { inpI.hidden = selI.value !== '__novo'; if (!inpI.hidden) inpI.focus(); });
                [selC, selI, inpC, inpI].forEach((x) => x.addEventListener('click', (e) => e.stopPropagation()));

                const bSave = E('button', 'mk-pill on', salvando ? 'Salvando…' : '✎ Salvar categoria'); bSave.type = 'button'; bSave.disabled = salvando;
                const msg = E('span', 'dp-edmsg', erroEd);
                bSave.addEventListener('click', (e) => {
                  e.stopPropagation();
                  const cat = selC.value === '__nova' ? inpC.value.trim() : selC.value;
                  const item = selI.value === '__novo' ? inpI.value.trim() : selI.value;
                  if (!cat) { msg.textContent = 'Escreva o nome da categoria.'; return; }
                  if (selI.value === '__novo' && !item) { msg.textContent = 'Escreva o nome do subgrupo.'; return; }
                  salvarCat([tx.forn], cat, item);
                });
                ed.append(lc, li, bSave, msg);
                card.append(ed);
              }
              det.append(card);
              rw.append(det);
            }
            sec.append(rw);
          });
        }
        listaEl.append(sec);
      });

      if (!exState.showAllDays && allDays.length > LIMITE_DIAS) {
        const mr = E('div', 'ex-more');
        const bm = E('button', 'mk-pill', 'Mostrar todos os ' + allDays.length + ' dias (' + (allDays.length - LIMITE_DIAS) + ' restantes)');
        bm.type = 'button';
        bm.addEventListener('click', () => { exState.showAllDays = true; dash.redesenhar(); });
        mr.append(bm);
        listaEl.append(mr);
      }
    }

    const perTxt = r.jan.length === 1 ? mesLongo(r.sel) + '/' + r.sel.slice(0, 4) : mesTxt(r.jan[0]) + ' a ' + mesTxt(r.jan[r.jan.length - 1]);
    el.querySelector('#ex-foot').replaceChildren(
      E('span', '', 'Período: ' + perTxt + ' · Segue os filtros de Mês, Período e Quem do topo. Compras no cartão pela data da compra; faturas/resgates com selo neutro.'),
      E('span', '', r.ultIso ? 'Último lançamento: ' + r.ultIso.slice(8, 10) + '/' + r.ultIso.slice(5, 7) + '/' + r.ultIso.slice(0, 4) : '')
    );
  });

  // controles
  const raiz = document.getElementById('tela-desp');
  if (raiz) {
    raiz.querySelectorAll('[data-quem]').forEach((b) => b.addEventListener('click', () => { dash.setParams({ carteira: b.dataset.quem }); const t = document.getElementById('sel-carteira'); if (t) t.dispatchEvent(new Event('vr-pintar')); }));
    raiz.querySelectorAll('[data-forma]').forEach((b) => b.addEventListener('click', () => dash.setParams({ dforma: b.dataset.forma })));
    raiz.querySelectorAll('[data-vis]').forEach((b) => b.addEventListener('click', () => dash.setParams({ dvis: b.dataset.vis })));
    raiz.querySelectorAll('[data-med]').forEach((b) => b.addEventListener('click', () => dash.setParams({ dmed: b.dataset.med })));
    const hs = document.getElementById('dp-horas'); if (hs) hs.addEventListener('change', () => dash.setParams({ dhoras: hs.value }));
  }
})();
