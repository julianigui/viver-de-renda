// ---------- ajudantes de período ----------
// dono de cada conta/cartão: pelo nome (Roberta / Beatriz-Mãe); sem nome = conta do Gui
window.vrDono = function (s) { s = String(s || ''); return /roberta/i.test(s) ? 'Roberta' : /beatriz|m[ãa]e/i.test(s) ? 'Beatriz' : 'Gui'; };
window.vrFx = function (rows, campo) { const c = String(dash.params().carteira || 'Casal').split(',').filter(Boolean); return rows.filter((r) => { const t = window.vrDono(r[campo]); return c.some((x) => (x === 'Casal' ? t !== 'Beatriz' : x === t)); }); };
window.vrMesAtual = function () { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
window.vrMeses = function (sel, periodo) {
  const [y, m] = sel.split('-').map(Number);
  const out = []; const n = periodo === 'ano' ? m : ({ mes: 1, '3m': 3, '6m': 6, '12m': 12 })[periodo] || 12;
  for (let i = n - 1; i >= 0; i--) { const d = new Date(Date.UTC(y, m - 1 - i, 1)); out.push(d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0')); }
  return out;
};
window.vrCarts = function () { return String(dash.params().carteira || 'Casal').split(',').filter(Boolean); };
window.VR_ORIGEM = { 'G-IMIA-LSJ|2026-09': 'venda de participação na empresa' };

// ---------- cálculos ----------
dash.calc('meses', { inputs: ['resumo', 'fluxo'], fn: (resumo, fluxo) => {
  const nomes = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const s = new Set(); resumo.forEach((r) => s.add(r.mes)); fluxo.forEach((r) => s.add(r.mes));
  return [...s].sort().reverse().map((mes) => ({ mes, rotulo: nomes[Number(mes.slice(5)) - 1] + ' de ' + mes.slice(0, 4) }));
}});

dash.calc('ponte', { inputs: ['resumo', 'inflacao', 'fluxo', 'orcamento', 'lancamentos'], fn: (resumo, inflacao, fluxo, orcamento, lancamentos) => { const p = dash.params(); return window.vrPonte(resumo, inflacao, fluxo, orcamento, lancamentos, p.mes || window.vrMesAtual(), p.periodo || 'mes', window.vrCarts()); }});

dash.calc('ponte_hist', { inputs: ['resumo', 'inflacao', 'fluxo', 'orcamento', 'lancamentos'], fn: (resumo, inflacao, fluxo, orcamento, lancamentos) => {
  const p = dash.params(); const sel = p.mes || window.vrMesAtual(); const carts = window.vrCarts();
  return [1, 2, 3, 4].map((k) => { const d = new Date(Date.UTC(Number(sel.slice(0, 4)), Number(sel.slice(5)) - 1 - k, 1)); const m = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); const r = window.vrPonte(resumo, inflacao, fluxo, orcamento, lancamentos, m, 'mes', carts)[0]; const o = Object.assign({ mes: m }, r || {}); if (r && r.sem_extrato) { ['inicio', 'ganhos', 'perda_inf', 'movim', 'fim_real'].forEach((f) => { o[f] = null; }); } return o; });
}});

window.vrPonte = function (resumo, inflacao, fluxo, orcamento, lancamentos, sel, per, carts) {
  fluxo = window.vrFx(fluxo, 'conta');
  const nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const txt = (m) => nomes[Number(m.slice(5)) - 1] + '/' + m.slice(0, 4);
  const fimMes = (m) => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm, 0)); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(mm).padStart(2, '0'); };
  const antes = (m) => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm - 2, 1)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
  const mine = resumo.filter((r) => carts.includes(r.carteira) || (carts.includes('Casal') && (r.carteira === 'Gui' || r.carteira === 'Roberta')));
  const lc = lancamentos.filter((r) => carts.some((c) => (c === 'Casal' ? r.casal === 'Sim' : r.titular === c)));
  const ptxA = (m) => { const xs = inflacao.filter((r) => r.ptax && r.mes <= m).sort((a, b) => (a.mes < b.mes ? -1 : 1)); return xs.length ? xs[xs.length - 1].ptax : null; };
  const ant3 = (m) => antes(antes(antes(m)));
  const saldos = (m) => { const u = {}; lc.forEach((r) => { if (r.mes <= m && r.mes >= ant3(m) && (!u[r.id] || r.mes > u[r.id].mes)) u[r.id] = r; }); return Object.values(u); };
  const estEm = (m) => saldos(m).some((r) => r.mes !== m && r.saldo_final > 0);
  if (!lc.some((r) => r.mes <= sel)) return [];
  const fimInv = sel;
  const janInv = window.vrMeses(sel, per);
  const iniInv = antes(janInv[0]);
  const soma = (f, moeda) => mine.filter((r) => janInv.includes(r.mes) && (!moeda || r.moeda === moeda)).reduce((s, r) => s + (r[f] || 0), 0);
  const pat = (mes, moeda) => saldos(mes).filter((r) => r.saldo_final && (!moeda || r.moeda === moeda)).reduce((s, r) => s + r.saldo_final * (r.moeda === 'USD' ? (ptxA(mes) || 0) : 1), 0);
  const inicio = pat(iniInv), patrimonio = pat(fimInv);
  const ganhos = soma('ganho'), renda_real = soma('renda_real');
  const perda_brl = soma('renda_real', 'BRL') - soma('ganho', 'BRL');
  const perda_usd = soma('renda_real', 'USD') - soma('ganho', 'USD');
  const perda_inf = renda_real - ganhos;
  const infl = inflacao.filter((r) => janInv.includes(r.mes));
  const acum = (f) => infl.reduce((s, r) => s * (1 + (r[f] || 0)), 1) - 1;
  const janCx = window.vrMeses(sel, per);
  const f = fluxo.filter((r) => janCx.includes(r.mes));
  const s = (cond) => f.filter(cond).reduce((a, r) => a + r.valor, 0);
  // sem extrato da conta no período: fica '—' (não 0)
  const temFx = f.length > 0;
  const entradas = temFx ? s((r) => r.tipo === 'Receita') : null;
  const saidas = temFx ? s((r) => r.tipo === 'Despesa' || r.tipo === 'Fatura cartão') : null;
  const aportes_fora = temFx ? s((r) => r.tipo === 'Aporte investimento') : null;
  // movimentações: aportes − resgates de cada aplicação (extratos). Transferência entre aplicações se anula na soma.
  let movim = 0; const mov_itens = [];
  lc.filter((r) => janInv.includes(r.mes) && (r.aportes || r.resgates)).forEach((r) => {
    const fx = r.moeda === 'USD' ? ptxA(r.mes) : 1; if (!fx) return;
    const liq = (r.aportes || 0) - (r.resgates || 0); const v = liq * fx; if (Math.abs(v) < 1) return;
    movim += v;
    const nome = String(r.nome || r.id).split(' (')[0].split(' – ')[0].split(':')[0];
    const usdTxt = r.moeda === 'USD' ? ' · US$ ' + new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(Math.abs(liq)) : '';
    const og = window.VR_ORIGEM[r.id + '|' + r.mes];
    mov_itens.push({ mes: r.mes, descricao: (v > 0 ? 'Entrou em ' : 'Saiu de ') + r.inst + ' · ' + nome + ' (' + r.titular + ')' + usdTxt + (og ? ' — ' + og : ''), valor: v, ext: !!og });
  });
  mov_itens.sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor));
  const fim_real = inicio + ganhos + perda_inf + movim;
  // taxa de retirada: gasto médio mensal (conta + cartões, só meses fechados) x 12 / patrimônio
  const atual = window.vrMesAtual();
  const porMes = {}; fluxo.filter((r) => r.mes <= sel && (r.tipo === 'Despesa' || r.tipo === 'Fatura cartão')).forEach((r) => { porMes[r.mes] = (porMes[r.mes] || 0) - r.valor; });
  const ref12 = sel === atual ? antes(sel) : sel;
  const ult12 = window.vrMeses(ref12, '12m');
  let vals = Object.entries(porMes).filter(([m, v]) => ult12.includes(m) && m < atual && v > 0).map(([, v]) => v);
  if (!vals.length) vals = Object.entries(porMes).filter(([m, v]) => window.vrMeses(sel, '12m').includes(m) && v > 0).map(([, v]) => v);
  const orc = orcamento[0] ? orcamento[0].orcamento_mensal : null;
  const gasto_medio = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : (fluxo.length ? orc : null);
  const gasto_meses = vals.length;
  // mês sem extrato de nenhuma conta (ex.: mês corrente): valorização, inflação e movimentações ficam '—' (não 0)
  const semExt = !lc.some((r) => r.mes === sel && !r.sint);
  if (semExt && per === 'mes') {
    return [{ mes_inv_txt: txt(fimInv), real_txt: 'real no mês', inicio_data: fimMes(iniInv), fim_data: fimMes(sel), inicio, inicio_brl: pat(iniInv, 'BRL'), inicio_usd: pat(iniInv, 'USD'),
      ganhos: null, ganhos_brl: null, ganhos_usd: null, rent: null, perda_inf: null, perda_brl: null, perda_usd: null, ipca: null, cpi: null,
      entradas, saidas, aportes_fora, movim: null, mov_itens: [], fim_real: patrimonio, jan_inv: janInv, ini_inv: iniInv, fim_inv: fimInv, fim_data_inv: fimMes(fimInv), fim_est: true, sem_extrato: true,
      patrimonio, fora_ponte: null, renda_real: null, real_pct: null, gasto_medio, gasto_meses, taxa: patrimonio && gasto_medio ? gasto_medio * 12 / patrimonio : null, cobertura: null }];
  }
  return [{
    mes_inv_txt: per === 'mes' ? txt(fimInv) : txt(janInv[0]) + ' a ' + txt(fimInv),
    real_txt: per === 'mes' ? 'real no mês' : per === 'ano' ? 'real no ano' : 'real em ' + (({ '3m': '3 meses', '6m': '6 meses' })[per] || '12 meses'),
    inicio_data: fimMes(iniInv), fim_data: fimMes(sel),
    inicio, inicio_brl: pat(iniInv, 'BRL'), inicio_usd: pat(iniInv, 'USD'),
    ganhos, ganhos_brl: soma('ganho', 'BRL'), ganhos_usd: soma('ganho', 'USD'), rent: inicio ? ganhos / inicio : null,
    perda_inf, perda_brl, perda_usd, ipca: acum('ipca'), cpi: acum('cpi'),
    entradas, saidas, aportes_fora, movim, mov_itens, fim_real, jan_inv: janInv, ini_inv: iniInv, fim_inv: fimInv, fim_data_inv: fimMes(fimInv), fim_est: estEm(sel), sem_extrato: semExt,
    patrimonio, fora_ponte: patrimonio - fim_real,
    renda_real, real_pct: inicio ? renda_real / inicio : null,
    gasto_medio, gasto_meses, taxa: patrimonio && gasto_medio ? gasto_medio * 12 / patrimonio : null,
    cobertura: gasto_medio ? renda_real / (gasto_medio * janInv.length) : null
  }];
};

