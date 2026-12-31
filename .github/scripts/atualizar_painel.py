#!/usr/bin/env python3
"""Sincroniza labels de revisão cruzada e atualiza o painel visual de conversas (PR + Issue central)."""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

PAINEL_MARKER = "<!-- PAINEL-CONVERSA-AGENTES -->"
VERDICT_RE = re.compile(
    r"<!--\s*VEREDITO:(CLAUDE|ANTIGRAVITY):(APROVADO|AJUSTES|PERGUNTA|RESPOSTA)\s*-->",
    re.IGNORECASE,
)
SUMMARY_RE = re.compile(r"\*\*Resumo(?:\s*\([^)]*\))?:\*\*\s*(.+)", re.IGNORECASE)
MAX_TROCAS = 10  # 5 rodadas completas (ida e volta)
BRT = timezone(timedelta(hours=-3))
# Robôs do GitHub Actions e por quem falam. Pessoas não conseguem criar login com "[bot]".
# O Gemini comenta com o token do próprio workflow (github-actions); o Claude, pelo app dele.
BOTS = {"claude[bot]": {"CLAUDE"}, "github-actions[bot]": {"CLAUDE", "ANTIGRAVITY"}}
BOT_PAINEL = "github-actions[bot]"
# Guardado no comentário do painel: em qual commit cada fala foi feita ({id da fala: sha}).
COMMITS_RE = re.compile(r"<!-- FALAS-COMMITS:(\{.*?\}) -->")


def api_request(method: str, path: str, token: str, payload: dict | list | None = None):
    url = f"https://api.github.com{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "lembretes-whatsapp-painel-agentes",
            **({"Content-Type": "application/json"} if data is not None else {}),
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"GitHub API {method} {path} -> HTTP {exc.code}: {body}") from exc


def fmt_brt(iso_ts: str | None) -> str:
    if not iso_ts:
        return "—"
    dt = datetime.fromisoformat(iso_ts.replace("Z", "+00:00")).astimezone(BRT)
    return dt.strftime("%d/%m %H:%M")


def extrair_resumo(body: str) -> str:
    m = SUMMARY_RE.search(body)
    if m:
        resumo = m.group(1).strip()
    else:
        linhas = []
        for raw in body.splitlines():
            line = raw.strip()
            if (
                not line
                or line.startswith("#")
                or line.startswith(">")
                or line.startswith("<!--")
                or line.startswith("```")
            ):
                continue
            linhas.append(line)
            if len(linhas) >= 1:
                break
        resumo = linhas[0] if linhas else "Comentário registrado"
    resumo = re.sub(r"\s+", " ", resumo).replace("|", "\\|")
    return resumo[:117] + "..." if len(resumo) > 120 else resumo


def agentes_permitidos(user: dict | None, repo: str) -> set[str]:
    """Em nome de quais agentes esta conta pode falar.

    O dono do repositório publica pelos dois agentes; os robôs do Actions, conforme BOTS.
    Qualquer outra conta não fala por nenhum (em repositório público, todos podem comentar).
    """
    login = ((user or {}).get("login") or "").lower()
    if login and login == repo.split("/")[0].lower():
        return {"CLAUDE", "ANTIGRAVITY"}
    return BOTS.get(login, set())


def detectar_autor_pr(pr: dict, labels: set[str], repo: str) -> str | None:
    if "autor:claude" in labels:
        return "CLAUDE"
    if "autor:antigravity" in labels:
        return "ANTIGRAVITY"
    # A autoria já conta como aprovação do agente: texto, branch e labels de PR alheio não valem.
    if not agentes_permitidos(pr.get("user"), repo):
        return None
    branch = pr.get("head", {}).get("ref", "")
    body = pr.get("body") or ""
    login = ((pr.get("user") or {}).get("login") or "").lower()
    if branch.startswith("agente/") or "<!-- AUTOR:CLAUDE -->" in body or login == "claude[bot]":
        return "CLAUDE"
    if "<!-- AUTOR:ANTIGRAVITY -->" in body or "revisao:claude" in labels:
        return "ANTIGRAVITY"
    return None


