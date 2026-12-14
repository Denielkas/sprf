CREATE TABLE public.empresa_cnpjs (

    id BIGSERIAL PRIMARY KEY,

    empresa_id BIGINT NOT NULL,

    cnpj VARCHAR(14) NOT NULL,

    nome VARCHAR(200),

    principal BOOLEAN NOT NULL DEFAULT FALSE,

    ativo BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMP DEFAULT NOW(),

    updated_at TIMESTAMP DEFAULT NOW(),

    nome_exibicao VARCHAR(200),

    CONSTRAINT empresa_cnpjs_empresa_id_fkey
        FOREIGN KEY (empresa_id)
        REFERENCES public.empresas(id)
        ON DELETE CASCADE,

    CONSTRAINT empresa_cnpjs_empresa_id_cnpj_key
        UNIQUE (empresa_id, cnpj)

);


CREATE INDEX idx_empresa_cnpjs_empresa_id
    ON public.empresa_cnpjs (empresa_id);


CREATE UNIQUE INDEX uq_empresa_cnpjs_empresa_cnpj
    ON public.empresa_cnpjs (empresa_id, cnpj);