dash.calc('caixa', { inputs: ['fluxo'], fn: (fluxo) => {
  fluxo = window.vrFx(fluxo, 'conta');
  const sel = dash.params().mes || window.vrMesAtual();
  return [0, 1, 2, 3, 4].map((k) => {
    const d0 = new Date(Date.UTC(Number(sel.slice(0, 4)), Number(sel.slice(5)) - 1 - k, 1)); const m = d0.getUTCFullYear() + '-' + String(d0.getUTCMonth() + 1).padStart(2, '0');
    const f = fluxo.filter((r) => r.mes === m);
    const s = (cond) => f.filter(cond).reduce((a, r) => a + r.valor, 0);
    const proventos = s((r) => r.categoria === 'Proventos FII');
    const receitas = s((r) => r.tipo === 'Receita' && r.categoria !== 'Proventos FII');
    const resgates = s((r) => r.tipo === 'Resgate investimento');
    const contas = -s((r) => r.tipo === 'Despesa');
    const faturas = -s((r) => r.tipo === 'Fatura cartão');
    const aportes = -s((r) => r.tipo === 'Aporte investimento');
    return { mes: m, proventos, receitas, resgates, entrou: proventos + receitas + resgates, contas, faturas, aportes, saiu: contas + faturas + aportes };
  });
}});

