CREATE TABLE public.pontos (

    id BIGSERIAL PRIMARY KEY,

    empresa_id BIGINT,

    funcionario_id BIGINT NOT NULL,

    tipo TEXT NOT NULL,

    marcado_em TIMESTAMP DEFAULT NOW(),

    offline_uuid UUID,

    origem VARCHAR(30)
        NOT NULL DEFAULT 'online',

    marcado_offline BOOLEAN
        NOT NULL DEFAULT FALSE,

    horario_dispositivo TIMESTAMP,

    sincronizado_em TIMESTAMP,

    data_referencia DATE,

    CONSTRAINT pontos_empresa_id_fkey
        FOREIGN KEY (empresa_id)
        REFERENCES public.empresas(id)
        ON DELETE RESTRICT,

    CONSTRAINT pontos_funcionario_id_fkey
        FOREIGN KEY (funcionario_id)
        REFERENCES public.funcionarios(id)
        ON DELETE CASCADE,

    CONSTRAINT pontos_tipo_check
        CHECK (
            tipo IN (
                'entrada',
                'intervalo_inicio',
                'intervalo_fim',
                'saida',
                'auto'
            )
        )

);


CREATE INDEX idx_pontos_empresa_data
    ON public.pontos (
        empresa_id,
        marcado_em
    );


CREATE INDEX idx_pontos_empresa_funcionario
    ON public.pontos (
        empresa_id,
        funcionario_id
    );


CREATE INDEX idx_pontos_empresa_id
    ON public.pontos (empresa_id);


CREATE INDEX idx_pontos_funcionario_id
    ON public.pontos (funcionario_id);


CREATE UNIQUE INDEX idx_pontos_offline_uuid
    ON public.pontos (offline_uuid)
    WHERE offline_uuid IS NOT NULL;