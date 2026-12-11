# Banco de dados (Supabase)

Tabelas (prefixo `inv_`), todas com RLS: só leitura, e só para e-mails cadastrados em `inv_acesso`.
Gravação só pelo servidor (Claude / scripts com a chave de serviço).

| Tabela | O que guarda |
|---|---|
| `inv_ativos` | Cada conta/ativo: titular, instituição, moeda, se entra no casal, alíquota de IR |
| `inv_lancamentos` | Saldo de cada conta por mês (extratos). `mes` = 1º dia do mês. `estimativa` = sem extrato |
| `inv_posicoes` | Posição por ativo dentro de cada conta (PDFs dos extratos) |
| `inv_indices` | IPCA, CPI-U e PTAX de fim de mês |
| `inv_fluxo` | Movimentos das contas correntes (Open Finance). `ext_id` evita duplicar |
| `inv_cartao` | Compras de cartão por fatura |
| `inv_dividendos` | Cada provento pago (FII, ações, fundos EUA) |
| `inv_regras` | Regras de classificação dos movimentos (regex → tipo/categoria) |
| `inv_config` | Parâmetros (ex.: orçamento mensal) |

Visões: `inv_v_lancamentos` (ganho, IR, base por conta/mês) e `inv_v_resumo` (por titular·moeda·mês, em R$),
com a mesma conta que a aba Resumo da planilha antiga.

O esquema completo está em `schema.sql`.
