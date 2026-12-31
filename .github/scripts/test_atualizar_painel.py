#!/usr/bin/env python3
"""Testes do painel: só o dono e os robôs do Claude contam como fala de agente (dados sintéticos)."""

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


def fala(login, agente, veredito="APROVADO"):
    return {"user": {"login": login}, "body": f"**Resumo:** teste\n\n<!-- VEREDITO:{agente}:{veredito} -->"}


def pr(login, body="", branch="feat/x"):
    return {"user": {"login": login}, "body": body, "head": {"ref": branch}}


def estado(p, comentarios, labels=()):
    labels = set(labels)
    autor = painel.detectar_autor_pr(p, labels, REPO)
    msgs = painel.parse_mensagens(comentarios, REPO)
    return painel.calcular_estado_labels(autor, labels, msgs, "issue_comment", "created")


MARCA = "<!-- AUTOR:CLAUDE -->"
do_claude = pr("dono", MARCA)

# Fluxo normal continua igual
novas, meta = estado(do_claude, [fala("dono", "ANTIGRAVITY")])
conferir("dono aprova pelo Antigravity: pronto para deploy", meta["pronto"] and "pronto-para-deploy" in novas)
do_agy = pr("dono", "<!-- AUTOR:ANTIGRAVITY -->")
conferir("claude[bot] aprova PR do Antigravity", estado(do_agy, [fala("claude[bot]", "CLAUDE")])[1]["pronto"])
conferir("github-actions[bot] fala pelo Claude", estado(do_agy, [fala("github-actions[bot]", "CLAUDE")])[1]["pronto"])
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

print("\n==> " + ("TODOS OK" if not falhas else f"{len(falhas)} FALHA(S): " + "; ".join(falhas)))
sys.exit(1 if falhas else 0)
