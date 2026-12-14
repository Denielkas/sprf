WITH numerados AS (
    SELECT
        f.id,
        COALESCE((
            SELECT MAX(n.numero_empresa)
            FROM public.funcionarios n
            WHERE n.empresa_id = f.empresa_id
        ), 0) + ROW_NUMBER() OVER (
            PARTITION BY f.empresa_id
            ORDER BY f.id
        ) AS numero
    FROM public.funcionarios f
    WHERE f.empresa_id IS NOT NULL
      AND f.numero_empresa IS NULL
)
UPDATE public.funcionarios f
SET numero_empresa = numerados.numero
FROM numerados
WHERE f.id = numerados.id;