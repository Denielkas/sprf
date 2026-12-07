import os
import json
import math
import re
import ssl

from urllib.request import (
    Request,
    build_opener,
    HTTPSHandler,
    HTTPRedirectHandler,
)

from urllib.parse import urlparse


# ==========================================================
# CONFIGURAÇÕES
# ==========================================================

SYNC_INTERVAL_SECONDS = 60

SYNC_TIMEOUT_SECONDS = 15

MAX_RESPONSE_BYTES = 20 * 1024 * 1024


# ==========================================================
# BLOQUEAR REDIRECIONAMENTOS HTTP
#
# Impede que a credencial do terminal seja encaminhada
# automaticamente para outro endereço.
# ==========================================================

class SemRedirecionamento(HTTPRedirectHandler):

    def redirect_request(
        self,
        req,
        fp,
        code,
        msg,
        headers,
        newurl
    ):

        return None


# ==========================================================
# OBTER CONFIGURAÇÕES DO TERMINAL
# ==========================================================

def obter_configuracao():

    url = os.getenv(
        "DEK_FACE_SYNC_URL",
        ""
    ).strip()

    terminal_id = os.getenv(
        "DEK_FACE_SYNC_TERMINAL_ID",
        ""
    ).strip()

    token = os.getenv(
        "DEK_FACE_SYNC_TOKEN",
        ""
    ).strip()

    empresa_id = int(
        os.getenv(
            "DEK_EMPRESA_ID",
            "0"
        )
    )

    ca_file = os.getenv(
        "DEK_FACE_SYNC_CA_FILE",
        ""
    ).strip()


    endereco = urlparse(url)

    if (
        endereco.scheme != "https"
        or not endereco.hostname
        or endereco.username
        or endereco.password
    ):

        raise ValueError(
            "A sincronização facial exige uma URL HTTPS."
        )


    if not re.fullmatch(
        r"[a-zA-Z0-9_-]{1,100}",
        terminal_id
    ):

        raise ValueError(
            "Identificação do terminal inválida."
        )


    if not re.fullmatch(
        r"[a-fA-F0-9]{64}",
        token
    ):

        raise ValueError(
            "Token de sincronização inválido."
        )


    if empresa_id <= 0:

        raise ValueError(
            "Empresa do terminal inválida."
        )


    return {
        "url": url,
        "terminal_id": terminal_id,
        "token": token,
        "empresa_id": empresa_id,
        "ca_file": ca_file,
    }


# ==========================================================
# VALIDAR EMBEDDING
# ==========================================================

def validar_embedding(embedding):

    if (
        not isinstance(embedding, list)
        or len(embedding) != 128
    ):

        raise ValueError(
            "Embedding facial inválido."
        )


    resultado = []

    for valor in embedding:

        if type(valor) not in (int, float):

            raise ValueError(
                "Valor facial inválido."
            )

        numero = float(valor)

        if not math.isfinite(numero):

            raise ValueError(
                "Embedding contém valor não finito."
            )

        resultado.append(numero)


    return resultado


# ==========================================================
# VALIDAR RESPOSTA DO SERVIDOR
# ==========================================================