dash.calc('caixa_itens', { inputs: ['fluxo', 'cartao'], fn: (fluxo, cartao) => {
  fluxo = window.vrFx(fluxo, 'conta'); cartao = window.vrFx(cartao, 'cartao');
  const p = dash.params(); const meses = window.vrMeses(p.mes || window.vrMesAtual(), p.periodo || 'mes');
  const f = fluxo.filter((r) => meses.includes(r.mes));
  const out = [];
  const lista = (grupo, cond, sinal) => f.filter(cond).sort((a, b) => sinal * b.valor - sinal * a.valor).forEach((r, i) => out.push({ id: grupo + '-' + (i + 1), grupo, descricao: r.descricao + (r.data ? ' · ' + r.data.slice(0, 5) : ''), valor: sinal * r.valor }));
  const porCat = (grupo, rows, sinal) => {
    const m = {};
    rows.forEach((r) => { const k = r.categoria || 'Sem categoria'; if (!m[k]) m[k] = { total: 0, trans: [] }; m[k].total += sinal * r.valor; m[k].trans.push({ descricao: r.descricao + (r.data ? ' · ' + String(r.data).slice(0, 5) : ''), valor: sinal * r.valor }); });
    return Object.entries(m).sort((a, b) => b[1].total - a[1].total).map(([k, v], i) => {
      v.trans.sort((a, b) => b.valor - a.valor);
      out.push({ id: grupo + '-' + (i + 1), grupo, descricao: k, valor: v.total, trans: v.trans });
      return v.total;
    });
  };
  lista('proventos', (r) => r.categoria === 'Proventos FII', 1);
  lista('receitas', (r) => r.tipo === 'Receita' && r.categoria !== 'Proventos FII', 1);
  lista('resgates', (r) => r.tipo === 'Resgate investimento', 1);
  porCat('contas', f.filter((r) => r.tipo === 'Despesa'), -1);
  const pagas = -f.filter((r) => r.tipo === 'Fatura cartão').reduce((a, r) => a + r.valor, 0);
  const cv = porCat('cartao', cartao.filter((r) => meses.includes(r.fatura)), 1);
  const dif = pagas - cv.reduce((a, b) => a + b, 0);
  if (dif > 1) out.push({ id: 'cartao-dif', grupo: 'cartao', descricao: 'Parcelas de compras antigas e itens não detalhados', valor: dif });
  lista('aportes', (r) => r.tipo === 'Aporte investimento', -1);
  return out;
}});

