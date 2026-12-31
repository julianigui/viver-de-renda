#!/usr/bin/env python3
"""Testes do painel: quem pode falar e para qual commit cada aprovação vale (dados sintéticos)."""

import importlib.util
import pathlib
import sys

sys.dont_write_bytecode = True
_spec = importlib.util.spec_from_file_location(
    "atualizar_painel", pathlib.Path(__file__).with_name("atualizar_painel.py")
)
painel = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(painel)

REPO = "dono/projeto"
falhas = []


def conferir(nome, ok):
    print(("ok    " if ok else "FALHA ") + nome)
    if not ok:
        falhas.append(nome)


def fala(login, agente, veredito="APROVADO", id=1, quando="2026-01-01T12:00:00Z"):
    return {"id": id, "created_at": quando, "user": {"login": login}, "body": f"**Resumo:** teste\n\n<!-- VEREDITO:{agente}:{veredito} -->"}


def pr(login, body="", branch="feat/x"):
    return {"user": {"login": login}, "body": body, "head": {"ref": branch}}


def estado(p, comentarios, labels=(), painel_gh=None, sha="A", data="2026-01-01T10:00:00Z"):
    labels = set(labels)
    autor = painel.detectar_autor_pr(p, labels, REPO)
    msgs = painel.parse_mensagens(comentarios, REPO)
    painel.marcar_commits(msgs, painel_gh, sha, data)
    return painel.calcular_estado_labels(autor, labels, msgs)


def painel_com(commits, login="github-actions[bot]"):
    corpo = painel.PAINEL_MARKER + "\n<!-- FALAS-COMMITS:" + painel.json.dumps(commits) + " -->"
    return painel.achar_painel([{"user": {"login": login}, "body": corpo}])


MARCA = "<!-- AUTOR:CLAUDE -->"
do_claude = pr("dono", MARCA)

# Fluxo normal continua igual
novas, meta = estado(do_claude, [fala("dono", "ANTIGRAVITY")])
conferir("dono aprova pelo Antigravity: pronto para deploy", meta["pronto"] and "pronto-para-deploy" in novas)
do_agy = pr("dono", "<!-- AUTOR:ANTIGRAVITY -->")
conferir("claude[bot] aprova PR do Antigravity", estado(do_agy, [fala("claude[bot]", "CLAUDE")])[1]["pronto"])
conferir("github-actions[bot] fala pelo Claude", estado(do_agy, [fala("github-actions[bot]", "CLAUDE")])[1]["pronto"])
conferir("Gemini (github-actions[bot]) aprova pelo Antigravity",
         estado(do_claude, [fala("github-actions[bot]", "ANTIGRAVITY")])[1]["pronto"])
conferir("login do dono não depende de maiúsculas", len(painel.parse_mensagens([fala("Dono", "CLAUDE")], REPO)) == 1)
conferir("ajustes do dono tiram a aprovação",
         not estado(do_claude, [fala("dono", "ANTIGRAVITY"), fala("dono", "ANTIGRAVITY", "AJUSTES")])[1]["pronto"])
conferir("branch agente/ do dono é do Claude", painel.detectar_autor_pr(pr("dono", branch="agente/x"), set(), REPO) == "CLAUDE")

# Contas de fora não aprovam nem interferem
for login in ("estranho", "claude-fa", "dono2", "projeto"):
    conferir(f"aprovação de '{login}' é ignorada", not estado(do_claude, [fala(login, "ANTIGRAVITY")])[1]["pronto"])
conferir("ajustes de estranho não derrubam aprovação",
         estado(do_claude, [fala("dono", "ANTIGRAVITY"), fala("estranho", "ANTIGRAVITY", "AJUSTES")])[1]["pronto"])
conferir("falas de estranho não gastam as 5 rodadas",
         not estado(do_claude, [fala("estranho", "CLAUDE", "PERGUNTA")] * 12)[1]["precisa_humano"])
conferir("cabeçalho do Claude por estranho é ignorado",
         painel.parse_mensagens([{"user": {"login": "estranho"}, "body": "### 🟠 Claude · Rodada 1"}], REPO) == [])
conferir("conta apagada (user nulo) é ignorada",
         painel.parse_mensagens([{"user": None, "body": fala("x", "CLAUDE")["body"]}], REPO) == [])
conferir("robô do Claude não aprova pelo Antigravity",
         not estado(do_claude, [fala("claude[bot]", "ANTIGRAVITY")])[1]["pronto"])

# PR de fora não ganha a aprovação que vem da autoria
conferir("marcador de autoria em PR de estranho não vale", estado(pr("estranho", MARCA), [])[1]["aprov_claude"] is False)
conferir("branch agente/ de estranho não vale", estado(pr("estranho", branch="agente/x"), [])[1]["aprov_claude"] is False)
labels, _ = estado(pr("estranho"), [])
conferir("PR de estranho segue sem aprovação na 2ª passada", not estado(pr("estranho"), [], labels)[1]["aprov_agy"])

