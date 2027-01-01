// Testes do painel com dados FICTÍCIOS (o repositório é público: nada de dado real aqui).
// Roda em Node (GitHub Actions) ou no JavaScriptCore (jsc) do Mac.
const isNode = typeof require === 'function' && typeof process !== 'undefined';
const lerArq = isNode ? (p) => require('fs').readFileSync(p, 'utf8') : (p) => readFile(p);
const dir = isNode ? require('path').join(__dirname, '..', 'js') + '/' : 'js/';
const log = isNode ? console.log : print;

const win = {};
const RealDate = Date;
const FIXO_MS = RealDate.parse('2026-12-20T15:00:00Z');
class FakeDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(FIXO_MS);
    else super(...args);
  }
  static now() { return FIXO_MS; }
}
const store = {};
const ls = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } };
const doc = { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {}, createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, setAttribute() {} }), body: {} };
const carregar = (f) => new Function('window', 'document', 'localStorage', 'console', 'self', 'globalThis', 'with (window) {' + lerArq(dir + f) + '\n}')(win, doc, ls, { log() {}, error() {}, warn() {} }, win, win);
win.window = win; win.document = doc; win.Date = FakeDate;
win.supabase = { createClient: () => ({ auth: { getSession: async () => ({ data: {} }), onAuthStateChange: () => {} }, from: () => ({}) }) };
['config.js', 'runtime.js', 'calculos.js', 'despesas.js', 'graficos.js', 'ativos.js'].forEach((f) => { try { carregar(f); } catch (e) { log('ERRO ao carregar ' + f + ': ' + e); throw e; } });

let falhas = 0;
const confere = (nome, ok, extra) => { log((ok ? 'ok     ' : 'FALHOU ') + nome + (ok ? '' : ' -> ' + extra)); if (!ok) falhas++; };
const perto = (a, b) => Math.abs(a - b) < 1;

const dash = win.dash;
const hojeMes = '2026-12';
const L = (id, saldo, res) => ({ mes: '2026-11', id, titular: 'Gui', inst: '', nome: id, moeda: 'BRL', finalidade: 'Renda', casal: 'Sim', aportes: 0, resgates: res || 0, proventos: 0, juros_cap: 0, saldo_final: saldo, si: saldo, estimativa: false });
const P = (id, v) => ({ mes: '2026-12', id, ativo: id, classe: '', moeda: 'BRL', valor: v });
const F = (d, v, c) => ({ mes: '2026-12', data: d, conta: 'Itaú CC', descricao: 'x', valor: v, forma: '', tipo: 'Resgate investimento', categoria: c, item: '' });
const D = (d, v) => ({ data: d, mes: '2026-12', titular: 'Gui', id: '', ativo: 'x', tipo: 'FII', moeda: 'BRL', valor: v, brl: v, fonte: '' });

const dados = {
  resumo: [], inflacao: [{ mes: '2026-11', ptax: 5.5, ipca: 0.004, cpi: 0 }], cartao: [], orcamento: [{ orcamento_mensal: 1 }],
  lancamentos: [L('G-ITBR-PWIQ', 300000, 80000), L('G-ITBR-AAA11', 100000), L('G-ITBR-OLD11', 50000)],
  posicoes: [P('G-ITBR-PWIQ', 262000), P('G-ITBR-AAA11', 101000), P('G-ITBR-NEW11', 55000)], // OLD11 foi liquidado; NEW11 é novo
  fluxo: [F('02/12/2026', 7000, 'Resgate'), F('14/12/2026', 20000, 'Resgate'), F('10/12/2026', 5000, 'Troca')],
  dividendos: [D('07/12/2026', 1000), D('11/12/2026', 2000)],
};
win.vrMesAtual = () => hojeMes;
dash.carregar(dados);
dash.setParams({ carteira: 'Gui', mes: hojeMes, periodo: 'mes' });
const r = dash.data('cards');
confere('cards calcula sem erro', r.status === 'ok', JSON.stringify(r));
if (r.status === 'ok') {
  const b = r.data[0].brl;
  confere('saldo inicial = fechamento de novembro (450 mil)', perto(b.ini, 450000), b.ini);
  confere('saldo final usa as posições do mês (418 mil; ativo liquidado sai, novo entra)', perto(b.fim, 418000), b.fim);
  confere('saques do mês vêm dos resgates da conta (32 mil)', perto(b.saques, 32000), b.saques);
  confere('proventos somam todos os pagamentos (3 mil, 2 pagamentos)', perto(b.prov, 3000) && b.n_prov === 2, b.prov + ' / ' + b.n_prov);
  confere('estimado marcado como estimado', b.fim_est === true, b.fim_est);
}

