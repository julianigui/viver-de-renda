# Viver de renda — instruções para o Claude

Painel pessoal de investimentos e custo de vida do Gui. Responda sempre em português, simples e direto, com passo a passo.

## Regra principal
Cada melhoria pedida é implantada de ponta a ponta, sem pedir ao Gui para fazer nada:
1. mudar o código e/ou o banco;
2. testar localmente (página abre sem erro de JavaScript, números conferem);
3. `git commit` + `git push` na `main` (o GitHub Actions roda os testes e só publica no Pages se passarem, em ~1–2 min; se falhar, o site continua na versão anterior);
4. conferir o site publicado e avisar em 2–3 linhas o que mudou.
Só pare para perguntar se a decisão não puder ser desfeita (apagar dados, mexer em dinheiro, mudar quem tem acesso).

## Onde está cada coisa
- Site: https://julianigui.github.io/viver-de-renda/ (HTML/CSS/JS puro, sem build).
  - `js/config.js` — URL e chave pública do Supabase.
  - `js/runtime.js` — mini "dash" (calc/draw/params) e leitura das tabelas `inv_*`.
  - `js/calculos.js` — cálculos (ponte do patrimônio, caixa, cartões, dividendos).
  - `js/desenhos.js` — desenho de cada quadro.
  - `js/despesas.js` — aba Despesas (cálculo e desenho).
  - `js/graficos.js` — aba Gráficos (cálculo `graficos` e desenho com Chart.js).
- `js/ativos.js`: aba Ativos & IA (metas reais reconfiguráveis IPCA+8% / CPI+2% e recomendações reais via Edge Function `inv-ia-recomendar` ligada ao Gemini). Rentabilidade consolidada = ganho ÷ base mês a mês (igual ao quadro 7); inflação e meta só dos meses em que o ativo tem extrato.
- Custo de vida médio: sempre `window.vrCusto` (despesas.js); antes de o cartão estar completo usa a fatura paga.
  - `js/inicio.js` — login (Supabase Auth por senha), filtros e abas.
- Banco: Supabase, projeto `kszksajtuyvdvncdhevm` (use o conector Supabase / `execute_sql`; o shell não alcança supabase.co).
  - Tabelas `inv_*` (ver `db/schema.sql`). Leitura só para e-mails em `inv_acesso`; escrita só pelo servidor (conector).
  - `inv_fluxo` (conta corrente, dedupe por `ext_id`), `inv_cartao` (compras por fatura), `inv_posicoes`, `inv_lancamentos`, `inv_dividendos`, `inv_indices`, `inv_regras` (classificação), `inv_config`.
  - **Hora:** `inv_fluxo.hora` é UTC de verdade; `inv_cartao.hora` já é horário de Brasília, só rotulado como UTC (o Itaú manda assim). Não descontar 3h no cartão: use as linhas de `vrDespRows`, que já corrigem. O gatilho `inv_cartao_data_local` calcula `data`.
  - Views `inv_v_lancamentos` e `inv_v_resumo` (mesma lógica da aba Resumo da planilha).
- Planilha Google "Monitor de Investimentos Claude": agora é só cópia; o banco é a fonte oficial.
- Rotina diária (tarefa agendada "Prévia diária – Monitor de Investimentos"): puxa Open Finance (Belvo), grava no banco e copia para a planilha.
- O painel antigo (artefato do Claude) ainda existe; o site é o painel oficial.

## Cuidados
- Repositório é público: nunca commitar dados financeiros (JSON de dados está no `.gitignore`), senhas ou chaves secretas.
- Valores monetários em R$ com vírgula decimal; meses em `AAAA-MM`; no banco, `mes` = 1º dia do mês.
- Supabase devolve no máximo 1000 linhas por consulta: o site já pagina com `range()`.
