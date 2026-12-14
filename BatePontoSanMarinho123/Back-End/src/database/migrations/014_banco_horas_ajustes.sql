CREATE TABLE public.banco_horas_ajustes (

    id BIGSERIAL PRIMARY KEY,

    empresa_id BIGINT
        REFERENCES public.empresas(id)
        ON DELETE RESTRICT,

    funcionario_id BIGINT NOT NULL
        REFERENCES public.funcionarios(id)
        ON DELETE CASCADE,

    mes INTEGER NOT NULL,

    ano INTEGER NOT NULL,

    ajuste_minutos INTEGER NOT NULL DEFAULT 0,

    observacao TEXT,

    criado_em TIMESTAMP DEFAULT NOW(),

    atualizado_em TIMESTAMP DEFAULT NOW(),

    CONSTRAINT banco_horas_ajustes_empresa_func_mes_ano_key
        UNIQUE (
            empresa_id,
            funcionario_id,
            mes,
            ano
        )
);

CREATE INDEX idx_banco_horas_empresa
    ON public.banco_horas_ajustes (empresa_id);

CREATE INDEX idx_banco_horas_empresa_funcionario
    ON public.banco_horas_ajustes (
        empresa_id,
        funcionario_id
    );

CREATE INDEX idx_banco_horas_empresa_periodo
    ON public.banco_horas_ajustes (
        empresa_id,
        mes,
        ano
    );