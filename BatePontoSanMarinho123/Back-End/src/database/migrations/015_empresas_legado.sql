-- MIGRAR REFERÊNCIAS DAS IMAGENS ANTIGAS

UPDATE public.empresas
SET logo_arquivo = regexp_replace(logo_url, '^.*/', '')
WHERE logo_arquivo IS NULL
  AND logo_url IS NOT NULL
  AND TRIM(logo_url) <> '';

UPDATE public.empresas
SET fundo_arquivo = regexp_replace(fundo_url, '^.*/', '')
WHERE fundo_arquivo IS NULL
  AND fundo_url IS NOT NULL
  AND TRIM(fundo_url) <> '';


-- MIGRAR NOMES ANTIGOS DOS CNPJS

UPDATE public.empresa_cnpjs
SET nome_exibicao = nome
WHERE (
    nome_exibicao IS NULL
    OR TRIM(nome_exibicao) = ''
)
AND nome IS NOT NULL
AND TRIM(nome) <> '';


-- MIGRAR CNPJ ANTIGO

INSERT INTO public.empresa_cnpjs (
    empresa_id,
    cnpj,
    nome_exibicao,
    principal,
    ativo
)
SELECT
    e.id,
    e.cnpj,
    COALESCE(
        NULLIF(TRIM(e.nome_fantasia), ''),
        e.nome
    ),
    TRUE,
    TRUE
FROM public.empresas e
WHERE e.cnpj IS NOT NULL
  AND TRIM(e.cnpj) <> ''
  AND NOT EXISTS (
      SELECT 1
      FROM public.empresa_cnpjs ec
      WHERE ec.empresa_id = e.id
        AND ec.cnpj = e.cnpj
  );


-- GARANTIR CNPJ PRINCIPAL

UPDATE public.empresa_cnpjs ec
SET principal = TRUE,
    updated_at = NOW()
WHERE ec.id IN (
    SELECT MIN(ec2.id)
    FROM public.empresa_cnpjs ec2
    WHERE ec2.ativo = TRUE
      AND NOT EXISTS (
          SELECT 1
          FROM public.empresa_cnpjs p
          WHERE p.empresa_id = ec2.empresa_id
            AND p.principal = TRUE
            AND p.ativo = TRUE
      )
    GROUP BY ec2.empresa_id
);


-- SINCRONIZAR CNPJ PRINCIPAL

UPDATE public.empresas e
SET cnpj = (
    SELECT ec.cnpj
    FROM public.empresa_cnpjs ec
    WHERE ec.empresa_id = e.id
      AND ec.principal = TRUE
      AND ec.ativo = TRUE
    ORDER BY ec.id ASC
    LIMIT 1
),
updated_at = NOW()
WHERE EXISTS (
    SELECT 1
    FROM public.empresa_cnpjs ec
    WHERE ec.empresa_id = e.id
      AND ec.principal = TRUE
      AND ec.ativo = TRUE
);