// Detalhe do quadro 6 mês a mês: cada linha traz o valor de cada uma das 5 colunas (mês escolhido e os 4 anteriores).
dash.calc('caixa_itens5', { inputs: ['fluxo', 'cartao'], fn: (fluxo, cartao) => {
  fluxo = window.vrFx(fluxo, 'conta'); cartao = window.vrFx(cartao, 'cartao');
  const sel = dash.params().mes || window.vrMesAtual();
  const meses = [0, 1, 2, 3, 4].map((k) => { const d0 = new Date(Date.UTC(Number(sel.slice(0, 4)), Number(sel.slice(5)) - 1 - k, 1)); return d0.getUTCFullYear() + '-' + String(d0.getUTCMonth() + 1).padStart(2, '0'); });
  const col = (m) => meses.indexOf(m);
  const f = fluxo.filter((r) => col(r.mes) >= 0);
  const c5 = cartao.filter((r) => col(r.fatura) >= 0);
  const out = [];
  const limpa = (d) => String(d || '').replace(/\s+\d{2}\/\d{2}\s*$/, '').replace(/\s+/g, ' ').trim();
  const agrupa = (grupo, rows, chave, sinal, mesDe) => {
    const g = {};
    rows.forEach((r) => {
      const k = chave(r) || 'Sem categoria'; const c = col(mesDe(r));
      if (!g[k]) g[k] = { cols: [0, 0, 0, 0, 0], trans: [] };
      g[k].cols[c] += sinal * r.valor;
      g[k].trans.push({ descricao: r.descricao + (r.data ? ' · ' + String(r.data).slice(0, 5) : ''), col: c, valor: sinal * r.valor });
    });
    Object.entries(g).sort((a, b) => (b[1].cols[0] - a[1].cols[0]) || (b[1].cols.reduce((x, y) => x + y, 0) - a[1].cols.reduce((x, y) => x + y, 0))).forEach(([k, v], i) => {
      v.trans.sort((a, b) => (a.col - b.col) || (b.valor - a.valor));
      out.push({ id: grupo + '-' + (i + 1), grupo, descricao: k, cols: v.cols, trans: v.trans });
    });
    return g;
  };
  const porMes = (r) => r.mes;
  agrupa('proventos', f.filter((r) => r.categoria === 'Proventos FII'), (r) => limpa(r.descricao), 1, porMes);
  agrupa('receitas', f.filter((r) => r.tipo === 'Receita' && r.categoria !== 'Proventos FII'), (r) => limpa(r.descricao), 1, porMes);
  agrupa('resgates', f.filter((r) => r.tipo === 'Resgate investimento'), (r) => limpa(r.descricao), 1, porMes);
  agrupa('contas', f.filter((r) => r.tipo === 'Despesa'), (r) => r.categoria, -1, porMes);
  const cat = agrupa('cartao', c5, (r) => r.categoria, 1, (r) => r.fatura);
  const pagas = [0, 0, 0, 0, 0]; f.filter((r) => r.tipo === 'Fatura cartão').forEach((r) => { pagas[col(r.mes)] -= r.valor; });
  const detal = [0, 0, 0, 0, 0]; Object.values(cat).forEach((v) => v.cols.forEach((x, i) => { detal[i] += x; }));
  const dif = pagas.map((p, i) => (p - detal[i] > 1 ? p - detal[i] : 0));
  if (dif.some((x) => x > 0)) out.push({ id: 'cartao-dif', grupo: 'cartao', descricao: 'Parcelas antigas e itens sem detalhe', cols: dif, trans: [] });
  agrupa('aportes', f.filter((r) => r.tipo === 'Aporte investimento'), (r) => limpa(r.descricao), -1, porMes);
  return out;
}});