# Aprovação vale só para o commit revisado
ok = fala("dono", "ANTIGRAVITY")
novas, meta = estado(do_claude, [ok], painel_gh=painel_com({"1": "A"}), sha="B", data="2026-01-01T13:00:00Z")
conferir("commit novo derruba a aprovação e devolve a vez ao revisor",
         not meta["pronto"] and meta["vez"] == "ANTIGRAVITY" and "revisao:antigravity" in novas)
conferir("commit feito antes e enviado depois também derruba",
         not estado(do_claude, [ok], painel_gh=painel_com({"1": "A"}), sha="B")[1]["pronto"])
conferir("aprovação anterior ao commit, sem registro, não vale",
         not estado(do_claude, [ok], sha="B", data="2026-01-01T13:00:00Z")[1]["pronto"])
depois = fala("dono", "ANTIGRAVITY", id=2, quando="2026-01-01T14:00:00Z")
conferir("nova aprovação depois do commit vale",
         estado(do_claude, [ok, depois], painel_gh=painel_com({"1": "A"}), sha="B", data="2026-01-01T13:00:00Z")[1]["pronto"])
comentario = fala("claude[bot]", "CLAUDE", "RESPOSTA", id=2, quando="2026-01-01T14:00:00Z")
conferir("resposta do autor não ressuscita aprovação antiga",
         not estado(do_claude, [ok, comentario], painel_gh=painel_com({"1": "A"}), sha="B")[1]["pronto"])
conferir("aprovação do Claude também cai com commit novo",
         estado(do_agy, [fala("claude[bot]", "CLAUDE")], painel_gh=painel_com({"1": "A"}), sha="B")[1]["vez"] == "CLAUDE")
conferir("PR sem autor definido e duas aprovações antigas: vez dos dois",
         estado(pr("dono"), [ok, fala("dono", "CLAUDE", id=2)], painel_gh=painel_com({"1": "A", "2": "A"}), sha="B")[1]["vez"]
         == "AMBOS")
conferir("painel falso de estranho é ignorado", painel_com({"1": "B"}, "estranho") is None)
msgs = painel.parse_mensagens([ok], REPO)
commits = painel.marcar_commits(msgs, painel_com({"1": "A"}), "B", "2026-01-01T13:00:00Z")
corpo = painel.render_painel_pr(do_claude, meta, [{**msgs[0], "html_url": "#"}], None, commits)
conferir("painel guarda e relê os commits das falas",
         painel.json.loads(painel.COMMITS_RE.search(corpo).group(1)) == {"1": "A"} and "(commit anterior)" in corpo)


# PRs de rotina (rotina:*) preservam a label e nunca entram por auto-merge
pr_aberto = {"state": "open", "draft": False}
pr_rascunho = {"state": "open", "draft": True}
meta_ok = {"pronto": True}
conferir("auto-merge permitido em PR comum aprovado",
         painel.auto_merge_permitido(True, pr_aberto, meta_ok, {"pronto-para-deploy"}))
conferir("auto-merge bloqueado quando AUTO_MERGE_APROVADO=false",
         not painel.auto_merge_permitido(False, pr_aberto, meta_ok, {"pronto-para-deploy"}))
conferir("auto-merge bloqueado em draft",
         not painel.auto_merge_permitido(True, pr_rascunho, meta_ok, {"pronto-para-deploy"}))
conferir("auto-merge bloqueado para rotina:disponibilidade",
         not painel.auto_merge_permitido(True, pr_aberto, meta_ok, {"pronto-para-deploy", "rotina:disponibilidade"}))
conferir("auto-merge bloqueado para rotina:cybersec",
         not painel.auto_merge_permitido(True, pr_aberto, meta_ok, {"pronto-para-deploy", "rotina:cybersec"}))
conferir("auto-merge bloqueado para label rotina:* independente de maiúsculas",
         not painel.auto_merge_permitido(True, pr_aberto, meta_ok, {"pronto-para-deploy", "ROTINA:Extra"}))
novas_rot, meta_rot = estado(do_agy, [fala("claude[bot]", "CLAUDE")], labels={"rotina:disponibilidade"})
conferir("label rotina:* é preservada no cálculo de labels e bloqueia auto-merge",
         "rotina:disponibilidade" in novas_rot
         and meta_rot["pronto"]
         and not painel.auto_merge_permitido(True, pr_aberto, meta_rot, novas_rot))

print("\n==> " + ("TODOS OK" if not falhas else f"{len(falhas)} FALHA(S): " + "; ".join(falhas)))
sys.exit(1 if falhas else 0)
