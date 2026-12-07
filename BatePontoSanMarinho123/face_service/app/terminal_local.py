import os
import secrets

from contextlib import asynccontextmanager
from typing import Optional

from fastapi import (
    FastAPI,
    Header,
    HTTPException,
    Depends,
)

from app.models import FaceRecognize

from app.routes.recognize import (
    reconhecer_rosto,
    carregar_embeddings_sqlite,
    validar_empresa_id,
)

from app.offline.face_cache import (
    garantir_tabela_faces_offline,
    info_cache_empresa,
)


# ==========================================================
# INICIALIZAÇÃO DO TERMINAL LOCAL
# ==========================================================

@asynccontextmanager
async def lifespan(app: FastAPI):

    empresa_id = validar_empresa_id(
        os.getenv("DEK_EMPRESA_ID")
    )

    token = os.getenv("DEK_TERMINAL_TOKEN", "")

    if len(token) < 32:
        raise RuntimeError(
            "Token do terminal não configurado."
        )

    garantir_tabela_faces_offline()

    app.state.empresa_id = empresa_id
    app.state.terminal_token = token

    print("==========================================")
    print("TERMINAL DEK LOCAL INICIADO")
    print("Empresa:", empresa_id)
    print("Reconhecimento: SQLite local")
    print("PostgreSQL: não utilizado")
    print("==========================================")

    yield


# ==========================================================
# FASTAPI LOCAL
# ==========================================================

app = FastAPI(
    title="Ponto DEK - Terminal Local",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


# ==========================================================
# AUTORIZAÇÃO DO TERMINAL
# ==========================================================

def autorizar_terminal(
    x_terminal_token: Optional[str] = Header(default=None)
):

    token_correto = app.state.terminal_token

    if not x_terminal_token:
        raise HTTPException(
            status_code=401,
            detail="Terminal não autorizado."
        )

    if not secrets.compare_digest(
        x_terminal_token.encode("utf-8"),
        token_correto.encode("utf-8")
    ):
        raise HTTPException(
            status_code=401,
            detail="Token inválido."
        )


# ==========================================================
# VERIFICAR SE O SERVIÇO ESTÁ FUNCIONANDO
# ==========================================================

@app.get("/")
def root():

    return {
        "ok": True,
        "servico": "Ponto DEK Local",
        "modo": "offline",
    }


# ==========================================================
# STATUS DO CACHE FACIAL
# ==========================================================

@app.get(
    "/status",
    dependencies=[Depends(autorizar_terminal)]
)
def status():

    empresa_id = app.state.empresa_id

    cache = info_cache_empresa(
        empresa_id
    )

    return {
        "ok": True,
        "empresa_id": empresa_id,
        "modo": "sqlite",
        "preparado": cache["total_faces"] > 0,
        "cache": cache,
    }


# ==========================================================
# RECONHECIMENTO FACIAL OFFLINE
# ==========================================================

@app.post(
    "/recognize",
    dependencies=[Depends(autorizar_terminal)]
)
def recognize_local(
    data: FaceRecognize
):

    empresa_terminal = app.state.empresa_id

    try:
        empresa_recebida = validar_empresa_id(
            data.empresa_id
        )

    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="Empresa inválida."
        )

    if empresa_recebida != empresa_terminal:

        raise HTTPException(
            status_code=403,
            detail="Empresa não autorizada neste terminal."
        )

    # Utiliza exclusivamente o SQLite.
    # Não consulta o PostgreSQL.

    resultado = reconhecer_rosto(
        data,
        carregar_embeddings_sqlite
    )

    return resultado