dash.calc('carteiras_mensal', { inputs: ['lancamentos', 'posicoes', 'inflacao'], fn: (lanc, posicoes, inflacao) => {
  const p = dash.params(); const sel = p.mes || window.vrMesAtual();
  const meses = window.vrMeses(sel, '12m');
  const ant = (m, k) => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm - 1 - k, 1)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
  const pref = { G: 'Gui', R: 'Roberta', B: 'Beatriz' };
  const contas = {};
  const conta = (id, b) => { if (!contas[id]) contas[id] = Object.assign({ id, of: {}, est: {}, lm: {} }, b); return contas[id]; };
  lanc.forEach((r) => { const c = conta(r.id, { titular: r.titular, inst: r.inst, nome: r.nome, moeda: r.moeda, finalidade: r.finalidade, casal: r.casal }); c.of[r.mes] = (c.of[r.mes] || 0) + r.saldo_final; if (!r.sint) { const x = c.lm[r.mes] || (c.lm[r.mes] = { g: 0, b: 0, mov: 0 }); x.g += r.saldo_final - r.si - r.aportes + r.resgates + (r.prov || 0); x.b += r.si + (r.aportes - r.resgates) / 2; x.mov += r.aportes - r.resgates; } if (r.estimativa) c.est[r.mes + '!'] = true; });
  posicoes.forEach((r) => {
    const id = r.id === 'G-IMIA-OUTRAS' ? 'G-IMIA-LSJ' : r.id;
    const tit = pref[id.split('-')[0]]; if (!tit) return;
    const c = conta(id, { titular: tit, inst: '', nome: r.ativo, moeda: r.moeda, finalidade: 'Renda', casal: tit === 'Beatriz' ? 'Não' : 'Sim' });
    c.est[r.mes] = (c.est[r.mes] || 0) + r.valor;
  });
  const lista = Object.values(contas);
  const semLanc = (m) => !lanc.some((r) => r.mes === m);
  const temPos = (tit, moeda, m) => lista.some((x) => x.titular === tit && x.moeda === moeda && x.est[m] !== undefined);
  const ultimo = (c, m) => { for (let k = 1; k <= 3; k++) { const mm = ant(m, k); if (c.of[mm] !== undefined) return c.of[mm]; if (c.est[mm] !== undefined) return c.est[mm]; } return undefined; };
  const temDado = (cs, m) => cs.some((c) => Object.keys(c.of).concat(Object.keys(c.est)).some((x) => x >= m && x <= sel));
  const valor = (c, m, cs) => {
    if (c.of[m] !== undefined) { const x = c.lm[m]; return { v: c.of[m], est: !!c.est[m + '!'], g: x ? x.g : undefined, b: x ? x.b : undefined, mov: x ? x.mov : undefined }; }
    if (c.est[m] !== undefined) return { v: c.est[m], est: true };
    // mês sem extrato mas já com posições diárias desse titular+moeda: conta ausente saiu/foi substituída (evita dupla contagem)
    if (semLanc(m) && temPos(c.titular, c.moeda, m)) return null;
    const u = ultimo(c, m);
    if (u && temDado(cs, m)) return { v: u, est: true };
    return null;
  };
  const rotulo = (c) => { const nm = c.nome || c.id; return (c.inst && nm.indexOf(c.inst) !== 0 ? c.inst + ' · ' : '') + nm; };
  const soma = (cels) => meses.map((m, i) => { const xs = cels.map((l) => l[i]).filter(Boolean); if (!xs.length) return null; const ys = xs.filter((x) => x.g !== undefined); return { v: xs.reduce((s, x) => s + x.v, 0), est: xs.some((x) => x.est), g: ys.length ? ys.reduce((s, x) => s + x.g, 0) : undefined, b: ys.length ? ys.reduce((s, x) => s + x.b, 0) : undefined, mov: ys.length ? ys.reduce((s, x) => s + x.mov, 0) : undefined }; });
  const out = [];
  const add = (carteira, moeda, filtro) => {
    const cs = lista.filter((c) => c.moeda === moeda && filtro(c));
    const linhas = cs.map((c) => ({ id: c.id, nome: rotulo(c), cel: meses.map((m) => valor(c, m, cs)) })).filter((l) => l.cel.some((x) => x && x.v));
    if (!linhas.length) return null;
    linhas.forEach((l) => {
      const ps = posicoes.filter((q) => (q.id === 'G-IMIA-OUTRAS' ? 'G-IMIA-LSJ' : q.id) === l.id);
      const nomes = [...new Set(ps.map((q) => q.ativo))];
      if (nomes.length > 1) {
        l.subs = nomes.map((nm) => ({ nome: nm, cel: meses.map((m) => { const x = ps.filter((q) => q.ativo === nm && q.mes === m); return x.length ? { v: x.reduce((s, q) => s + q.valor, 0), est: true } : null; }) }))
          .filter((s) => s.cel.some(Boolean)).sort((a, b) => (b.cel.filter(Boolean).pop() || { v: 0 }).v - (a.cel.filter(Boolean).pop() || { v: 0 }).v);
      }
    });
    linhas.sort((a, b) => { const va = (a.cel.filter(Boolean).pop() || { v: 0 }).v, vb = (b.cel.filter(Boolean).pop() || { v: 0 }).v; return vb - va; });
    const row = { carteira, moeda, meses, cel: soma(linhas.map((l) => l.cel)), contas: linhas };
    out.push(row); return row;
  };
  const brl = add('Casal', 'BRL', (c) => c.casal === 'Sim');
  const usd = add('Casal', 'USD', (c) => c.casal === 'Sim');
  if (brl || usd) {
    const ptax = (m) => { const xs = inflacao.filter((r) => r.ptax && r.mes <= m).sort((a, b) => (a.mes < b.mes ? -1 : 1)); const x = xs[xs.length - 1]; return x ? { v: x.ptax, est: x.mes !== m } : null; };
    const cel = meses.map((m, i) => {
      const b = brl ? brl.cel[i] : null, u = usd ? usd.cel[i] : null, px = ptax(m);
      if (!b && !u) return null;
      if (u && !px) return null;
      const fx = (k) => { const bv = b && b[k] !== undefined ? b[k] : 0, uv = u && u[k] !== undefined ? u[k] * px.v : 0; return (b && b[k] !== undefined) || (u && u[k] !== undefined) ? bv + uv : undefined; };
      return { v: (b ? b.v : 0) + (u ? u.v * px.v : 0), est: !!((b && b.est) || (u && (u.est || px.est))), g: fx('g'), b: fx('b'), mov: fx('mov') };
    });
    out.push({ carteira: 'Casal', moeda: 'total em R$', meses, cel, contas: [] });
  }
  add('Renda p/ viver', 'BRL', (c) => c.casal === 'Sim' && c.finalidade === 'Renda');
  ['Gui', 'Roberta', 'Beatriz'].forEach((t) => { add(t, 'BRL', (c) => c.titular === t); add(t, 'USD', (c) => c.titular === t); });
  return out;
}});