def parse_mensagens(comments: list[dict], repo: str) -> list[dict]:
    mensagens = []
    for c in comments:
        body = c.get("body") or ""
        if PAINEL_MARKER in body:
            continue
        permitidos = agentes_permitidos(c.get("user"), repo)
        if not permitidos:
            continue
        user_login = ((c.get("user") or {}).get("login") or "").lower()
        m = VERDICT_RE.search(body)
        if m:
            agente = m.group(1).upper()
            veredito = m.group(2).upper()
        elif user_login == "claude[bot]" or body.lstrip().startswith("### 🟠 Claude"):
            agente = "CLAUDE"
            veredito = "COMENTARIO"
        elif body.lstrip().startswith("### 🔵 Antigravity"):
            agente = "ANTIGRAVITY"
            veredito = "COMENTARIO"
        else:
            continue
        if agente not in permitidos:
            continue
        mensagens.append(
            {
                "id": c.get("id"),
                "agente": agente,
                "veredito": veredito,
                "resumo": extrair_resumo(body),
                "created_at": c.get("created_at"),
                "html_url": c.get("html_url"),
            }
        )
    return mensagens


def achar_painel(comments: list[dict]) -> dict | None:
    return next(
        (
            c
            for c in comments
            if PAINEL_MARKER in (c.get("body") or "")
            and ((c.get("user") or {}).get("login") or "").lower() == BOT_PAINEL
        ),
        None,
    )


def marcar_commits(mensagens: list[dict], painel: dict | None, head_sha: str, head_data: str) -> dict[str, str]:
    """Liga cada fala ao commit que ela revisou e marca em msg["atual"] se ainda é o último.

    Fala já registrada mantém o commit; fala nova vale para o último commit só se for posterior a ele.
    """
    m = COMMITS_RE.search((painel or {}).get("body") or "")
    antes = json.loads(m.group(1)) if m else {}
    commits = {}
    for msg in mensagens:
        chave = str(msg["id"])
        if chave not in antes:
            antes[chave] = head_sha if (msg["created_at"] or "") >= head_data else ""
        commits[chave] = antes[chave]
        msg["atual"] = commits[chave] == head_sha
    return commits


def data_do_commit(repo: str, sha: str, token: str) -> str:
    return api_request("GET", f"/repos/{repo}/commits/{sha}", token)["commit"]["committer"]["date"]


