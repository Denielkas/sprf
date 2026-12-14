CREATE TABLE public.empresas (

    id BIGSERIAL PRIMARY KEY,

    nome VARCHAR(200) NOT NULL,

    nome_fantasia VARCHAR(200),

    cnpj VARCHAR(14),

    ativo BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMP DEFAULT NOW(),

    updated_at TIMESTAMP DEFAULT NOW(),

    cor_primaria VARCHAR(20)
        NOT NULL DEFAULT '#0d6efd',

    cor_secundaria VARCHAR(20)
        NOT NULL DEFAULT '#1a1a1a',

    logo_url TEXT,

    fundo_url TEXT,

    logo_arquivo TEXT,

    fundo_arquivo TEXT,

    logo_dados BYTEA,

    logo_mimetype VARCHAR(100),

    fundo_dados BYTEA,

    fundo_mimetype VARCHAR(100),

    CONSTRAINT empresas_cnpj_key
        UNIQUE (cnpj)

);