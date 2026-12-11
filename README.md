# Viver de renda — painel

Painel de patrimônio, renda passiva e custo de vida, com login.

- `index.html`, `css/`, `js/` — o site (estático). Lê os dados do Supabase depois do login.
- `db/` — esquema do banco. Nenhum dado pessoal fica neste repositório.

## Como funciona
1. Os dados ficam no Supabase (tabelas `inv_*`), protegidos por RLS: só e-mails em `inv_acesso` leem.
2. Todo mês: extratos (PDF) e Open Finance entram no banco pelo Claude; as regras de categoria ficam em `inv_regras`.
3. A planilha Google vira uma cópia só de leitura, gerada a partir do banco.

## Acesso
Primeiro acesso: na tela de login, "Primeiro acesso: criar senha", confirmar pelo e-mail e entrar.
