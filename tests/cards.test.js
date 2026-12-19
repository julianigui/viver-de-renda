// Testes do painel com dados FICTÍCIOS (o repositório é público: nada de dado real aqui).
// Roda em Node (GitHub Actions) ou no JavaScriptCore (jsc) do Mac.
const isNode = typeof require === 'function' && typeof process !== 'undefined';
const lerArq = isNode ? (p) => require('fs').readFileSync(p, 'utf8') : (p) => readFile(p);
const dir = isNode ? require('path').join(__dirname, '..', 'js') + '/' : 'js/';
const log = isNode ? console.log : print;

const win = {};
const store = {};
const ls = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } };
const doc = { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {}, createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, setAttribute() {} }), body: {} };
const carregar = (f) => new Function('window', 'document', 'localStorage', 'console', 'self', 'globalThis', 'with (window) {' + lerArq(dir + f) + '\n}')(win, doc, ls, { log() {}, error() {}, warn() {} }, win, win);
win.window = win; win.document = doc;
win.supabase = { createClient: () => ({ auth: { getSession: async () => ({ data: {} }), onAuthStateChange: () => {} }, from: () => ({}) }) };
['config.js', 'runtime.js', 'calculos.js', 'despesas.js'].forEach((f) => { try { carregar(f); } catch (e) { log('ERRO ao carregar ' + f + ': ' + e); throw e; } });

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
  confere('hora vem no fuso de Brasília (15:30Z = 12h; 23:10Z = 20h)', x.porHora[12] && x.porHora[12].n === 1 && x.porHora[20] && x.porHora[20].n === 1, JSON.stringify(x.porHora));
  confere('compra no cartão das 20h de 03/12 cai no dia 3 do calendário', x.dias[2].n === 1, x.dias[2].n);
}
dash.setParams({ dforma: 'cartao' }); dp = dash.data('despesas');
confere('filtro Cartão só soma cartão (150)', dp.status === 'ok' && perto(dp.data[0].mesSel, 150), dp.status === 'ok' && dp.data[0].mesSel);
dash.setParams({ dforma: 'todas', carteira: 'Roberta' }); dp = dash.data('despesas');
confere('filtro Roberta (boleto 500 − estorno 50 = 450)', dp.status === 'ok' && perto(dp.data[0].mesSel, 450), dp.status === 'ok' && dp.data[0].mesSel);
dash.setParams({ carteira: 'Beatriz' }); dp = dash.data('despesas');
confere('Beatriz sem dados mostra aviso', dp.status === 'ok' && dp.data[0].vazio && dp.data[0].soBeatriz, '');

if (falhas) { log(falhas + ' teste(s) falharam'); if (isNode) process.exit(1); else throw new Error('falhou'); }
log('todos os testes passaram');
