# Categoria manual por fornecedor (lápis na aba Despesas)

- `inv_fornecedor(descricao)`: função que agrupa descrições parecidas (tira prefixos PIX/boleto/IFD*, datas, códigos e "(US$ …)"; fica com as 3 primeiras palavras).
- Colunas geradas `fornecedor` em `inv_fluxo` e `inv_cartao`.
- Tabela `inv_cat_manual (fornecedor, categoria, alterado_por, alterado_em, linhas)`: escolhas feitas no painel.
- `inv_recategorizar(fornecedores[], categoria)`: chamada pelo lápis; só quem passa em `inv_autorizado()`; muda a categoria das despesas (conta tipo Despesa; cartão com valor > 0 e fora Estorno) e grava a escolha.
- Gatilhos `inv_fluxo_cat_manual` e `inv_cartao_cat_manual` (before insert): lançamento novo de fornecedor editado entra com a categoria escolhida.
- Subgrupo: `inv_cartao.item` (novo) e `inv_cat_manual.item`; `inv_recategorizar(fornecedores[], categoria, item)` grava categoria e subgrupo; gatilhos aplicam os dois nos lançamentos novos. Item vazio = mostra o nome do fornecedor.
- Lançamentos da conta sem subgrupo foram completados pela regra de `inv_regras` que os classificou (ex.: Olivia → Diarista/funcionários).
- 19/12: categorias juntadas: Viagens + Lazer = "Viagens/Lazer"; Carro + Transporte = "Carro/Transporte"; Presentes → "Compras/Vestuário". Tabela `inv_cat_alias (de, para)` guarda esse de-para; o gatilho e o `inv_recategorizar` traduzem nomes antigos (inclusive "Saúde" → "Saúde/Beleza"), então a rotina pode continuar mandando os nomes antigos.
