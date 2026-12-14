CREATE TABLE public.terminais (

    id BIGSERIAL PRIMARY KEY,

    empresa_id BIGINT NOT NULL,

    identificador VARCHAR(100) NOT NULL,

    nome VARCHAR(150) NOT NULL,

    descricao TEXT,

    ativo BOOLEAN NOT NULL DEFAULT TRUE,

    token_sha256 VARCHAR(64),

    codigo_ativacao_sha256 VARCHAR(64),

    codigo_ativacao_expira_em TIMESTAMPTZ,

    codigo_ativacao_utilizado_em TIMESTAMPTZ,

    ativado_em TIMESTAMPTZ,

    revogado_em TIMESTAMPTZ,

    ultima_comunicacao TIMESTAMPTZ,

    ultima_sincronizacao_facial TIMESTAMPTZ,

    ultima_sincronizacao_pontos TIMESTAMPTZ,

    versao_aplicativo VARCHAR(50),

    created_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW(),


    /* RELACIONAMENTO COM A EMPRESA */

    CONSTRAINT terminais_empresa_id_fkey
        FOREIGN KEY (empresa_id)
        REFERENCES public.empresas(id)
        ON DELETE RESTRICT,


    /* IDENTIFICADOR EXCLUSIVO */

    CONSTRAINT terminais_identificador_key
        UNIQUE (identificador),


    /* VALIDAR HASH DO TOKEN */

    CONSTRAINT terminais_token_sha256_check
        CHECK (
            token_sha256 IS NULL
            OR token_sha256 ~ '^[a-f0-9]{64}$'
        ),


    /* VALIDAR HASH DO CODIGO DE ATIVACAO */

    CONSTRAINT terminais_codigo_ativacao_check
        CHECK (
            codigo_ativacao_sha256 IS NULL
            OR codigo_ativacao_sha256 ~ '^[a-f0-9]{64}$'
        )

);


/* BUSCAR TERMINAIS POR EMPRESA */

CREATE INDEX idx_terminais_empresa
    ON public.terminais (empresa_id);


/* BUSCAR TERMINAIS ATIVOS */

CREATE INDEX idx_terminais_empresa_ativo
    ON public.terminais (
        empresa_id,
        ativo
    );


/* GARANTIR CODIGOS DE ATIVACAO EXCLUSIVOS */

CREATE UNIQUE INDEX idx_terminais_ativacao
    ON public.terminais (codigo_ativacao_sha256)
    WHERE codigo_ativacao_sha256 IS NOT NULL;


/* GARANTIR TOKENS EXCLUSIVOS */

CREATE UNIQUE INDEX idx_terminais_token
    ON public.terminais (token_sha256)
    WHERE token_sha256 IS NOT NULL;


/* CONSULTAR ULTIMA COMUNICACAO */

CREATE INDEX idx_terminais_ultima_comunicacao
    ON public.terminais (
        ultima_comunicacao DESC
    );