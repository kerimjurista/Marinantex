"""Senecea v3 alias route smoke tests."""

from __future__ import annotations

import pytest

pytest.skip("Senecea kapatıldı — FAZ 1.5", allow_module_level=True)

from fastapi import FastAPI
from fastapi.testclient import TestClient

from api.routes import rag_v3


def _app() -> FastAPI:
    app = FastAPI()
    app.include_router(rag_v3.router, prefix="/api/v1/senecea-v3")
    return app


def test_senecea_v3_query_alias_is_registered() -> None:
    app = _app()
    client = TestClient(app, raise_server_exceptions=False)

    response = client.post("/api/v1/senecea-v3/query", json={})

    # Contract may fail as 4xx due validation/tenant/policy checks, but path must exist.
    assert response.status_code in {400, 401, 403, 422}

