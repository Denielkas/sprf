UPDATE public.pontos p
SET empresa_id = f.empresa_id
FROM public.funcionarios f
WHERE p.funcionario_id = f.id
  AND p.empresa_id IS NULL
  AND f.empresa_id IS NOT NULL;


UPDATE public.faltas_ajustes fa
SET empresa_id = f.empresa_id
FROM public.funcionarios f
WHERE fa.funcionario_id = f.id
  AND fa.empresa_id IS NULL
  AND f.empresa_id IS NOT NULL;