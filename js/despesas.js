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
