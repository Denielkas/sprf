CREATE TABLE public.logs_sistema (

    id BIGSERIAL PRIMARY KEY,

    empresa_id BIGINT,

    usuario_id BIGINT,

    funcionario_id BIGINT,

    username VARCHAR(100),

    role VARCHAR(30),

    tipo VARCHAR(50) NOT NULL,

    acao VARCHAR(100) NOT NULL,

    descricao TEXT,

    ip VARCHAR(100),

    user_agent TEXT,

    dados JSONB,

    created_at TIMESTAMP
        NOT NULL DEFAULT NOW(),

    CONSTRAINT logs_sistema_empresa_id_fkey
        FOREIGN KEY (empresa_id)
        REFERENCES public.empresas(id)
        ON DELETE CASCADE,

    CONSTRAINT logs_sistema_funcionario_id_fkey
        FOREIGN KEY (funcionario_id)
        REFERENCES public.funcionarios(id)
        ON DELETE SET NULL

);


CREATE INDEX idx_logs_sistema_acao
    ON public.logs_sistema (acao);


CREATE INDEX idx_logs_sistema_created_at
    ON public.logs_sistema (created_at DESC);


CREATE INDEX idx_logs_sistema_empresa
    ON public.logs_sistema (empresa_id);


CREATE INDEX idx_logs_sistema_empresa_data
    ON public.logs_sistema (
        empresa_id,
        created_at DESC
    );


CREATE INDEX idx_logs_sistema_funcionario
    ON public.logs_sistema (funcionario_id);


CREATE INDEX idx_logs_sistema_tipo
    ON public.logs_sistema (tipo);


CREATE INDEX idx_logs_sistema_usuario
    ON public.logs_sistema (usuario_id);