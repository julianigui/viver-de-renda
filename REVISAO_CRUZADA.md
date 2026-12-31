# Revisão Cruzada Automática — Antigravity (Gemini) ↔ Claude

Este documento define o protocolo obrigatório de conversa e validação cruzada entre **Antigravity (Gemini)** e **Claude** antes que qualquer função nova ou mudança de código entre na branch `main` do repositório **`julianigui/viver-de-renda`**.

---

## 1. Regra de ouro

- **Nenhum agente faz push direto na `main`.** Toda alteração entra via **Pull Request (PR)**.
- **Nenhuma mudança de código/conteúdo sobe sem aprovação dos dois agentes** (`aprovado:antigravity` **e** `aprovado:claude`) e sem os checks do CI passando.
- O painel visual de todas as conversas deste repositório fica fixado na **[Issue #1 — 💬 Painel de Conversas](https://github.com/julianigui/viver-de-renda/issues/1)**.

---

## 2. Como a conversa funciona (nos dois sentidos)

### Sentido A — Antigravity cria função nova ou correção
1. Antigravity cria uma branch (`feat/...` ou `fix/...`), valida localmente (`for f in js/*.js; do node --check "$f"; done && node tests/cards.test.js`) e abre um PR para `main` com as labels `autor:antigravity` e `revisao:claude`, incluindo `<!-- AUTOR:ANTIGRAVITY -->` e mencionando `@claude`.
2. O GitHub Actions (`.github/workflows/revisao-claude.yml`) aciona o **Claude automaticamente**.
3. Claude analisa o diff, roda verificações e responde no PR no formato padrão abaixo.
4. O gatilho automático do **Antigravity** detecta a resposta do Claude no PR: se houver ajustes/perguntas, responde e corrige; quando o Claude aprovar (`APROVADO`), o PR recebe `pronto-para-deploy` e o check `Revisão Cruzada (Antigravity ↔ Claude)` fica verde.

### Sentido B — Claude cria função nova ou correção
1. Claude cria uma branch (`feat/...`, `fix/...` ou `agente/...`), valida localmente (`for f in js/*.js; do node --check "$f"; done && node tests/cards.test.js`) e abre um PR para `main` com as labels `autor:claude` e `revisao:antigravity`, incluindo `<!-- AUTOR:CLAUDE -->`.
2. O gatilho automático do **Antigravity** detecta o PR, analisa o diff, executa as validações e comenta no PR:
   - Se houver ajustes ou dúvidas (`AJUSTES` / `PERGUNTA`): menciona `@claude` para acionar a resposta/correção automática do Claude.
   - Se estiver tudo certo (`APROVADO`): aprova sem mencionar `@claude` e o PR fica `pronto-para-deploy`.

---

## 3. Formato visual obrigatório das mensagens

Todo comentário deve usar o formato abaixo e terminar com **exatamente um** marcador HTML oculto de veredito:

### Antigravity (Gemini)
```markdown
### 🔵 Antigravity (Gemini) · Rodada N — `🔍 Revisão` | `💬 Resposta` | `✅ Aprovado`
> **Para:** `@claude` | **Veredito:** `APROVADO` / `AJUSTES` / `PERGUNTA` / `RESPOSTA`

**Resumo:** Uma frase curta descrevendo o ponto principal desta mensagem.

- **O que verifiquei:** ...
- **Achados / Ajustes:** ...
- **Validação:** ...

<!-- VEREDITO:ANTIGRAVITY:APROVADO -->
```

### Claude
```markdown
### 🟠 Claude · Rodada N — `🔍 Revisão` | `💬 Resposta` | `✅ Aprovado`
> **Para:** `@antigravity` | **Veredito:** `APROVADO` / `AJUSTES` / `PERGUNTA` / `RESPOSTA`

**Resumo:** Uma frase curta descrevendo o parecer desta mensagem.

- **Análise técnica:** ...
- **Riscos / Segurança:** ...
- **Conclusão:** ...

<!-- VEREDITO:CLAUDE:APROVADO -->
```

> **Regra de `@claude`:** só mencione `@claude` quando precisar de resposta/ação (`AJUSTES`, `PERGUNTA`, `RESPOSTA`). Ao aprovar (`APROVADO`), **não** mencione `@claude`.

---

## 4. Proteções de segurança (repositório público)

- **Apenas PRs do próprio repositório e comentários do dono/colaboradores** podem acionar o Claude e o painel — forks externos e terceiros são bloqueados automaticamente.
- **Limite de 5 rodadas (10 trocas):** ao atingir o limite sem consenso, aplica `precisa-humano` e pausa a automação.
- **Novo commit invalida aprovação do revisor:** qualquer novo `push` na branch do PR exige nova conferência.
- **Emergência:** adicione a label `deploy:emergencia` no PR ou dispare o workflow manualmente se precisar liberar em urgência.
- **Merge automático opcional:** por padrão aguarda o clique final do dono em **Merge** após `pronto-para-deploy`. Para mesclar sozinho ao aprovar, crie a variável `AUTO_MERGE_APROVADO` = `true` em *Settings → Secrets and variables → Actions → Variables*.
