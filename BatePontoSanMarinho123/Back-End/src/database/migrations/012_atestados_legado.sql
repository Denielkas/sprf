UPDATE public.atestados a
SET empresa_id = f.empresa_id
FROM public.funcionarios f
WHERE a.funcionario_id = f.id
  AND a.empresa_id IS NULL
  AND f.empresa_id IS NOT NULL;


CREATE INDEX IF NOT EXISTS idx_atestados_empresa_periodo
    ON public.atestados (
        empresa_id,
        funcionario_id,
        data_inicio,
        data_fim
    );