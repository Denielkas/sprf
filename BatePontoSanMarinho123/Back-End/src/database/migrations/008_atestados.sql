CREATE TABLE public.atestados (

    id BIGSERIAL PRIMARY KEY,

    funcionario_id BIGINT NOT NULL,

    data_inicio DATE NOT NULL,

    data_fim DATE NOT NULL,

    arquivo TEXT NOT NULL,

    created_at TIMESTAMP DEFAULT NOW(),

    empresa_id BIGINT,

    repor_horas BOOLEAN NOT NULL DEFAULT FALSE,

    CONSTRAINT atestados_empresa_id_fkey
        FOREIGN KEY (empresa_id)
        REFERENCES public.empresas(id)
        ON DELETE RESTRICT,

    CONSTRAINT atestados_funcionario_id_fkey
        FOREIGN KEY (funcionario_id)
        REFERENCES public.funcionarios(id)
        ON DELETE CASCADE

);


CREATE INDEX idx_atestados_empresa_funcionario
    ON public.atestados (
        empresa_id,
        funcionario_id
    );


CREATE INDEX idx_atestados_empresa_id
    ON public.atestados (empresa_id);