// Mês com extrato lançado: não pode usar posições nem duplicar saques
const dados2 = Object.assign({}, dados, { lancamentos: dados.lancamentos.concat([Object.assign(L('G-ITBR-PWIQ', 262000, 27000), { mes: '2026-12' })]) });
dash.carregar(dados2);
dash.setParams({ carteira: 'Gui', mes: hojeMes, periodo: 'mes' });
const r2 = dash.data('cards');
if (r2.status === 'ok') {
  const b2 = r2.data[0].brl;
  confere('com extrato do mês, saques vêm do extrato (27 mil, sem somar a conta)', perto(b2.saques, 27000), b2.saques);
} else confere('cards com extrato', false, JSON.stringify(r2));

// ---------- aba Despesas ----------
const FX = (d, v, forma, cat, conta, hora) => ({ mes: d.slice(6) + '-' + d.slice(3, 5), data: d, conta: conta || 'Itaú CC', descricao: 'X ' + cat, valor: v, forma, tipo: v < 0 ? 'Despesa' : 'Receita', categoria: cat, item: '', hora: hora || null });
const CX = (d, v, cat, cartao, hora) => ({ fatura: '2026-12', data: d, cartao: cartao || '9104', descricao: 'LOJA ' + cat, valor: v, parcela: '', categoria: cat, hora: hora || null });
dash.carregar(Object.assign({}, dados, {
  fluxo: [FX('05/12/2026', -1000, 'PIX', 'Casa', 'Itaú CC', '2026-12-05T15:30:00Z'), FX('06/12/2026', -500, 'BOLETO', 'Educação', 'Itaú CC Roberta'), FX('07/12/2026', 9000, 'PIX', 'Receita'),
    Object.assign(FX('08/12/2026', -40000, 'BOLETO', 'x'), { tipo: 'Fatura cartão' }), FX('10/11/2026', -300, 'PIX', 'Casa')],
  cartao: [CX('03/12/2026', 200, 'Assinaturas', '9104', '2026-12-03T23:10:00Z'), CX('04/12/2026', -50, 'Estorno', 'Roberta 9587')],
}));
dash.setParams({ carteira: 'Casal', mes: hojeMes, periodo: 'mes', dforma: 'todas' });
let dp = dash.data('despesas');
confere('despesas calcula sem erro', dp.status === 'ok', JSON.stringify(dp.error));
if (dp.status === 'ok') {
  const x = dp.data[0];
  confere('gasto do mês = conta (Pix + boleto) + cartão, sem fatura paga nem receita (1.650)', perto(x.mesSel, 1650), x.mesSel);
  confere('grade tem 6 colunas mesmo no período Mês', x.cols.length === 6, x.cols.length);
  confere('mês anterior soma novembro (300)', perto(x.mesAnt, 300), x.mesAnt);
  confere('hora em Brasília (conta 15:30Z = 12h; cartão 23:10 continua 23h)', x.porHora[12] && x.porHora[12].n === 1 && x.porHora[23] && x.porHora[23].n === 1, JSON.stringify(x.porHora));
  confere('compra no cartão das 23h10 de 03/12 cai no dia 3 do calendário', x.dias[2].n === 1, x.dias[2].n);
}
dash.setParams({ dforma: 'cartao' }); dp = dash.data('despesas');
confere('filtro Cartão só soma cartão (150)', dp.status === 'ok' && perto(dp.data[0].mesSel, 150), dp.status === 'ok' && dp.data[0].mesSel);
dash.setParams({ dforma: 'todas', carteira: 'Roberta' }); dp = dash.data('despesas');
confere('filtro Roberta (boleto 500 − estorno 50 = 450)', dp.status === 'ok' && perto(dp.data[0].mesSel, 450), dp.status === 'ok' && dp.data[0].mesSel);
dash.setParams({ carteira: 'Beatriz' }); dp = dash.data('despesas');
confere('Beatriz sem dados mostra aviso', dp.status === 'ok' && dp.data[0].vazio && dp.data[0].soBeatriz, '');