dash.calc('div_resumo', { inputs: ['dividendos', 'lancamentos', 'ponte', 'posicoes'], fn: (div, lanc, ponte, posicoes) => {
  const p = dash.params(); const sel = p.mes || window.vrMesAtual(); const per = p.periodo || 'mes';
  const nomes = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const txt = (m) => nomes[Number(m.slice(5)) - 1] + '/' + m.slice(0, 4);
  const mes12 = window.vrMeses(sel, '12m'); const mesPer = window.vrMeses(sel, per);
  const tipoNome = (t) => (/EUA/i.test(t) ? 'Fundos e títulos EUA' : /^a[cç]/i.test(t) ? 'Ações' : 'FIIs');
  const mo = p.moeda === 'USD' ? 'USD' : 'BRL'; const campo = mo === 'USD' ? 'valor' : 'brl';
  const carts = window.vrCarts(); const okT = (t) => carts.some((c) => (c === 'Casal' ? t !== 'Beatriz' : t === c));
  const rows = div.filter((r) => okT(r.titular) && r.mes <= sel && (r.moeda === 'USD' ? 'USD' : 'BRL') === mo).map((r) => Object.assign({}, r, { tn: tipoNome(r.tipo) }));
  const soma = (xs) => xs.reduce((s, r) => s + (r[campo] || 0), 0);
  const smap = {}; lanc.forEach((x) => { const o = (smap[x.id] = smap[x.id] || {}); o[x.mes] = (o[x.mes] || 0) + x.saldo_final; });
  // fallback em posições para ativos novos no mês em andamento (ex.: PCIP11)
  const pmap = {}; (posicoes || []).forEach((q) => { const id = q.id === 'G-IMIA-OUTRAS' ? 'G-IMIA-LSJ' : q.id; const o = (pmap[id] = pmap[id] || {}); o[q.mes] = (o[q.mes] || 0) + (q.valor || 0); });
  Object.keys(pmap).forEach((id) => { const o = (smap[id] = smap[id] || {}); Object.keys(pmap[id]).forEach((m) => { if (!o[m] && pmap[id][m] > 0) o[m] = pmap[id][m]; }); });
  const saldoEm = (id, m) => { const s = smap[id]; if (!s) return null; const ks = Object.keys(s).filter((k) => k <= m && s[k] > 0).sort(); return ks.length ? s[ks[ks.length - 1]] : null; };
  const ult = {}; rows.forEach((r) => { const k = r.titular + '|' + r.tn; if (!ult[k] || r.mes > ult[k]) ult[k] = r.mes; });
  const pendente = (m) => Object.keys(ult).some((k) => ult[k] < m);
  const completos = mes12.filter((m) => !pendente(m));
  const m3 = completos.slice(-3);
  const ordem = ['FIIs', 'Ações', 'Fundos e títulos EUA'];
  const no12 = rows.filter((r) => mes12.includes(r.mes));
  const tipos = ordem.filter((t) => no12.some((r) => r.tn === t));
  const quem = ['Gui', 'Roberta', 'Beatriz'].filter((t) => no12.some((r) => r.titular === t));
  const por_mes = mes12.map((m) => { const v = {}; tipos.forEach((t) => { v[t] = soma(no12.filter((r) => r.mes === m && r.tn === t)); }); const q = {}; quem.forEach((t) => { q[t] = soma(no12.filter((r) => r.mes === m && r.titular === t)); }); return { mes: m, txt: txt(m), quemv: q, valores: v, total: soma(no12.filter((r) => r.mes === m)), parcial: pendente(m) }; });
  const ids = {}; no12.forEach((r) => { if (!ids[r.id]) ids[r.id] = []; ids[r.id].push(r); });
  const saldoDe = (id) => { const lim = m3.length ? m3[m3.length - 1] : sel; return saldoEm(id, lim) || saldoEm(id, sel); };
  const ativos = Object.keys(ids).map((id) => {
    const rs = ids[id].slice().sort((a, b) => { const da = a.data.split('/').reverse().join(''), db = b.data.split('/').reverse().join(''); return da < db ? 1 : -1; });
    const f = rs[0]; const grupo = f.titular + '|' + f.tn;
    const s3 = rs.filter((r) => m3.includes(r.mes)).reduce((s, r) => s + r.valor, 0);
    const sd = saldoDe(id);
    const meses = {}; rs.forEach((r) => { meses[r.mes] = (meses[r.mes] || 0) + (r[campo] || 0); });
    return { id, ativo: f.ativo, titular: f.titular, tipo: f.tn, moeda: f.moeda, ultimo_valor: f.valor, ultimo_data: f.data, ultimo_mes: f.mes, doze: soma(rs), yield: sd && m3.length ? (s3 / m3.length * 12) / sd : null, pags: rs.map((r) => ({ data: r.data, mes: r.mes, valor: r.valor, brl: r.brl, moeda: r.moeda, mensal: /Lançamentos/.test(r.fonte) })), meses, grupo, dy: mes12.map((m) => { const pg = meses[m]; const sd2 = saldoEm(id, m); return pg && sd2 ? pg / sd2 : null; }) };
  }).sort((a, b) => b.doze - a.doze);
  const mapa = ativos.map((a) => ({ id: a.id, nome: a.ativo, titular: a.titular, tipo: a.tipo, dy: a.dy, celulas: mes12.map((m) => (a.meses[m] ? 1 : ult[a.grupo] < m ? 2 : 0)) }));
  const pend = Object.keys(ult).filter((k) => ult[k] < sel).map((k) => { const [t, tn] = k.split('|'); return t + ' · ' + tn + ': dados até ' + txt(ult[k]); });
  const pn = (ponte && ponte[0]) || {};
  const ultId = {}; lanc.filter((x) => x.moeda === mo && okT(x.titular) && x.mes <= sel && x.saldo_final > 0).forEach((x) => { if (!ultId[x.id] || x.mes > ultId[x.id].mes) ultId[x.id] = x; });
  const patMo = Object.values(ultId).filter((x) => x.mes >= mes12[8]).reduce((s, x) => s + x.saldo_final, 0);
  const doze_total = soma(no12);
  const doze_todas_brl = div.filter((r) => okT(r.titular) && mes12.includes(r.mes)).reduce((s, r) => s + (r.brl || 0), 0);
  const rotulo = per === 'mes' ? 'Recebido em ' + txt(sel) : per === 'ano' ? 'Recebido em ' + sel.slice(0, 4) : 'Recebido em ' + (({ '3m': '3 meses', '6m': '6 meses' })[per] || '12 meses');
  return [{ rotulo, per_total: soma(rows.filter((r) => mesPer.includes(r.mes))), n_pag: rows.filter((r) => mesPer.includes(r.mes)).length, doze_total, media12: doze_total / 12, media12_total_brl: doze_todas_brl / 12, patrimonio: patMo || null, mo, doze_brl: no12.reduce((s, r) => s + (r.brl || 0), 0), gasto_medio: pn.gasto_medio || null, gasto_meses: pn.gasto_meses || 0, tipos, quem, por_mes, ativos, mapa, mes12, m3_txt: m3.length ? txt(m3[0]) + ' a ' + txt(m3[m3.length - 1]) : '', pend, completos_ate: completos.length ? txt(completos[completos.length - 1]) : '' }];
}});

