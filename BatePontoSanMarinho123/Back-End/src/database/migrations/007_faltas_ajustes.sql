CREATE TABLE public.faltas_ajustes (

    id BIGSERIAL PRIMARY KEY,

    funcionario_id BIGINT NOT NULL,

    data DATE NOT NULL,

    falta BOOLEAN NOT NULL DEFAULT FALSE,

    folga BOOLEAN NOT NULL DEFAULT FALSE,

    ferias BOOLEAN NOT NULL DEFAULT FALSE,

    falta_justificada BOOLEAN
        NOT NULL DEFAULT FALSE,

    justificativa_falta TEXT,

    feriado BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMP DEFAULT NOW(),

    updated_at TIMESTAMP DEFAULT NOW(),

    empresa_id BIGINT,

    CONSTRAINT faltas_ajustes_empresa_id_fkey
        FOREIGN KEY (empresa_id)
        REFERENCES public.empresas(id)
        ON DELETE RESTRICT,

    CONSTRAINT faltas_ajustes_funcionario_id_fkey
        FOREIGN KEY (funcionario_id)
        REFERENCES public.funcionarios(id)
        ON DELETE CASCADE,

    CONSTRAINT faltas_ajustes_funcionario_id_data_key
        UNIQUE (
            funcionario_id,
            data
        )

);


CREATE INDEX idx_faltas_ajustes_empresa
    ON public.faltas_ajustes (empresa_id);


CREATE INDEX idx_faltas_ajustes_empresa_funcionario
    ON public.faltas_ajustes (
        empresa_id,
        funcionario_id
    );


CREATE INDEX idx_faltas_empresa_data
    ON public.faltas_ajustes (
        empresa_id,
        data
    );


CREATE INDEX idx_faltas_empresa_funcionario
    ON public.faltas_ajustes (
        empresa_id,
        funcionario_id
    );


CREATE INDEX idx_faltas_empresa_id
    ON public.faltas_ajustes (empresa_id);


CREATE UNIQUE INDEX uq_faltas_ajustes_funcionario_data
    ON public.faltas_ajustes (
        funcionario_id,
        data
    );