// ---------- aba Gráficos ----------
const R = (mes, moeda, patrimonio, ganho, aportes_ret, carteira) => ({ mes, moeda, patrimonio, ganho, aportes_ret, renda_real: 0, carteira: carteira || 'Gui' });
const LG = (mes, id, moeda, saldo, classe) => Object.assign(L(id, saldo), { mes, moeda, classe });
const muitas = (mes, v) => Array.from({ length: 20 }, (_, i) => CX(String(i + 1).padStart(2, '0') + '/' + mes.slice(5) + '/' + mes.slice(0, 4), v, 'Casa'));
dash.carregar({
  inflacao: dados.inflacao, orcamento: dados.orcamento,
  resumo: [R('2026-10', 'USD', 1000000, 0, 0), R('2026-11', 'USD', 1200000, 50000, 100000), R('2026-11', 'BRL', 300000, 0, 0), R('2026-12', 'BRL', 310000, 10000, 0)],
  lancamentos: [LG('2026-10', 'U', 'USD', 190000, 'Offshore RF'), LG('2026-11', 'U', 'USD', 200000, 'Offshore RF'), LG('2026-11', 'B', 'BRL', 300000, 'FII'), LG('2026-12', 'B', 'BRL', 310000, 'FII')],
  posicoes: [{ mes: '2026-11', id: 'U', classe: 'Caixa', moeda: 'USD', valor: 50000 }, { mes: '2026-11', id: 'U', classe: 'Renda fixa', moeda: 'USD', valor: 150000 }],
  dividendos: [Object.assign(D('07/11/2026', 600), { mes: '2026-11' }), D('07/12/2026', 100)],
  fluxo: [FX('05/11/2026', 2000, 'PIX', 'Receita trabalho'), FX('06/11/2026', 600, 'PIX', 'Proventos FII'), FX('07/11/2026', -200, 'PIX', 'Educação'), FX('07/08/2026', -999, 'PIX', 'Educação'), Object.assign(FX('08/11/2026', -5000, 'BOLETO', 'x'), { tipo: 'Fatura cartão' })],
  cartao: [...muitas('2026-10', 100), ...muitas('2026-11', 50)],
});
dash.setParams({ carteira: 'Casal', mes: hojeMes, periodo: 'mes' });
let gr = dash.data('graficos');
confere('graficos calcula sem erro', gr.status === 'ok', JSON.stringify(gr.error));
if (gr.status === 'ok') {
  const x = gr.data[0], b = x.pat.ponte;
  confere('mês com extrato só de parte das contas não vale: usa novembro', x.pat.fim === '2026-11', x.pat.fim);
  confere('ponte fecha: 1,0 mi + 300 mil novas + 100 mil aportes + 50 mil ganho + 50 mil dólar = 1,5 mi', perto(b.ini, 1000000) && perto(b.novas, 300000) && perto(b.mov, 100000) && perto(b.gan, 50000) && perto(b.cambio, 50000) && perto(b.fim, 1500000), JSON.stringify(b));
  const al = Object.fromEntries(x.pat.aloc);
  confere('alocação usa posições em dólar e a classe do extrato quando não há posição', perto(al['Caixa (US$)'], 275000) && perto(al['Renda fixa (US$)'], 825000) && perto(al['FII (R$)'], 300000), JSON.stringify(al));
  confere('despesas começam no 1º mês com cartão completo', x.desde === '2026-10' && x.cols[0] === '2026-10', x.desde + ' ' + x.cols);
  confere('despesas de novembro = 1.200, sem a fatura paga', perto(x.tot['2026-11'], 1200), x.tot['2026-11']);
  confere('proventos não contam duas vezes (receita 2.000, renda 600)', perto(x.receita['2026-11'], 2000) && perto(x.renda['2026-11'], 600), x.receita['2026-11'] + ' ' + x.renda['2026-11']);
  confere('mês em andamento: cartões usam o último mês fechado (nov)', x.fechados.join() === '2026-11', x.fechados);
  confere('avisa que falta a renda em dólar de dezembro', x.semUsd.join() === '2026-12', x.semUsd);
}
dash.setParams({ carteira: 'Beatriz' }); gr = dash.data('graficos');
confere('graficos sem dados da pessoa não quebra', gr.status === 'ok' && gr.data[0].pat === null && !gr.data[0].cols.length, JSON.stringify(gr));

// ---------- testes das correções de consistência e novos gráficos ----------
// 1. carteiras_mensal não duplica ativo liquidado/substituído quando há posições do mês
dash.carregar(dados);
dash.setParams({ carteira: 'Gui', mes: hojeMes, periodo: 'mes' });
const cm = dash.data('carteiras_mensal');
const guiBrl = cm.status === 'ok' && cm.data.find((x) => x.carteira === 'Gui' && x.moeda === 'BRL');
const dezCel = guiBrl && guiBrl.cel[guiBrl.cel.length - 1];
confere('carteiras_mensal dez/26 não soma ativo liquidado OLD11 (418 mil)', dezCel && perto(dezCel.v, 418000), dezCel && dezCel.v);

// 2. div_resumo usa posições como fallback de saldo para DY do mês corrente
const dadosDivPos = Object.assign({}, dados, {
  dividendos: [Object.assign(D('15/12/2026', 550), { id: 'G-ITBR-NEW11', ativo: 'NEW11' })]
});
dash.carregar(dadosDivPos);
dash.setParams({ carteira: 'Gui', mes: hojeMes, periodo: 'mes', moeda: 'BRL' });
const dv = dash.data('div_resumo');
const dyNew = dv.status === 'ok' && dv.data[0].ativos[0] && dv.data[0].ativos[0].dy[11];
confere('div_resumo calcula DY de ativo novo em posições (550 / 55.000 = 1%)', dyNew && Math.abs(dyNew - 0.01) < 0.0001, dyNew);

