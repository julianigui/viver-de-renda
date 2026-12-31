#!/usr/bin/env python3
"""Testes unitários para .github/scripts/revisar_com_gemini.py (sem rede nem SDK externo)."""

from __future__ import annotations

import importlib.util
import os
import threading
import time
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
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
        "gemini-4-neon",
        "sys",
        "inp",
        client=client,
        timeout_sec=180.0,
        max_tentativas=3,
        thinking_level="high",
        sleep_fn=lambda _: None,
    )
    assert "APROVADO" in res
    assert len(client.calls) == 1
    call = client.calls[0]
    assert call["model"] == "gemini-4-neon"
    assert call["timeout"] == 180.0
    assert call["generation_config"] == {"thinking_level": "high"}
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


def test_chamar_gemini_nao_repete_urllib_http_error_401():
    """HTTPError herda de OSError: deve falhar sem retry em 401/403."""
    sleeps = []
    err = urllib.error.HTTPError("https://example.test", 401, "Unauthorized", {}, None)
    client = FakeClient([err])
    try:
        mod.chamar_gemini(
            "gemini-helium",
            "sys",
            "inp",
            client=client,
            max_tentativas=3,
            sleep_fn=sleeps.append,
        )
        raise AssertionError("Deveria ter falhado sem retry em urllib HTTPError 401")
    except urllib.error.HTTPError as exc:
        assert exc.code == 401
    assert len(client.calls) == 1
    assert sleeps == []


def test_chamar_gemini_nao_repete_400_com_numero_solto_na_mensagem():
    sleeps = []
    client = FakeClient([FakeHTTPError(400, "Campo excedeu limite de 500 caracteres")])
    try:
        mod.chamar_gemini(
            "gemini-helium",
            "sys",
            "inp",
            client=client,
            max_tentativas=3,
            sleep_fn=sleeps.append,
        )
        raise AssertionError("Deveria ter falhado sem retry em 400")
    except FakeHTTPError as exc:
        assert exc.status_code == 400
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


def test_sdk_real_faz_uma_chamada_por_tentativa():
    """Com o SDK real e um servidor que nunca responde: 2 tentativas = 2 chamadas, dentro do tempo."""
    try:
        from google import genai
    except ImportError:
        print("--  SDK google-genai ausente: teste com servidor local pulado")
        return
    chamadas = []

    class Mudo(BaseHTTPRequestHandler):
        def do_POST(self):
            chamadas.append(self.path)
            time.sleep(3)

        def log_message(self, *args):
            pass

    servidor = ThreadingHTTPServer(("127.0.0.1", 0), Mudo)
    servidor.daemon_threads = True
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    ambiente = {"GEMINI_API_KEY": "chave-de-teste", "GOOGLE_GEMINI_BASE_URL": f"http://127.0.0.1:{servidor.server_port}"}
    antes = {k: os.environ.get(k) for k in ambiente}
    os.environ.update(ambiente)

    def medir(client):
        chamadas.clear()
        inicio = time.monotonic()
        try:
            mod.chamar_gemini("m", "sys", "inp", client=client, timeout_sec=1.0, max_tentativas=2, sleep_fn=lambda _: None)
        except Exception as exc:
            assert mod._erro_transitorio(exc), repr(exc)
        else:
            raise AssertionError("Deveria ter falhado: o servidor nunca responde")
        return len(chamadas), time.monotonic() - inicio

    try:
        print(f"--  SDK com a repetição padrão: {medir(genai.Client())[0]} chamadas em 2 tentativas")
        n, duracao = medir(None)
        print(f"--  com criar_cliente(): {n} chamadas em {duracao:.1f}s")
        assert n == 2, n
        assert duracao < 6, duracao
    finally:
        servidor.shutdown()
        for k, v in antes.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v


def test_ler_testes_falha_fechado_e_rejeita_unicode():
    rc, msg = mod.ler_testes("", "")
    assert rc == 1 and "não terminaram" in msg
    rc_uni, msg_uni = mod.ler_testes("²", "")
    assert rc_uni == 1 and "não terminaram" in msg_uni
    rc2, msg2 = mod.ler_testes("0", "TODOS OK")
    assert rc2 == 0 and msg2 == "TODOS OK"


def test_ler_float_env_rejeita_nan_inf():
    os.environ["TEST_FLOAT_NAN"] = "nan"
    os.environ["TEST_FLOAT_INF"] = "inf"
    try:
        assert mod._ler_float_env("TEST_FLOAT_NAN", 90.0, 10.0, 300.0) == 90.0
        assert mod._ler_float_env("TEST_FLOAT_INF", 90.0, 10.0, 300.0) == 90.0
    finally:
        os.environ.pop("TEST_FLOAT_NAN", None)
        os.environ.pop("TEST_FLOAT_INF", None)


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
        test_chamar_gemini_nao_repete_urllib_http_error_401,
        test_chamar_gemini_nao_repete_400_com_numero_solto_na_mensagem,
        test_chamar_gemini_esgota_tentativas_em_resposta_vazia,
        test_sdk_real_faz_uma_chamada_por_tentativa,
        test_ler_testes_falha_fechado_e_rejeita_unicode,
        test_ler_float_env_rejeita_nan_inf,
        test_normalizar_resposta_nunca_aprova_com_teste_falhando,
    ]
    for fn in tests:
        fn()
        print(f"OK  {fn.__name__}")
    print(f"\n==> {len(tests)} casos, TODOS OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
