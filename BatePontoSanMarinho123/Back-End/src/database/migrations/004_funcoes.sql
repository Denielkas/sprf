CREATE TABLE public.funcoes (

    id BIGSERIAL PRIMARY KEY,

    nome VARCHAR(150) NOT NULL,

    created_at TIMESTAMP DEFAULT NOW(),

    empresa_id BIGINT,

    updated_at TIMESTAMP DEFAULT NOW(),

    CONSTRAINT funcoes_empresa_id_fkey
        FOREIGN KEY (empresa_id)
        REFERENCES public.empresas(id)
        ON DELETE RESTRICT

);


CREATE INDEX idx_funcoes_empresa_id
    ON public.funcoes (empresa_id);


CREATE UNIQUE INDEX idx_funcoes_empresa_nome_unique
    ON public.funcoes (
        empresa_id,
        LOWER(nome)
    )
    WHERE empresa_id IS NOT NULL;