// 3. cards 12m compensa transferências mês a mês (não zera saque de um mês com entrada de outro) e exclui Aporte das Despesas
const dados12 = {
  resumo: [], inflacao: [{ mes: '2026-10', ptax: 5.5 }, { mes: '2026-11', ptax: 5.5 }, { mes: '2026-12', ptax: 5.5 }],
  cartao: [], orcamento: [{ orcamento_mensal: 1000 }], posicoes: [], dividendos: [],
  lancamentos: [
    Object.assign(L('G-ITBR-A', 100000, 0), { mes: '2026-09' }),
    Object.assign(L('G-ITBR-A', 150000, 0), { mes: '2026-10', aportes: 50000, si: 100000 }),
    Object.assign(L('G-ITBR-A', 130000, 20000), { mes: '2026-11', si: 150000 })
  ],
  fluxo: [
    FX('10/10/2026', -2000, 'PIX', 'Casa'),
    FX('10/11/2026', -3000, 'PIX', 'Casa'),
    Object.assign(FX('11/11/2026', -25000, 'PIX', 'Aporte Liquide'), { tipo: 'Aporte investimento' }),
    FX('10/12/2026', -500, 'PIX', 'Casa')
  ]
};
dash.carregar(dados12);
dash.setParams({ carteira: 'Gui', mes: hojeMes, periodo: '12m' });
const c12 = dash.data('cards');
confere('cards 12m preserva saque de nov (20 mil) e entrada de out (50 mil) sem anular entre meses',
  c12.status === 'ok' && perto(c12.data[0].brl.saques, 20000) && c12.data[0].brl.n_saq === 1 && perto(c12.data[0].brl.entradas, 50000) && c12.data[0].brl.n_ent === 1,
  c12.status === 'ok' && JSON.stringify(c12.data[0].brl));
confere('cards Vida Despesas exclui Aporte investimento (5.500, não 30.500)', c12.status === 'ok' && perto(c12.data[0].desp, 5500), c12.status === 'ok' && c12.data[0].desp);

// 4. ponte exclui mês atual em andamento da média de gastos do termômetro
const pt12 = dash.data('ponte');
confere('ponte gasto_medio usa só meses fechados (out 2k + nov 3k => 2.500/mês, ignora dez parcial)',
  pt12.status === 'ok' && perto(pt12.data[0].gasto_medio, 2500) && pt12.data[0].gasto_meses === 2,
  pt12.status === 'ok' && pt12.data[0].gasto_medio + ' / ' + pt12.data[0].gasto_meses);

// 5. despesas projeção usa o último dia com lançamento no mês corrente (não diaHoje futuro)
dash.setParams({ carteira: 'Gui', mes: hojeMes, periodo: 'mes', dforma: 'todas' });
const dpProj = dash.data('despesas');
confere('despesas projecao usa dia 10 (último dado) e projeta 500/10*31 = 1.550',
  dpProj.status === 'ok' && dpProj.data[0].diaHoje === 10 && perto(dpProj.data[0].proj, 1550),
  dpProj.status === 'ok' && dpProj.data[0].diaHoje + ' / ' + dpProj.data[0].proj);

// 6. novos gráficos em graficos: sust (ganho real × retirada) e dest (para onde foi o rendimento)
const Rr = (mes, moeda, pat, ganho, rendaReal, mov) => ({ mes, moeda, patrimonio: pat, ganho, renda_real: rendaReal, aportes_ret: mov || 0, carteira: 'Gui' });
dash.carregar({
  inflacao: [{ mes: '2026-08', ptax: 5.5 }, { mes: '2026-09', ptax: 5.5 }, { mes: '2026-10', ptax: 5.5 }, { mes: '2026-11', ptax: 5.5 }],
  orcamento: [{ orcamento_mensal: 1000 }], posicoes: [], dividendos: [],
  resumo: [
    Rr('2026-08', 'BRL', 1000000, 0, 0, 0),
    Rr('2026-09', 'BRL', 1010000, 10000, 6000, 0),
    Rr('2026-10', 'BRL', 1020000, 10000, 7000, 0),
    Rr('2026-11', 'BRL', 1030000, 10000, 8000, 0)
  ],
  lancamentos: [LG('2026-08', 'B', 'BRL', 1000000, 'FII'), LG('2026-09', 'B', 'BRL', 1010000, 'FII'), LG('2026-10', 'B', 'BRL', 1020000, 'FII'), LG('2026-11', 'B', 'BRL', 1030000, 'FII')],
  fluxo: [FX('05/09/2026', -3000, 'PIX', 'Casa'), FX('05/10/2026', -3000, 'PIX', 'Casa'), FX('05/11/2026', -3000, 'PIX', 'Casa')],
  cartao: []
});
dash.setParams({ carteira: 'Gui', mes: '2026-11', periodo: 'mes' });
const grNovos = dash.data('graficos');
confere('graficos calcula sust (ganho real × retirada) e dest (para onde foi o rendimento)',
  grNovos.status === 'ok' && grNovos.data[0].sust && grNovos.data[0].sust.pts.length === 1 && grNovos.data[0].dest && grNovos.data[0].dest.lista.length >= 2,
  grNovos.status === 'ok' && JSON.stringify({ sust: grNovos.data[0].sust, dest: grNovos.data[0].dest }));