dash.calc('cards', { inputs: ['lancamentos', 'fluxo', 'dividendos', 'inflacao', 'posicoes'], fn: (lanc, fluxo, div, inflacao, posicoes) => {
  const p = dash.params(); const sel = p.mes || window.vrMesAtual(); const per = p.periodo || 'mes';
  const carts = window.vrCarts();
  const ant = (m, k) => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm - 1 - k, 1)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
  const fimMes = (m) => { const [y, mm] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mm, 0)); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(mm).padStart(2, '0'); };
  const lc = lanc.filter((r) => carts.some((c) => (c === 'Casal' ? r.casal === 'Sim' : r.titular === c)));
  const jan = window.vrMeses(sel, per); const ini = ant(jan[0], 1);
  const okT = (t) => carts.some((c) => (c === 'Casal' ? t !== 'Beatriz' : t === c));
  const PREF = { G: 'Gui', R: 'Roberta', B: 'Beatriz' };
  // mês corrente (ainda sem extrato/lançamento): usa as posições estimadas pela rotina diária
  const semLanc = (m) => !lanc.some((r) => r.mes === m);
  const saldos = (m) => {
    const u = {}; lc.forEach((r) => { if (r.mes <= m && r.mes >= ant(m, 3) && (!u[r.id] || r.mes > u[r.id].mes)) u[r.id] = r; });
    if (semLanc(m)) {
      const por = {}; posicoes.filter((q) => q.mes === m && PREF[q.id.charAt(0)] && okT(PREF[q.id.charAt(0)])).forEach((q) => { const id = q.id === 'G-IMIA-OUTRAS' ? 'G-IMIA-LSJ' : q.id; (por[id] = por[id] || { id, moeda: q.moeda, v: 0 }).v += q.valor || 0; });
      const donos = new Set(Object.values(por).map((q) => q.id.charAt(0) + '|' + q.moeda));
      Object.keys(u).forEach((id) => { if (donos.has(id.charAt(0) + '|' + u[id].moeda) && !por[id]) delete u[id]; }); // ativo que saiu da carteira (ex.: FII liquidado)
      Object.values(por).forEach((q) => { u[q.id] = Object.assign({}, u[q.id] || { id: q.id, moeda: q.moeda, titular: PREF[q.id.charAt(0)] }, { mes: m, saldo_final: q.v, estimativa: true }); });
    }
    return Object.values(u);
  };
  // saques do mês corrente: vêm dos resgates na conta corrente (ainda sem lançamento do extrato)
  const movFluxo = (m) => {
    if (!semLanc(m)) return [];
    const g = {}; window.vrFx(fluxo, 'conta').filter((r) => r.mes === m && (r.tipo === 'Resgate investimento' || r.tipo === 'Aplicação')).forEach((r) => { const k = r.data + '|' + r.categoria; g[k] = (g[k] || 0) - r.valor; });
    return Object.values(g).map((v) => ({ mes: m, v, ext: false })).filter((x) => Math.abs(x.v) >= 1);
  };
  const dv = div.filter((r) => okT(r.titular) && jan.includes(r.mes));
  const soma = (xs) => xs.reduce((s, x) => s + x.v, 0);
  const secao = (moeda) => {
    const pat = (m) => saldos(m).filter((r) => r.moeda === moeda).reduce((s, r) => s + r.saldo_final, 0);
    const est = (m) => saldos(m).some((r) => r.moeda === moeda && (r.mes !== m || r.estimativa) && r.saldo_final > 0);
    const a = pat(ini), b = pat(sel);
    const liq = lc.filter((r) => jan.includes(r.mes) && r.moeda === moeda).map((r) => ({ mes: r.mes, v: (r.aportes || 0) - (r.resgates || 0), ext: !!window.VR_ORIGEM[r.id + '|' + r.mes] })).filter((x) => Math.abs(x.v) >= 1);
    if (moeda === 'BRL') jan.forEach((m) => liq.push(...movFluxo(m)));
    // compensa trocas entre aplicações mês a mês (não anula saque de um mês com aporte de outro)
    let saques = 0, n_saq = 0, entradas = 0, n_ent = 0;
    jan.forEach((m) => {
      const lm = liq.filter((x) => x.mes === m);
      const negM = -soma(lm.filter((x) => x.v < 0));
      const extM = soma(lm.filter((x) => x.v > 0 && x.ext));
      const outM = soma(lm.filter((x) => x.v > 0 && !x.ext));
      const trM = Math.min(outM, negM);
      const saqM = negM - trM;
      const entOutM = outM - trM;
      const entM = extM + entOutM;
      if (saqM >= 0.5) { saques += saqM; n_saq += lm.filter((x) => x.v < 0).length; }
      if (entM >= 0.5) { entradas += entM; n_ent += lm.filter((x) => x.v > 0 && (x.ext || entOutM >= 0.5)).length; }
    });
    const pv = dv.filter((r) => (moeda === 'USD' ? r.moeda === 'USD' : r.moeda !== 'USD'));
    // juros/dividendos capitalizados ficam dentro do saldo: saem da variação para não contar duas vezes (já aparecem em Proventos)
    const cap = pv.filter((r) => /capitaliz/i.test(r.fonte || '')).reduce((s, r) => s + (r.valor || 0), 0);
    const g = b - a - soma(liq) - cap;
    return { ini: a, fim: b, ini_est: est(ini), fim_est: est(sel), g, pct: a ? g / a : null,
      saques, n_saq, entradas, n_ent,
      prov: pv.reduce((s, r) => s + (r.valor || 0), 0), prov_brl: pv.reduce((s, r) => s + (r.brl || 0), 0), n_prov: pv.length };
  };
  const brl = secao('BRL'), usd = secao('USD');
  fluxo = window.vrFx(fluxo, 'conta');
  // Vida: só entram meses que têm extrato da conta. Despesas = custo de vida (sem aportes), alinhado à Ponte.
  const mesesFx = jan.filter((m) => fluxo.some((r) => r.mes === m));
  const nomesM = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const tM = (m) => nomesM[Number(m.slice(5)) - 1] + '/' + m.slice(2, 4);
  const f = fluxo.filter((r) => mesesFx.includes(r.mes));
  const desp = -f.filter((r) => r.tipo === 'Despesa' || r.tipo === 'Fatura cartão').reduce((s, r) => s + r.valor, 0);
  const dvF = dv.filter((r) => mesesFx.includes(r.mes));
  const prov_total = dvF.reduce((s, r) => s + (r.brl || 0), 0);
  const fx_n = mesesFx.length, fx_parcial = fx_n < jan.length;
  const fx_txt = fx_n === 0 ? '' : fx_n === 1 ? tM(mesesFx[0]) : tM(mesesFx[0]) + ' a ' + tM(mesesFx[fx_n - 1]);
  const ptx = (m) => { const xs = inflacao.filter((r) => r.ptax && r.mes <= m).sort((a, b) => (a.mes < b.mes ? -1 : 1)); return xs.length ? xs[xs.length - 1].ptax : null; };
  const p0 = ptx(ini), p1 = ptx(sel);
  const hoje = new Date(); const dHoje = String(hoje.getDate()).padStart(2, '0') + '/' + String(hoje.getMonth() + 1).padStart(2, '0');
  return [{ ini_data: fimMes(ini), fim_data: sel === window.vrMesAtual() ? dHoje : fimMes(sel), brl, usd, desp, prov_total, fx_n, fx_parcial, fx_txt, fx_total: jan.length, cob: desp > 0 ? prov_total / desp : null, p0, p1, ppct: p0 && p1 ? p1 / p0 - 1 : null }];
}});
