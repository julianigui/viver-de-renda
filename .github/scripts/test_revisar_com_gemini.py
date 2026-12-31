#!/usr/bin/env python3
"""Testes unitários para .github/scripts/revisar_com_gemini.py (sem rede nem SDK externo)."""

from __future__ import annotations

import importlib.util
from pathlib import Path
from types import SimpleNamespace

SCRIPT = Path(__file__).with_name("revisar_com_gemini.py")
SPEC = importlib.util.spec_from_file_location("revisar_com_gemini", SCRIPT)
assert SPEC and SPEC.loader
mod = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(mod)


class FakeHTTPError(Exception):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code


class FakeClient:
    def __init__(self, outcomes):
        self.outcomes = list(outcomes)
        self.calls = []
        self.interactions = SimpleNamespace(create=self._create)

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return SimpleNamespace(output_text=outcome)


def test_chamar_gemini_sucesso_com_parametros():
    client = FakeClient(["### 🔵 Antigravity\nOk\n<!-- VEREDITO:ANTIGRAVITY:APROVADO -->"])
    res = mod.chamar_gemini(
        "gemini-helium",
        "sys",
        "inp",
        client=client,
        timeout_sec=75.0,
        max_tentativas=3,
        thinking_level="medium",
        sleep_fn=lambda _: None,
    )
    assert "APROVADO" in res
    assert len(client.calls) == 1
    call = client.calls[0]
    assert call["timeout"] == 75.0
    assert call["generation_config"] == {"thinking_level": "medium"}
    assert call["store"] is False


def test_chamar_gemini_retry_em_timeout_e_429():
    sleeps = []
    client = FakeClient([
        TimeoutError("timed out"),
        FakeHTTPError(429, "RESOURCE_EXHAUSTED"),
        "Resposta na 3a tentativa",
    ])
    res = mod.chamar_gemini(
        "gemini-helium",
        "sys",
        "inp",
        client=client,
        timeout_sec=60.0,
        max_tentativas=3,
        thinking_level="medium",
        sleep_fn=sleeps.append,
    )
    assert res == "Resposta na 3a tentativa"
    assert len(client.calls) == 3
    assert len(sleeps) == 2
    assert 5.0 <= sleeps[0] <= 8.0
    assert 10.0 <= sleeps[1] <= 13.0


def test_chamar_gemini_nao_repete_erro_401():
    sleeps = []
    client = FakeClient([FakeHTTPError(401, "API key invalid")])
    try:
        mod.chamar_gemini(
            "gemini-helium",
            "sys",
            "inp",
            client=client,
            max_tentativas=3,
            sleep_fn=sleeps.append,
        )
        raise AssertionError("Deveria ter falhado sem retry em 401")
    except FakeHTTPError as exc:
        assert exc.status_code == 401
    assert len(client.calls) == 1
    assert sleeps == []


def test_chamar_gemini_esgota_tentativas_em_resposta_vazia():
    sleeps = []
    client = FakeClient(["", "   "])
    try:
        mod.chamar_gemini(
            "gemini-helium",
            "sys",
            "inp",
            client=client,
            max_tentativas=2,
            sleep_fn=sleeps.append,
        )
        raise AssertionError("Deveria ter falhado após 2 respostas vazias")
    except RuntimeError as exc:
        assert "vazia" in str(exc)
    assert len(client.calls) == 2
    assert len(sleeps) == 1


def test_ler_testes_falha_fechado():
    rc, msg = mod.ler_testes("", "")
    assert rc == 1 and "não terminaram" in msg
    rc2, msg2 = mod.ler_testes("0", "TODOS OK")
    assert rc2 == 0 and msg2 == "TODOS OK"


def test_normalizar_resposta_nunca_aprova_com_teste_falhando():
    final, ver = mod.normalizar_resposta("Tudo certo\n<!-- VEREDITO:ANTIGRAVITY:APROVADO -->", 1, testes_ok=False)
    assert ver == "AJUSTES" and "@claude" in final and "<!-- VEREDITO:ANTIGRAVITY:AJUSTES -->" in final

    final_ok, ver_ok = mod.normalizar_resposta(
        "### 🔵 Antigravity\n@claude aprovado\n<!-- VEREDITO:ANTIGRAVITY:APROVADO -->", 1, testes_ok=True
    )
    assert ver_ok == "APROVADO" and "`@claude`" in final_ok


def main() -> int:
    tests = [
        test_chamar_gemini_sucesso_com_parametros,
        test_chamar_gemini_retry_em_timeout_e_429,
        test_chamar_gemini_nao_repete_erro_401,
        test_chamar_gemini_esgota_tentativas_em_resposta_vazia,
        test_ler_testes_falha_fechado,
        test_normalizar_resposta_nunca_aprova_com_teste_falhando,
    ]
    for fn in tests:
        fn()
        print(f"OK  {fn.__name__}")
    print(f"\n==> {len(tests)} casos, TODOS OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