if (grNovos.status === 'ok' && grNovos.data[0].dest) {
  const d11 = grNovos.data[0].dest.lista.find((x) => x.chave === '2026-11');
  confere('dest nov/26 decompõe corretamente: nom 10k, inf 2k, real 8k, desp 3k',
    d11 && perto(d11.nom, 10000) && perto(d11.inf, 2000) && perto(d11.real, 8000) && perto(d11.despComp, 3000),
    JSON.stringify(d11));
}

// 7. aba Ativos & IA: calcula DY sobre o próprio ativo (não patrimônio geral), descarta ativo liquidado e separa inflação BR/US
dash.carregar({
  resumo: [], inflacao: [{ mes: '2026-11', ptax: 5.5, ipca: 0.004, cpi: 0.002 }], cartao: [], orcamento: [{ orcamento_mensal: 1000 }],
  lancamentos: [
    Object.assign(L('G-ITBR-FII11', 100000, 0), { mes: '2026-11', si: 100000, prov: 1000 }),
    Object.assign(L('G-ITBR-OLD11', 50000, 0), { mes: '2026-11', si: 50000 }),
    Object.assign(L('G-IMIA-US1', 1000000, 0), { mes: '2026-11', moeda: 'USD', si: 1000000 })
  ],
  posicoes: [
    P('G-ITBR-FII11', 100000),
    P('G-ITBR-NEW11', 55000),
    { mes: '2026-12', id: 'G-IMIA-US1', ativo: 'US1', classe: 'Balanceado', moeda: 'USD', valor: 1000000 }
  ],
  fluxo: [FX('10/11/2026', -5000, 'PIX', 'Casa')],
  dividendos: [
    Object.assign(D('15/11/2026', 1000), { mes: '2026-11', id: 'G-ITBR-FII11', ativo: 'FII11' }),
    Object.assign(D('15/12/2026', 11000), { mes: '2026-12', id: 'G-ITBR-FII11', ativo: 'FII11' })
  ]
});
dash.setParams({ carteira: 'Gui', mes: hojeMes, periodo: '12m' });
const at = dash.data('ativos_ia');
confere('ativos_ia calcula sem erro e descarta OLD11 liquidado', at.status === 'ok' && at.data[0].ativos.length === 3 && !at.data[0].ativos.some((a) => a.id === 'G-ITBR-OLD11'), at.status === 'ok' && JSON.stringify(at.data[0].ativos.map((a) => a.id)));
if (at.status === 'ok') {
  const fii = at.data[0].ativos.find((a) => a.id === 'G-ITBR-FII11');
  confere('ativos_ia calcula DY do FII sobre o próprio saldo (12k / 100k = 12%, não sobre 5,65 mi)', fii && Math.abs(fii.dy12 - 0.12) < 0.0001, fii && fii.dy12);
  confere('ativos_ia separa inflação IPCA (BR) e CPI (US)', Math.abs(at.data[0].ipca12 - 0.004) < 0.0001 && Math.abs(at.data[0].cpi12 - 0.002) < 0.0001, at.data[0].ipca12 + ' / ' + at.data[0].cpi12);
}

