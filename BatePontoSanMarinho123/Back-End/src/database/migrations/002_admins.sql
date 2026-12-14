CREATE TABLE public.admins (

    id BIGSERIAL PRIMARY KEY,

    username VARCHAR(100) NOT NULL,

    password_hash TEXT NOT NULL,

    role VARCHAR(30)
        NOT NULL DEFAULT 'admin_empresa',

    empresa_id BIGINT,

    ativo BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMP DEFAULT NOW(),

    sessao_duracao VARCHAR(20),

    CONSTRAINT admins_username_key
        UNIQUE (username),

    CONSTRAINT admins_empresa_id_fkey
        FOREIGN KEY (empresa_id)
        REFERENCES public.empresas(id)
        ON DELETE RESTRICT

);