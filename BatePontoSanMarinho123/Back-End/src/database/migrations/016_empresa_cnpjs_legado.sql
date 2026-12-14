UPDATE public.empresa_cnpjs
SET principal = FALSE
WHERE principal IS NULL;

UPDATE public.empresa_cnpjs
SET ativo = TRUE
WHERE ativo IS NULL;

UPDATE public.empresa_cnpjs
SET created_at = NOW()
WHERE created_at IS NULL;

UPDATE public.empresa_cnpjs
SET updated_at = NOW()
WHERE updated_at IS NULL;