// 8. ativo novo só é comparado com a inflação dos próprios meses; consolidado e dividendos incluem ativo que já saiu; custo de vida usa a fatura antes do cartão completo
const LM = (id, mes, si, sf, x) => Object.assign(L(id, sf, 0), { mes, si }, x || {});
const cartao20 = Array.from({ length: 20 }, () => ({ fatura: '2026-11', data: '05/11/2026', cartao: 'Visa Gui', descricao: 'x', valor: 100, parcela: '', categoria: 'Casa' }));
dash.carregar({
  resumo: [], orcamento: [{ orcamento_mensal: 1000 }], posicoes: [P('G-ITBR-VELHO', 100000), P('G-ITBR-NOVO', 102000)],
  inflacao: [{ mes: '2026-10', ptax: 5, ipca: 0.05, cpi: 0 }, { mes: '2026-11', ptax: 5, ipca: 0.01, cpi: 0 }],
  lancamentos: [LM('G-ITBR-VELHO', '2026-10', 100000, 100000), LM('G-ITBR-VELHO', '2026-11', 100000, 100000), LM('G-ITBR-SAIU', '2026-10', 100000, 90000), LM('G-ITBR-NOVO', '2026-11', 100000, 102000)],
  dividendos: [Object.assign(D('15/10/2026', 700), { mes: '2026-10', id: 'G-ITBR-SAIU' })],
  fluxo: [Object.assign(FX('10/10/2026', -4000, 'PIX', 'Casa'), { mes: '2026-10' }), Object.assign(FX('10/10/2026', -6000, 'DEB', 'x'), { mes: '2026-10', tipo: 'Fatura cartão' }), FX('10/11/2026', -4000, 'PIX', 'Casa')],
  cartao: cartao20
});
dash.setParams({ carteira: 'Gui', mes: hojeMes, periodo: '12m' });
const a8 = dash.data('ativos_ia').data[0]; const novo = a8.ativos.find((a) => a.id === 'G-ITBR-NOVO');
confere('ativo de 1 mês: +2% contra 1% de inflação = ganho real positivo', novo.nRets12 === 1 && Math.abs(novo.real12 - (1.02 / 1.01 - 1)) < 1e-9, novo.real12);
confere('consolidado de out inclui o ativo que saiu (−10 mil ÷ 200 mil = −5%)', Math.abs(a8.cons.BRL.ret[a8.mes12.indexOf('2026-10')] + 0.05) < 1e-9, JSON.stringify(a8.cons.BRL.ret));
confere('dividendos do bloco incluem o ativo que saiu (700)', perto(a8.cons.BRL.divOrig.reduce((x, y) => x + y, 0), 700), JSON.stringify(a8.cons.BRL.divOrig));
confere('custo de vida: out pela fatura (10 mil), nov pelas compras (6 mil) = média 8 mil', perto(a8.despCompMes, 8000), a8.despCompMes);
confere('média de 12 meses da aba Despesas usa a mesma conta (8 mil)', perto(dash.data('despesas').data[0].med12, 8000), dash.data('despesas').data[0].med12);

// 9. detalhamento de subativos dentro de conta composta (ex.: LSJ): agrupa por ISIN/chave, calcula retorno mensal + YTD e saldo mês a mês em US$
dash.carregar({
  resumo: [], orcamento: [{ orcamento_mensal: 1000 }], dividendos: [], fluxo: [], cartao: [],
  inflacao: [{ mes: '2026-09', ptax: 5.5, ipca: 0.004, cpi: 0.002 }, { mes: '2026-10', ptax: 5.5, ipca: 0.004, cpi: 0.002 }, { mes: '2026-11', ptax: 5.5, ipca: 0.004, cpi: 0.002 }],
  lancamentos: [
    Object.assign(LM('G-IMIA-LSJ', '2026-09', 300000, 303000), { moeda: 'USD', nome: 'LSJ' }),
    Object.assign(LM('G-IMIA-LSJ', '2026-10', 303000, 306000), { moeda: 'USD', nome: 'LSJ' }),
    Object.assign(LM('G-IMIA-LSJ', '2026-11', 306000, 302000), { moeda: 'USD', nome: 'LSJ' })
  ],
  posicoes: [
    { mes: '2026-09', id: 'G-IMIA-LSJ', ativo: 'Fundo Alpha Cl3', isin: 'LU0000000001', classe: 'Balanceado', moeda: 'USD', custo: 200000, preco: 100, valor: 202000, ganho: 2000, rent_mes: 0.01 },
    { mes: '2026-10', id: 'G-IMIA-LSJ', ativo: 'Fundo Alpha Cl3', isin: 'LU0000000001', classe: 'Balanceado', moeda: 'USD', custo: 200000, preco: 102, valor: 206040, ganho: 6040, rent_mes: 0.02 },
    { mes: '2026-11', id: 'G-IMIA-LSJ', ativo: 'Fundo Alpha Cl3', isin: 'LU0000000001', classe: 'Balanceado', moeda: 'USD', custo: 200000, preco: 100.98, valor: 203980, ganho: 3980, rent_mes: -0.01 },
    { mes: '2026-10', id: 'G-IMIA-LSJ', ativo: 'Time deposit 17/06/2031 (5,27%)', isin: 'TD1', classe: 'Time deposit', moeda: 'USD', custo: 98000, preco: null, valor: 99000, ganho: 1000, rent_mes: 0 },
    { mes: '2026-11', id: 'G-IMIA-LSJ', ativo: 'Time deposit 17/06/2031', isin: 'TD1', classe: 'Time deposit', moeda: 'USD', custo: 98000, preco: null, valor: 99495, ganho: 1495, rent_mes: null }
  ]
});
dash.setParams({ carteira: 'Gui', mes: '2026-11', periodo: '12m' });
const a9 = dash.data('ativos_ia').data[0];
const lsj = a9.ativos.find((x) => x.id === 'G-IMIA-LSJ');
const alpha = lsj && lsj.subAtivos && lsj.subAtivos.find((s) => s.isin === 'LU0000000001');
const td = lsj && lsj.subAtivos && lsj.subAtivos.find((s) => /Time deposit/i.test(s.nome));
confere('conta composta LSJ detalha 2 subativos ordenados por saldo', lsj && lsj.subAtivos.length === 2 && lsj.subAtivos[0] === alpha, lsj && lsj.subAtivos.length);
confere('subativo calcula YTD composto (1,01*1,02*0,99 - 1) e saldos US$ mês a mês',
  alpha && Math.abs(alpha.ytd - (1.01 * 1.02 * 0.99 - 1)) < 1e-9 && perto(alpha.anoValsUSD[8], 202000) && perto(alpha.anoValsUSD[10], 203980),
  alpha && JSON.stringify({ ytd: alpha.ytd, sep: alpha.anoValsUSD[8], nov: alpha.anoValsUSD[10] }));
