CREATE TABLE public.face_embeddings (

    funcionario_id BIGINT NOT NULL,

    embedding FLOAT8[],

    foto_path TEXT,

    created_at TIMESTAMP DEFAULT NOW(),

    updated_at TIMESTAMP DEFAULT NOW(),

    id BIGSERIAL PRIMARY KEY,

    foto BYTEA,

    foto_mime VARCHAR(100),

    CONSTRAINT face_embeddings_funcionario_id_fkey
        FOREIGN KEY (funcionario_id)
        REFERENCES public.funcionarios(id)
        ON DELETE CASCADE

);


CREATE INDEX idx_face_embeddings_funcionario_id
    ON public.face_embeddings (
        funcionario_id
    );


CREATE INDEX idx_face_embeddings_funcionario_created
    ON public.face_embeddings (
        funcionario_id,
        created_at
    );