UPDATE public.funcoes fn
SET empresa_id = origem.empresa_id
FROM (
    SELECT
        funcao_id,
        MIN(empresa_id) AS empresa_id
    FROM public.funcionarios
    WHERE funcao_id IS NOT NULL
      AND empresa_id IS NOT NULL
    GROUP BY funcao_id
    HAVING COUNT(DISTINCT empresa_id) = 1
) origem
WHERE fn.id = origem.funcao_id
  AND fn.empresa_id IS NULL;