confere('Time deposit calcula retorno implícito (+0,5%) quando rent_mes é nulo', td && Math.abs(td.anoRets[10] - 0.005) < 1e-9, td && td.anoRets[10]);

// 10. dividendos de subativos: vincula cupom pago ao título certo (ex.: Morgan Stanley), mantém ACC zerado (nunca negativo) e gera série mensal anoDivs
dash.carregar({
  resumo: [], orcamento: [{ orcamento_mensal: 1000 }], fluxo: [], cartao: [],
  inflacao: [{ mes: '2026-10', ptax: 5.5, ipca: 0.004, cpi: 0.002 }, { mes: '2026-11', ptax: 5.5, ipca: 0.004, cpi: 0.002 }],
  lancamentos: [
    Object.assign(LM('G-IMIA-LSJ', '2026-10', 400000, 405000), { moeda: 'USD', nome: 'LSJ' }),
    Object.assign(LM('G-IMIA-LSJ', '2026-11', 405000, 400000), { moeda: 'USD', nome: 'LSJ' })
  ],
  posicoes: [
    { mes: '2026-10', id: 'G-IMIA-LSJ', ativo: 'Fundo ACC Cl3', isin: 'LU0000000099', classe: 'Balanceado', moeda: 'USD', custo: 250000, preco: 100, valor: 200000, ganho: -50000, rent_mes: -0.02 },
    { mes: '2026-11', id: 'G-IMIA-LSJ', ativo: 'Fundo ACC Cl3', isin: 'LU0000000099', classe: 'Balanceado', moeda: 'USD', custo: 250000, preco: 98, valor: 196000, ganho: -54000, rent_mes: -0.02 },
    { mes: '2026-10', id: 'G-IMIA-LSJ', ativo: 'Morgan Stanley 6.342% 18/10/2033', isin: 'US61747YEY77', classe: 'Renda fixa', moeda: 'USD', custo: 180000, preco: 102, valor: 182000, ganho: -500, rent_mes: 0.01 },
    { mes: '2026-11', id: 'G-IMIA-LSJ', ativo: 'Morgan Stanley 6.342% 18/10/2033', isin: 'US61747YEY77', classe: 'Renda fixa', moeda: 'USD', custo: 180000, preco: 102.5, valor: 183000, ganho: -400, rent_mes: 0.005 }
  ],
  dividendos: [
    { data: '19/10/2026', mes: '2026-10', titular: 'Gui', id: 'G-IMIA-LSJ', ativo: 'Morgan Stanley 6.342% 18/10/2033', tipo: 'Fundo/título EUA', moeda: 'USD', valor: 5000, brl: 27500, fonte: 'Cupom' },
    { data: '31/10/2026', mes: '2026-10', titular: 'Gui', id: 'G-IMIA-LSJ', ativo: 'Ajuste negativo ignorado', tipo: 'Fundo/título EUA', moeda: 'USD', valor: -100, brl: -550, fonte: 'Teste' }
  ]
});
dash.setParams({ carteira: 'Gui', mes: '2026-11', periodo: '12m' });
const a10 = dash.data('ativos_ia').data[0].ativos.find((x) => x.id === 'G-IMIA-LSJ');
const ms10 = a10.subAtivos.find((s) => /Morgan Stanley/.test(s.nome));
const acc10 = a10.subAtivos.find((s) => /Fundo ACC/.test(s.nome));
confere('cupom Morgan Stanley vincula ao subativo (US$ 5.000 em out/26) e ignora valor negativo', perto(ms10.div12Orig, 5000) && perto(ms10.anoDivs[9], 5000) && perto(a10.div12Orig, 5000), JSON.stringify({ ms: ms10.div12Orig, pai: a10.div12Orig }));
confere('fundo ACC com perda de cota mantém dividendos = 0 (nunca negativo)', acc10.div12Orig === 0 && acc10.divAnoTot === 0 && acc10.ganhoAtual === -54000, JSON.stringify({ div: acc10.div12Orig, ganho: acc10.ganhoAtual }));

