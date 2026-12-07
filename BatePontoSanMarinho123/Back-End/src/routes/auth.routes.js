const express = require("express");

const router = express.Router();

const {
  login,
  criarPrimeiroSuperAdmin,
  criarAdminEmpresa,
  buscarAcessosEmpresa,
  atualizarAcessoEmpresa,
} = require("../controllers/auth.controller");

const {
  auth,
  somenteSuperAdmin,
} = require("../middlewares/auth");

/* =========================================================
   LOGIN

   POST /api/auth/login

   Pode logar:
   - super_admin
   - rh_empresa
   - ponto_empresa
========================================================= */

router.post(
  "/login",
  login
);

/* =========================================================
   CRIAR PRIMEIRO SUPER ADMIN

   POST /api/auth/primeiro-super-admin

   Esta rota somente consegue criar o primeiro Super Admin.
========================================================= */

router.post(
  "/primeiro-super-admin",
  criarPrimeiroSuperAdmin
);

/* =========================================================
   SUPER ADMIN CRIA ACESSO DE EMPRESA

   POST /api/auth/admin-empresa

   SOMENTE SUPER ADMIN.

   Permite criar:
   - rh_empresa
   - ponto_empresa
========================================================= */

router.post(
  "/admin-empresa",
  auth,
  somenteSuperAdmin,
  criarAdminEmpresa
);

/* =========================================================
   BUSCAR ACESSOS DA EMPRESA

   GET /api/auth/admin-empresa/:empresa_id

   SOMENTE SUPER ADMIN.

   Retorna:
   - Usuário do RH
   - Usuário do terminal de ponto
   - Duração das sessões
   - Situação dos acessos

   Não retorna senhas ou hashes.
========================================================= */

router.get(
  "/admin-empresa/:empresa_id",
  auth,
  somenteSuperAdmin,
  buscarAcessosEmpresa
);

/* =========================================================
   ATUALIZAR ACESSO DA EMPRESA

   PUT /api/auth/admin-empresa/:empresa_id/:role

   SOMENTE SUPER ADMIN.

   Permite alterar:
   - Nome de usuário
   - Senha
   - Duração da sessão

   Roles permitidas:
   - rh_empresa
   - ponto_empresa

   Caso a senha esteja vazia,
   mantém a senha atual.
========================================================= */

router.put(
  "/admin-empresa/:empresa_id/:role",
  auth,
  somenteSuperAdmin,
  atualizarAcessoEmpresa
);

/* =========================================================
   EXPORTAR ROTAS
========================================================= */

module.exports = router;