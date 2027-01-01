# Viver de renda — instruções para o Claude

Painel pessoal de investimentos e custo de vida do Gui. Responda sempre em português, simples e direto, com passo a passo.

## Regra principal
Cada melhoria pedida é implantada de ponta a ponta, sem pedir ao Gui para fazer nada:
1. mudar o código e/ou o banco;
2. testar localmente (página abre sem erro de JavaScript, números conferem);
3. abrir um **Pull Request** para `main` (com `<!-- AUTOR:CLAUDE -->` e labels `autor:claude` + `revisao:antigravity`) para a revisão cruzada automática com o Antigravity antes do merge/publicação no Pages;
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
  - `js/inicio.js` — login exclusivo por digital (passkey / WebAuthn via Edge Function `inv-webauthn`, sessão em memória por aba sem `localStorage`), modal de pareamento de aparelhos, filtros e abas.
- Banco: Supabase, projeto `kszksajtuyvdvncdhevm` (use o conector Supabase / `execute_sql`; o shell não alcança supabase.co).
  - Tabelas `inv_*` (ver `db/schema.sql` e `db/passkeys.sql`). Leitura só para e-mails em `inv_acesso` com sessão emitida por passkey (`inv_passkey_sessoes`); escrita só pelo servidor (conector). No primeiro acesso (ou recuperação quando não restar nenhum aparelho), o código inicial é inserido pelo servidor apenas como hash SHA-256 em `inv_passkey_codigos`.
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

---

## Revisão Cruzada Obrigatória (Antigravity ↔ Claude)

Antes de publicar qualquer função nova ou correção em `julianigui/viver-de-renda`, siga `REVISAO_CRUZADA.md`:

1. **Nunca faça push direto nem merge na `main`.** Crie uma branch e abra um **Pull Request** com `<!-- AUTOR:CLAUDE -->` no final da descrição e labels `autor:claude` + `revisao:antigravity`.
2. **Valide antes de abrir ou atualizar o PR:** `for f in js/*.js; do node --check "$f"; done && node tests/cards.test.js`.
3. **Ao revisar um PR do Antigravity (ou responder a `@claude`):**
   - Confira diff completo, segurança (repositório público — nunca commitar segredos, tokens ou dados pessoais) e regressões.
   - Responda em português claro no formato visual de `REVISAO_CRUZADA.md` (`### 🟠 Claude · Rodada N — ...` e `**Resumo:** ...`), encerrando OBRIGATORIAMENTE com um marcador:
     - `<!-- VEREDITO:CLAUDE:APROVADO -->`
     - `<!-- VEREDITO:CLAUDE:AJUSTES -->`
     - `<!-- VEREDITO:CLAUDE:PERGUNTA -->`
     - `<!-- VEREDITO:CLAUDE:RESPOSTA -->`
4. **Acesso visual:** o painel central deste repositório é a Issue `#1` (fixada na aba Issues). Se o PR tiver `precisa-humano` ou atingir 5 rodadas, pare e aguarde o dono.