// 11. hora do cartão vem em Brasília rotulada como UTC (não desconta 3h); a da conta é UTC de verdade
const h11 = win.vrDespRows(
  [{ mes: '2026-12', data: '10/12/2026', conta: 'Itaú CC', descricao: 'PIX', valor: -10, forma: 'PIX', tipo: 'Despesa', hora: '2026-12-10T13:35:00+00:00' }],
  [{ fatura: '2027-01', data: '10/12/2026', cartao: '9104', descricao: 'PADARIA', valor: 20, hora: '2026-12-10T08:15:00+00:00' }, { fatura: '2027-01', data: '10/12/2026', cartao: '9104', descricao: 'SEM HORA', valor: 5, hora: null }]
).map((r) => r.hora && new Date(r.hora).toISOString());
confere('hora: Pix 13:35 UTC fica 10:35 e cartão 08:15 continua 08:15 em Brasília', h11[0] === '2026-12-10T13:35:00.000Z' && h11[1] === '2026-12-10T11:15:00.000Z' && h11[2] === null, JSON.stringify(h11));

// 12. extrato dia a dia (estilo Itaú BR): une conta (PIX, boleto, débito, resgate, fatura, provento) + cartão (compras negativas e estorno positivo) com fuso correto
dash.carregar({
  resumo: [], inflacao: dados.inflacao, orcamento: dados.orcamento, posicoes: [], lancamentos: [], dividendos: [],
  fluxo: [
    FX('10/12/2026', -500, 'PIX', 'Casa', 'Itaú CC', '2026-12-10T15:00:00Z'),
    FX('10/12/2026', 3000, 'RESGATE', 'Resgate PWIQ', 'Itaú CC'),
    Object.assign(FX('09/12/2026', -10000, 'DÉBITO', 'Fatura', 'Itaú CC'), { tipo: 'Fatura cartão' }),
    Object.assign(FX('09/12/2026', 4000, 'PROVENTO', 'Proventos FII', 'Itaú CC'), { tipo: 'Receita' }),
    Object.assign(FX('08/12/2026', -2500, 'BOLETO', 'Casa', 'Itaú CC'), { tipo: 'Despesa' })
  ],
  cartao: [
    CX('10/12/2026', 200, 'Supermercado', '9104', '2026-12-10T18:30:00Z'),
    CX('09/12/2026', -50, 'Estorno', '9104')
  ]
});
// corrige tipo do resgate para Resgate investimento
dash.data('extrato');
const exRows = win.vrExtratoRows(
  [
    FX('10/12/2026', -500, 'PIX', 'Casa', 'Itaú CC', '2026-12-10T15:00:00Z'),
    Object.assign(FX('10/12/2026', 3000, 'RESGATE', 'Resgate PWIQ', 'Itaú CC'), { tipo: 'Resgate investimento' }),
    Object.assign(FX('09/12/2026', -10000, 'DÉBITO', 'Fatura', 'Itaú CC'), { tipo: 'Fatura cartão' }),
    Object.assign(FX('09/12/2026', 4000, 'PROVENTO', 'Proventos FII', 'Itaú CC'), { tipo: 'Receita' }),
    FX('08/12/2026', -2500, 'BOLETO', 'Casa', 'Itaú CC')
  ],
  [
    CX('10/12/2026', 200, 'Supermercado', '9104', '2026-12-10T18:30:00Z'),
    CX('09/12/2026', -50, 'Estorno', '9104')
  ]
);
const exCrt = exRows.find((x) => x.exForma === 'CARTAO' && x.valor < 0);
const exEst = exRows.find((x) => x.exForma === 'CARTAO' && x.valor > 0);
const exPix = exRows.find((x) => x.exForma === 'PIX');
const exFat = exRows.find((x) => x.exForma === 'FATURA');
const exRes = exRows.find((x) => x.exForma === 'RESGATE');
confere('extrato une 7 movimentações ordenadas do mais recente para o mais antigo', exRows.length === 7 && exRows[0].iso === '2026-12-10' && exRows[6].iso === '2026-12-08', JSON.stringify(exRows.map((x) => x.iso + ' ' + x.exForma)));
confere('extrato: cartão sai negativo (−200, 18:30 BRT), estorno positivo (+50) e PIX 15:00Z = 12:00 BRT',
  exCrt && perto(exCrt.valor, -200) && exCrt.hm === '18:30' && exEst && perto(exEst.valor, 50) && exPix && exPix.hm === '12:00',
  JSON.stringify({ crt: exCrt, est: exEst, pix: exPix }));
confere('extrato separa fatura e resgate no grupo financeiro (não duplicam em despesas)',
  exFat && exFat.grupo === 'financeiro' && exRes && exRes.grupo === 'financeiro' && exCrt.grupo === 'despesa',
  JSON.stringify({ fat: exFat && exFat.grupo, res: exRes && exRes.grupo }));

if (falhas) { log(falhas + ' teste(s) falharam'); if (isNode) process.exit(1); else throw new Error('falhou'); }
log('todos os testes passaram');