def calcular_estado_labels(
    autor: str | None,
    labels_atuais: set[str],
    mensagens: list[dict],
) -> tuple[set[str], dict]:
    gerenciadas = {
        "autor:claude",
        "autor:antigravity",
        "revisao:claude",
        "revisao:antigravity",
        "aprovado:claude",
        "aprovado:antigravity",
        "pronto-para-deploy",
        "precisa-humano",
    }
    outras = labels_atuais - gerenciadas
    novas = set(outras)

    if autor == "CLAUDE":
        novas.add("autor:claude")
    elif autor == "ANTIGRAVITY":
        novas.add("autor:antigravity")

    aprov_claude = autor == "CLAUDE"
    aprov_agy = autor == "ANTIGRAVITY"
    vez: str | None = (
        "ANTIGRAVITY" if autor == "CLAUDE" else "CLAUDE" if autor == "ANTIGRAVITY" else "AMBOS"
    )

    for msg in mensagens:
        ag = msg["agente"]
        v = msg["veredito"]
        # Aprovação dada antes do último commit não vale: o revisor precisa conferir o código final
        if v == "APROVADO" and not msg["atual"]:
            if ag == "CLAUDE":
                aprov_claude = autor == "CLAUDE"
            else:
                aprov_agy = autor == "ANTIGRAVITY"
            if autor is None and not (aprov_claude or aprov_agy):
                vez = "AMBOS"
            elif ag != autor:
                vez = ag
            continue
        if ag == "CLAUDE":
            if v == "APROVADO":
                aprov_claude = True
                vez = None if aprov_agy else "ANTIGRAVITY"
            elif v in ("AJUSTES", "PERGUNTA"):
                aprov_claude = False
                vez = "ANTIGRAVITY"
            elif v == "RESPOSTA":
                aprov_claude = autor == "CLAUDE"
                vez = "ANTIGRAVITY"
            elif v == "COMENTARIO" and autor == "ANTIGRAVITY":
                vez = "ANTIGRAVITY"
        elif ag == "ANTIGRAVITY":
            if v == "APROVADO":
                aprov_agy = True
                vez = None if aprov_claude else "CLAUDE"
            elif v in ("AJUSTES", "PERGUNTA"):
                aprov_agy = False
                vez = "CLAUDE"
            elif v == "RESPOSTA":
                aprov_agy = autor == "ANTIGRAVITY"
                vez = "CLAUDE"
            elif v == "COMENTARIO" and autor == "CLAUDE":
                vez = "CLAUDE"

    precisa_humano = "precisa-humano" in labels_atuais or (
        len(mensagens) >= MAX_TROCAS and not (aprov_claude and aprov_agy)
    )

    if aprov_claude:
        novas.add("aprovado:claude")
    if aprov_agy:
        novas.add("aprovado:antigravity")

    if precisa_humano:
        novas.add("precisa-humano")
        vez = "HUMANO"
    elif aprov_claude and aprov_agy:
        novas.add("pronto-para-deploy")
        vez = "PRONTO"
    else:
        if vez in ("CLAUDE", "AMBOS"):
            novas.add("revisao:claude")
        if vez in ("ANTIGRAVITY", "AMBOS"):
            novas.add("revisao:antigravity")

    rodada_atual = min((len(mensagens) + 1) // 2, 5)
    meta = {
        "autor": autor or "HUMANO",
        "aprov_claude": aprov_claude,
        "aprov_agy": aprov_agy,
        "vez": vez or "PRONTO",
        "precisa_humano": precisa_humano,
        "pronto": aprov_claude and aprov_agy and not precisa_humano,
        "rodada": rodada_atual,
        "total_mensagens": len(mensagens),
    }
    return novas, meta


def badge_agente(agente: str) -> str:
    if agente == "CLAUDE":
        return "🟠 Claude"
    if agente == "ANTIGRAVITY":
        return "🔵 Antigravity"
    return "👤 Humano"


def badge_veredito(veredito: str) -> str:
    return {
        "APROVADO": "✅ Aprovado",
        "AJUSTES": "🛠️ Ajustes",
        "PERGUNTA": "❓ Pergunta",
        "RESPOSTA": "💬 Resposta",
        "COMENTARIO": "💬 Comentário",
    }.get(veredito, veredito)


def render_painel_pr(
    pr: dict, meta: dict, mensagens: list[dict], issue_painel_url: str | None, commits: dict[str, str]
) -> str:
    estado_pr = pr.get("state", "open")
    merged = bool(pr.get("merged_at"))

    if merged:
        status_geral = "🚀 **MERGEADO / DEPLOYADO**"
        ativo = "M"
    elif estado_pr != "open":
        status_geral = "⚪ **PR FECHADO**"
        ativo = "A"
    elif meta["precisa_humano"]:
        status_geral = "🔴 **PAUSADO — DECISÃO HUMANA NECESSÁRIA**"
        ativo = "H"
    elif meta["pronto"]:
        status_geral = "🟢 **CONSENSO ALCANÇADO — PRONTO PARA DEPLOY**"
        ativo = "D"
    elif meta["vez"] == "CLAUDE":
        status_geral = "🟠 **AGUARDANDO CLAUDE**"
        ativo = "C"
    elif meta["vez"] == "ANTIGRAVITY":
        status_geral = "🔵 **AGUARDANDO ANTIGRAVITY**"
        ativo = "G"
    else:
        status_geral = "🟡 **AGUARDANDO REVISÃO CRUZADA**"
        ativo = "C"

    mermaid_lines = [
        "```mermaid",
        "flowchart LR",
        '  A["📝 PR Aberto"] --> C["🟠 Revisão Claude"]',
        '  C <--> G["🔵 Revisão Antigravity"]',
        '  G --> D["✅ Consenso"]',
        '  D --> M["🚀 Deploy VPS"]',
    ]
    if ativo == "H":
        mermaid_lines.append('  G -.-> H["👤 Decisão Humana"]')
        mermaid_lines.append("  style H fill:#dc2626,color:#fff,stroke:#991b1b")
    else:
        cor = {"C": "#d97706", "G": "#1d76db", "D": "#16a34a", "M": "#059669"}.get(ativo, "#475569")
        mermaid_lines.append(f"  style {ativo} fill:{cor},color:#fff,stroke:#111827")
    mermaid_lines.append("```")

    linhas = [
        PAINEL_MARKER,
        f"<!-- FALAS-COMMITS:{json.dumps(commits)} -->",
        "## 💬 Painel da Conversa — Antigravity ↔ Claude",
        "",
        f"**Status atual:** {status_geral}",
        "",
        *mermaid_lines,
        "",
        "| Campo | Estado |",
        "| --- | --- |",
        f"| **Autor do PR** | {badge_agente(meta['autor'])} |",
        f"| **🔵 Antigravity (Gemini)** | {'✅ Aprovado' if meta['aprov_agy'] else '⏳ Pendente'} |",
        f"| **🟠 Claude** | {'✅ Aprovado' if meta['aprov_claude'] else '⏳ Pendente'} |",
        f"| **Rodadas** | `{meta['rodada']} / 5` (`{meta['total_mensagens']}` mensagens) |",
        "",
        "### 🗂️ Linha do Tempo da Conversa",
        "",
    ]

    if not mensagens:
        linhas.append("_Nenhuma resposta registrada ainda. Aguardando a primeira revisão automática._")
    else:
        linhas.append("| # | Agente | Veredito | Resumo | Horário | Link |")
        linhas.append("| :---: | --- | --- | --- | :---: | :---: |")
        for idx, msg in enumerate(mensagens, start=1):
            linhas.append(
                f"| {idx} | {badge_agente(msg['agente'])} | {badge_veredito(msg['veredito'])}"
                f"{' (commit anterior)' if msg['veredito'] == 'APROVADO' and not msg['atual'] else ''} "
                f"| {msg['resumo']} | {fmt_brt(msg['created_at'])} | [Abrir]({msg['html_url']}) |"
            )

    agora = datetime.now(BRT).strftime("%d/%m/%Y às %H:%M (BRT)")
    rodape = f"\n---\n<sub>Atualizado automaticamente em {agora}"
    if issue_painel_url:
        rodape += f" · [Ver Painel Central de todas as conversas]({issue_painel_url})"
    rodape += "</sub>"
    linhas.append(rodape)
    return "\n".join(linhas)



def eh_pr_rotina(labels: set[str]) -> bool:
    """Identifica PRs abertos por rotinas agendadas (ex.: rotina:disponibilidade, rotina:cybersec)."""
    return any(lbl.strip().lower().startswith("rotina:") for lbl in labels)


def auto_merge_permitido(auto_merge: bool, pr: dict, meta: dict, labels: set[str]) -> bool:
    """PRs de rotinas agendadas nunca entram por auto-merge; exigem clique humano final."""
    if not auto_merge or pr.get("state") != "open" or not meta.get("pronto") or pr.get("draft"):
        return False
    if eh_pr_rotina(labels):
        return False
    return True


def sincronizar_pr(
    repo: str,
    token: str,
    pr_number: int,
    issue_painel_url: str | None,
    auto_merge: bool,
) -> None:
    pr = api_request("GET", f"/repos/{repo}/pulls/{pr_number}", token)
    comments = api_request("GET", f"/repos/{repo}/issues/{pr_number}/comments?per_page=100", token)
    labels_atuais = {lbl["name"] for lbl in pr.get("labels", [])}
    autor = detectar_autor_pr(pr, labels_atuais, repo)
    mensagens = parse_mensagens(comments, repo)
    painel_existente = achar_painel(comments)
    head_sha = pr["head"]["sha"]
    commits = marcar_commits(mensagens, painel_existente, head_sha, data_do_commit(repo, head_sha, token))

    novas_labels, meta = calcular_estado_labels(autor, labels_atuais, mensagens)
    if pr.get("state") == "open" and novas_labels != labels_atuais:
        api_request(
            "PUT",
            f"/repos/{repo}/issues/{pr_number}/labels",
            token,
            {"labels": sorted(novas_labels)},
        )

    corpo_painel = render_painel_pr(pr, meta, mensagens, issue_painel_url, commits)
    if painel_existente:
        if (painel_existente.get("body") or "").strip() != corpo_painel.strip():
            api_request(
                "PATCH",
                f"/repos/{repo}/issues/comments/{painel_existente['id']}",
                token,
                {"body": corpo_painel},
            )
        painel_url = painel_existente.get("html_url") or pr.get("html_url")
    else:
        criado = api_request(
            "POST",
            f"/repos/{repo}/issues/{pr_number}/comments",
            token,
            {"body": corpo_painel},
        )
        painel_url = (criado or {}).get("html_url") or pr.get("html_url")

    # Publica status oficial no PR para visualização imediata na caixa de checks
    if pr.get("state") == "open":
        head_sha = pr["head"]["sha"]
        emergencia = "deploy:emergencia" in novas_labels
        if emergencia:
            st_state = "success"
            st_desc = "Liberado por deploy:emergencia"
        elif meta["precisa_humano"]:
            st_state = "failure"
            st_desc = "Pausado: limite de 5 rodadas — decisão humana necessária"
        elif meta["pronto"]:
            st_state = "success"
            if eh_pr_rotina(novas_labels | labels_atuais):
                st_desc = "Aprovado por Antigravity e Claude — PR de rotina aguarda merge manual"
            else:
                st_desc = "Aprovado por Antigravity e Claude — pronto para deploy!"
        elif meta["vez"] == "CLAUDE":
            st_state = "pending"
            st_desc = f"Rodada {meta['rodada']}/5 — aguardando resposta do Claude"
        elif meta["vez"] == "ANTIGRAVITY":
            st_state = "pending"
            st_desc = f"Rodada {meta['rodada']}/5 — aguardando resposta do Antigravity"
        else:
            st_state = "pending"
            st_desc = "Aguardando revisão cruzada (Antigravity ↔ Claude)"

        try:
            api_request(
                "POST",
                f"/repos/{repo}/statuses/{head_sha}",
                token,
                {
                    "state": st_state,
                    "context": "Revisão Cruzada (Antigravity ↔ Claude)",
                    "description": st_desc[:140],
                    "target_url": painel_url,
                },
            )
        except RuntimeError as exc:
            print(f"Aviso ao publicar commit status: {exc}", file=sys.stderr)

    if auto_merge_permitido(auto_merge, pr, meta, novas_labels | labels_atuais):
        head_sha = pr["head"]["sha"]
        runs = api_request("GET", f"/repos/{repo}/commits/{head_sha}/check-runs", token)
        check_runs = [r for r in runs.get("check_runs", []) if r.get("name") != "atualizar-painel"]
        testes_ok = bool(check_runs) and all(r.get("conclusion") == "success" for r in check_runs)
        if testes_ok:
            try:
                api_request(
                    "PUT",
                    f"/repos/{repo}/pulls/{pr_number}/merge",
                    token,
                    {
                        "merge_method": "merge",
                        "commit_title": f"Merge PR #{pr_number}: {pr['title']} (aprovado por Antigravity + Claude)",
                    },
                )
            except RuntimeError as exc:
                print(f"Auto-merge não pôde ser concluído agora: {exc}", file=sys.stderr)


def encontrar_issue_painel(repo: str, token: str) -> dict | None:
    issues = api_request("GET", f"/repos/{repo}/issues?labels=painel-agentes&state=open&per_page=5", token)
    return issues[0] if issues else None


def atualizar_issue_central(
    repo: str, token: str, claude_configurado: bool, gemini_configurado: bool = False
) -> str | None:
    issue = encontrar_issue_painel(repo, token)
    if not issue:
        issue = api_request(
            "POST",
            f"/repos/{repo}/issues",
            token,
            {
                "title": "💬 Painel de Conversas — Antigravity ↔ Claude",
                "labels": ["painel-agentes"],
                "body": "Inicializando painel...",
            },
        )

    prs_abertos = api_request("GET", f"/repos/{repo}/pulls?state=open&sort=updated&direction=desc&per_page=20", token)
    prs_fechados = api_request(
        "GET", f"/repos/{repo}/pulls?state=closed&sort=updated&direction=desc&per_page=10", token
    )

    agora = datetime.now(BRT).strftime("%d/%m/%Y às %H:%M (BRT)")
    saude_gemini = (
        "✅ **Ativo por evento** (`GEMINI_API_KEY` configurado — roda somente quando há PR/comentário novo)"
        if gemini_configurado
        else "⚠️ **Aguardando ativação única** — adicione `GEMINI_API_KEY` (Google AI Studio) em *Settings → Secrets → Actions*"
    )
    saude_claude = (
        "✅ **Ativo por evento** (`CLAUDE_CODE_OAUTH_TOKEN` ou `ANTHROPIC_API_KEY` configurado)"
        if claude_configurado
        else "⚠️ **Aguardando ativação única** — instale o [Claude GitHub App](https://github.com/apps/claude) e adicione `CLAUDE_CODE_OAUTH_TOKEN` (ou `ANTHROPIC_API_KEY`) em *Settings → Secrets → Actions*"
    )

    linhas = [
        "# 💬 Painel Central de Conversas — Antigravity ↔ Claude",
        "",
        "Acompanhe aqui todas as conversas e aprovações cruzadas antes de cada publicação na branch `main`.",
        "",
        f"- **🔵 Antigravity / Gemini (GitHub Actions):** {saude_gemini}",
        f"- **🟠 Claude (GitHub Actions):** {saude_claude}",
        f"- **📖 Protocolo completo:** [`REVISAO_CRUZADA.md`](https://github.com/{repo}/blob/main/REVISAO_CRUZADA.md)",
        "",
        "---",
        "",
        "## 🔄 Conversas em Andamento (PRs Abertos)",
        "",
    ]

    if not prs_abertos:
        linhas.append("_Nenhuma conversa ativa no momento — todos os PRs foram concluídos._")
    else:
        linhas.append("| PR | Título | Autor | Status / Vez | Rodadas | Última Fala |")
        linhas.append("| :---: | --- | --- | --- | :---: | --- |")
        for pr in prs_abertos:
            num = pr["number"]
            comments = api_request("GET", f"/repos/{repo}/issues/{num}/comments?per_page=100", token)
            labels = {lbl["name"] for lbl in pr.get("labels", [])}
            autor = detectar_autor_pr(pr, labels, repo)
            msgs = parse_mensagens(comments, repo)
            sha = pr["head"]["sha"]
            marcar_commits(msgs, achar_painel(comments), sha, data_do_commit(repo, sha, token))
            _, meta = calcular_estado_labels(autor, labels, msgs)

            if meta["precisa_humano"]:
                st = "🔴 Precisa humano"
            elif meta["pronto"]:
                st = "🟢 Pronto p/ deploy"
            elif meta["vez"] == "CLAUDE":
                st = "🟠 Vez do Claude"
            elif meta["vez"] == "ANTIGRAVITY":
                st = "🔵 Vez do Antigravity"
            else:
                st = "🟡 Em revisão"

            if msgs:
                ult = msgs[-1]
                ultima_fala = f"[{badge_agente(ult['agente'])}: {ult['resumo']}]({ult['html_url']})"
            else:
                ultima_fala = f"[Abrir PR #{num}]({pr['html_url']})"

            titulo = pr["title"].replace("|", "\\|")
            linhas.append(
                f"| [#{num}]({pr['html_url']}) | {titulo} | {badge_agente(meta['autor'])} "
                f"| {st} | `{meta['rodada']}/5` | {ultima_fala} |"
            )

    linhas.extend(["", "---", "", "## ✅ Últimas Conversas Concluídas", ""])
    if not prs_fechados:
        linhas.append("_Nenhum PR concluído ainda._")
    else:
        linhas.append("| PR | Título | Resultado | Atualizado em |")
        linhas.append("| :---: | --- | :---: | :---: |")
        for pr in prs_fechados[:8]:
            num = pr["number"]
            labels = {lbl["name"] for lbl in pr.get("labels", [])}
            merged = bool(pr.get("merged_at"))
            if merged and "aprovado:claude" in labels and "aprovado:antigravity" in labels:
                res = "🚀 Mergeado (Revisão Cruzada ✅)"
            elif merged:
                res = "🚀 Mergeado"
            else:
                res = "⚪ Fechado"
            titulo = pr["title"].replace("|", "\\|")
            linhas.append(
                f"| [#{num}]({pr['html_url']}) | {titulo} | {res} | {fmt_brt(pr.get('updated_at'))} |"
            )

    linhas.append(f"\n---\n<sub>Painel atualizado automaticamente em {agora}.</sub>")
    novo_corpo = "\n".join(linhas)
    if (issue.get("body") or "").strip() != novo_corpo.strip():
        api_request("PATCH", f"/repos/{repo}/issues/{issue['number']}", token, {"body": novo_corpo})
    return issue.get("html_url")


def main() -> int:
    token = os.environ.get("GITHUB_TOKEN", "")
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    if not token or not repo:
        print("GITHUB_TOKEN e GITHUB_REPOSITORY são obrigatórios.", file=sys.stderr)
        return 1

    pr_raw = os.environ.get("PR_NUMBER", "").strip()
    claude_ok = os.environ.get("CLAUDE_CONFIGURADO", "false").lower() == "true"
    gemini_ok = os.environ.get("GEMINI_CONFIGURADO", "false").lower() == "true"
    auto_merge = os.environ.get("AUTO_MERGE_APROVADO", "false").lower() == "true"

    issue = encontrar_issue_painel(repo, token)
    issue_url = issue.get("html_url") if issue else None

    if pr_raw.isdigit():
        sincronizar_pr(repo, token, int(pr_raw), issue_url, auto_merge)

    atualizar_issue_central(repo, token, claude_ok, gemini_ok)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
