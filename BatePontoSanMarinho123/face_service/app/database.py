import os
import psycopg2


def get_db():
    return psycopg2.connect(
        host=os.getenv("PG_HOST", "127.0.0.1"),
        database=os.getenv("PG_DB", "bateponto_multiempresa"),
        user=os.getenv("PG_USER", "postgres"),
        password=os.environ["PG_PASS"],
        port=int(os.getenv("PG_PORT", "5432")),
        connect_timeout=10
    )


def garantir_tabela_face():
    conn = get_db()

    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT id, funcionario_id, embedding,
                       foto, foto_mime, foto_path,
                       created_at, updated_at
                FROM public.face_embeddings
                LIMIT 0;
            """)
    finally:
        conn.close()