def validar_resposta(
    dados,
    configuracao,
    versao_local=None
):

    if not isinstance(dados, dict):

        raise ValueError(
            "Resposta do servidor inválida."
        )


    if dados.get("ok") is not True:

        raise ValueError(
            "Servidor não autorizou a sincronização."
        )


    if (
        dados.get("empresa_id")
        != configuracao["empresa_id"]
    ):

        raise ValueError(
            "Empresa recebida diferente da empresa do terminal."
        )


    if (
        dados.get("terminal_id")
        != configuracao["terminal_id"]
    ):

        raise ValueError(
            "Identificação do terminal divergente."
        )


    if type(dados.get("empresa_ativa")) is not bool:

        raise ValueError(
            "Status da empresa inválido."
        )


    if type(dados.get("alterado")) is not bool:

        raise ValueError(
            "Status da sincronização inválido."
        )


    versao = dados.get("versao")

    if (
        not isinstance(versao, str)
        or not re.fullmatch(r"[a-f0-9]{64}", versao)
    ):

        raise ValueError(
            "Versão do cache inválida."
        )


    total_faces = dados.get("total_faces")

    total_funcionarios = dados.get(
        "total_funcionarios"
    )


    if (
        type(total_faces) is not int
        or type(total_funcionarios) is not int
        or total_faces < 0
        or total_funcionarios < 0
        or total_funcionarios > total_faces
    ):

        raise ValueError(
            "Contagem facial inválida."
        )


    # ======================================================
    # CACHE SEM ALTERAÇÕES
    # ======================================================

    if dados["alterado"] is False:

        if not versao_local or versao != versao_local:

            raise ValueError(
                "Versão local divergente."
            )

        return dados


    # ======================================================
    # CACHE NOVO OU ALTERADO
    # ======================================================

    faces = dados.get("faces")

    if not isinstance(faces, list):

        raise ValueError(
            "Lista de rostos inválida."
        )


    if len(faces) != total_faces:

        raise ValueError(
            "Quantidade de rostos divergente."
        )


    if not dados["empresa_ativa"] and faces:

        raise ValueError(
            "Empresa inativa recebeu rostos."
        )


    funcionarios = set()

    fotos = set()


    for face in faces:

        if not isinstance(face, dict):

            raise ValueError(
                "Registro facial inválido."
            )


        if (
            face.get("empresa_id")
            != configuracao["empresa_id"]
        ):

            raise ValueError(
                "Rosto pertence a outra empresa."
            )


        funcionario_id = face.get(
            "funcionario_id"
        )

        foto_id = face.get("foto_id")


        if (
            type(funcionario_id) is not int
            or funcionario_id <= 0
            or type(foto_id) is not int
            or foto_id <= 0
        ):

            raise ValueError(
                "Identificador facial inválido."
            )


        if foto_id in fotos:

            raise ValueError(
                "Foto duplicada na sincronização."
            )


        if face.get("ativo") is not True:

            raise ValueError(
                "Funcionário facial inativo."
            )


        if (
            not isinstance(face.get("nome"), str)
            or not face["nome"].strip()
        ):

            raise ValueError(
                "Nome do funcionário inválido."
            )


        face["embedding"] = validar_embedding(
            face.get("embedding")
        )


        funcionarios.add(funcionario_id)

        fotos.add(foto_id)


    if len(funcionarios) != total_funcionarios:

        raise ValueError(
            "Quantidade de funcionários divergente."
        )


    return dados


# ==========================================================
# CONSULTAR ROSTOS DO SERVIDOR CENTRAL
# ==========================================================

def obter_snapshot_facial(versao_local=None):

    configuracao = obter_configuracao()


    # ======================================================
    # HTTPS COM VALIDAÇÃO DO CERTIFICADO
    # ======================================================

    contexto_ssl = ssl.create_default_context()


    if configuracao["ca_file"]:

        contexto_ssl.load_verify_locations(
            cafile=configuracao["ca_file"]
        )


    opener = build_opener(

        HTTPSHandler(
            context=contexto_ssl
        ),

        SemRedirecionamento()
    )


    headers = {

        "Accept":
            "application/json",

        "Cache-Control":
            "no-cache",

        "X-DEK-Terminal-Id":
            configuracao["terminal_id"],

        "X-DEK-Face-Sync-Token":
            configuracao["token"],
    }


    if versao_local:

        headers["X-DEK-Face-Version"] = (
            versao_local
        )


    requisicao = Request(

        configuracao["url"],

        headers=headers,

        method="GET"
    )


    with opener.open(

        requisicao,

        timeout=SYNC_TIMEOUT_SECONDS

    ) as resposta:


        if resposta.status != 200:

            raise ValueError(
                "Servidor retornou status inesperado."
            )


        conteudo = resposta.read(
            MAX_RESPONSE_BYTES + 1
        )


        if len(conteudo) > MAX_RESPONSE_BYTES:

            raise ValueError(
                "Resposta facial excedeu o limite permitido."
            )


        dados = json.loads(
            conteudo.decode("utf-8")
        )


    return validar_resposta(

        dados,

        configuracao,

        versao_local
    )


# ==========================================================
# TESTE MANUAL DA COMUNICAÇÃO
#
# Não altera o banco SQLite.
# Não imprime os embeddings nem o token.
# ==========================================================

if __name__ == "__main__":

    try:

        dados = obter_snapshot_facial()

        print(
            "\n=========================================="
        )

        print(
            "SINCRONIZAÇÃO FACIAL - TESTE"
        )

        print(
            "=========================================="
        )

        print("OK:", dados["ok"])

        print("Terminal:", dados["terminal_id"])

        print("Empresa:", dados["empresa_id"])

        print(
            "Empresa ativa:",
            dados["empresa_ativa"]
        )

        print(
            "Total de rostos:",
            dados["total_faces"]
        )

        print(
            "Total de funcionários:",
            dados["total_funcionarios"]
        )

        print(
            "Versão:",
            dados["versao"]
        )

        print(
            "=========================================="
        )

        print(
            "COMUNICAÇÃO VALIDADA COM SUCESSO!"
        )


    except Exception as error:

        print(
            "ERRO NA SINCRONIZAÇÃO:",
            str(error)
        )

        raise SystemExit(1)