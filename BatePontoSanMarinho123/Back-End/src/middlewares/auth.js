const jwt = require("jsonwebtoken");

const pool = require("../database/pool");

const {
  gerarVersaoSessao,
} = require("../services/session.service");

/* =========================================================
   ROLES DO SISTEMA
========================================================= */

const ROLES = {
  SUPER_ADMIN: "super_admin",
  RH_EMPRESA: "rh_empresa",
  PONTO_EMPRESA: "ponto_empresa",
};

/* =========================================================
   AUTENTICAÇÃO

   Verifica o JWT e coloca os dados do usuário em:

   req.user
========================================================= */

async function auth(req, res, next) {
  const header = req.headers.authorization || "";

  const token = header.startsWith("Bearer ")
    ? header.slice(7).trim()
    : null;

  if (!token) {
    return res.status(401).json({
      error: "Token não informado.",
    });
  }

  if (!process.env.JWT_SECRET) {
    return res.status(500).json({
      error: "Configuração de autenticação inválida.",
    });
  }

  let payload;

  try {
    payload = jwt.verify(
      token,
      process.env.JWT_SECRET,
      {
        algorithms: ["HS256"],
      }
    );
  } catch (err) {
    return res.status(401).json({
      error:
        err.name === "TokenExpiredError"
          ? "Sessão expirada. Faça login novamente."
          : "Token inválido.",
    });
  }

  const usuarioId = Number(payload?.sub);

  if (
    !Number.isSafeInteger(usuarioId) ||
    usuarioId <= 0 ||
    !Number.isFinite(payload?.exp) ||
    !Object.values(ROLES).includes(payload?.role) ||
    typeof payload?.sessao_versao !== "string"
  ) {
    return res.status(401).json({
      error: "Sessão inválida. Faça login novamente.",
    });
  }

  try {
    const { rows } = await pool.query(
      `
      SELECT
        a.id,
        a.username,
        a.password_hash,
        a.role,
        a.empresa_id,
        a.sessao_duracao,
        a.ativo,
        e.ativo AS empresa_ativa

      FROM admins a

      LEFT JOIN empresas e
        ON e.id = a.empresa_id

      WHERE a.id = $1

      LIMIT 1
      `,
      [usuarioId]
    );

    const admin = rows[0];

    if (!admin || admin.ativo !== true) {
      return res.status(401).json({
        error: "Acesso desativado ou inexistente.",
      });
    }

    const empresaId =
      admin.role === ROLES.SUPER_ADMIN
        ? null
        : Number(admin.empresa_id);

    if (
      admin.role !== ROLES.SUPER_ADMIN &&
      (
        !Number.isSafeInteger(empresaId) ||
        empresaId <= 0 ||
        admin.empresa_ativa !== true
      )
    ) {
      return res.status(403).json({
        error: "Empresa indisponível ou desativada.",
      });
    }

    if (
      payload.role !== admin.role ||
      payload.sessao_versao !== gerarVersaoSessao(admin) ||
      (
        empresaId === null
          ? payload.empresa_id !== null
          : Number(payload.empresa_id) !== empresaId
      )
    ) {
      return res.status(401).json({
        error: "Acesso atualizado. Faça login novamente.",
      });
    }

    req.user = {
      id: usuarioId,
      username: admin.username,
      role: admin.role,
      empresa_id: empresaId,
    };

    return next();

  } catch (err) {
    console.error(
      "Falha ao consultar autenticação:",
      err.code || err.name
    );

    return res.status(503).json({
      error: "Serviço de autenticação indisponível.",
    });
  }
}

/* =========================================================
   SOMENTE SUPER ADMIN
========================================================= */

function somenteSuperAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: "Usuário não autenticado.",
    });
  }

  if (
    req.user.role !== ROLES.SUPER_ADMIN
  ) {
    return res.status(403).json({
      error:
        "Acesso permitido somente ao Super Admin.",
    });
  }

  return next();
}

/* =========================================================
   SOMENTE RH
========================================================= */

function somenteRH(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: "Usuário não autenticado.",
    });
  }

  if (
    req.user.role !== ROLES.RH_EMPRESA
  ) {
    return res.status(403).json({
      error:
        "Acesso permitido somente ao RH da empresa.",
    });
  }

  if (!req.user.empresa_id) {
    return res.status(403).json({
      error:
        "Usuário do RH não está vinculado a uma empresa.",
    });
  }

  return next();
}

/* =========================================================
   SOMENTE PONTO
========================================================= */

function somentePonto(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: "Usuário não autenticado.",
    });
  }

  if (
    req.user.role !== ROLES.PONTO_EMPRESA
  ) {
    return res.status(403).json({
      error:
        "Acesso permitido somente ao terminal de ponto.",
    });
  }

  if (!req.user.empresa_id) {
    return res.status(403).json({
      error:
        "Terminal de ponto não está vinculado a uma empresa.",
    });
  }

  return next();
}

/* =========================================================
   SUPER ADMIN OU RH
========================================================= */

function superAdminOuRH(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: "Usuário não autenticado.",
    });
  }

  const permitido =
    req.user.role === ROLES.SUPER_ADMIN ||
    req.user.role === ROLES.RH_EMPRESA;

  if (!permitido) {
    return res.status(403).json({
      error:
        "Você não possui permissão para acessar esta área.",
    });
  }

  return next();
}

/* =========================================================
   RH OU PONTO
========================================================= */

function rhOuPonto(req, res, next) {
  if (!req.user) {
    return res.status(401).json({
      error: "Usuário não autenticado.",
    });
  }

  const permitido =
    req.user.role === ROLES.RH_EMPRESA ||
    req.user.role === ROLES.PONTO_EMPRESA;

  if (!permitido) {
    return res.status(403).json({
      error:
        "Acesso não permitido para este usuário.",
    });
  }

  if (!req.user.empresa_id) {
    return res.status(403).json({
      error:
        "Usuário não vinculado a uma empresa.",
    });
  }

  return next();
}

/* =========================================================
   QUALQUER USUÁRIO DE EMPRESA
========================================================= */

function somenteUsuarioEmpresa(
  req,
  res,
  next
) {
  if (!req.user) {
    return res.status(401).json({
      error: "Usuário não autenticado.",
    });
  }

  if (
    req.user.role === ROLES.SUPER_ADMIN
  ) {
    return res.status(403).json({
      error:
        "Esta operação deve ser realizada por um usuário da empresa.",
    });
  }

  if (!req.user.empresa_id) {
    return res.status(403).json({
      error:
        "Usuário não vinculado a uma empresa.",
    });
  }

  return next();
}

/* =========================================================
   EXPORTS
========================================================= */

module.exports = {
  auth,
  somenteSuperAdmin,
  somenteRH,
  somentePonto,
  superAdminOuRH,
  rhOuPonto,
  somenteUsuarioEmpresa,
  ROLES,
};