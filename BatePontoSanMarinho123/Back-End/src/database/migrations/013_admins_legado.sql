/* ATUALIZAR PERFIL ANTIGO */

UPDATE public.admins
SET role = 'rh_empresa'
WHERE role = 'admin_empresa';


/* DEFINIR NOVO PERFIL PADRÃO */

ALTER TABLE public.admins
ALTER COLUMN role
SET DEFAULT 'rh_empresa';


/* PREENCHER DURAÇÃO DAS SESSÕES ANTIGAS */

UPDATE public.admins
SET sessao_duracao =
    CASE
        WHEN role = 'ponto_empresa'
            THEN '30d'
        ELSE '8h'
    END
WHERE sessao_duracao IS NULL
   OR TRIM(sessao_duracao) = '';