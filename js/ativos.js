// ---------- aba Ativos & IA: tabela de rentabilidade por ativo, histórico interativo (rentabilidade + dividendos) e recomendações de IA ----------
(function () {
  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const mesTxt = (m) => MESES[Number(m.slice(5)) - 1] + '/' + m.slice(2, 4);
  const antes = (m, k) => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm - 1 - (k || 1), 1)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
  const soma = (xs) => xs.reduce((a, b) => a + b, 0);
  const comp = (xs) => xs.reduce((a, r) => a * (1 + r), 1) - 1;
  const PREF = { G: 'Gui', R: 'Roberta', B: 'Beatriz' };
  const REGRA_PADRAO = 'Quero viver de renda sem afetar o valor do dinheiro na linha do tempo. Busco ativos que gerem +2% a.a. em dólar acima da inflação americana (CPI) e +8% a.a. em reais acima do IPCA — incluindo sugestões de novos ativos que eu nunca investi.';
  const CACHE_KEY = 'vdr-gemini-cache-v1';

  dash.calc('ativos_ia', {
    inputs: ['lancamentos', 'posicoes', 'dividendos', 'inflacao', 'fluxo', 'cartao'],
    fn: (lancamentos, posicoes, dividendos, inflacao, fluxo, cartao) => {
      const p = dash.params();
      const sel = p.mes || window.vrMesAtual();
      const per = p.periodo || 'mes';
      const atual = window.vrMesAtual();
      const carts = window.vrCarts();
      const ok = (t) => carts.some((c) => (c === 'Casal' ? t !== 'Beatriz' : t === c));
      const ptxA = (m) => { const xs = inflacao.filter((r) => r.ptax && r.mes <= m).sort((a, b) => (a.mes < b.mes ? -1 : 1)); return xs.length ? xs[xs.length - 1].ptax : null; };
      const ptaxAtual = ptxA(sel) || 5.55;

      // último mês fechado com extratos reais até sel
      const reais = lancamentos.filter((r) => !r.sint && ok(r.titular) && r.mes <= sel);
      const msReais = [...new Set(reais.map((r) => r.mes))].sort();
      const fimFechado = msReais.length ? msReais[msReais.length - 1] : null;
      const semLancSel = !lancamentos.some((r) => r.mes === sel);

      // janelas de cálculo
      const mes12 = window.vrMeses(fimFechado || sel, '12m');
      const janSel = window.vrMeses(sel, per);
      const janRet = fimFechado ? window.vrMeses(fimFechado, per).filter((m) => msReais.includes(m)) : [];
      const nRetPer = Math.max(1, janRet.length);

      // inflação por mês
      const infMap = {};
      inflacao.forEach((r) => { infMap[r.mes] = { ipca: r.ipca || 0, cpi: r.cpi || 0, ptax: r.ptax || null }; });
      const ipca12 = comp(mes12.map((m) => (infMap[m] && infMap[m].ipca) || 0));
      const cpi12 = comp(mes12.map((m) => (infMap[m] && infMap[m].cpi) || 0));
      const infDe = (moeda, ms) => comp(ms.map((m) => (infMap[m] && infMap[m][moeda === 'USD' ? 'cpi' : 'ipca']) || 0));
      const ipcaPer = comp((janRet.length ? janRet : mes12).map((m) => (infMap[m] && infMap[m].ipca) || 0));
      const cpiPer = comp((janRet.length ? janRet : mes12).map((m) => (infMap[m] && infMap[m].cpi) || 0));

      // agrupa contas/ativos a partir de lancamentos + posicoes
      const contas = {};
      const getConta = (id, b) => {
        if (!contas[id]) contas[id] = Object.assign({ id, of: {}, est: {}, lm: {}, divOrig: {}, divBRL: {}, divFonte: '' }, b);
        return contas[id];
      };

      lancamentos.filter((r) => ok(r.titular) && r.mes <= sel).forEach((r) => {
        const c = getConta(r.id, { titular: r.titular, inst: r.inst, nome: r.nome || r.id, classe: r.classe || '', moeda: r.moeda === 'USD' ? 'USD' : 'BRL', finalidade: r.finalidade || '' });
        if (r.nome) c.nome = r.nome;
        if (r.inst) c.inst = r.inst;
        if (r.classe) c.classe = r.classe;
        c.of[r.mes] = (c.of[r.mes] || 0) + (r.saldo_final || 0);
        // extrato repetido por estimativa (saldo igual, sem movimento) não é rendimento zero: é mês sem dado
        const repetido = r.estimativa && r.saldo_final === r.si && !r.aportes && !r.resgates && !r.prov;
        if (!r.sint && !repetido) {
          const x = c.lm[r.mes] || (c.lm[r.mes] = { g: 0, b: 0, mov: 0 });
          x.g += (r.saldo_final || 0) - (r.si || 0) - (r.aportes || 0) + (r.resgates || 0) + (r.prov || 0);
          x.b += (r.si || 0) + ((r.aportes || 0) - (r.resgates || 0)) / 2;
          x.mov += (r.aportes || 0) - (r.resgates || 0);
        }
      });

      (posicoes || []).filter((q) => q.mes <= sel).forEach((q) => {
        const id = q.id === 'G-IMIA-OUTRAS' ? 'G-IMIA-LSJ' : q.id;
        const tit = PREF[id.charAt(0)];
        if (!tit || !ok(tit)) return;
        const c = getConta(id, { titular: tit, inst: '', nome: q.ativo || id, classe: q.classe || '', moeda: q.moeda === 'USD' ? 'USD' : 'BRL', finalidade: 'Renda' });
        if (!c.classe && q.classe) c.classe = q.classe;
        c.est[q.mes] = (c.est[q.mes] || 0) + (q.valor || 0);
      });

      (dividendos || []).filter((r) => ok(r.titular) && r.mes <= sel && r.id).forEach((r) => {
        const id = r.id === 'G-IMIA-OUTRAS' ? 'G-IMIA-LSJ' : r.id;
        const c = contas[id];
        if (!c) return;
        c.divOrig[r.mes] = (c.divOrig[r.mes] || 0) + (r.valor || 0);
        c.divBRL[r.mes] = (c.divBRL[r.mes] || 0) + (r.brl || 0);
        if (r.fonte) c.divFonte = r.fonte;
      });

      const lista = Object.values(contas);
      const temPosSel = (tit, moeda) => lista.some((x) => x.titular === tit && x.moeda === moeda && x.est[sel] !== undefined);

      // saldo atual de cada ativo (sem dupla contagem quando há posições do mês corrente)
      const saldoAtualDe = (c) => {
        if (c.of[sel] !== undefined) return c.of[sel];
        if (c.est[sel] !== undefined) return c.est[sel];
        if (semLancSel && temPosSel(c.titular, c.moeda)) return 0; // ativo substituído/liquidado
        for (let k = 1; k <= 3; k++) {
          const mm = antes(sel, k);
          if (c.of[mm] !== undefined) return c.of[mm];
          if (c.est[mm] !== undefined) return c.est[mm];
        }
        return 0;
      };

      const rotulo = (c) => {
        const nm = String(c.nome || c.id).split(' (')[0];
        const base = c.inst && nm.indexOf(c.inst) !== 0 ? c.inst + ' · ' + nm : nm;
        return carts.includes('Casal') && c.titular !== 'Beatriz' ? base + ' (' + c.titular + ')' : base;
      };

      const ativosRaw = [];
      lista.forEach((c) => {
        const saldoOrig = saldoAtualDe(c);
        if (saldoOrig < 1) return;
        const saldoBRL = c.moeda === 'USD' ? saldoOrig * ptaxAtual : saldoOrig;

        // série mensal de retorno (Modified Dietz, igual à Seção 7) e dividendos nos últimos 12 meses
        const rets12 = mes12.map((m) => {
          const x = c.lm[m];
          return x && x.b > 0 ? x.g / x.b : null;
        });
        const retsValid12 = rets12.filter((v) => v !== null);
        const nom12 = retsValid12.length ? comp(retsValid12) : null;
        const nom12AA = nom12 !== null && retsValid12.length < 12 && retsValid12.length >= 2
          ? Math.pow(Math.max(0.01, 1 + nom12), 12 / retsValid12.length) - 1
          : nom12;

        // retorno no período escolhido (Mês / YTD / 3m / 6m / 12m)
        const retsPer = janRet.map((m) => { const x = c.lm[m]; return x && x.b > 0 ? x.g / x.b : null; }).filter((v) => v !== null);
        const nomPer = retsPer.length ? comp(retsPer) : null;
        // inflação só dos meses em que o ativo tem extrato (um ativo de 3 meses não pode ser comparado com 12 meses de IPCA)
        const comRet = (ms) => ms.filter((m) => c.lm[m] && c.lm[m].b > 0);
        const inf12 = infDe(c.moeda, comRet(mes12));
        const infPer = infDe(c.moeda, comRet(janRet));
        const real12 = nom12 !== null ? (1 + nom12) / (1 + inf12) - 1 : null;
        const realPer = nomPer !== null ? (1 + nomPer) / (1 + infPer) - 1 : null;

        // dividendos nos 12 meses (usando mes12 de dividendos terminando em sel para pegar FIIs do mês corrente se houver)
        const mesDiv12 = window.vrMeses(sel, '12m');
        const divM = mesDiv12.map((m) => c.divOrig[m] || 0);
        const divMBRL = mesDiv12.map((m) => c.divBRL[m] || 0);
        const div12Orig = soma(divM);
        const div12BRL = soma(divMBRL);
        const divPerOrig = soma(janSel.map((m) => c.divOrig[m] || 0));
        // DY EXCLUSIVO do ativo = dividendos 12m do ativo ÷ saldo do próprio ativo
        const dy12 = saldoOrig > 0 ? div12Orig / saldoOrig : 0;
        // há quantos meses (até 12) o ativo está na carteira: com menos de 12, o DY não é anual
        const nMesDiv = mesDiv12.filter((m) => c.of[m] > 0 || c.est[m] > 0 || c.divOrig[m]).length;

        const tipoDiv = div12Orig <= 0 ? 'Acumula na cota' : (/capitaliz/i.test(c.divFonte) || c.moeda === 'USD') ? 'Capitalizado' : 'Cai na conta';
        ativosRaw.push({
          id: c.id, nome: rotulo(c), titular: c.titular, classe: c.classe || (c.moeda === 'USD' ? 'Internacional' : 'Brasil'),
          moeda: c.moeda, tipoDiv, saldoOrig, saldoBRL,
          rets12, nRets12: retsValid12.length, nom12, nom12AA, nomPer, nRetsPer: retsPer.length,
          inf12, infPer, real12, realPer,
          divM, divMBRL, div12Orig, div12BRL, divPerOrig, dy12, nMesDiv
        });
      });

      // consolidado mês a mês = ganho somado ÷ base somada, igual ao quadro 7 (inclui ativos que já saíram da carteira)
      const consolida = (mo) => {
        const cs = lista.filter((c) => mo === 'TODOS' || c.moeda === mo);
        const ret = [], inf = [];
        mes12.forEach((m) => {
          const fx = (c) => (c.moeda === 'USD' ? ptxA(m) || ptaxAtual : 1);
          const xs = cs.filter((c) => c.lm[m] && c.lm[m].b > 0); const b = soma(xs.map((c) => c.lm[m].b * fx(c)));
          ret.push(b > 0 ? soma(xs.map((c) => c.lm[m].g * fx(c))) / b : null);
          inf.push(b > 0 ? soma(xs.map((c) => c.lm[m].b * fx(c) * infDe(c.moeda, [m]))) / b : 0);
        });
        const ok12 = ret.map((v, i) => i).filter((i) => ret[i] !== null); const n = ok12.length;
        const aa = (v) => (n >= 3 && n < 12 ? Math.pow(Math.max(0.01, 1 + v), 12 / n) - 1 : v);
        // proventos de todos os ativos do bloco, inclusive os encerrados
        const divSoma = (k) => mesDivs.map((m) => soma(cs.map((c) => c[k][m] || 0)));
        return { ret, inf, n, rentAA: n ? aa(comp(ok12.map((i) => ret[i]))) : null, infAA: n ? aa(comp(ok12.map((i) => inf[i]))) : null, divOrig: divSoma('divOrig'), divBRL: divSoma('divBRL') };
      };
      const mesDivs = window.vrMeses(sel, '12m');
      const cons = { TODOS: consolida('TODOS'), BRL: consolida('BRL'), USD: consolida('USD') };

      const totalBRL = soma(ativosRaw.map((a) => a.saldoBRL));
      ativosRaw.forEach((a) => { a.peso = totalBRL > 0 ? a.saldoBRL / totalBRL : 0; });
      ativosRaw.sort((a, b) => b.saldoBRL - a.saldoBRL);

      // despesas médias mensais (meses fechados: competência e caixa sem aportes)
      const despRows = window.vrDespRows ? window.vrDespRows(fluxo, cartao).filter((r) => ok(r.quem)) : [];
      const refDesp = sel === atual ? antes(sel, 1) : sel;
      const w12Desp = window.vrMeses(refDesp, '12m').filter((m) => m < atual);
      const custo = window.vrCusto ? window.vrCusto(fluxo, despRows, ok) : { mes: {}, caixa: {} }; const compMes = custo.mes, cxMes = custo.caixa;
      const valsComp = w12Desp.map((m) => compMes[m] || 0).filter((v) => v > 0);
      const despCompMes = valsComp.length ? soma(valsComp) / valsComp.length : null;

      const valsCx = w12Desp.map((m) => cxMes[m] || 0).filter((v) => v > 0);
      const despCaixaMes = valsCx.length ? soma(valsCx) / valsCx.length : null;

      const mesDiv12 = window.vrMeses(sel, '12m');
      return [{
        sel, per, fimFechado, ptaxAtual, totalBRL, ativos: ativosRaw,
        mes12, mesDiv12, nRetPer, janRet, cons,
        ipcaM: mes12.map((m) => (infMap[m] && infMap[m].ipca) || 0),
        cpiM: mes12.map((m) => (infMap[m] && infMap[m].cpi) || 0),
        ipca12, cpi12, ipcaPer, cpiPer,
        despCompMes, nCompMes: valsComp.length, despCaixaMes, nCaixaMes: valsCx.length
      }];
    }
  });

  // ---------- interface, tooltips flutuantes e gráficos Chart.js ----------
  const $ = (id) => document.getElementById(id);
  const raiz = $('tela-ativos');
  if (!raiz) return;

  const E = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const f = (v, d) => { const t = Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); return (v < 0 && /[1-9]/.test(t) ? '−' : '') + t; };
  const fmtBRL = (v, sg) => { const a = Math.abs(v); const s = v > 0.5 ? (sg ? '+' : '') : (v < -0.5 ? '−' : ''); return s + 'R$ ' + (a >= 1e6 ? f(a / 1e6, 2) + ' mi' : a >= 1e3 ? f(a / 1e3, a < 1e4 ? 1 : 0) + ' mil' : f(a)); };
  const fmtOrig = (v, m) => { const a = Math.abs(v); const p = m === 'USD' ? 'US$ ' : 'R$ '; return (v < -0.5 ? '−' : '') + p + (a >= 1e6 ? f(a / 1e6, 2) + ' mi' : a >= 1e3 ? f(a / 1e3, a < 1e4 ? 1 : 0) + ' mil' : f(a)); };
  const fmtPct = (v, sg, d) => { if (v === null || v === undefined || !isFinite(v)) return '—'; const dec = d === undefined ? 1 : d; const s = v > 0.00005 ? (sg === false ? '' : '+') : (v < -0.00005 ? '−' : ''); return s + f(Math.abs(v) * 100, dec) + '%'; };
  const fmtPP = (v, d) => { if (v === null || v === undefined || !isFinite(v)) return '—'; const dec = d === undefined ? 1 : d; return (v >= 0 ? '+' : '−') + f(Math.abs(v) * 100, dec) + ' p.p.'; };
  const setTip = (el, t, d, fm) => { if (!el) return; el.setAttribute('data-tip-t', t); el.setAttribute('data-tip', d); if (fm) el.setAttribute('data-tip-f', fm); else el.removeAttribute('data-tip-f'); };

  // tooltip flutuante global para #tela-ativos
  let tipEl = $('at-tooltip');
  if (!tipEl) { tipEl = E('div', 'at-tooltip'); tipEl.id = 'at-tooltip'; tipEl.setAttribute('role', 'tooltip'); document.body.appendChild(tipEl); }
  let tipTarget = null;
  const posTip = (ev, el) => {
    const m = 12, r = tipEl.getBoundingClientRect();
    let x = ev && typeof ev.clientX === 'number' ? ev.clientX + 14 : el.getBoundingClientRect().left;
    let y = ev && typeof ev.clientY === 'number' ? ev.clientY + 16 : el.getBoundingClientRect().bottom + 8;
    if (x + r.width > window.innerWidth - m) x = Math.max(m, window.innerWidth - r.width - m);
    if (y + r.height > window.innerHeight - m) y = (ev && typeof ev.clientY === 'number' ? ev.clientY - r.height - 14 : el.getBoundingClientRect().top - r.height - 8);
    if (y < m) y = m;
    tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px';
  };
  const hideTip = () => { tipEl.classList.remove('on'); tipTarget = null; };
  raiz.addEventListener('mouseover', (e) => {
    const t = e.target.closest('[data-tip]');
    if (!t) { if (tipTarget) hideTip(); return; }
    if (t !== tipTarget) {
      tipTarget = t;
      const tt = t.getAttribute('data-tip-t'), td = t.getAttribute('data-tip'), tf = t.getAttribute('data-tip-f');
      tipEl.innerHTML = (tt ? '<div class="at-tt-t">' + esc(tt) + '</div>' : '') + '<div>' + esc(td) + '</div>' + (tf ? '<div class="at-tt-f">' + esc(tf) + '</div>' : '');
      tipEl.classList.add('on');
      posTip(e, t);
    }
  });
  raiz.addEventListener('mousemove', (e) => { if (tipTarget && tipEl.classList.contains('on')) posTip(e, tipTarget); });
  raiz.addEventListener('mouseout', (e) => { if (!tipTarget) return; const rel = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('[data-tip]') : null; if (!rel || !raiz.contains(rel)) hideTip(); });

  const escuro = window.matchMedia('(prefers-color-scheme: dark)');
  const cores = () => (escuro.matches
    ? { az: '#338ced', la: '#e76624', ag: '#00a888', am: '#d28e05', ve: '#0aac23', vm: '#eb6263', cz: '#6f6d68', gr: '#33322e' }
    : { az: '#257de0', la: '#f47230', ag: '#00b894', am: '#d98a00', ve: '#008a17', vm: '#ec4647', cz: '#a5a39c', gr: '#e9e7e0' });

  let C, TX, MU, FT;
  const charts = {};
  let selAssetId = 'ALL';
  let sortKey = 'saldoBRL';
  let sortDir = -1;
  let divMode = 'BRL'; // 'BRL' | 'USD' | 'BOTH' | 'ASSET'
  let histMode = 'acum'; // 'acum' | 'mensal'
  let hlIds = new Set();
  let aiCarregando = false;
  let aiErro = '';
  let aiResp = null;
  try { aiResp = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { aiResp = null; }

  const getConf = () => {
    const p = dash.params();
    return {
      moeda: ['TODOS', 'BRL', 'USD'].includes(p.atMoeda) ? p.atMoeda : 'TODOS',
      sec: ['tudo', 'regra', 'ativos', 'historico', 'ia'].includes(p.atSec) ? p.atSec : 'tudo',
      metaBR: Number.isFinite(Number(p.atMetaBR)) ? Number(p.atMetaBR) : 8.0,
      metaUS: Number.isFinite(Number(p.atMetaUS)) ? Number(p.atMetaUS) : 2.0,
      pctSacar: Number.isFinite(Number(p.atPctSacar)) ? Number(p.atPctSacar) : 70,
      regraTxt: typeof p.atRegra === 'string' && p.atRegra.trim() ? p.atRegra : REGRA_PADRAO
    };
  };

  // plugin de área sombreada verde/vermelha entre Rentabilidade e Meta
  const faixaPiso = {
    id: 'faixaPiso',
    beforeDatasetsDraw(chart) {
      const m0 = chart.getDatasetMeta(0), m1 = chart.getDatasetMeta(1);
      if (!m0 || !m1 || !m0.data.length || !m1.data.length) return;
      const ctx = chart.ctx, d0 = chart.data.datasets[0].data, d1 = chart.data.datasets[1].data;
      ctx.save();
      for (let i = 0; i < d0.length - 1; i++) {
        const a0 = d0[i], a1 = d0[i + 1], b0 = d1[i], b1 = d1[i + 1];
        if (a0 === null || a1 === null || b0 === null || b1 === null) continue;
        const p0 = m0.data[i], p1 = m0.data[i + 1], q0 = m1.data[i], q1 = m1.data[i + 1];
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(q1.x, q1.y); ctx.lineTo(q0.x, q0.y); ctx.closePath();
        ctx.fillStyle = ((a0 - b0) + (a1 - b1)) >= 0 ? 'rgba(0, 138, 23, 0.14)' : 'rgba(236, 70, 71, 0.14)';
        ctx.fill();
      }
      ctx.restore();
    }
  };

  const renderRegra = (r, cfg, ativosFilt) => {
    const tot = soma(ativosFilt.map((a) => a.saldoBRL)) || 1;
    const totBR = soma(ativosFilt.filter((a) => a.moeda === 'BRL').map((a) => a.saldoBRL));
    const totUS = soma(ativosFilt.filter((a) => a.moeda === 'USD').map((a) => a.saldoBRL));
    const pBR = totBR / tot, pUS = totUS / tot;

    const metaRealBR = cfg.metaBR / 100;
    const metaRealUS = cfg.metaUS / 100;
    const pisoNomBR = (1 + r.ipca12) * (1 + metaRealBR) - 1;
    const pisoNomUS = (1 + r.cpi12) * (1 + metaRealUS) - 1;
    const metaRealPond = pBR * metaRealBR + pUS * metaRealUS;
    const pisoNomPond = pBR * pisoNomBR + pUS * pisoNomUS;

    const cs = r.cons[cfg.moeda];
    const infAA = cs.infAA || 0;
    const rentAA = cs.rentAA;
    const realAA = rentAA !== null ? (1 + rentAA) / (1 + infAA) - 1 : null;
    const distMeta = realAA !== null ? realAA - metaRealPond : null;
    const rendaMetaMes = (tot * metaRealPond) * (cfg.pctSacar / 100) / 12;
    const rendaRealMes = realAA !== null ? Math.max(0, tot * realAA) * (cfg.pctSacar / 100) / 12 : null;
    const despMes = r.despCompMes || r.despCaixaMes || 0;

    $('at-lbl-br').textContent = 'IPCA + ' + f(cfg.metaBR, 1) + '% a.a.';
    $('at-lbl-br-nom').textContent = '≈ ' + f(pisoNomBR * 100, 1) + '% nominal (IPCA ' + f(r.ipca12 * 100, 1) + '%)';
    $('at-lbl-us').textContent = 'CPI + ' + f(cfg.metaUS, 2) + '% a.a.';
    $('at-lbl-us-nom').textContent = '≈ ' + f(pisoNomUS * 100, 1) + '% nominal (CPI ' + f(r.cpi12 * 100, 1) + '%)';
    $('at-lbl-pct').textContent = cfg.pctSacar + '% (reinveste ' + (100 - cfg.pctSacar) + '%)';
    $('at-in-br').value = cfg.metaBR;
    $('at-in-us').value = cfg.metaUS;
    $('at-in-pct').value = cfg.pctSacar;
    if (document.activeElement !== $('at-ai-meta-br')) $('at-ai-meta-br').value = cfg.metaBR;
    if (document.activeElement !== $('at-ai-meta-us')) $('at-ai-meta-us').value = cfg.metaUS;

    const bdg = $('at-rule-badge');
    if (realAA === null) { bdg.className = 'gr-badge'; bdg.textContent = 'Sem histórico suficiente'; }
    else if (realAA >= metaRealPond) { bdg.className = 'gr-badge ok'; bdg.textContent = 'Carteira bateu a meta real (12m)'; }
    else if (realAA >= 0) { bdg.className = 'gr-badge warn'; bdg.textContent = 'Acima da inflação, abaixo da meta real'; }
    else { bdg.className = 'gr-badge bad'; bdg.textContent = 'Ganho real 12m negativo (abaixo inflação)'; }

    const kpis = $('at-rule-kpis');
    const mk = (lbl, val, sub, cls, tipT, tipD, tipF, dest) => {
      const c = E('div', 'mk-card' + (dest ? ' at-kpi-hi' : ''));
      const h = E('div', 'mk-lbl at-lbl-row'); h.append(E('span', '', lbl), E('span', 'at-dot', 'i'));
      c.append(h, E('div', 'mk-big' + (cls ? ' ' + cls : ''), val), E('div', 'mk-note mk-mute', sub));
      setTip(c, tipT, tipD, tipF);
      return c;
    };

    kpis.replaceChildren(
      mk('Meta real ponderada', '+' + f(metaRealPond * 100, 2) + '% real a.a.', '≈ ' + f(pisoNomPond * 100, 1) + '% nominal (' + Math.round(pBR * 100) + '% BR · ' + Math.round(pUS * 100) + '% EUA)', '',
        'Meta real ponderada acima da inflação', 'Combina sua meta real em R$ (IPCA + ' + f(cfg.metaBR, 1) + '%) e em US$ (CPI + ' + f(cfg.metaUS, 2) + '%) pelo peso real de cada moeda na carteira.',
        Math.round(pBR * 100) + '% × ' + f(cfg.metaBR, 1) + '% + ' + Math.round(pUS * 100) + '% × ' + f(cfg.metaUS, 2) + '% = +' + f(metaRealPond * 100, 2) + '% real a.a.'),
      mk('Ganho real obtido (12m)', fmtPct(realAA), 'Nominal ' + fmtPct(rentAA) + ' · Inflação pond. ' + fmtPct(infAA, false), realAA === null ? '' : realAA >= metaRealPond ? 'mk-ok' : realAA >= 0 ? 'mk-warn' : 'mk-bad',
        'Ganho real ponderado 12m (sem câmbio)', 'Ganho de todos os ativos ÷ saldo investido, mês a mês e composto (mesma conta do quadro 7), descontando IPCA/CPI.',
        'Nominal ' + fmtPct(rentAA) + ' vs. Inflação pond. ' + fmtPct(infAA, false) + ' => Real ' + fmtPct(realAA)),
      mk('Distância da sua meta real', fmtPP(distMeta, 2), distMeta === null ? '—' : distMeta >= 0 ? 'Superou a meta em ' + fmtBRL(tot * distMeta, true) + '/ano' : 'Faltam ' + fmtBRL(Math.abs(tot * distMeta)) + '/ano p/ meta', distMeta === null ? '' : distMeta >= 0 ? 'mk-ok' : 'mk-bad',
        'Distância entre realizado e meta real', 'Mostra em pontos percentuais quanto sua carteira ficou acima ou abaixo da meta real configurada (IPCA+' + f(cfg.metaBR, 1) + '% / CPI+' + f(cfg.metaUS, 2) + '%).',
        fmtPct(realAA) + ' − ' + f(metaRealPond * 100, 2) + '% = ' + fmtPP(distMeta, 2)),
      mk('Renda mensal se bater a meta', fmtBRL(rendaMetaMes) + '/mês',
        'Realizado 12m: ' + (rendaRealMes !== null ? fmtBRL(rendaRealMes) + '/mês' : '—') + (despMes > 0 ? ' · Gasto: ' + fmtBRL(despMes) + '/mês' : ''),
        despMes > 0 && rendaMetaMes >= despMes ? 'mk-ok' : 'mk-warn',
        'Potencial de renda mensal na sua meta real', 'Quanto a carteira gera por mês de saque seguro (usando ' + cfg.pctSacar + '% do ganho real) SE você atingir IPCA+' + f(cfg.metaBR, 1) + '% no BR e CPI+' + f(cfg.metaUS, 2) + '% nos EUA — comparado ao realizado nos últimos 12m.',
        fmtBRL(tot) + ' × ' + f(metaRealPond * 100, 2) + '% × ' + cfg.pctSacar + '% ÷ 12 = ' + fmtBRL(rendaMetaMes) + '/mês', true)
    );

    return { tot, totBR, totUS, pBR, pUS, metaRealPond, infAA, rentAA, realAA, distMeta, rendaMetaMes, rendaRealMes, despMes };
  };

  const renderTabela = (r, cfg, ativosFilt) => {
    const tbody = $('at-tbody');
    if (!ativosFilt.length) {
      tbody.replaceChildren();
      const tr = E('tr'); const td = E('td', 'mk-sub', 'Nenhum ativo encontrado para os filtros escolhidos.'); td.colSpan = 7; tr.append(td); tbody.append(tr);
      return;
    }

    const use12 = r.per === '12m';
    const rows = ativosFilt.map((a) => {
      const metaRealAA = (a.moeda === 'USD' ? cfg.metaUS : cfg.metaBR) / 100;
      const nom = use12 ? a.nom12 : a.nomPer;
      const real = use12 ? a.real12 : a.realPer;
      const inf = use12 ? a.inf12 : a.infPer;
      // meta real proporcional aos meses em que o ativo tem extrato
      const nMes = use12 ? a.nRets12 : a.nRetsPer;
      const metaUsada = Math.pow(1 + metaRealAA, nMes / 12) - 1;
      const spread = real !== null ? real - metaUsada : null;
      return Object.assign({}, a, { nomShow: nom, realShow: real, infShow: inf, nMes, metaRealAA, metaUsada, spread });
    });

    rows.sort((a, b) => {
      const va = a[sortKey], vb = b[sortKey];
      if (typeof va === 'string') return va.localeCompare(vb, 'pt-BR') * sortDir;
      const na = va === null || va === undefined ? -9999 : va;
      const nb = vb === null || vb === undefined ? -9999 : vb;
      return (na - nb) * sortDir;
    });

    $('at-th-nom').textContent = use12 ? 'Nominal 12m' : 'Nominal (' + (r.per === 'mes' ? (r.janRet.length ? mesTxt(r.janRet[0]) : 'mês') : r.per === 'ano' ? 'YTD' : r.per) + ')';

    tbody.replaceChildren(...rows.map((a) => {
      const tr = E('tr', 'at-row' + (selAssetId === a.id ? ' on' : '') + (hlIds.has(a.id) ? ' hi' : ''));
      tr.addEventListener('click', () => {
        selAssetId = a.id;
        divMode = 'ASSET';
        dash.redesenhar();
      });

      const tdNome = E('td');
      tdNome.append(E('div', 'at-nm', a.nome), E('div', 'at-sm', a.classe + ' · ' + (a.moeda === 'USD' ? 'US$' : 'R$') + ' · ' + a.tipoDiv));
      setTip(tdNome, a.nome, 'Clique para carregar o histórico mensal de rentabilidade e dividendos exclusivo deste ativo.', 'Moeda: ' + a.moeda + ' · Proventos: ' + a.tipoDiv);

      const tdSaldo = E('td', 'at-r');
      tdSaldo.append(E('div', 'at-nm', fmtOrig(a.saldoOrig, a.moeda)), E('div', 'at-sm', f(a.peso * 100, 1) + '%'));
      setTip(tdSaldo, 'Saldo de ' + a.nome, 'Saldo atual na moeda original e peso sobre o patrimônio consolidado.', fmtOrig(a.saldoOrig, a.moeda) + ' ≈ ' + fmtBRL(a.saldoBRL) + ' (' + f(a.peso * 100, 1) + '%)');

      const tdNom = E('td', 'at-r ' + (a.nomShow === null ? 'mk-mute' : a.nomShow >= 0 ? '' : 'mk-bad'));
      tdNom.append(E('div', '', fmtPct(a.nomShow)));
      const nEsp = use12 ? 12 : r.nRetPer;
      if (a.nomShow !== null && a.nMes < nEsp) tdNom.append(E('div', 'at-sm', 'em ' + a.nMes + (a.nMes === 1 ? ' mês' : ' meses')));
      setTip(tdNom, 'Rentabilidade nominal (' + a.moeda + ')', 'Retorno composto na moeda original do ativo (Modified Dietz, igual à Seção 7), sem efeito câmbio.', a.nomShow !== null ? 'No período: ' + fmtPct(a.nomShow, true, 2) + (a.nom12 !== null && !use12 ? ' · Em 12m: ' + fmtPct(a.nom12, true, 2) : '') : 'Sem extratos fechados no período.');

      const tdReal = E('td', 'at-r ' + (a.realShow === null ? 'mk-mute' : a.realShow >= 0 ? 'mk-ok' : 'mk-bad'), fmtPct(a.realShow));
      setTip(tdReal, 'Ganho real acima da inflação (' + (a.moeda === 'USD' ? 'CPI' : 'IPCA') + ')', 'Desconta a inflação apenas dos meses em que o ativo teve extrato.', a.realShow !== null ? '(1 + ' + fmtPct(a.nomShow, false, 2) + ') ÷ (1 + ' + fmtPct(a.infShow, false, 2) + ') − 1 = ' + fmtPct(a.realShow, true, 2) : 'Sem extratos fechados no período.');

      const mLbl = (a.moeda === 'USD' ? 'CPI+' : 'IPCA+') + f(a.metaUsada * 100, 1) + '%';
      const tdSp = E('td', 'at-r ' + (a.spread === null ? 'mk-mute' : a.spread >= 0 ? 'mk-ok' : 'mk-bad'));
      tdSp.append(E('div', '', fmtPP(a.spread)), E('div', 'at-sm', a.spread === null ? '' : 'vs ' + mLbl));
      setTip(tdSp, 'Ganho real vs. sua meta em ' + a.moeda, 'Compara o ganho real do ativo contra a sua meta real configurada para ' + a.moeda + ' (proporcional aos meses com extrato).', a.spread !== null ? fmtPct(a.realShow, true, 2) + ' − ' + f(a.metaUsada * 100, 2) + '% = ' + fmtPP(a.spread, 2) : 'Sem extratos fechados no período.');

      const tdDiv = E('td', 'at-r');
      tdDiv.append(
        E('div', 'at-nm', a.div12Orig > 0 ? f(a.dy12 * 100, 2) + '%' + (a.nMesDiv < 12 ? ' em ' + a.nMesDiv + (a.nMesDiv === 1 ? ' mês' : ' meses') : ' a.a.') : '—'),
        E('div', 'at-sm', a.div12Orig > 0 ? fmtOrig(a.div12Orig, a.moeda) : 'acumula na cota')
      );
      setTip(tdDiv, 'Dividendos 12m e DY exclusivo do ativo', 'DY calculado EXCLUSIVAMENTE sobre o saldo deste ativo — nunca sobre o patrimônio total geral.', a.div12Orig > 0 ? fmtOrig(a.div12Orig, a.moeda) + ' ÷ ' + fmtOrig(a.saldoOrig, a.moeda) + ' = ' + f(a.dy12 * 100, 2) + '%' + (a.nMesDiv < 12 ? ' em ' + a.nMesDiv + (a.nMesDiv === 1 ? ' mês' : ' meses') + ' na carteira' : ' a.a.') : 'Sem cupons nos últimos 12m (retorno via cota).');

      let st = 'Sem extrato', stCls = '', stTip = 'Ativo novo ou sem extrato fechado suficiente no período.';
      if (a.spread !== null) {
        if (a.spread >= 0.0005) { st = 'Bate a meta'; stCls = 'ok'; stTip = 'Superou sua meta real (' + mLbl + ') neste período.'; }
        else if (a.realShow >= 0) { st = 'Acima inflação'; stCls = 'warn'; stTip = 'Preservou poder de compra acima da inflação, mas ficou abaixo da meta ' + mLbl + '.'; }
        else { st = 'Abaixo inflação'; stCls = 'bad'; stTip = 'Rendeu menos que a inflação da moeda neste período (erosão real).'; }
      }
      const tdSt = E('td', 'at-r');
      const pill = E('span', 'gr-badge' + (stCls ? ' ' + stCls : ''), st);
      tdSt.append(pill);
      setTip(tdSt, 'Status: ' + st, stTip);

      tr.append(tdNome, tdSaldo, tdNom, tdReal, tdSp, tdDiv, tdSt);
      return tr;
    }));
  };

  const renderGraficos = (r, cfg, ativosFilt) => {
    const asset = selAssetId !== 'ALL' ? r.ativos.find((a) => a.id === selAssetId) : null;
    if (selAssetId !== 'ALL' && !asset) selAssetId = 'ALL';

    // ----- 1. GRÁFICO DE RENTABILIDADE HISTÓRICA -----
    let titulo, sub, retsM, infM, metaRealAA, infNome, metaLbl;
    if (asset) {
      titulo = asset.nome;
      metaRealAA = (asset.moeda === 'USD' ? cfg.metaUS : cfg.metaBR) / 100;
      infM = asset.moeda === 'USD' ? r.cpiM : r.ipcaM;
      infNome = asset.moeda === 'USD' ? 'CPI EUA' : 'IPCA BR';
      metaLbl = (asset.moeda === 'USD' ? 'CPI + ' : 'IPCA + ') + f(metaRealAA * 100, 1) + '%';
      retsM = asset.rets12;
      sub = asset.classe + ' · Saldo ' + fmtOrig(asset.saldoOrig, asset.moeda) + ' (' + f(asset.peso * 100, 1) + '% da carteira) · Meta: ' + metaLbl + ' a.a.';
    } else {
      titulo = cfg.moeda === 'BRL' ? 'Carteira Brasil (R$)' : cfg.moeda === 'USD' ? 'Carteira EUA (US$)' : 'Carteira Consolidada (R$ + US$)';
      const tot = soma(ativosFilt.map((a) => a.saldoBRL)) || 1;
      const pBR = soma(ativosFilt.filter((a) => a.moeda === 'BRL').map((a) => a.saldoBRL)) / tot;
      const pUS = 1 - pBR;
      metaRealAA = (pBR * cfg.metaBR + pUS * cfg.metaUS) / 100;
      infM = r.cons[cfg.moeda].inf;
      infNome = 'IPCA/CPI pond.';
      metaLbl = 'Inflação + ' + f(metaRealAA * 100, 1) + '%';
      retsM = r.cons[cfg.moeda].ret;
      sub = ativosFilt.length + ' ativos · Meta ponderada: ' + metaLbl + ' a.a. (' + Math.round(pBR * 100) + '% BR · ' + Math.round(pUS * 100) + '% EUA)';
    }

    $('at-hist-title').textContent = titulo;
    $('at-hist-sub').textContent = sub;
    raiz.querySelectorAll('[data-hmode]').forEach((b) => b.classList.toggle('on', b.dataset.hmode === histMode));

    const metaRealM = Math.pow(1 + metaRealAA, 1 / 12) - 1;
    const labR = r.mes12.map(mesTxt);
    const sAt = [], sPi = [], sIn = [];
    if (histMode === 'acum') {
      let a = 1, j = 1, inf = 1;
      for (let i = 0; i < r.mes12.length; i++) {
        if (retsM[i] !== null) {
          a *= (1 + retsM[i]);
          j *= (1 + (1 + infM[i]) * (1 + metaRealM) - 1);
          inf *= (1 + infM[i]);
        }
        sAt.push(retsM.slice(0, i + 1).some((v) => v !== null) ? Math.round((a - 1) * 10000) / 100 : null);
        const tem = sAt[sAt.length - 1] !== null;
        sPi.push(tem ? Math.round((j - 1) * 10000) / 100 : null);
        sIn.push(tem ? Math.round((inf - 1) * 10000) / 100 : null);
      }
    } else {
      for (let i = 0; i < r.mes12.length; i++) {
        sAt.push(retsM[i] === null ? null : Math.round(retsM[i] * 10000) / 100);
        sPi.push(Math.round(((1 + infM[i]) * (1 + metaRealM) - 1) * 10000) / 100);
        sIn.push(Math.round(infM[i] * 10000) / 100);
      }
    }

    if (charts.rent) { charts.rent.destroy(); delete charts.rent; }
    const cvR = $('at-c-rent');
    if (window.Chart && sAt.some((v) => v !== null)) {
      cvR.hidden = false; $('at-c-rent-vazio').hidden = true;
      charts.rent = new window.Chart(cvR, {
        type: 'line',
        data: {
          labels: labR,
          datasets: [
            { label: 'Ativo / Carteira', data: sAt, borderColor: C.az, backgroundColor: C.az, borderWidth: 2.5, pointRadius: 3, tension: 0.2, spanGaps: true },
            { label: 'Meta (' + metaLbl + ')', data: sPi, borderColor: TX, backgroundColor: TX, borderWidth: 1.8, pointRadius: 0, tension: 0.1 },
            { label: infNome, data: sIn, borderColor: C.am, borderWidth: 1.6, borderDash: [4, 3], pointRadius: 0, tension: 0.1 }
          ]
        },
        plugins: [faixaPiso],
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
                label: (c) => c.dataset.label + ': ' + (c.raw === null ? '—' : (c.raw > 0 ? '+' : '') + f(c.raw, 2) + '%'),
                footer: (xs) => {
                  const i = xs[0].dataIndex;
                  if (sAt[i] === null) return 'Sem extrato fechado neste mês';
                  const sp = sAt[i] - sPi[i];
                  const rl = ((1 + sAt[i] / 100) / (1 + sIn[i] / 100) - 1) * 100;
                  return 'Ganho real: ' + (rl >= 0 ? '+' : '−') + f(Math.abs(rl), 2) + '%\nVs. meta: ' + (sp >= 0 ? '+' : '−') + f(Math.abs(sp), 2) + ' p.p.';
                }
              }
            }
          }
        }
      });
    } else {
      cvR.hidden = true; $('at-c-rent-vazio').hidden = false;
    }

    // ----- 2. GRÁFICO DE HISTÓRICO DE DIVIDENDOS (COM SELETOR R$ / US$ / SOMADOS / ATIVO + DY CORRIGIDO) -----
    const btnAsset = $('at-div-asset-btn');
    if (asset) {
      btnAsset.hidden = false;
      btnAsset.textContent = asset.nome.split(' · ')[0].slice(0, 18);
    } else {
      btnAsset.hidden = true;
      if (divMode === 'ASSET') divMode = cfg.moeda === 'USD' ? 'USD' : cfg.moeda === 'BRL' ? 'BRL' : 'BOTH';
    }
    raiz.querySelectorAll('[data-divmode]').forEach((b) => b.classList.toggle('on', b.dataset.divmode === divMode));

    let divMoeda = 'BRL', divSeries = [], basePag = 0, baseBloco = 0, divDesc = '';
    if (divMode === 'ASSET' && asset) {
      divMoeda = asset.moeda;
      divSeries = asset.divM.slice();
      basePag = asset.saldoOrig;
      baseBloco = asset.saldoOrig;
      divDesc = asset.nome + ' (' + asset.tipoDiv + ')';
    } else if (divMode === 'BRL') {
      const pag = r.ativos.filter((a) => a.moeda === 'BRL' && a.div12Orig > 0);
      const tod = r.ativos.filter((a) => a.moeda === 'BRL');
      divMoeda = 'BRL';
      divSeries = r.cons.BRL.divOrig;
      basePag = soma(pag.map((a) => a.saldoOrig));
      baseBloco = soma(tod.map((a) => a.saldoOrig));
      divDesc = 'Só Real (R$) · ' + pag.length + ' ativo(s) pagadores';
    } else if (divMode === 'USD') {
      const pag = r.ativos.filter((a) => a.moeda === 'USD' && a.div12Orig > 0);
      const tod = r.ativos.filter((a) => a.moeda === 'USD');
      divMoeda = 'USD';
      divSeries = r.cons.USD.divOrig;
      basePag = soma(pag.map((a) => a.saldoOrig));
      baseBloco = soma(tod.map((a) => a.saldoOrig));
      divDesc = 'Só Dólar (US$) · rendimentos capitalizados';
    } else {
      const pag = r.ativos.filter((a) => a.div12Orig > 0);
      divMoeda = 'BRL';
      divSeries = r.cons.TODOS.divBRL;
      basePag = soma(pag.map((a) => a.saldoBRL));
      baseBloco = r.totalBRL;
      divDesc = 'R$ + US$ somados (em R$ pela PTAX)';
    }

    const totDiv12 = soma(divSeries);
    const dy12 = basePag > 0 ? totDiv12 / basePag : 0;
    const dyBloco = baseBloco > 0 ? totDiv12 / baseBloco : 0;

    $('at-div-sub').textContent = divDesc + ' · Total 12m: ' + fmtOrig(totDiv12, divMoeda) + ' (média ' + fmtOrig(totDiv12 / 12, divMoeda) + '/mês)';
    $('at-div-denom').textContent = basePag > 0 ? 'Base do DY: ' + fmtOrig(basePag, divMoeda) : '';
    const dBdg = $('at-div-badge');
    if (totDiv12 > 0) {
      dBdg.className = 'gr-badge ok';
      const curto = divMode === 'ASSET' && asset && asset.nMesDiv < 12;
      dBdg.textContent = 'DY ' + f(dy12 * 100, 2) + '%' + (curto ? ' em ' + asset.nMesDiv + (asset.nMesDiv === 1 ? ' mês' : ' meses') : ' a.a.');
      const extra = Math.abs(baseBloco - basePag) > 1000 ? ' Sobre todo o bloco (' + fmtOrig(baseBloco, divMoeda) + '): ' + f(dyBloco * 100, 2) + '% a.a.' : '';
      setTip(dBdg, 'Dividend Yield 12m (sobre a base pagadora)', 'Divide os proventos 12m exclusivamente pelo saldo dos ativos que geraram esses proventos.' + extra, fmtOrig(totDiv12, divMoeda) + ' ÷ ' + fmtOrig(basePag, divMoeda) + ' = ' + f(dy12 * 100, 2) + '% a.a.');
    } else {
      dBdg.className = 'gr-badge';
      dBdg.textContent = 'Sem cupons';
      setTip(dBdg, 'Sem pagamentos no período', 'Este ativo/seleção não distribuiu cupons nos últimos 12 meses (o retorno fica incorporado na cota).');
    }

    if (charts.div) { charts.div.destroy(); delete charts.div; }
    const cvD = $('at-c-div');
    if (window.Chart && totDiv12 > 0) {
      cvD.hidden = false; $('at-c-div-vazio').hidden = true;
      const labD = r.mesDiv12.map(mesTxt);
      charts.div = new window.Chart(cvD, {
        type: 'bar',
        data: {
          labels: labD,
          datasets: [{ label: 'Proventos (' + (divMoeda === 'USD' ? 'US$' : 'R$') + ')', data: divSeries.map((v) => v / 1e3), backgroundColor: C.ag, borderRadius: 4, maxBarThickness: 26 }]
        },
        options: {
          responsive: true, maintainAspectRatio: false, animation: false,
          interaction: { mode: 'index', intersect: false },
          scales: {
            x: { grid: { display: false }, border: { color: C.cz }, ticks: { color: MU, font: { size: 11 } } },
            y: { grid: { color: C.gr }, border: { display: false }, ticks: { color: MU, font: { size: 11 }, callback: (v) => f(v, 0) + 'k' } }
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (c) => fmtOrig(c.raw * 1e3, divMoeda),
                footer: (xs) => {
                  const v = divSeries[xs[0].dataIndex];
                  const dyM = basePag > 0 ? v / basePag * 100 : 0;
                  return 'DY do mês: ' + f(dyM, 2) + '% (' + f(dyM * 12, 1) + '% a.a.)\nBase: ' + fmtOrig(basePag, divMoeda);
                }
              }
            }
          }
        }
      });
    } else {
      cvD.hidden = true; $('at-c-div-vazio').hidden = false;
    }
  };

  // ---------- integração REAL com o Gemini via Edge Function inv-ia-recomendar ----------
  async function consultarGemini() {
    if (aiCarregando) return;
    const d = dash.data('ativos_ia');
    if (d.status !== 'ok' || !d.data || !d.data[0]) return;
    const r = d.data[0];
    const cfg = getConf();
    const txt = $('at-ai-regra').value.trim() || REGRA_PADRAO;
    dash.setParams({ atRegra: txt });

    aiCarregando = true;
    aiErro = '';
    dash.redesenhar();

    const ativosFilt = cfg.moeda === 'TODOS' ? r.ativos : r.ativos.filter((a) => a.moeda === cfg.moeda);
    const tot = soma(ativosFilt.map((a) => a.saldoBRL)) || 1;
    const pesoBR = soma(ativosFilt.filter((a) => a.moeda === 'BRL').map((a) => a.saldoBRL)) / tot;
    const pesoUS = 1 - pesoBR;
    const cs = r.cons[cfg.moeda];

    const payload = {
      meta_real_br: cfg.metaBR,
      meta_real_us: cfg.metaUS,
      pct_sacar: cfg.pctSacar,
      regra_texto: txt,
      carteira_resumo: {
        carteira_selecionada: window.vrCarts().join(', '),
        moeda_filtro: cfg.moeda,
        patrimonio_total_brl: Math.round(tot),
        peso_brasil_pct: Math.round(pesoBR * 1000) / 10,
        peso_eua_pct: Math.round(pesoUS * 1000) / 10,
        ptax: r.ptaxAtual,
        ipca_12m_pct: Math.round(r.ipca12 * 1000) / 10,
        cpi_12m_pct: Math.round(r.cpi12 * 1000) / 10,
        rentabilidade_nominal_12m_pct: cs.rentAA !== null ? Math.round(cs.rentAA * 1000) / 10 : null,
        despesa_mensal_competencia_brl: r.despCompMes ? Math.round(r.despCompMes) : null,
        despesa_mensal_caixa_brl: r.despCaixaMes ? Math.round(r.despCaixaMes) : null,
        ativos_atuais: ativosFilt.map((a) => ({
          id: a.id,
          nome: a.nome,
          classe: a.classe,
          moeda: a.moeda,
          tipo_provento: a.tipoDiv,
          saldo_moeda_orig: Math.round(a.saldoOrig),
          peso_pct: Math.round(a.peso * 1000) / 10,
          meses_extrato_12m: a.nRets12,
          nominal_12m_pct: a.nom12 !== null ? Math.round(a.nom12 * 1000) / 10 : null,
          ganho_real_12m_pct: a.real12 !== null ? Math.round(a.real12 * 1000) / 10 : null,
          dy_12m_pct: Math.round(a.dy12 * 10000) / 100,
          proventos_12m_orig: Math.round(a.div12Orig)
        }))
      }
    };

    try {
      const { data, error } = await window.VDR.sb.functions.invoke('inv-ia-recomendar', { body: payload });
      if (error) {
        let detalhe = error.message || String(error);
        try {
          if (error.context && typeof error.context.json === 'function') {
            const j = await error.context.json();
            if (j && j.erro) detalhe = j.erro;
          }
        } catch { /* fallback */ }
        throw new Error(detalhe);
      }
      if (!data || !data.ok || !data.resultado) {
        throw new Error((data && data.erro) || 'Resposta inesperada do Gemini.');
      }
      aiResp = data;
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(aiResp)); } catch { /* sem storage */ }
    } catch (e) {
      aiErro = (e && e.message) ? e.message : String(e);
    } finally {
      aiCarregando = false;
      dash.redesenhar();
    }
  }

  const renderIA = (r, cfg) => {
    const ta = $('at-ai-regra');
    if (ta.value !== cfg.regraTxt && document.activeElement !== ta) ta.value = cfg.regraTxt;

    const btn = $('at-btn-gemini');
    btn.disabled = aiCarregando;
    btn.textContent = aiCarregando ? 'Consultando Gemini…' : '✨ Consultar Gemini (carteira + novos ativos)';

    const status = $('at-ai-status');
    const out = $('at-ai-out');
    out.replaceChildren();

    if (aiCarregando) {
      status.className = 'gr-badge warn';
      status.textContent = 'Analisando sua carteira no Gemini…';
      out.append(E('div', 'at-ai-verdict', 'O Gemini está analisando seus ativos em R$ e US$ frente às metas IPCA + ' + f(cfg.metaBR, 1) + '% e CPI + ' + f(cfg.metaUS, 2) + '% e selecionando novos ativos que você ainda não tem…'));
      return;
    }

    if (aiErro) {
      status.className = 'gr-badge bad';
      status.textContent = 'Não foi possível consultar o Gemini';
      const box = E('div', 'at-ai-verdict');
      box.append(E('div', 'at-nm mk-bad', 'Aviso da integração Gemini'), E('p', 'at-ai-p', aiErro));
      out.append(box);
    }

    if (!aiResp || !aiResp.resultado) {
      if (!aiErro) {
        status.className = 'gr-badge';
        status.textContent = 'Pronto para consultar o Gemini';
      }
      const empty = E('div', 'at-ai-verdict');
      empty.append(
        E('div', 'at-nm', 'Clique em "✨ Consultar Gemini" para gerar recomendações personalizadas'),
        E('p', 'at-ai-p', 'O Gemini vai analisar sua carteira atual, avaliar a viabilidade de IPCA + ' + f(cfg.metaBR, 1) + '% (R$) e CPI + ' + f(cfg.metaUS, 2) + '% (US$), sugerir ajustes nos ativos atuais e propor 4 a 6 NOVOS ativos em dólar e reais que você ainda não investiu.')
      );
      out.append(empty);
      return;
    }

    const res = aiResp.resultado;
    const mu = aiResp.metas_usadas || {};
    const dt = aiResp.gerado_em ? new Date(aiResp.gerado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
    const mudouMeta = (mu.meta_real_br !== undefined && Math.abs(mu.meta_real_br - cfg.metaBR) > 0.05) || (mu.meta_real_us !== undefined && Math.abs(mu.meta_real_us - cfg.metaUS) > 0.05);
    if (!aiErro) {
      status.className = 'gr-badge ' + (mudouMeta ? 'warn' : 'ok');
      status.textContent = (mudouMeta ? 'Metas alteradas — reavalie · ' : '') + 'Gemini (' + (aiResp.modelo || 'gemini') + ')' + (dt ? ' · ' + dt : '');
    }

    const diag = E('div', 'at-ai-verdict');
    diag.append(
      E('div', 'at-nm', 'Diagnóstico do Gemini (Meta: IPCA + ' + f(mu.meta_real_br ?? cfg.metaBR, 1) + '% em R$ · CPI + ' + f(mu.meta_real_us ?? cfg.metaUS, 2) + '% em US$)'),
      E('p', 'at-ai-p', res.diagnostico || '')
    );
    if (res.viabilidade_metas) {
      const vg = E('div', 'at-ai-grid'); vg.style.marginTop = '10px';
      const vb = E('div', 'mk-box'); vb.append(E('div', 'at-nm', 'Brasil · Meta IPCA + ' + f(mu.meta_real_br ?? cfg.metaBR, 1) + '%'), E('p', 'at-ai-p', res.viabilidade_metas.brasil || ''));
      const vu = E('div', 'mk-box'); vu.append(E('div', 'at-nm', 'EUA · Meta CPI + ' + f(mu.meta_real_us ?? cfg.metaUS, 2) + '%'), E('p', 'at-ai-p', res.viabilidade_metas.eua || ''));
      vg.append(vb, vu);
      diag.append(vg);
    }
    out.append(diag);

    if (Array.isArray(res.novos_ativos) && res.novos_ativos.length) {
      const hNew = E('div', 'mk-h', 'Novos ativos sugeridos pelo Gemini (que você ainda não tem na carteira)');
      hNew.style.marginTop = '14px';
      setTip(hNew, 'Sugestões de novos ativos pelo Gemini', 'Ativos/ETFs/títulos sugeridos pelo Gemini para aproximar sua carteira das metas reais em US$ e R$.');
      out.append(hNew);
      const gNew = E('div', 'at-ai-grid');
      res.novos_ativos.forEach((nv) => {
        const card = E('div', 'mk-box at-ai-card');
        const topo = E('div', 'gr-head');
        topo.append(
          E('span', 'gr-badge ' + (nv.moeda === 'USD' ? 'warn' : 'ok'), (nv.moeda === 'USD' ? 'US$' : 'R$') + ' · ' + (nv.classe || '')),
          E('span', 'gr-badge', nv.retorno_real_esperado || '')
        );
        card.append(
          topo,
          E('div', 'at-ai-t', (nv.nome || '') + (nv.ticker_exemplo ? ' (' + nv.ticker_exemplo + ')' : '')),
          E('p', 'at-ai-p', nv.porque_encaixa || ''),
          E('div', 'at-sm', 'Renda & IR: ' + (nv.como_gera_renda || '—')),
          E('div', 'at-sm', 'Risco principal: ' + (nv.risco_principal || '—'))
        );
        const ft = E('div', 'at-ai-ft');
        ft.append(E('span', 'at-nm', 'Alocação sugerida: ' + (nv.alocacao_sugerida || '—')));
        card.append(ft);
        setTip(card, (nv.nome || 'Novo ativo') + ' · ' + (nv.moeda || ''), 'Retorno real estimado: ' + (nv.retorno_real_esperado || '—') + '. ' + (nv.como_gera_renda || ''), 'Risco: ' + (nv.risco_principal || '—'));
        gNew.append(card);
      });
      out.append(gNew);
    }

    if (Array.isArray(res.ajustes_carteira) && res.ajustes_carteira.length) {
      const hAj = E('div', 'mk-h', 'Ajustes sugeridos na carteira atual');
      hAj.style.marginTop = '14px';
      out.append(hAj);
      const gAj = E('div', 'at-ai-grid');
      res.ajustes_carteira.forEach((aj) => {
        const cls = aj.prioridade === 'alta' ? 'bad' : aj.prioridade === 'media' ? 'warn' : 'ok';
        const card = E('div', 'mk-box at-ai-card');
        card.append(E('span', 'gr-badge ' + cls, aj.tag || 'Ajuste'), E('div', 'at-ai-t', aj.titulo || ''), E('p', 'at-ai-p', aj.explicacao || ''));
        const ft = E('div', 'at-ai-ft');
        ft.append(E('span', 'at-nm', aj.impacto || ''));
        const idsValidos = (aj.ativo_ids || []).filter((id) => r.ativos.some((a) => a.id === id));
        if (idsValidos.length) {
          const b = E('button', 'mk-pill', 'Destacar ativos ↑'); b.type = 'button';
          b.addEventListener('click', () => {
            hlIds = new Set(idsValidos); selAssetId = idsValidos[0]; divMode = 'ASSET';
            dash.setParams({ atMoeda: 'TODOS', atSec: 'tudo' });
            $('at-tabela-sec').scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
          ft.append(b);
        }
        card.append(ft);
        gAj.append(card);
      });
      out.append(gAj);
    }

    if (res.plano_retirada) {
      const pl = E('div', 'at-ai-verdict'); pl.style.marginTop = '12px';
      pl.append(E('div', 'at-nm', 'Plano prático de retirada (preservando R$ e US$)'), E('p', 'at-ai-p', res.plano_retirada));
      out.append(pl);
    }
    out.append(E('div', 'mk-foot', 'Análise gerada por IA (Gemini) para apoio à decisão — não constitui recomendação regulada de valores mobiliários.'));
  };

  dash.draw('atTela', () => {
    if (raiz.hidden) return;
    const cfg = getConf();
    const carts = window.vrCarts();

    raiz.querySelectorAll('[data-quem]').forEach((b) => { const on = carts.length === 1 && carts[0] === b.dataset.quem; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    raiz.querySelectorAll('[data-asec]').forEach((b) => { const on = b.dataset.asec === cfg.sec; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    raiz.querySelectorAll('[data-amoeda]').forEach((b) => { const on = b.dataset.amoeda === cfg.moeda; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    raiz.querySelectorAll('[data-atsec]').forEach((s) => { s.hidden = cfg.sec !== 'tudo' && s.dataset.atsec !== cfg.sec; });

    const d = dash.data('ativos_ia');
    const av = $('at-aviso');
    const erro = d.status === 'loading' ? 'Carregando…' : d.status === 'error' ? 'Erro: ' + d.error : '';
    av.textContent = erro; av.hidden = !erro; $('at-corpo').hidden = !!erro;
    if (erro) return;

    const css = getComputedStyle(document.documentElement);
    const v = (n) => css.getPropertyValue(n).trim();
    C = cores(); TX = v('--color-fg'); MU = v('--color-fg-muted'); FT = v('--font-anthropic-sans') || 'sans-serif';
    if (window.Chart) window.Chart.defaults.font.family = FT;

    const r = d.data[0];
    const ativosFilt = cfg.moeda === 'TODOS' ? r.ativos : r.ativos.filter((a) => a.moeda === cfg.moeda);
    renderRegra(r, cfg, ativosFilt);
    renderTabela(r, cfg, ativosFilt);
    renderGraficos(r, cfg, ativosFilt);
    renderIA(r, cfg);
  });

  // eventos dos controles
  raiz.querySelectorAll('[data-quem]').forEach((b) => b.addEventListener('click', () => {
    selAssetId = 'ALL'; hlIds.clear();
    dash.setParams({ carteira: b.dataset.quem });
    const t = $('sel-carteira'); if (t) t.dispatchEvent(new Event('vr-pintar'));
  }));
  raiz.querySelectorAll('[data-asec]').forEach((b) => b.addEventListener('click', () => dash.setParams({ atSec: b.dataset.asec })));
  raiz.querySelectorAll('[data-amoeda]').forEach((b) => b.addEventListener('click', () => {
    selAssetId = 'ALL'; hlIds.clear();
    divMode = b.dataset.amoeda === 'USD' ? 'USD' : b.dataset.amoeda === 'BRL' ? 'BRL' : 'BOTH';
    dash.setParams({ atMoeda: b.dataset.amoeda });
  }));
  raiz.querySelectorAll('[data-hmode]').forEach((b) => b.addEventListener('click', () => { histMode = b.dataset.hmode; dash.redesenhar(); }));
  raiz.querySelectorAll('[data-divmode]').forEach((b) => b.addEventListener('click', () => { divMode = b.dataset.divmode; dash.redesenhar(); }));
  raiz.querySelectorAll('[data-sort]').forEach((th) => th.addEventListener('click', () => {
    const k = th.dataset.sort;
    if (sortKey === k) sortDir *= -1; else { sortKey = k; sortDir = k === 'nome' ? 1 : -1; }
    dash.redesenhar();
  }));
  $('at-btn-all').addEventListener('click', () => {
    selAssetId = 'ALL'; hlIds.clear();
    if (divMode === 'ASSET') divMode = getConf().moeda === 'USD' ? 'USD' : getConf().moeda === 'BRL' ? 'BRL' : 'BOTH';
    dash.redesenhar();
  });
  $('at-in-br').addEventListener('input', (e) => dash.setParams({ atMetaBR: parseFloat(e.target.value) }));
  $('at-in-us').addEventListener('input', (e) => dash.setParams({ atMetaUS: parseFloat(e.target.value) }));
  $('at-in-pct').addEventListener('input', (e) => dash.setParams({ atPctSacar: parseInt(e.target.value, 10) }));
  $('at-ai-meta-br').addEventListener('change', (e) => { const v = parseFloat(e.target.value); if (isFinite(v) && v >= 0 && v <= 20) dash.setParams({ atMetaBR: v }); });
  $('at-ai-meta-us').addEventListener('change', (e) => { const v = parseFloat(e.target.value); if (isFinite(v) && v >= 0 && v <= 15) dash.setParams({ atMetaUS: v }); });
  $('at-preset-meta').addEventListener('click', () => dash.setParams({ atMetaBR: 8.0, atMetaUS: 2.0 }));
  $('at-preset-cons').addEventListener('click', () => dash.setParams({ atMetaBR: 6.0, atMetaUS: 1.5 }));
  $('at-preset-inf').addEventListener('click', () => dash.setParams({ atMetaBR: 0.0, atMetaUS: 0.0 }));

  raiz.querySelectorAll('[data-preset-regra]').forEach((b) => b.addEventListener('click', () => {
    const txt = b.dataset.presetRegra;
    $('at-ai-regra').value = txt;
    dash.setParams({ atRegra: txt, atMetaBR: parseFloat(b.dataset.mbr), atMetaUS: parseFloat(b.dataset.mus) });
  }));
  $('at-btn-gemini').addEventListener('click', consultarGemini);
  if (escuro.addEventListener) escuro.addEventListener('change', () => dash.redesenhar());
})();
