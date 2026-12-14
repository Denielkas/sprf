CREATE TABLE public.funcionarios (

    id BIGSERIAL PRIMARY KEY,

    empresa_id BIGINT,

    nome VARCHAR(150) NOT NULL,

    cpf VARCHAR(20) NOT NULL,

    funcao VARCHAR(100),

    funcao_id BIGINT,

    email VARCHAR(150),

    telefone VARCHAR(50),

    chegada VARCHAR(10),

    intervalo_inicio VARCHAR(10),

    intervalo_fim VARCHAR(10),

    saida VARCHAR(10),

    ativo BOOLEAN NOT NULL DEFAULT TRUE,

    data_inativacao DATE,

    motivo_inativacao TEXT,

    data_admissao DATE,

    cnpj_empresa VARCHAR(30),

    created_at TIMESTAMP DEFAULT NOW(),

    updated_at TIMESTAMP DEFAULT NOW(),

    inativado_em TIMESTAMP,

    numero_empresa BIGINT,

    CONSTRAINT funcionarios_empresa_id_fkey
        FOREIGN KEY (empresa_id)
        REFERENCES public.empresas(id)
        ON DELETE RESTRICT,

    CONSTRAINT funcionarios_funcao_id_fkey
        FOREIGN KEY (funcao_id)
        REFERENCES public.funcoes(id)
        ON DELETE SET NULL

);


CREATE INDEX idx_funcionarios_empresa_id
    ON public.funcionarios (empresa_id);


CREATE INDEX idx_funcionarios_funcao_id
    ON public.funcionarios (funcao_id);


CREATE INDEX idx_funcionarios_numero_empresa
    ON public.funcionarios (numero_empresa);


CREATE UNIQUE INDEX uq_funcionarios_empresa_cpf
    ON public.funcionarios (
        empresa_id,
        cpf
    )
    WHERE empresa_id IS NOT NULL;


CREATE UNIQUE INDEX uq_funcionarios_empresa_numero
    ON public.funcionarios (
        empresa_id,
        numero_empresa
    )
    WHERE empresa_id IS NOT NULL
      AND numero_empresa IS NOT NULL;