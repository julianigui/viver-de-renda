// ---------- desenhos ----------
(function () {
  const n0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  const n1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const n2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sg = (v) => (v > 0.5 ? '+ ' : v < -0.5 ? '− ' : '');
  const fmt = {
    mi: (v) => (v < 0 ? '−' : '') + (Math.abs(v) >= 1e6 ? 'R$ ' + n1.format(Math.abs(v) / 1e6) + ' mi' : 'R$ ' + n0.format(Math.abs(v) / 1e3) + ' mil'),
    mil: (v) => 'R$ ' + n0.format(v / 1e3) + ' mil',
    smil: (v) => sg(v) + n0.format(Math.abs(v) / 1e3) + ' mil',
    k: (v) => n1.format(v / 1e3) + ' mil',
    pct2: (v) => n2.format(v * 100) + '%',
    spct1: (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + n1.format(Math.abs(v) * 100) + '%',
    spct2: (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + n2.format(Math.abs(v) * 100) + '%',
    pctaa: (v) => n1.format(v * 100) + '% a.a.',
    mult: (v) => n1.format(v) + 'x'
  };
  const el_ = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text !== undefined) e.textContent = text; return e; };
  const row0 = (src) => { const d = dash.data(src); return { d, r: d.status === 'ok' && d.data && d.data[0] ? d.data[0] : null }; };
  const vazio = (v) => v === null || v === undefined || (typeof v === 'number' && !isFinite(v));

  dash.draw('v', (el) => {
    const { d, r } = row0(el.dataset.source);
    el.classList.toggle('dash-skeleton', d.status === 'loading');
    const v = r ? r[el.dataset.field] : null;
    el.classList.remove('mk-ok', 'mk-bad');
    if (vazio(v)) { el.textContent = d.status === 'error' ? 'erro' : '—'; return; }
    el.textContent = (fmt[el.dataset.fmt] || String)(v);
    if (el.dataset.color === '1') { el.classList.toggle('mk-ok', v > 0.0005); el.classList.toggle('mk-bad', v < -0.0005); }
  });

  const mesTxtC = (sel, k) => { const d = new Date(Date.UTC(Number(sel.slice(0, 4)), Number(sel.slice(5)) - 1 - k, 1)); return ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][d.getUTCMonth()] + '/' + String(d.getUTCFullYear()).slice(2); };
  dash.draw('vhHead', (el) => {
    const sel = dash.params().mes || window.vrMesAtual();
    el.replaceChildren(el_('span'));
    const pr = dash.data('ponte'); const p0 = pr.status === 'ok' && pr.data && pr.data[0];
    const per = dash.params().periodo || 'mes';
    const nm = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
    let h0 = mesTxtC(sel, 0); let tip = '';
    if (per !== 'mes') h0 = ({ ano: 'ano ' + sel.slice(0, 4), '3m': '3 meses', '6m': '6 meses', '12m': '12 meses' })[per] || h0;
    if (p0 && p0.fim_est) { h0 = '≈ ' + h0; tip = 'Falta o extrato de alguma conta em ' + nm[Number(sel.slice(5)) - 1] + ': o patrimônio usa o último saldo conhecido de cada conta e a valorização fica incompleta até o extrato chegar.'; }
    for (let k = 0; k < 5; k++) { const s = el_('span', 'text-align:right;' + (k === 0 ? 'font-weight:500;color:var(--color-fg);white-space:nowrap' : ''), k === 0 ? h0 : mesTxtC(sel, k)); if (k === 0 && tip) s.title = tip; el.append(s); }
  });
  dash.draw('vhCells', (el) => {
    const d = dash.data('ponte_hist');
    el.replaceChildren();
    for (let k = 0; k < 4; k++) {
      const r = d.status === 'ok' && d.data ? d.data[k] : null;
      const v = r ? r[el.dataset.field] : null;
      const s = el_('span'); s.className = 'mk-val pt-h';
      if (vazio(v)) s.textContent = d.status === 'error' ? 'erro' : '—';
      else { s.textContent = (fmt[el.dataset.fmt] || String)(v); if (el.dataset.color === '1') { s.style.color = v > 0.0005 ? 'var(--color-ok)' : v < -0.0005 ? 'var(--color-bad)' : ''; } }
      el.append(s);
    }
  });
  // linha de detalhe da ponte: mesmo mês a mês das colunas de cima (mês escolhido + 4 anteriores)
  dash.draw('pdet', (el) => {
    const p = dash.data('ponte'), h = dash.data('ponte_hist'); const f = el.dataset.field;
    const r0 = p.status === 'ok' && p.data ? p.data[0] : null;
    el.replaceChildren(el_('span', '', el.dataset.lbl || ''));
    const vals = [r0 ? r0[f] : null].concat([0, 1, 2, 3].map((k) => { const r = h.status === 'ok' && h.data ? h.data[k] : null; if (!r || (r.sem_extrato && !/^(entradas|saidas|ipca|cpi)$/.test(f))) return null; return r[f]; }));
    vals.forEach((v, i) => { const s = el_('span'); s.className = 'mk-val' + (i ? ' pt-h' : ''); s.textContent = vazio(v) ? (p.status === 'error' ? 'erro' : '—') : (fmt[el.dataset.fmt] || String)(v); el.append(s); });
  });
  dash.draw('txt', (el) => { const { d, r } = row0(el.dataset.source); el.classList.toggle('dash-skeleton', d.status === 'loading'); el.textContent = r && r[el.dataset.field] ? r[el.dataset.field] : '—'; });

  dash.draw('bar', (el) => {
    const { r } = row0('ponte');
    if (!r) { el.style.width = '0px'; return; }
    const keys = ['ganhos', 'perda_inf', 'entradas', 'saidas', 'movim'];
    const max = Math.max(1, ...keys.map((k) => Math.abs(r[k] || 0)));
    el.style.width = Math.max(4, Math.round(Math.abs(r[el.dataset.field] || 0) / max * 120)) + 'px';
    el.style.background = el.dataset.cor;
  });

  dash.draw('termo', (el) => {
    const { r } = row0('ponte');
    el.replaceChildren();
    const bar = el_('div', 'display:flex;height:12px;border-radius:4px;overflow:hidden');
    bar.append(el_('div', 'width:50%;background:#97C459'), el_('div', 'width:21.4%;background:#EF9F27'), el_('div', 'width:28.6%;background:#F09595'));
    el.append(bar);
    const t = r && r.taxa !== null && r.taxa !== undefined ? r.taxa : null;
    const pos = t === null ? null : Math.min(100, Math.max(0, t / 0.07 * 100));
    if (pos !== null) el.append(el_('div', `position:absolute;left:${pos}%;top:-6px;width:2px;height:24px;background:var(--color-fg)`));
    const lbl = el_('div', 'position:relative;height:16px;font-size:12px;color:var(--color-fg-muted);margin-top:6px');
    const at = (left, text, anchor) => lbl.append(el_('span', `position:absolute;left:${left}%;transform:translateX(${anchor});white-space:nowrap`, text));
    at(0, '0%', '0'); at(50, '3,5% atenção', '-50%'); at(71.4, '5% cortar gastos', '-50%'); at(100, '7%', '-100%');
    el.append(lbl);
    if (pos !== null) {
      const you = el_('div', 'position:relative;height:16px;font-size:12px;font-weight:500;margin-top:2px');
      you.append(el_('span', `position:absolute;left:${pos}%;transform:translateX(${pos > 85 ? '-100%' : pos < 15 ? '0' : '-50%'});white-space:nowrap`, 'você: ' + n1.format(t * 100) + '%' + (t > 0.07 ? ' (acima da escala)' : '')));
      el.append(you);
      if (r.gasto_medio && r.patrimonio) {
        el.append(el_('div', 'font-size:12px;color:var(--color-fg-muted);margin-top:4px', 'Conta: ' + fmt.mi(r.gasto_medio) + '/mês × 12 ÷ ' + fmt.mi(r.patrimonio) + (r.gasto_meses ? ' (média de ' + r.gasto_meses + ' meses fechados, caixa sem aportes)' : '')));
      }
    }
    else el.append(el_('div', 'font-size:12px;color:var(--color-fg-muted);margin-top:2px', 'Sem gastos da conta para medir nesta seleção.'));
  });

  const curC = (v, c) => { const a = Math.abs(v); return (c === 'USD' ? 'US$ ' : 'R$ ') + (a >= 1e6 ? n1.format(a / 1e6) + ' mi' : a >= 1e3 ? n1.format(a / 1e3) + ' mil' : n0.format(a)); };
  const sgC = (v) => (v > 0.5 ? '+ ' : v < -0.5 ? '− ' : '');
  dash.draw('cards2', (el) => {
    const d = dash.data('cards'); const r = d.status === 'ok' && d.data && d.data[0] ? d.data[0] : null;
    el.replaceChildren();
    if (!r) { const m = el_('div', '', d.status === 'error' ? 'Não carregou.' : d.status === 'ok' ? 'Sem extrato para este período.' : 'Carregando…'); m.className = 'mk-sub'; el.appendChild(m); return; }
    const pc = (v) => (v === null || v === undefined ? '' : fmt.spct1(v));
    const cl = (v) => (v > 0.5 ? 'mk-ok' : v < -0.5 ? 'mk-bad' : '');
    const pl = (q, a, b) => q + ' ' + (q === 1 ? a : b);
    const EST = ' ≈ = falta o extrato de alguma conta nesse mês (ou o saldo é estimado); usa o último saldo conhecido.';
    const mkCard = (c) => {
      const card = el_('div'); card.className = 'mk-card mk-tc'; card.tabIndex = 0;
      const l = el_('div', '', c.l); l.className = 'mk-lbl';
      const b = el_('div', '', c.v); b.className = 'mk-big' + (c.vk ? ' ' + c.vk : ''); b.title = c.v;
      const s = el_('div', '', c.s || ' '); s.className = 'mk-note ' + (c.sk || 'mk-mute');
      const t = el_('div', '', c.tip); t.className = 'mk-tip';
      const pos = () => t.classList.toggle('r', card.getBoundingClientRect().left + 260 > window.innerWidth);
      card.addEventListener('mouseenter', pos); card.addEventListener('focus', pos);
      card.append(l, b, s, t); return card;
    };
    const secao = (titulo, sub, cards, cls) => {
      const sec = el_('div');
      const h = el_('div', '', titulo); h.className = 'vr-sec-h';
      h.appendChild(el_('span', '', sub));
      const g = el_('div'); g.className = 'vr-g' + (cls ? ' ' + cls : '');
      cards.forEach((c) => g.appendChild(mkCard(c)));
      sec.append(h, g); el.appendChild(sec);
    };
    const moeda = (S, cur) => {
      const em = cur === 'USD' ? 'em dólar' : 'em reais';
      return [
        { l: 'Patrimônio inicial', v: curC(S.ini, cur), s: (S.ini_est ? '≈ ' : '') + 'em ' + r.ini_data, tip: 'Quanto você tinha investido ' + em + ' no começo do período' + (cur === 'USD' ? ', em US$, sem converter.' : '.') + EST },
        { l: 'Patrimônio final', v: curC(S.fim, cur), s: (S.fim_est ? '≈ ' : '') + 'em ' + r.fim_data + (S.fim_est ? ' · estimado' : ''), tip: 'Quanto você tem investido ' + em + ' no fim do mês escolhido.' + EST },
        { l: 'Variação', v: sgC(S.g) + curC(S.g, cur), vk: cl(S.g), s: pc(S.pct), sk: cl(S.g), tip: 'Quanto os ativos ' + em + ' ganharam ou perderam só por valorização' + (cur === 'USD' ? ', sem efeito do câmbio' : '') + '. Não conta proventos pagos na conta, saques nem entradas. O % é sobre o patrimônio inicial. Com ≈ no patrimônio final, a variação fica incompleta.' },
        { l: 'Saques', v: S.saques > 0.5 ? '− ' + curC(S.saques, cur) : curC(0, cur), vk: S.saques > 0.5 ? 'mk-bad' : '', s: S.n_saq ? pl(S.n_saq, 'retirada', 'retiradas') : 'nenhuma no período', tip: 'O que você tirou das aplicações ' + em + ' para gastar ou investir fora (ex.: Liquide). Troca entre aplicações se anula e não entra.' },
        { l: 'Entradas', v: S.entradas > 0.5 ? '+ ' + curC(S.entradas, cur) : curC(0, cur), vk: S.entradas > 0.5 ? 'mk-ok' : '', s: S.n_ent ? pl(S.n_ent, 'entrada', 'entradas') : 'nenhuma no período', tip: 'Dinheiro novo que entrou nas aplicações ' + em + ' vindo de fora, como a venda de participação na empresa.' },
        { l: 'Proventos', v: curC(S.prov, cur), vk: S.prov > 0.5 ? 'mk-ok' : '', s: (cur === 'USD' ? '≈ ' + curC(S.prov_brl) + ' · ' : '') + pl(S.n_prov, 'pagamento', 'pagamentos'), tip: cur === 'USD' ? 'Tudo que os fundos e títulos em dólar pagaram no período, em US$; ao lado, em R$ pela PTAX da data.' : 'Tudo que os FIIs e ações em reais depositaram na sua conta no período.' }
      ];
    };
    secao('R$ · Brasil', 'só ativos em reais', moeda(r.brl, 'BRL'));
    secao('US$ · EUA', 'só ativos em dólar, em US$', moeda(r.usd, 'USD'));
    secao('Vida', 'custo de vida e câmbio', [
      { l: 'Despesas', v: r.fx_n === 0 ? '—' : '− ' + curC(r.desp), vk: r.desp > 0.5 ? 'mk-bad' : '', s: r.fx_n === 0 ? 'sem extrato da conta no período' : r.fx_parcial ? 'só ' + r.fx_txt + ' (' + pl(r.fx_n, 'mês', 'meses') + ' com extrato)' : 'conta + cartões (sem aportes)', sk: r.fx_parcial ? 'mk-warn' : 'mk-mute', tip: 'Total dos seus gastos de vida no período: PIX, boletos e faturas de cartão pagas (sem aportes em investimentos e sem resgates). Só entram meses com extrato da conta (desde jan/26).' },
      { l: 'Proventos pagam as despesas', v: r.cob === null ? '—' : n0.format(r.cob * 100) + '%', vk: r.cob === null ? '' : r.cob >= 1 ? 'mk-ok' : 'mk-warn', s: r.cob === null ? '' : curC(r.prov_total) + ' ÷ ' + curC(r.desp), tip: 'Proventos (R$ e US$ convertidos pela PTAX) dos mesmos meses das despesas' + (r.fx_txt ? ' (' + r.fx_txt + ')' : '') + ', divididos pelas despesas de vida. A meta é 100%.' },
      { l: 'Dólar no período', v: r.p0 && r.p1 ? n2.format(r.p0) + ' → ' + n2.format(r.p1) : '—', s: (r.ppct === null ? '' : pc(r.ppct) + ' · ') + 'PTAX', sk: cl(r.ppct), tip: 'PTAX do começo e do fim do período. Explica por que o patrimônio total em reais varia diferente da soma das variações em R$ e em US$.' }
    ], 'v2');
  });

  dash.draw('cxHead', (el) => {
    const sel = dash.params().mes || window.vrMesAtual();
    el.replaceChildren(el_('span', '', el.dataset.lbl || ''));
    for (let k = 0; k < 5; k++) el.append(el_('span', k === 0 ? 'font-weight:500;color:var(--color-fg)' : '', mesTxtC(sel, k)));
  });
  dash.draw('cxCells', (el) => {
    const d = dash.data('caixa');
    el.replaceChildren();
    for (let k = 0; k < 5; k++) {
      const r = d.status === 'ok' && d.data ? d.data[k] : null;
      const v = r ? r[el.dataset.field] : null;
      const s = el_('span', k > 0 ? 'color:var(--color-fg-muted)' : ''); s.className = 'cx-v';
      s.textContent = vazio(v) ? (d.status === 'error' ? 'erro' : '—') : Math.abs(v) < 0.5 ? '—' : n1.format(v / 1e3) + ' mil';
      el.append(s);
    }
  });

  const montarLinhas = (container, rows) => {
    container.replaceChildren();
    if (!rows.length) { const p = el_('div', '', 'Nada neste período.'); p.className = 'mk-sub'; container.appendChild(p); return; }
    rows.forEach((r) => {
      if (r.trans && r.trans.length) {
        const det = el_('details'); det.className = 'mk-row';
        const sum = el_('summary');
        const nome = el_('span', '', r.descricao); nome.className = 'mk-name';
        const val = el_('span', '', n1.format(r.valor / 1e3) + ' mil'); val.className = 'mk-val';
        sum.append(nome, val); det.appendChild(sum);
        const detalhe = el_('div'); detalhe.className = 'mk-det';
        r.trans.forEach((t) => { const leaf = el_('div'); leaf.className = 'mk-leaf'; leaf.append(el_('span', '', t.descricao), el_('span', '', n1.format(t.valor / 1e3) + ' mil')); detalhe.appendChild(leaf); });
        det.appendChild(detalhe); container.appendChild(det);
      } else {
        const leaf = el_('div'); leaf.className = 'mk-leaf';
        leaf.append(el_('span', '', r.descricao), el_('span', '', n1.format(r.valor / 1e3) + ' mil')); container.appendChild(leaf);
      }
    });
  };
  const estado = (el, d) => { el.replaceChildren(); const p = el_('div', '', d.status === 'error' ? 'Não carregou.' : 'Carregando…'); p.className = 'mk-sub'; el.appendChild(p); };

  dash.draw('itens', (el) => {
    const d = dash.data('caixa_itens');
    if (d.status !== 'ok') { estado(el, d); return; }
    montarLinhas(el, (d.data || []).filter((r) => r.grupo === el.dataset.grupo));
  });

  // linhas do quadro 6 com um valor em cada coluna de mês
  dash.draw('itens5', (el) => {
    const d = dash.data('caixa_itens5');
    if (d.status !== 'ok') { estado(el, d); return; }
    const rows = (d.data || []).filter((r) => r.grupo === el.dataset.grupo);
    el.replaceChildren();
    if (!rows.length) { const p = el_('div', '', 'Nada nestes meses.'); p.className = 'mk-sub'; el.appendChild(p); return; }
    const fv = (v) => (Math.abs(v) < 0.5 ? '' : n1.format(v / 1e3) + ' mil');
    const celulas = (row, cols, fraco) => cols.forEach((v, k) => { const s = el_('span', (k > 0 || fraco ? 'color:var(--color-fg-muted);' : '') + 'text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;font-size:12px', fv(v)); row.appendChild(s); });
    rows.forEach((r) => {
      const nome = el_('span', 'min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-left:14px', r.descricao); nome.className = 'mk-name'; nome.title = r.descricao;
      if (r.trans && r.trans.length) {
        const det = el_('details'); det.className = 'mk-row';
        const sum = el_('summary'); sum.className = 'cx-grid'; sum.appendChild(nome); celulas(sum, r.cols); det.appendChild(sum);
        const box = el_('div'); box.className = 'mk-det';
        r.trans.forEach((t) => {
          const lf = el_('div', 'padding:3px 0;border-bottom:1px dashed var(--color-border-line);color:var(--color-fg-muted)'); lf.className = 'cx-grid';
          const a = el_('span', 'min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;padding-left:28px', t.descricao); a.title = t.descricao; lf.appendChild(a);
          celulas(lf, [0, 1, 2, 3, 4].map((k) => (k === t.col ? t.valor : 0)), true);
          box.appendChild(lf);
        });
        det.appendChild(box); el.appendChild(det);
      } else {
        const lf = el_('div', 'padding:4px 0;border-bottom:1px dashed var(--color-border-line)'); lf.className = 'cx-grid'; lf.appendChild(nome); celulas(lf, r.cols); el.appendChild(lf);
      }
    });
  });

  dash.draw('itensCombinadas', (el) => {
    const d = dash.data('caixa_itens');
    if (d.status !== 'ok') { estado(el, d); return; }
    const grupos = (el.dataset.grupos || '').split(',');
    const porCat = {};
    (d.data || []).filter((r) => grupos.includes(r.grupo)).forEach((r) => {
      const k = r.descricao;
      if (!porCat[k]) porCat[k] = { id: 'comb-' + k, grupo: 'comb', descricao: k, valor: 0, trans: [] };
      porCat[k].valor += r.valor;
      if (r.trans && r.trans.length) porCat[k].trans.push(...r.trans); else porCat[k].trans.push({ descricao: r.descricao, valor: r.valor });
    });
    const merged = Object.values(porCat).sort((a, b) => b.valor - a.valor);
    merged.forEach((m) => m.trans.sort((a, b) => b.valor - a.valor));
    montarLinhas(el, merged);
  });

  dash.draw('movItens', (el) => {
    const d = dash.data('ponte');
    if (d.status !== 'ok') { estado(el, d); return; }
    const r = d.data && d.data[0]; const h = dash.data('ponte_hist');
    const fontes = [(r && r.mov_itens) || []].concat(h.status === 'ok' && h.data ? h.data.map((x) => (x.movim === null || x.movim === undefined ? [] : x.mov_itens || [])) : []);
    const porMes = {}; fontes.forEach((lst) => { const ms = {}; lst.forEach((t) => { ms[t.mes] = ms[t.mes] || []; ms[t.mes].push(t); }); Object.keys(ms).forEach((m) => { if (!porMes[m]) porMes[m] = ms[m]; }); });
    el.replaceChildren();
    const meses = Object.keys(porMes).sort().reverse();
    if (!meses.length) { const p = el_('div', '', 'Nenhuma movimentação nos meses mostrados.'); p.className = 'mk-sub'; el.appendChild(p); return; }
    const nmM = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const selM = dash.params().mes || window.vrMesAtual();
    const mesDe = (k) => { const dd = new Date(Date.UTC(Number(selM.slice(0, 4)), Number(selM.slice(5)) - 1 - k, 1)); return dd.getUTCFullYear() + '-' + String(dd.getUTCMonth() + 1).padStart(2, '0'); };
    const colDe = (m) => { for (let k = 0; k <= 4; k++) if (mesDe(k) === m) return k; return 0; };
    const GRID = 'display:grid;grid-template-columns:minmax(230px,1fr) minmax(120px,auto) repeat(4,92px);gap:6px;align-items:center;margin-left:-16px;font-size:12px';
    const fv = (v) => (v > 0 ? '+ ' : '− ') + n1.format(Math.abs(v) / 1e3) + ' mil';
    const linha = (rotulo, v, col, forte) => {
      const row = el_('div', GRID + ';padding:3px 0;border-bottom:1px ' + (forte ? 'solid' : 'dashed') + ' var(--color-border-line);' + (forte ? 'font-weight:500;color:var(--color-fg);margin-top:8px' : 'color:var(--color-fg-muted)'));
      const a = el_('span', 'padding-left:16px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap', rotulo); a.title = rotulo; row.appendChild(a);
      for (let c = 0; c < 5; c++) { const s = el_('span', 'text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap'); if (c === col) { s.textContent = fv(v); s.style.color = v > 0 ? 'var(--color-ok)' : 'var(--color-bad)'; } row.appendChild(s); }
      el.appendChild(row);
    };
    meses.forEach((m) => {
      const its = porMes[m]; const tot = its.reduce((s, t) => s + t.valor, 0); const col = colDe(m);
      linha(nmM[Number(m.slice(5)) - 1] + '/' + m.slice(2, 4) + ' · total', tot, col, true);
      its.forEach((t) => linha(t.descricao, t.valor, col, false));
    });
  });

  // ---------- tabela mês a mês ----------
  const celulaMensal = (td, v, variac, est) => {
    const big = el_('div', '', (est ? '≈ ' : '') + n1.format(v / 1e3) + ' mil');
    if (est) { big.style.color = 'var(--color-fg-muted)'; big.style.fontStyle = 'italic'; td.title = 'Estimativa: falta o extrato oficial de alguma conta neste mês'; }
    td.appendChild(big);
    if (variac !== null && variac !== undefined) {
      const sm = el_('span', '', (variac > 0 ? '+' : variac < 0 ? '−' : '') + n1.format(Math.abs(variac) * 100) + '%'); sm.className = 'mk-var';
      sm.style.color = variac > 0.0005 ? 'var(--color-ok)' : variac < -0.0005 ? 'var(--color-bad)' : 'var(--color-fg-muted)';
      td.appendChild(sm);
    }
  };
  // rentabilidade do mês sem as movimentações: ganho ÷ (saldo inicial + metade do que entrou/saiu), igual à aba Resumo
  const variacoesDe = (cel) => cel.map((c) => (c && c.g !== undefined && c.b > 0 ? c.g / c.b : null));
  const fmovim = (v) => (Math.abs(v) < 1 ? '—' : (v > 0 ? '+ ' : '− ') + n1.format(Math.abs(v) / 1e3) + ' mil');
  const linhaMov = (tbody, cel, recuo) => {
    const tr = tbody.insertRow(); tr.style.display = 'none';
    const t0 = tr.insertCell(); t0.textContent = '↳ movimentações'; t0.title = 'Depósitos (+) e saques/resgates (−) do mês. Não entram na rentabilidade.';
    t0.style.cssText = 'padding-left:' + recuo + 'px;font-size:10px;font-style:italic;color:var(--color-fg-muted);font-weight:400';
    cel.forEach((c) => { const td = tr.insertCell(); const v = c && c.mov !== undefined ? c.mov : null; td.style.cssText = 'font-size:10px;font-weight:400;font-variant-numeric:tabular-nums;white-space:nowrap;color:' + (v === null || Math.abs(v) < 1 ? 'var(--color-fg-muted)' : v > 0 ? 'var(--color-ok)' : 'var(--color-bad)'); td.textContent = v === null ? '—' : fmovim(v); });
    return tr;
  };
  const preencher = (tr, cel, small) => {
    const vars = variacoesDe(cel);
    cel.forEach((c, i) => {
      const td = tr.insertCell(); if (small) td.style.fontSize = '10px';
      if (!c) { td.textContent = '—'; td.style.color = 'var(--color-fg-muted)'; td.title = 'Sem extrato'; return; }
      celulaMensal(td, c.v, vars[i], c.est);
    });
  };
  dash.draw('tabelaMensal', (el) => {
    const d = dash.data('carteiras_mensal');
    el.replaceChildren();
    if (d.status !== 'ok') { el.textContent = d.status === 'error' ? 'Não carregou.' : 'Carregando…'; return; }
    const rows = d.data || [];
    if (!rows.length) { el.textContent = 'Sem dados.'; return; }
    const meses = rows[0].meses;
    const nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const moedaTxt = (m) => (m === 'USD' ? 'US$' : m === 'BRL' ? 'R$' : m);
    const nomeCart = { Beatriz: 'Mãe' };
    const table = el_('table'); table.className = 'mk-mensal';
    const tbody = table.createTBody();
    const htr = tbody.insertRow(); htr.className = 'mk-mensal-head';
    htr.appendChild(el_('td', '', 'Carteira'));
    meses.forEach((m) => htr.appendChild(el_('td', '', nomes[Number(m.slice(5)) - 1] + '/' + m.slice(2, 4))));
    rows.forEach((r) => {
      const ativos = r.contas || [];
      const tr = tbody.insertRow();
      if (r.moeda === 'total em R$') tr.style.fontWeight = '500';
      const td0 = tr.insertCell();
      let arrow = null;
      const nomeLinha = (nomeCart[r.carteira] || r.carteira) + ' · ' + moedaTxt(r.moeda);
      if (ativos.length) {
        tr.style.cursor = 'pointer';
        arrow = el_('span', 'font-size:10px;color:var(--color-fg-muted)', '▸ ');
        td0.append(arrow, document.createTextNode(nomeLinha));
      } else td0.textContent = nomeLinha;
      preencher(tr, r.cel, false);
      const detRows = []; const subAll = [];
      if (ativos.length) detRows.push(linhaMov(tbody, r.cel, 12));
      ativos.forEach((at) => {
        const atr = tbody.insertRow(); atr.style.display = 'none';
        const atd0 = atr.insertCell(); atd0.textContent = at.nome; atd0.title = at.nome + ' (' + at.id + ')';
        atd0.style.cssText = 'padding-left:20px;font-size:10px;color:var(--color-fg-muted);font-weight:400;max-width:260px;overflow:hidden;text-overflow:ellipsis';
        preencher(atr, at.cel, true);
        detRows.push(atr);
        detRows.push(linhaMov(tbody, at.cel, 20));
        if (at.subs && at.subs.length) {
          const subRows = [];
          const ar2 = el_('span', 'font-size:9px', '▸ '); atd0.prepend(ar2); atr.style.cursor = 'pointer';
          at.subs.forEach((sb) => {
            const str = tbody.insertRow(); str.style.display = 'none';
            const std = str.insertCell(); std.textContent = sb.nome; std.title = sb.nome;
            std.style.cssText = 'padding-left:36px;font-size:10px;color:var(--color-fg-muted);font-weight:400;max-width:260px;overflow:hidden;text-overflow:ellipsis';
            preencher(str, sb.cel, true); subRows.push(str); subAll.push(str);
          });
          atr.addEventListener('click', (e) => { e.stopPropagation(); const o = subRows[0].style.display !== 'none'; subRows.forEach((x) => { x.style.display = o ? 'none' : 'table-row'; }); ar2.textContent = o ? '▸ ' : '▾ '; });
        }
      });
      if (detRows.length) {
        tr.addEventListener('click', () => {
          const open = detRows[0].style.display !== 'none';
          detRows.forEach((dr) => { dr.style.display = open ? 'none' : 'table-row'; });
          if (open) subAll.forEach((x) => { x.style.display = 'none'; });
          if (arrow) arrow.textContent = open ? '▸ ' : '▾ ';
        });
      }
    });
    el.appendChild(table);
  });

  // ---------- tela de dividendos ----------
  const TQ = { Gui: '#338ced', Roberta: '#a06be0', Beatriz: '#00a888' };
  const TC = { 'FIIs': '#338ced', 'Ações': '#00a888', 'Fundos e títulos EUA': '#e76624' };
  const money = (v) => { const a = Math.abs(v); return (v < 0 ? '−' : '') + (a >= 1e6 ? 'R$ ' + n1.format(a / 1e6) + ' mi' : a >= 1e3 ? 'R$ ' + n1.format(a / 1e3) + ' mil' : 'R$ ' + n0.format(a)); };
  const moneyOrig = (v, moeda) => (moeda === 'USD' ? 'US$ ' + (Math.abs(v) >= 1e3 ? n1.format(v / 1e3) + ' mil' : n2.format(v)) : money(v));
  const usd = (v) => { const a = Math.abs(v); return (v < 0 ? '−' : '') + 'US$ ' + (a >= 1e6 ? n2.format(a / 1e6) + ' mi' : a >= 1e3 ? n1.format(a / 1e3) + ' mil' : n0.format(a)); };
  const fm = (v) => (dash.params().moeda === 'USD' ? usd(v) : money(v));
  const dvRow = (src) => { const d = dash.data(src); return { d, r: d.status === 'ok' && d.data && d.data[0] ? d.data[0] : null }; };
  const dvEstado = (el, d) => { el.replaceChildren(el_('div', 'font-size:13px;color:var(--color-fg-muted)', d.status === 'error' ? 'Não carregou.' : 'Carregando…')); };
  const dvVazio = (el) => { el.replaceChildren(el_('div', 'font-size:13px;color:var(--color-fg-muted);padding:6px 0', 'Sem dividendos lançados para esta carteira nos últimos 12 meses.')); };
  const nomeQ = (t) => (t === 'Beatriz' ? 'Mãe' : t);

  dash.draw('divCards', (el) => {
    const { d, r } = dvRow('div_resumo');
    if (!r) { dvEstado(el, d); return; }
    el.replaceChildren();
    const card = (lbl, big, note, cls) => {
      const c = el_('div'); c.className = 'mk-card';
      const l = el_('div', '', lbl); l.className = 'mk-lbl';
      const b = el_('div', '', big); b.className = 'mk-big';
      const nt = el_('div', '', note); nt.className = 'mk-note' + (cls ? ' ' + cls : '');
      c.append(l, b, nt); el.append(c);
    };
    card(r.mo === 'USD' ? r.rotulo.replace('Recebido', 'Capitalizado') : r.rotulo, fm(r.per_total), r.n_pag + (r.n_pag === 1 ? ' pagamento' : ' pagamentos'), 'mk-mute');
    card('Últimos 12 meses', fm(r.doze_total), 'média de ' + fm(r.media12) + ' por mês', 'mk-mute');
    const y = r.patrimonio ? r.doze_total / r.patrimonio : null;
    card(r.mo === 'USD' ? 'Yield sobre o saldo em dólar' : 'Yield sobre o patrimônio em reais', y === null ? '—' : n2.format(y * 100) + '% a.a.', r.mo === 'USD' ? 'rendimentos de 12 meses ÷ saldo' : 'dividendos de 12 meses ÷ patrimônio em reais', 'mk-mute');
    const cob = r.gasto_medio ? r.media12 / r.gasto_medio : null;
    const cobTot = r.gasto_medio && r.media12_total_brl ? r.media12_total_brl / r.gasto_medio : null;
    if (r.mo === 'USD') { card('Equivalente em reais (12 meses)', money(r.doze_brl), 'pela PTAX de cada data', 'mk-mute'); return; }
    const extraEua = cobTot !== null && Math.abs(cobTot - cob) >= 0.005 ? ' (com EUA: ' + n0.format(cobTot * 100) + '%)' : '';
    card('Meta para viver de renda', cob === null ? '—' : n0.format(cob * 100) + '%', cob === null ? '' : 'só FIIs em R$' + extraEua + ' · gastos ' + money(r.gasto_medio) + '/mês' + (r.gasto_meses ? ' (' + r.gasto_meses + 'm fechados)' : ''), cob === null ? 'mk-mute' : cob >= 1 ? 'mk-ok' : 'mk-warn');
  });

  dash.draw('divGrafico', (el) => {
    const { d, r } = dvRow('div_resumo');
    if (!r) { dvEstado(el, d); return; }
    if (!r.ativos.length) { dvVazio(el); return; }
    el.replaceChildren();
    const leg = el_('div'); leg.className = 'dv-legenda';
    r.quem.forEach((t) => { const s = el_('span', 'display:flex;align-items:center'); const dot = el_('span'); dot.className = 'dv-dot'; dot.style.background = TQ[t]; s.append(dot, document.createTextNode(nomeQ(t))); leg.append(s); });
    el.append(leg);
    const NS = 'http://www.w3.org/2000/svg'; const W = 680, H = 230, L = 46, R = 6, T = 10, B = 26; const iw = W - L - R, ih = H - T - B;
    const mx = Math.max(1, ...r.por_mes.map((x) => x.total));
    const pw = Math.pow(10, Math.floor(Math.log10(mx / 4)));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * pw).find((s) => s * 4 >= mx) || pw * 10;
    const top = Math.ceil(mx / step) * step;
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.style.cssText = 'width:100%;max-width:760px;height:auto;display:block'; svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Dividendos recebidos por mês nos últimos 12 meses');
    const mkS = (tag, attrs) => { const e = document.createElementNS(NS, tag); Object.keys(attrs).forEach((k) => e.setAttribute(k, attrs[k])); return e; };
    for (let v = 0; v <= top + 1e-6; v += step) {
      const y = T + ih - (v / top) * ih;
      svg.append(mkS('line', { x1: L, x2: W - R, y1: y, y2: y, stroke: 'currentColor', 'stroke-opacity': 0.12 }));
      const tx = mkS('text', { x: L - 6, y: y + 3, 'text-anchor': 'end', 'font-size': 10, fill: 'currentColor', 'fill-opacity': 0.6 }); tx.textContent = v === 0 ? '0' : (v >= 1e3 ? n0.format(v / 1e3) + ' mil' : n0.format(v)); svg.append(tx);
    }
    const slot = iw / r.por_mes.length, bw = slot * 0.62;
    r.por_mes.forEach((m, i) => {
      const g = mkS('g', {}); const x = L + i * slot + (slot - bw) / 2; let acc = 0;
      const tt = document.createElementNS(NS, 'title'); tt.textContent = m.txt + ': ' + fm(m.total) + (m.parcial ? ' (incompleto)' : '') + r.quem.filter((t) => m.quemv[t]).map((t) => '\n' + nomeQ(t) + ': ' + fm(m.quemv[t])).join(''); g.append(tt);
      r.quem.forEach((t) => { const v = m.quemv[t] || 0; if (!v) return; const h = v / top * ih; const y = T + ih - acc - h; acc += h; g.append(mkS('rect', { x, y, width: bw, height: Math.max(1, h - 1), rx: 1.5, fill: TQ[t], 'fill-opacity': m.parcial ? 0.4 : 1 })); });
      const lb = mkS('text', { x: x + bw / 2, y: H - 8, 'text-anchor': 'middle', 'font-size': 10, fill: 'currentColor', 'fill-opacity': 0.6 }); lb.textContent = m.txt.slice(0, 3) + (m.parcial ? '*' : ''); g.append(lb);
      svg.append(g);
    });
    el.append(svg);
    if (r.por_mes.some((m) => m.parcial)) el.append(el_('div', 'font-size:12px;color:var(--color-fg-muted);margin-top:4px', '* barra clara = mês incompleto (falta extrato ou pagamento ainda não caiu).'));
  });

  dash.draw('divTabela', (el) => {
    const { d, r } = dvRow('div_resumo');
    if (!r) { dvEstado(el, d); return; }
    if (!r.ativos.length) { dvVazio(el); return; }
    el.replaceChildren();
    const sc = el_('div'); sc.className = 'dv-scroll'; const inner = el_('div'); inner.className = 'dv-inner';
    const head = el_('div'); head.className = 'dv-grid dv-head';
    ['Ativo', 'Tipo', 'Último pagamento', '12 meses', 'Yield a.a.'].forEach((t, i) => { const s = el_('span', '', t); if (i >= 2) s.className = 'dv-r'; head.append(s); });
    inner.append(head);
    const dm = (s) => { const p = String(s).split('/'); return p.length === 3 ? p[0] + '/' + p[1] + '/' + p[2].slice(2) : s; };
    r.ativos.forEach((a) => {
      const det = el_('details'); det.className = 'mk-row';
      const sum = el_('summary'); sum.className = 'dv-grid';
      const nome = el_('span'); nome.className = 'mk-name'; const nt = el_('span', 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap', a.ativo + ' · ' + nomeQ(a.titular)); nt.title = a.ativo + ' (' + a.id + ')'; nome.append(nt);
      const tp = el_('span', 'font-size:12px;color:var(--color-fg-muted);display:flex;align-items:center'); const dot = el_('span'); dot.className = 'dv-dot'; dot.style.background = TC[a.tipo]; tp.append(dot, document.createTextNode(a.tipo === 'Fundos e títulos EUA' ? 'EUA' : a.tipo));
      const ul = el_('span', '', moneyOrig(a.ultimo_valor, a.moeda) + ' · ' + dm(a.ultimo_data)); ul.className = 'dv-r';
      const dz = el_('span', '', fm(a.doze)); dz.className = 'dv-r';
      const yl = el_('span', '', a.yield === null ? '—' : n1.format(a.yield * 100) + '%'); yl.className = 'dv-r';
      sum.append(nome, tp, ul, dz, yl); det.append(sum);
      const dd = el_('div'); dd.className = 'mk-det';
      a.pags.forEach((p) => { const leaf = el_('div'); leaf.className = 'mk-leaf'; leaf.append(el_('span', '', p.mensal ? 'total de ' + dm(p.data).slice(3) + ' (extrato mensal)' : dm(p.data)), el_('span', '', moneyOrig(p.valor, p.moeda) + (p.moeda === 'USD' ? ' · ' + money(p.brl) : ''))); dd.append(leaf); });
      det.append(dd); inner.append(det);
    });
    const tot = el_('div'); tot.className = 'mk-tot'; tot.append(el_('span', '', 'Total em 12 meses'), el_('span', '', fm(r.doze_total))); inner.append(tot);
    sc.append(inner); el.append(sc);
  });

  dash.draw('divMapa', (el) => {
    const { d, r } = dvRow('div_resumo');
    if (!r) { dvEstado(el, d); return; }
    el.replaceChildren();
    if (!r.mapa.length) { el.className = ''; dvVazio(el); return; }
    el.className = 'dv-mapa';
    const pm = dash.params(); const lim = { a: Number(pm.corA !== undefined ? pm.corA : 1), b: Number(pm.corB !== undefined ? pm.corB : 1.11) };
    el.append(el_('span'));
    r.por_mes.forEach((m) => el.append(el_('span', 'text-align:center', m.txt.slice(0, 1).toUpperCase())));
    r.mapa.forEach((a) => {
      const nm = el_('span', 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap', a.nome.split(' (')[0] + ' · ' + nomeQ(a.titular)); nm.title = a.nome; el.append(nm);
      a.celulas.forEach((c, i) => {
        const cel = el_('span'); cel.className = 'dv-cel'; cel.title = r.por_mes[i].txt + (c === 1 ? ': pagou' : c === 2 ? ': ainda sem dado' : ': não pagou');
        if (c === 1) { const dv = a.dy && a.dy[i] !== null && a.dy[i] !== undefined ? Math.round(a.dy[i] * 10000) / 100 : null; cel.style.background = dv === null ? TC[a.tipo] : dv < lim.a ? '#d9534f' : dv >= lim.b ? '#338ced' : '#e8a317'; if (dv !== null && dv >= lim.a && dv < lim.b) cel.style.color = '#1f1f1f'; } else if (c === 2) cel.style.cssText += 'border:1px dashed var(--color-fg-muted);opacity:.7'; else cel.style.background = 'var(--color-border-line)';
        if (c === 1 && a.dy && a.dy[i] !== null && a.dy[i] !== undefined) { cel.textContent = n2.format(a.dy[i] * 100) + '%'; cel.title += ' · DY do mês ' + n2.format(a.dy[i] * 100) + '%'; }
        el.append(cel);
      });
    });
  });

  dash.draw('divNota', (el) => {
    const { r } = dvRow('div_resumo');
    el.replaceChildren();
    if (!r) return;
    const linhas = [];
    if (r.m3_txt) linhas.push('Yield: pagamentos dos últimos 3 meses completos (' + r.m3_txt + '), anualizados, divididos pelo saldo do extrato da conta.');
    linhas.push('FIIs do Itaú BR vêm do Open Finance; o resto vem dos extratos mensais. Nos fundos e títulos dos EUA o valor é o juro/dividendo capitalizado no mês.');
    linhas.push('Mapa: cada célula mostra o DY do mês = pagamento do mês ÷ saldo do ativo no extrato do mês (sem anualizar).');
    if (r.mo === 'USD') linhas.unshift('Atenção: em dólar são juros e rendimentos capitalizados no mês. Ficam dentro do fundo ou título e não caem na conta.');
    if (r.pend.length) linhas.push('Ainda sem dado em ' + r.mes12[r.mes12.length - 1].slice(5) + '/' + r.mes12[r.mes12.length - 1].slice(0, 4) + ': ' + r.pend.join('; ') + '.');
    linhas.forEach((t) => el.append(el_('div', 'margin-top:4px', t)));
  });

  dash.draw('divMoeda', (el) => {
    const mo = dash.params().moeda === 'USD' ? 'USD' : 'BRL';
    el.querySelectorAll('.mk-pill2').forEach((b) => b.classList.toggle('on', b.dataset.moeda === mo));
    const s = document.getElementById('div-sub');
    if (s) s.textContent = mo === 'USD' ? 'Clique numa linha para ver cada pagamento. Valores em dólar (US$), como saem no extrato; ao lado, o equivalente em R$ pela PTAX da data.' : 'Clique numa linha para ver cada pagamento. Tudo em R$ (o que cai na conta).';
  });

  dash.draw('mes', (sel) => {
    const g = dash.data('meses');
    const atual = dash.params().mes || window.vrMesAtual();
    const opts = g.status === 'ok' ? g.data : [];
    sel.replaceChildren(...opts.map((r) => new Option(r.rotulo, r.mes)));
    if (opts.length && !opts.some((o) => o.mes === atual)) sel.prepend(new Option(atual, atual));
    sel.value = atual;
  });
})();
