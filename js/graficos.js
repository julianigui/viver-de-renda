// ---------- aba Gráficos: cálculo (patrimônio, renda e despesas) e desenho com Chart.js ----------
(function () {
  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const mesTxt = (m) => MESES[Number(m.slice(5)) - 1] + '/' + m.slice(2, 4);
  const mesCurto = (m) => MESES[Number(m.slice(5)) - 1];
  const antes = (m, k) => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm - 1 - (k || 1), 1)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
  const soma = (xs) => xs.reduce((a, b) => a + b, 0);
  const DEMAIS = 'Demais categorias';

  const CLASSE = (c) => (/caixa|money market/i.test(c) ? 'Caixa' : /balanceado/i.test(c) ? 'Balanceado' : /rf|renda fixa|time deposit/i.test(c) ? 'Renda fixa' : c || 'Outros');

  // último mês até "sel" com os extratos de praticamente todas as aplicações (95% do saldo do mês anterior)
  const ultimoExtrato = (lanc, sel) => {
    const reais = lanc.filter((r) => !r.sint);
    const ms = [...new Set(reais.map((r) => r.mes))].filter((m) => m <= sel).sort().reverse();
    return ms.find((m) => {
      const ant = lanc.filter((r) => r.mes === antes(m) && r.saldo_final > 0); if (!ant.length) return true;
      const ids = new Set(reais.filter((r) => r.mes === m).map((r) => r.id));
      return ['BRL', 'USD'].every((mo) => { const xs = ant.filter((r) => r.moeda === mo); const t = soma(xs.map((r) => r.saldo_final)); return !t || soma(xs.filter((r) => ids.has(r.id)).map((r) => r.saldo_final)) >= t * 0.95; });
    }) || null;
  };

  dash.calc('graficos', { inputs: ['resumo', 'inflacao', 'fluxo', 'cartao', 'lancamentos', 'posicoes', 'dividendos'], fn: (resumo, inflacao, fluxo, cartao, lancamentos, posicoes, dividendos) => {
    const p = dash.params(); const sel = p.mes || window.vrMesAtual(); const per = p.periodo || 'mes'; const atual = window.vrMesAtual();
    const carts = window.vrCarts();
    const ok = (t) => carts.some((c) => (c === 'Casal' ? t !== 'Beatriz' : t === c));
    const janela = (m) => { const j = window.vrMeses(m, per); return j.length >= 3 ? j : window.vrMeses(m, '6m'); };

    // ----- patrimônio -----
    const res = resumo.filter((r) => ok(r.carteira) && r.patrimonio); const lanc = lancamentos.filter((r) => ok(r.titular));
    const fim = ultimoExtrato(lanc, sel); let pat = null;
    const primeiro = res.map((r) => r.mes).sort()[0];
    if (fim && primeiro && primeiro <= fim) {
      const S = (m, campo, moeda) => soma(res.filter((r) => r.mes === m && (!moeda || r.moeda === moeda)).map((r) => r[campo] || 0));
      const cols = janela(fim).filter((m) => m >= primeiro);
      const jan = window.vrMeses(fim, per).filter((m) => m > primeiro);
      const ponte = jan.length ? (() => {
        const m0 = antes(jan[0]); const ini = S(m0, 'patrimonio'); let mov = 0, gan = 0, novas = 0;
        res.filter((r) => jan.includes(r.mes)).forEach((r) => {
          mov += r.aportes_ret; gan += r.ganho;
          const tem = res.some((x) => x.carteira === r.carteira && x.moeda === r.moeda && x.mes < r.mes);
          if (!tem) { const x = r.patrimonio - r.ganho - r.aportes_ret; if (x > 1000 && x > r.patrimonio * 0.05) novas += x; }
        });
        const f = S(fim, 'patrimonio');
        return { m0, ini, novas, mov, gan, cambio: f - ini - mov - gan - novas, fim: f, n: jan.length };
      })() : null;
      const ptx = inflacao.filter((r) => r.ptax && r.mes <= fim).sort((a, b) => (a.mes < b.mes ? 1 : -1))[0];
      const aloc = {};
      lanc.filter((r) => r.mes === fim && !r.sint && r.saldo_final > 0).forEach((r) => {
        const fx = r.moeda === 'USD' ? (ptx ? ptx.ptax : 0) : 1; const xs = posicoes.filter((x) => x.id === r.id && x.mes === fim && x.valor > 0); const t = soma(xs.map((x) => x.valor));
        const add = (c, v) => { const k = CLASSE(c) + (r.moeda === 'USD' ? ' (US$)' : ' (R$)'); aloc[k] = (aloc[k] || 0) + v * fx; };
        // posições detalham a conta; ajusta à soma do extrato para o total bater
        if (t) xs.forEach((x) => add(x.classe, x.valor / t * r.saldo_final)); else add(r.classe, r.saldo_final);
      });
      pat = { fim, cols, usd: cols.map((m) => S(m, 'patrimonio', 'USD')), brl: cols.map((m) => S(m, 'patrimonio', 'BRL')), ganho: cols.map((m) => S(m, 'ganho')), ponte, aloc: Object.entries(aloc).sort((a, b) => b[1] - a[1]) };
    }

    // ----- despesas e renda -----
    const desp = window.vrDespRows(fluxo, cartao).filter((r) => ok(r.quem));
    // começa no 1º mês em que todas as pessoas escolhidas têm as compras do cartão carregadas
    const custo = window.vrCusto(fluxo, desp, ok); const desde = custo.desde, caixaMes = custo.caixa;
    const cols = desde ? janela(sel).filter((m) => m >= desde) : [];
    const porCat = {}; const tot = {};
    desp.forEach((r) => { const c = porCat[r.cat] = porCat[r.cat] || {}; c[r.mes] = (c[r.mes] || 0) + r.v; tot[r.mes] = (tot[r.mes] || 0) + r.v; });
    const renda = {}; dividendos.filter((r) => ok(r.titular)).forEach((r) => { renda[r.mes] = (renda[r.mes] || 0) + r.brl; });
    const receita = {}; fluxo.filter((r) => ok(window.vrDono(r.conta)) && r.tipo === 'Receita' && r.categoria !== 'Proventos FII').forEach((r) => { receita[r.mes] = (receita[r.mes] || 0) + r.valor; });
    const base = desde ? [3, 2, 1].map((k) => antes(sel, k)).filter((m) => m >= desde) : [];
    const temUsd = lanc.some((r) => r.moeda === 'USD');
    const semUsd = temUsd ? cols.filter((m) => !fim || m > fim) : [];
    const completos = cols.filter((m) => m < atual && !semUsd.includes(m));
    let fechados = window.vrMeses(sel, per).filter((m) => completos.includes(m));
    if (!fechados.length) fechados = completos.slice(-1); // mês em andamento: os cartões mostram o último mês fechado
    const media = (o, ms) => (ms.length ? soma(ms.map((m) => o[m] || 0)) / ms.length : null);

    // ----- novos gráficos: (1) ganho real 12m móveis × taxa de retirada e (2) para onde foi o rendimento -----
    let sust = null, dest = null;
    if (pat && fim && primeiro && primeiro <= fim) {
      const S = (m, campo) => soma(res.filter((r) => r.mes === m).map((r) => r[campo] || 0));
      const msRes = [...new Set(res.map((r) => r.mes))].filter((m) => m <= fim).sort();
      const rateReal = {};
      msRes.forEach((m) => {
        if (m === primeiro) return;
        const pf = S(m, 'patrimonio');
        const pi = S(antes(m), 'patrimonio') || (pf - S(m, 'ganho') - S(m, 'aportes_ret'));
        const bm = pi + S(m, 'aportes_ret') / 2;
        rateReal[m] = bm > 0 ? S(m, 'renda_real') / bm : 0;
      });
      const retMeses = msRes.filter((m) => m > primeiro);
      const pts = [];
      const minW = retMeses.length >= 3 ? 3 : 1;
      retMeses.slice(-12).forEach((m) => {
        const w = window.vrMeses(m, '12m').filter((x) => x > primeiro && rateReal[x] !== undefined);
        if (w.length < minW) return;
        const prod = w.reduce((a, x) => a * (1 + rateReal[x]), 1) - 1;
        const realAA = w.length === 12 ? prod : (w.length >= 3 ? Math.pow(Math.max(0.01, 1 + prod), 12 / w.length) - 1 : prod);
        const pf = S(m, 'patrimonio');
        const w12 = window.vrMeses(m, '12m').filter((x) => x < atual);
        const dc = w12.map((x) => custo.mes[x] || 0).filter((v) => v > 0);
        const dx = w12.map((x) => caixaMes[x] || 0).filter((v) => v > 0);
        const wdComp = dc.length && pf > 0 ? (soma(dc) / dc.length * 12) / pf : null;
        const wdCaixa = dx.length && pf > 0 ? (soma(dx) / dx.length * 12) / pf : null;
        const realRS = soma(w.map((x) => S(x, 'renda_real')));
        const nomRS = soma(w.map((x) => S(x, 'ganho')));
        pts.push({ mes: m, n: w.length, realAA, wdComp, wdCaixa, nComp: dc.length, nCaixa: dx.length, medComp: dc.length ? soma(dc) / dc.length : null, medCaixa: dx.length ? soma(dx) / dx.length : null, realRS, nomRS, infRS: nomRS - realRS, pat: pf });
      });
      if (pts.length) sust = { pts };

      const montarDest = (chave, rotulo, ms) => {
        const nom = soma(ms.map((x) => S(x, 'ganho')));
        const real = soma(ms.map((x) => S(x, 'renda_real')));
        const inf = nom - real;
        const mov = soma(ms.map((x) => S(x, 'aportes_ret')));
        const compArr = ms.map((x) => custo.mes[x] || 0);
        const caixaArr = ms.map((x) => caixaMes[x] || 0);
        const nComp = compArr.filter((v) => v > 0).length;
        const nCaixa = caixaArr.filter((v) => v > 0).length;
        // para janelas longas onde os primeiros meses ainda não têm Open Finance, anualiza/escala apenas na nota, mantendo soma real
        return { chave, rotulo, ms, n: ms.length, nom, real, inf, mov, despComp: soma(compArr), despCaixa: soma(caixaArr), nComp, nCaixa };
      };
      const lista = [];
      const w12Fim = window.vrMeses(fim, '12m').filter((x) => x > primeiro && rateReal[x] !== undefined);
      if (w12Fim.length >= 2) lista.push(montarDest('12m', w12Fim.length + ' meses (até ' + mesTxt(fim) + ')', w12Fim));
      retMeses.slice(-4).reverse().forEach((m) => lista.push(montarDest(m, mesTxt(m), [m])));
      if (lista.length) dest = { lista, padrao: per === 'mes' ? fim : (w12Fim.length >= 2 ? '12m' : fim) };
    }

    return [{ sel, per, atual, pat, desde, cols, porCat, tot, caixaMes, renda, receita, base, semUsd, fechados, medRenda: media(renda, fechados), medDesp: media(tot, fechados), sust, dest }];
  }});

  // ---------- desenho ----------
  const $ = (id) => document.getElementById(id);
  const raiz = document.getElementById('tela-graf'); if (!raiz) return;
  const f = (v, d) => { const t = Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); return (v < 0 && /[1-9]/.test(t) ? '−' : '') + t; };
  const din = (v) => { const a = Math.abs(v); return (v <= -0.5 ? '−' : '') + 'R$ ' + (a >= 1e6 ? f(a / 1e6, 1) + ' mi' : a >= 1e3 ? f(a / 1e3, a < 1e4 ? 1 : 0) + ' mil' : f(a)); };
  const sinal = (v) => (v > 0 ? '+' : '') + din(v);
  const E = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const graf = {}; let foco = null, destSel = null;
  const escuro = window.matchMedia('(prefers-color-scheme: dark)');
  const cores = () => (escuro.matches
    ? { az: '#338ced', la: '#e76624', ag: '#00a888', am: '#d28e05', ma: '#e24d8b', ve: '#0aac23', vm: '#eb6263', cz: '#6f6d68', gr: '#33322e' }
    : { az: '#257de0', la: '#f47230', ag: '#00b894', am: '#f2a600', ma: '#ee7fac', ve: '#008a17', vm: '#ec4647', cz: '#a5a39c', gr: '#e9e7e0' });
  let C, TX, MU, BG, FT;
  const corCat = () => ({ 'Casa': C.az, 'Viagens/Lazer': C.la, 'Saúde/Beleza': C.ag, 'Tarifas/Impostos': C.am, 'Educação': C.ma, 'Compras/Vestuário': C.ve });

  const legenda = (id, xs) => $(id).replaceChildren(...xs.map(([n, c]) => { const s = E('span'); const i = E('i'); i.style.background = c; s.append(i, n); return s; }));
  const rotulos = { id: 'rot', afterDatasetsDraw(c) {
    const o = c.options.plugins.rot; if (!o || !o.t) return; const x = c.ctx; x.save(); x.fillStyle = TX; x.font = '11px ' + FT;
    c.getDatasetMeta(o.ds || 0).data.forEach((b, i) => { const t = o.t[i]; if (!t) return;
      if (c.options.indexAxis === 'y') { x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(t, b.x + 6, b.y); } else { x.textAlign = 'center'; x.textBaseline = 'bottom'; x.fillText(t, b.x, Math.min(b.y, b.base) - 4); } });
    x.restore();
  } };
  // sem dado: esconde o gráfico e escreve o motivo
  const vazio = (id, txt) => { if (graf[id]) { graf[id].destroy(); delete graf[id]; } const cv = $(id); cv.hidden = true; let v = cv.parentNode.querySelector('.gr-vazio'); if (!v) { v = E('div', 'mk-sub gr-vazio'); cv.parentNode.append(v); } v.textContent = txt; v.hidden = false; cv.parentNode.classList.add('gr-sem'); };
  const barra = (id, data, o, aria) => {
    if (graf[id]) graf[id].destroy();
    const cv = $(id); cv.hidden = false; cv.parentNode.classList.remove('gr-sem'); const v = cv.parentNode.querySelector('.gr-vazio'); if (v) v.hidden = true;
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', aria);
    const h = o.indexAxis === 'y';
    const val = { grid: { color: C.gr }, border: { display: false }, ticks: { color: MU, font: { size: 11 }, maxTicksLimit: 6, callback: (x) => f(x, o.dec || 0) } };
    const cat = { grid: { display: false }, border: { color: C.cz }, ticks: { color: MU, font: { size: 11 }, autoSkip: false, maxRotation: 45 } };
    if (o.min !== undefined) val.min = o.min;
    if (h) val.display = false;
    if (o.pilha) { val.stacked = true; cat.stacked = true; }
    graf[id] = new window.Chart(cv, { type: 'bar', data, plugins: [rotulos], options: {
      responsive: true, maintainAspectRatio: false, animation: false, indexAxis: o.indexAxis || 'x', layout: { padding: { top: 18, right: h ? (o.padRight || 60) : 4 } },
      interaction: o.interaction || { mode: 'nearest', intersect: true }, onClick: o.onClick, onHover: o.onHover,
      scales: h ? { x: val, y: cat } : { x: cat, y: val }, plugins: { legend: { display: false }, rot: o.rot || {}, tooltip: { callbacks: o.dica } } } });
  };
  const DS = (label, d, cor, extra) => Object.assign({ label, data: d, backgroundColor: cor, maxBarThickness: 24, borderRadius: 4 }, extra || {});
  const focar = (c) => { foco = c; setTimeout(() => { if (($('gr-sec').dataset.on || 'tudo') === 'renda') dash.setParams({ gsec: 'tudo' }); else dash.redesenhar(); $('gr-evol').scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 0); };

  // cascata: passos {n, tot} (saldo) ou {n, v, cat?} (variação)
  const cascata = (id, passos, un, o) => {
    let ac = 0; const d = [], cor = [], tx = [];
    passos.forEach((s) => {
      if (s.tot !== undefined) { d.push([0, s.tot / un]); ac = s.tot; cor.push(C.cz); tx.push(f(s.tot / un, o.dec)); }
      else { d.push([ac / un, (ac + s.v) / un]); ac += s.v; cor.push(s.v >= 0 ? o.sobe || C.az : o.desce || C.vm); const t = f(s.v / un, o.dec); tx.push((s.v > 0 && /[1-9]/.test(t) ? '+' : '') + t); }
    });
    barra(id, { labels: passos.map((s) => s.n), datasets: [DS('', d, cor, { borderSkipped: false, maxBarThickness: 36 })] }, {
      dec: o.dec, min: o.min, interaction: { mode: 'index', intersect: false }, rot: { t: tx },
      onClick: (e, els) => { const s = els.length && passos[els[0].index]; if (s && s.cat) focar(s.cat); },
      onHover: (e, els) => { if (e.native) e.native.target.style.cursor = els.length && passos[els[0].index].cat ? 'pointer' : 'default'; },
      dica: { label: (c) => { const s = passos[c.dataIndex]; return s.tot !== undefined ? din(s.tot) : sinal(s.v); } }
    }, passos.map((s) => s.n + ': ' + (s.tot !== undefined ? din(s.tot) : sinal(s.v))).join('; '));
  };

  const desPatrimonio = (P) => {
    if (!P) { ['gr-c1', 'gr-c2', 'gr-c3', 'gr-c4'].forEach((id) => vazio(id, 'Sem extrato até o mês escolhido.')); ['gr-l1', 'gr-l2', 'gr-s2'].forEach((id) => $(id).replaceChildren()); return; }
    const lab = P.cols.map(mesTxt), tot = P.usd.map((x, i) => x + P.brl[i]);
    legenda('gr-l1', [['Em dólar', C.az], ['Em reais', C.la]]);
    barra('gr-c1', { labels: lab, datasets: [DS('Em dólar', P.usd.map((x) => x / 1e6), C.az, { borderRadius: 0, borderColor: BG, borderWidth: { top: 2 } }), DS('Em reais', P.brl.map((x) => x / 1e6), C.la)] }, {
      pilha: true, dec: Math.max(...tot) < 5e6 ? 1 : 0, interaction: { mode: 'index', intersect: false }, rot: { ds: 1, t: tot.map((x, i) => (i === 0 || i === tot.length - 1 ? f(x / 1e6, 1) : '')) },
      dica: { label: (c) => c.dataset.label + ': ' + din(c.raw * 1e6), footer: (x) => 'Total: ' + din(soma(x.map((y) => y.raw * 1e6))) }
    }, lab.map((l, i) => l + ': ' + din(tot[i])).join('; '));

    const b = P.ponte;
    if (!b) { vazio('gr-c2', 'Só existe um mês de extrato: ainda não dá para comparar.'); $('gr-l2').replaceChildren(); $('gr-s2').textContent = ''; }
    else {
      const ps = [{ n: mesTxt(b.m0), tot: b.ini }]; if (b.novas) ps.push({ n: 'Contas novas no painel', v: b.novas });
      ps.push({ n: 'Aportes e retiradas', v: b.mov }, { n: 'Rendimento', v: b.gan }, { n: 'Dólar e ajustes', v: b.cambio }, { n: mesTxt(P.fim), tot: b.fim });
      let a = 0; const nv = ps.map((s) => { a = s.tot !== undefined ? s.tot : a + s.v; return a / 1e6; });
      const mi = Math.min(...nv), am = Math.max(...nv) - mi;
      // corta o eixo só o bastante para a mudança aparecer
      const passo = [0.1, 0.2, 0.5, 1, 2, 5, 10].find((x) => x >= am / 2) || 10; const min = Math.max(0, Math.floor((mi - am * 0.3) / passo) * passo);
      $('gr-s2').textContent = 'R$ milhões, de ' + mesTxt(b.m0) + ' a ' + mesTxt(P.fim) + '.' + (min > 0 ? ' O eixo começa em ' + f(min, 1) + ' para a mudança aparecer.' : '');
      legenda('gr-l2', [['Saldo', C.cz], ['Aumentou', C.az], ['Diminuiu', C.vm]]);
      cascata('gr-c2', ps, 1e6, { dec: am < 1 ? 2 : 1, min });
    }
    barra('gr-c3', { labels: lab, datasets: [DS('Rendimento', P.ganho.map((x) => x / 1e3), P.ganho.map((x) => (x >= 0 ? C.az : C.vm)))] }, { dica: { label: (c) => sinal(c.raw * 1e3) } }, lab.map((l, i) => l + ': ' + sinal(P.ganho[i])).join('; '));
    const ta = soma(P.aloc.map((x) => x[1]));
    $('gr-s4').textContent = 'Todos os valores convertidos em R$ milhões (extratos de ' + mesTxt(P.fim) + '). O parêntese indica a moeda de origem do ativo.';
    barra('gr-c4', { labels: P.aloc.map((x) => x[0]), datasets: [DS('Valor', P.aloc.map((x) => x[1] / 1e6), C.az)] }, { indexAxis: 'y', padRight: 118, rot: { t: P.aloc.map((x) => din(x[1]) + ' · ' + f(x[1] / ta * 100) + '%') }, dica: { label: (c) => din(c.raw * 1e6) + ' · ' + f(c.raw * 1e6 / ta * 100) + '%' } }, P.aloc.map((x) => x[0] + ': ' + din(x[1])).join('; '));
  };

  // ---------- novo gráfico 1: Ganho real (12m móveis) × Taxa de retirada ----------
  const faixaReal = {
    id: 'faixaReal',
    beforeDatasetsDraw(chart) {
      const m0 = chart.getDatasetMeta(0), m1 = chart.getDatasetMeta(1);
      if (!m0 || !m1 || !m0.data.length || !m1.data.length) return;
      const ctx = chart.ctx;
      const d0 = chart.data.datasets[0].data, d1 = chart.data.datasets[1].data;
      ctx.save();
      for (let i = 0; i < d0.length - 1; i++) {
        const r0 = d0[i], r1 = d0[i + 1], w0 = d1[i], w1 = d1[i + 1];
        if (r0 === null || r1 === null || w0 === null || w1 === null) continue;
        const p0 = m0.data[i], p1 = m0.data[i + 1], q0 = m1.data[i], q1 = m1.data[i + 1];
        const df0 = r0 - w0, df1 = r1 - w1;
        const pintar = (pts, ok) => {
          ctx.beginPath();
          pts.forEach(([x, y], k) => (k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
          ctx.closePath();
          ctx.fillStyle = ok ? 'rgba(0, 138, 23, 0.16)' : 'rgba(236, 70, 71, 0.16)';
          ctx.fill();
        };
        if ((df0 >= 0 && df1 >= 0) || (df0 <= 0 && df1 <= 0)) {
          pintar([[p0.x, p0.y], [p1.x, p1.y], [q1.x, q1.y], [q0.x, q0.y]], (df0 + df1) >= 0);
        } else {
          const t = Math.abs(df0) / (Math.abs(df0) + Math.abs(df1));
          const xc = p0.x + t * (p1.x - p0.x), yc = p0.y + t * (p1.y - p0.y);
          pintar([[p0.x, p0.y], [xc, yc], [q0.x, q0.y]], df0 >= 0);
          pintar([[xc, yc], [p1.x, p1.y], [q1.x, q1.y]], df1 >= 0);
        }
      }
      ctx.restore();
    }
  };

  const desSustentabilidade = (r, gbase) => {
    const S = r.sust;
    const kpiBox = $('gr-k0a'), legBox = $('gr-l0a'), notaBox = $('gr-n0a');
    if (!S || !S.pts.length) {
      vazio('gr-c0a', 'Ainda não há meses fechados suficientes para calcular a janela móvel.');
      kpiBox.replaceChildren(); legBox.replaceChildren(); notaBox.textContent = ''; return;
    }
    const pts = S.pts;
    const wdOf = (x) => (gbase === 'caixa' ? x.wdCaixa : x.wdComp);
    const ult = pts[pts.length - 1];
    const wdUlt = wdOf(ult);
    const marg = wdUlt !== null ? (ult.realAA - wdUlt) * 100 : null;
    const mkKpi = (l, v, s, cls) => {
      const k = E('div', 'gr-kpi');
      k.append(E('div', 'gr-kpi-l', l), E('div', 'gr-kpi-v' + (cls ? ' ' + cls : ''), v), E('div', 'gr-kpi-s', s));
      return k;
    };
    const pctS = (v) => (v > 0.0005 ? '+' : v < -0.0005 ? '−' : '') + f(Math.abs(v) * 100, 1) + '% a.a.';
    const nDesp = gbase === 'caixa' ? ult.nCaixa : ult.nComp;
    const medD = gbase === 'caixa' ? ult.medCaixa : ult.medComp;
    kpiBox.replaceChildren(
      mkKpi('Ganho real (' + ult.n + 'm até ' + mesTxt(ult.mes) + ')', pctS(ult.realAA), din(Math.abs(ult.realRS)) + (ult.realRS >= 0 ? ' acima' : ' abaixo') + ' da inflação', ult.realAA >= 0 ? 'mk-ok' : 'mk-bad'),
      mkKpi('Taxa de retirada (' + (gbase === 'caixa' ? 'Caixa' : 'Competência') + ')', wdUlt === null ? '—' : f(wdUlt * 100, 1) + '% a.a.', medD ? din(medD) + '/mês (' + nDesp + 'm fechados)' : 'sem despesas fechadas', ''),
      mkKpi('Margem real (Ganho − Retirada)', marg === null ? '—' : (marg >= 0 ? '+' : '−') + f(Math.abs(marg), 1) + ' p.p.', marg === null ? '' : marg >= 0 ? 'Sustentável: patrimônio crescendo real' : 'Atenção: retirada acima do ganho real', marg === null ? '' : marg >= 0 ? 'mk-ok' : 'mk-bad')
    );

    legenda('gr-l0a', [['Ganho real (% a.a.)', C.az], ['Taxa de retirada (% a.a.)', TX], ['Referência segura (3,5%)', C.cz], ['Folga real', C.ve], ['Déficit real', C.vm]]);
    if (graf['gr-c0a']) graf['gr-c0a'].destroy();
    const cv = $('gr-c0a'); cv.hidden = false; cv.parentNode.classList.remove('gr-sem');
    const vz = cv.parentNode.querySelector('.gr-vazio'); if (vz) vz.hidden = true;
    const lab = pts.map((x) => mesTxt(x.mes));
    const dReal = pts.map((x) => Math.round(x.realAA * 1000) / 10);
    const dWd = pts.map((x) => { const v = wdOf(x); return v === null ? null : Math.round(v * 1000) / 10; });
    const dRef = pts.map(() => 3.5);
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', pts.map((x, i) => lab[i] + ': ganho real ' + f(dReal[i], 1) + '%, retirada ' + (dWd[i] === null ? 'sem dado' : f(dWd[i], 1) + '%')).join('; '));

    graf['gr-c0a'] = new window.Chart(cv, {
      type: 'line',
      data: {
        labels: lab,
        datasets: [
          { label: 'Ganho real (% a.a.)', data: dReal, borderColor: C.az, backgroundColor: C.az, borderWidth: 2.5, pointRadius: 3.5, tension: 0.2 },
          { label: 'Taxa de retirada (% a.a.)', data: dWd, borderColor: TX, backgroundColor: TX, borderWidth: 2, pointRadius: 3, tension: 0.2, spanGaps: true },
          { label: 'Referência segura (3,5%)', data: dRef, borderColor: C.cz, borderWidth: 1.3, borderDash: [5, 4], pointRadius: 0 }
        ]
      },
      plugins: [faixaReal],
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { grid: { display: false }, border: { color: C.cz }, ticks: { color: MU, font: { size: 11 } } },
          y: { grid: { color: C.gr }, border: { display: false }, ticks: { color: MU, font: { size: 11 }, callback: (v) => (v > 0 ? '+' : '') + f(v, 1) + '%' } }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (c) => c.dataset.label + ': ' + (c.raw === null ? '—' : (c.datasetIndex === 0 && c.raw > 0 ? '+' : '') + f(c.raw, 1) + '% a.a.'),
              footer: (xs) => {
                const pt = pts[xs[0].dataIndex]; const wv = wdOf(pt);
                const m = wv === null ? '' : '\nMargem: ' + ((pt.realAA - wv) >= 0 ? '+' : '−') + f(Math.abs(pt.realAA - wv) * 100, 1) + ' p.p.';
                return 'Janela: ' + pt.n + (pt.n === 1 ? ' mês' : ' meses') + ' · Ganho real: ' + sinal(pt.realRS) + m;
              }
            }
          }
        }
      }
    });
    notaBox.textContent = 'Meses fechados sem efeito do câmbio (IPCA nos reais, CPI nos dólares). Alterne acima entre Competência (data da compra, aba Despesas) e Caixa (conta + faturas, sem aportes).' + (r.desde ? ' Antes de ' + mesTxt(r.desde) + ' as compras do cartão não estavam completas: a Competência usa a fatura paga.' : '');
  };

  // ---------- novo gráfico 2: Para onde foi o rendimento do período? ----------
  const desDestino = (r, gbase) => {
    const D = r.dest;
    const pills = $('gr-p0b'), box = $('gr-c0b'), badge = $('gr-b0b');
    if (!D || !D.lista.length) {
      pills.replaceChildren(); badge.textContent = ''; badge.className = 'gr-badge';
      box.replaceChildren(E('div', 'mk-sub', 'Sem extratos fechados suficientes para decompor o rendimento.')); return;
    }
    if (!destSel || !D.lista.some((x) => x.chave === destSel)) destSel = D.padrao;
    const cur = D.lista.find((x) => x.chave === destSel) || D.lista[0];
    const despOf = (x) => (gbase === 'caixa' ? x.despCaixa : x.despComp);
    const nDespOf = (x) => (gbase === 'caixa' ? x.nCaixa : x.nComp);

    pills.replaceChildren(...D.lista.map((x) => {
      const b = E('button', 'mk-pill' + (x.chave === cur.chave ? ' on' : ''), x.rotulo);
      b.type = 'button';
      b.addEventListener('click', () => { destSel = x.chave; desDestino(r, gbase); });
      return b;
    }));

    const desp = despOf(cur), nDesp = nDespOf(cur);
    const saldo = cur.real - desp;
    badge.className = 'gr-badge ' + (saldo >= 0 ? 'ok' : 'bad');
    badge.textContent = (saldo >= 0 ? 'Sobrou real: ' : 'Saiu do patrimônio real: ') + sinal(saldo);

    const wrap = E('div');
    if (cur.nom > 0 && saldo >= 0) {
      const pInf = Math.max(0, cur.inf / cur.nom * 100);
      const pDesp = Math.max(0, desp / cur.nom * 100);
      const pSob = Math.max(0, 100 - pInf - pDesp);
      wrap.append(E('div', 'mk-sub', 'Rendimento nominal de ' + sinal(cur.nom) + ' dividido em 100% (despesas em ' + (gbase === 'caixa' ? 'Caixa' : 'Competência') + '):'));
      const bar = E('div', 'gr-bar100');
      const seg = (w, cor, lbl) => { const s = E('div', 'gr-seg', w >= 10 ? lbl : ''); s.style.width = w + '%'; s.style.background = cor; return s; };
      if (pInf > 0.2) bar.append(seg(pInf, C.am, f(pInf) + '%'));
      if (pDesp > 0.2) bar.append(seg(pDesp, C.la, f(pDesp) + '%'));
      if (pSob > 0.2) bar.append(seg(pSob, C.ve, f(pSob) + '%'));
      wrap.append(bar);

      const cards = E('div', 'gr-dest-cards');
      const dc = (cor, lbl, val, pct, cls) => {
        const c = E('div', 'gr-dest-card'); const i = E('i'); i.style.background = cor;
        const b = E('div'); b.append(E('div', 'mk-mute', lbl), E('div', cls || '', val + ' (' + f(pct) + '%)'));
        c.append(i, b); return c;
      };
      cards.append(
        dc(C.am, '1. Repôs inflação (IPCA/CPI)', din(Math.max(0, cur.inf)), pInf),
        dc(C.la, '2. Pagou custo de vida', din(desp), pDesp),
        dc(C.ve, '3. Sobrou (crescimento real)', sinal(saldo), pSob, 'mk-ok')
      );
      wrap.append(cards);
    } else {
      const queda = cur.nom < 0 ? -cur.nom : 0;
      const ganho = cur.nom > 0 ? cur.nom : 0;
      const infCusto = cur.inf > 0 ? cur.inf : 0;
      const infAlivio = cur.inf < 0 ? -cur.inf : 0;
      const totDown = queda + infCusto + desp;
      const totUp = ganho + infAlivio;
      const consumo = Math.abs(saldo);
      const ref = Math.max(totDown, totUp + consumo, 1);

      const row1 = E('div', 'gr-dest-row');
      const h1 = E('div', 'gr-dest-h'); h1.append(E('span', '', 'O que puxou para baixo (mercado + inflação + despesas)'), E('span', 'mk-bad', '−' + din(totDown)));
      const b1 = E('div', 'gr-bar100');
      const seg = (w, cor, lbl, cls) => { const s = E('div', 'gr-seg' + (cls ? ' ' + cls : ''), w >= 14 ? lbl : ''); s.style.width = w + '%'; if (cor) s.style.background = cor; return s; };
      if (queda > 0) b1.append(seg(queda / ref * 100, C.vm, din(queda)));
      if (infCusto > 0) b1.append(seg(infCusto / ref * 100, C.am, din(infCusto)));
      if (desp > 0) b1.append(seg(desp / ref * 100, C.la, din(desp)));
      row1.append(h1, b1);

      const row2 = E('div', 'gr-dest-row');
      const h2 = E('div', 'gr-dest-h'); h2.append(E('span', '', 'Como a conta fechou (rendimento/alívio + consumo de patrimônio real)'), E('span', '', din(totUp + consumo)));
      const b2 = E('div', 'gr-bar100');
      if (totUp > 0) b2.append(seg(totUp / ref * 100, C.ve, din(totUp)));
      b2.append(seg(consumo / ref * 100, '', 'Saiu do patrimônio real: ' + din(consumo), 'draw'));
      row2.append(h2, b2);

      const lg = E('div', 'gr-lg');
      const itensLg = [];
      if (queda > 0) itensLg.push(['Queda dos ativos (' + din(queda) + ')', C.vm]);
      if (ganho > 0) itensLg.push(['Rendimento nominal (' + din(ganho) + ')', C.ve]);
      if (infCusto > 0) itensLg.push(['Inflação IPCA/CPI (' + din(infCusto) + ')', C.am]);
      if (infAlivio > 0) itensLg.push(['Alívio deflação (' + din(infAlivio) + ')', C.ve]);
      itensLg.push(['Despesas de vida (' + din(desp) + ')', C.la]);
      itensLg.forEach(([t, cor]) => { const s = E('span'); const i = E('i'); i.style.background = cor; s.append(i, t); lg.append(s); });
      wrap.append(row1, row2, lg);
    }

    const notas = [];
    if (Math.abs(cur.mov) > 1000) notas.push('Movimentações/aportes extraordinários (' + sinal(cur.mov) + ') ficam fora para não mascarar o rendimento.');
    if (nDesp < cur.n) notas.push('Despesas disponíveis em ' + nDesp + ' de ' + cur.n + ' meses deste período.');
    if (notas.length) wrap.append(E('div', 'mk-foot', notas.join(' ')));

    // comparativo rápido clicável
    if (D.lista.length > 1) {
      const ml = E('div', 'gr-mini-list');
      D.lista.forEach((x) => {
        const dx = despOf(x), sx = x.real - dx;
        const btn = E('button', 'gr-mini-row' + (x.chave === cur.chave ? ' on' : ''));
        btn.type = 'button';
        btn.addEventListener('click', () => { destSel = x.chave; desDestino(r, gbase); });
        const mb = E('div', 'gr-mini-bar');
        if (x.nom > 0 && sx >= 0) {
          [[x.inf / x.nom * 100, C.am], [dx / x.nom * 100, C.la], [sx / x.nom * 100, C.ve]].forEach(([w, cor]) => { if (w > 0) { const s = E('div'); s.style.width = w + '%'; s.style.background = cor; mb.append(s); } });
        } else {
          const tot = Math.max(1, (x.nom < 0 ? -x.nom : 0) + Math.max(0, x.inf) + dx);
          [[(x.nom < 0 ? -x.nom : 0) / tot * 100, C.vm], [Math.max(0, x.inf) / tot * 100, C.am], [dx / tot * 100, C.la]].forEach(([w, cor]) => { if (w > 0) { const s = E('div'); s.style.width = w + '%'; s.style.background = cor; mb.append(s); } });
        }
        const vl = E('span', 'gr-mini-val ' + (sx >= 0 ? 'mk-ok' : 'mk-bad'), sinal(sx));
        btn.append(E('span', 'gr-mini-lbl', x.chave === '12m' ? x.n + 'm' : x.rotulo), mb, vl);
        ml.append(btn);
      });
      wrap.append(ml);
    }
    box.replaceChildren(wrap);
  };

  const desDespesas = (r) => {
    const nomeSel = mesTxt(r.sel) + (r.sel === r.atual ? ' (em andamento)' : '');
    raiz.querySelectorAll('.gr-mes').forEach((s) => { s.textContent = nomeSel; });
    const cats = Object.keys(r.porCat); const V = (c, m) => (r.porCat[c] && r.porCat[c][m]) || 0; const T = (m) => r.tot[m] || 0;
    if (foco && !cats.includes(foco)) foco = null;
    $('gr-foco').replaceChildren();
    if (!r.cols.length || !r.cols.includes(r.sel)) {
      ['gr-c5', 'gr-c6', 'gr-c7', 'gr-c8'].forEach((id) => vazio(id, 'Sem as compras do cartão neste período' + (r.desde ? ' (os dados completos começam em ' + mesTxt(r.desde) + ').' : '.')));
      ['gr-l5', 'gr-l6', 'gr-l7', 'gr-l8', 'gr-n5'].forEach((id) => $(id).replaceChildren()); return;
    }
    const lab = r.cols.map((m) => mesTxt(m) + (m === r.atual ? '*' : ''));
    const re = r.cols.map((m) => r.renda[m] || 0), dt = r.cols.map(T);
    legenda('gr-l5', [['Renda dos investimentos', C.az], ['Despesas', C.la]]);
    const cob = r.cols.map((m, i) => (dt[i] > 0 ? f(re[i] / dt[i] * 100) + '%' : ''));
    barra('gr-c5', { labels: lab, datasets: [DS('Renda dos investimentos', re.map((x) => x / 1e3), C.az), DS('Despesas', dt.map((x) => x / 1e3), C.la)] }, {
      interaction: { mode: 'index', intersect: false }, rot: { ds: 0, t: cob }, dica: { label: (c) => c.dataset.label + ': ' + din(c.raw * 1e3), footer: (x) => (cob[x[0].dataIndex] ? 'A renda cobriu ' + cob[x[0].dataIndex] + ' das despesas' : '') }
    }, lab.map((l, i) => l + ': renda ' + din(re[i]) + ', despesas ' + din(dt[i])).join('; '));
    $('gr-n5').textContent = 'O % em cima da barra é quanto a renda cobriu das despesas.' + (r.cols.includes(r.atual) ? ' * = mês em andamento.' : '') + (r.semUsd.length ? ' Falta a renda em dólar de ' + r.semUsd.map(mesTxt).join(', ') + ' (extrato ainda não chegou).' : '');

    const m = r.sel; const rc = r.receita[m] || 0, rn = r.renda[m] || 0;
    const ord = cats.map((c) => [c, V(c, m)]).filter((x) => Math.abs(x[1]) >= 1).sort((a, b) => b[1] - a[1]); const pri = ord.slice(0, 7), rest = soma(ord.slice(7).map((x) => x[1]));
    const saldo = rc + rn - T(m);
    legenda('gr-l6', [['Resultado', C.cz], ['Entrou', C.az], ['Saiu', C.vm]]);
    cascata('gr-c6', [{ n: 'Trabalho e outras', v: rc }, { n: 'Investimentos', v: rn }, ...pri.map(([n, v]) => ({ n, v: -v, cat: n })), ...(ord.length > 7 ? [{ n: DEMAIS, v: -rest }] : []), { n: saldo >= 0 ? 'Sobrou' : 'Faltou', tot: saldo }], 1e3, {});

    const CC = corCat();
    $('gr-s7').textContent = 'R$ mil por mês.' + (r.cols[0] === r.desde && r.desde ? ' Começa em ' + mesTxt(r.desde) + ', quando as compras do cartão ficaram completas.' : '') + ' Clique numa cor para ver só aquela categoria.';
    if (foco) {
      const b = E('button', 'mk-pill', 'Ver todas'); b.type = 'button'; b.addEventListener('click', () => { foco = null; dash.redesenhar(); }); $('gr-foco').append(': ' + foco + ' ', b);
      $('gr-l7').replaceChildren(); const v = r.cols.map((x) => V(foco, x));
      barra('gr-c7', { labels: lab, datasets: [DS(foco, v.map((x) => x / 1e3), CC[foco] || C.cz)] }, { rot: { t: v.map((x) => f(x / 1e3, 1)) }, dica: { label: (c) => din(c.raw * 1e3) } }, lab.map((l, i) => l + ': ' + din(v[i])).join('; '));
    } else {
      const ks = Object.keys(CC).filter((c) => r.cols.some((x) => V(c, x))); const ot = r.cols.map((x) => T(x) - soma(ks.map((c) => V(c, x))));
      const ds = [...ks.map((c) => [c, r.cols.map((x) => V(c, x)), CC[c]]), [DEMAIS, ot, C.cz]];
      legenda('gr-l7', ds.map((x) => [x[0], x[2]]));
      barra('gr-c7', { labels: lab, datasets: ds.map((x, i) => DS(x[0], x[1].map((y) => y / 1e3), x[2], i < ds.length - 1 ? { borderRadius: 0, borderColor: BG, borderWidth: { top: 2 } } : {})) }, {
        pilha: true, interaction: { mode: 'index', intersect: false }, rot: { ds: ds.length - 1, t: dt.map((x) => f(x / 1e3)) },
        onClick: (e, els, c) => { const x = c.getElementsAtEventForMode(e, 'nearest', { intersect: true }, false)[0]; if (x && ds[x.datasetIndex][0] !== DEMAIS) focar(ds[x.datasetIndex][0]); },
        dica: { label: (c) => c.dataset.label + ': ' + din(c.raw * 1e3), footer: (x) => 'Total: ' + din(dt[x[0].dataIndex]) }
      }, lab.map((l, i) => l + ': ' + din(dt[i])).join('; '));
    }

    if (!r.base.length) { vazio('gr-c8', 'Não há mês anterior com dados completos para comparar.'); $('gr-l8').replaceChildren(); $('gr-s8').textContent = ''; return; }
    const med = (g) => soma(r.base.map(g)) / r.base.length;
    const difs = cats.map((c) => [c, V(c, m) - med((x) => V(c, x))]).filter((x) => Math.abs(x[1]) >= 1).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])); const p8 = difs.slice(0, 7).sort((a, b) => b[1] - a[1]), r8 = soma(difs.slice(7).map((x) => x[1]));
    const nb = r.base.length === 1 ? mesTxt(r.base[0]) : 'Média de ' + mesCurto(r.base[0]) + ' a ' + mesCurto(r.base[r.base.length - 1]);
    $('gr-s8').textContent = 'R$ mil. ' + (r.base.length === 1 ? 'De ' + nb : 'Da média dos ' + r.base.length + ' meses anteriores') + ' até o mês escolhido. Clique numa categoria para ver a evolução dela.';
    legenda('gr-l8', [['Total', C.cz], ['Gastou mais', C.vm], ['Gastou menos', C.ve]]);
    cascata('gr-c8', [{ n: nb, tot: med(T) }, ...p8.map(([n, v]) => ({ n, v, cat: n })), ...(difs.length > 7 ? [{ n: DEMAIS, v: r8 }] : []), { n: mesTxt(m), tot: T(m) }], 1e3, { sobe: C.vm, desce: C.ve });
  };

  const cartoes = (r) => {
    const P = r.pat, b = P && P.ponte; const k = [];
    const add = (l, v, n) => { const c = E('div', 'mk-card'); c.append(E('div', 'mk-lbl', l), E('div', 'mk-big', v), E('div', 'mk-note mk-mute', n)); k.push(c); };
    const fx = r.fechados; const quando = !fx.length ? 'sem mês fechado no período' : fx.length === 1 ? mesTxt(fx[0]) : 'média de ' + mesCurto(fx[0]) + ' a ' + mesCurto(fx[fx.length - 1]);
    add('Patrimônio' + (P ? ' em ' + mesTxt(P.fim) : ''), P ? din(P.usd[P.usd.length - 1] + P.brl[P.brl.length - 1]) : '—', b ? 'era ' + din(b.ini + b.novas) + (b.novas ? ' com todas as contas' : ' em ' + mesTxt(b.m0)) : '');
    add('Rendimento no período', b ? din(b.gan) : '—', b ? (b.n === 1 ? mesTxt(P.fim) : b.n + ' meses') + ', sem aportes nem dólar' : '');
    add('Renda dos investimentos', r.medRenda === null ? '—' : din(r.medRenda) + '/mês', quando);
    add('Despesas', r.medDesp === null ? '—' : din(r.medDesp) + '/mês', quando);
    add('A renda cobre', r.medDesp ? f(r.medRenda / r.medDesp * 100) + '%' : '—', 'das despesas, ' + quando);
    $('gr-cards').replaceChildren(...k);
  };

  dash.draw('grTela', () => {
    const d = dash.data('graficos');
    const av = $('gr-aviso');
    if (d.status !== 'ok') {
      Object.keys(graf).forEach((k) => { if (graf[k]) { graf[k].destroy(); delete graf[k]; } });
      ['gr-cards', 'gr-k0a', 'gr-l0a', 'gr-n0a', 'gr-b0b', 'gr-p0b', 'gr-c0b', 'gr-l1', 'gr-s2', 'gr-l2', 'gr-s4', 'gr-l5', 'gr-n5', 'gr-l6', 'gr-foco', 'gr-s7', 'gr-l7', 'gr-s8', 'gr-l8']
        .forEach((id) => { const e = $(id); if (e) e.replaceChildren(); });
      const erro = d.status === 'loading' ? 'Carregando…' : 'Erro: ' + d.error;
      if (av) { av.textContent = erro; av.hidden = false; }
      const co = $('gr-corpo'); if (co) co.hidden = true;
      return;
    }
    if (raiz.hidden) return; // só desenha com a aba aberta (gráfico escondido fica com tamanho zero)
    const p = dash.params(); const carts = window.vrCarts(); const sec = ['patrimonio', 'renda', 'despesas'].includes(p.gsec) ? p.gsec : 'tudo';
    const gbase = p.gbase === 'caixa' ? 'caixa' : 'comp';
    raiz.querySelectorAll('[data-quem]').forEach((b) => { const on = carts.length === 1 && carts[0] === b.dataset.quem; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $('gr-sec').dataset.on = sec;
    raiz.querySelectorAll('[data-gsec]').forEach((b) => { const on = b.dataset.gsec === sec; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    raiz.querySelectorAll('[data-gbase]').forEach((b) => { const on = b.dataset.gbase === gbase; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    raiz.querySelectorAll('[data-s]').forEach((s) => { const ds = s.dataset.s.split(','); s.hidden = sec !== 'tudo' && !ds.includes(sec); });
    const erro = !window.Chart ? 'Não consegui carregar a biblioteca de gráficos. Recarregue a página.' : '';
    av.textContent = erro; av.hidden = !erro; $('gr-corpo').hidden = !!erro; if (erro) return;
    const css = getComputedStyle(document.documentElement); const v = (n) => css.getPropertyValue(n).trim();
    C = cores(); TX = v('--color-fg'); MU = v('--color-fg-muted'); BG = v('--color-bg'); FT = v('--font-anthropic-sans') || 'sans-serif';
    window.Chart.defaults.font.family = FT;
    const r = d.data[0]; cartoes(r); desSustentabilidade(r, gbase); desDestino(r, gbase); desPatrimonio(r.pat); desDespesas(r);
  });

  raiz.querySelectorAll('[data-quem]').forEach((b) => b.addEventListener('click', () => { dash.setParams({ carteira: b.dataset.quem }); const t = $('sel-carteira'); if (t) t.dispatchEvent(new Event('vr-pintar')); }));
  raiz.querySelectorAll('[data-gsec]').forEach((b) => b.addEventListener('click', () => dash.setParams({ gsec: b.dataset.gsec })));
  raiz.querySelectorAll('[data-gbase]').forEach((b) => b.addEventListener('click', () => dash.setParams({ gbase: b.dataset.gbase })));
  if (escuro.addEventListener) escuro.addEventListener('change', () => dash.redesenhar());
})();
