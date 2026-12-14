const bcrypt = require("bcrypt");
const pool = require("../database/pool");


/* =========================================================
   LISTAR ADMINISTRADORES
========================================================= */

async function listarAdmins(req, res) {

  try {

    const result = await pool.query(`
      SELECT
        id,
        username,
        created_at
      FROM admins
      ORDER BY id ASC
    `);

    return res.json(result.rows);

  } catch (err) {

    console.error(
      "Erro ao listar admins:",
      err
    );

    return res.status(500).json({

      error: "Erro ao listar administradores.",
    });
  }
}


/* =========================================================
   ALTERAR SENHA DO ADMINISTRADOR
========================================================= */

async function alterarSenhaAdmin(req, res) {

  try {

    const { id } = req.params;

    const { password } = req.body;


    /* VALIDAR ID */

    if (!id) {

      return res.status(400).json({

        error: "ID do administrador é obrigatório.",
      });
    }


    /* VALIDAR SENHA */

    if (!password || String(password).trim().length < 4) {

      return res.status(400).json({

        error: "A nova senha deve ter pelo menos 4 caracteres.",
      });
    }


    /* VERIFICAR SE O ADMINISTRADOR EXISTE */

    const existe = await pool.query(
      `
      SELECT
        id,
        username
      FROM admins
      WHERE id = $1
      `,
      [id]
    );


    if (existe.rows.length === 0) {

      return res.status(404).json({

        error: "Administrador não encontrado.",
      });
    }


    /* CRIPTOGRAFAR SENHA COM BCRYPT */

    const hash = await bcrypt.hash(
      String(password),
      10
    );


    /* ATUALIZAR SENHA */

    await pool.query(
      `
      UPDATE admins
      SET password_hash = $1
      WHERE id = $2
      `,
      [hash, id]
    );


    return res.json({

      message: "Senha alterada com sucesso.",
    });


  } catch (err) {

    console.error(
      "Erro ao alterar senha do admin:",
      err
    );

    return res.status(500).json({

      error: "Erro ao alterar senha.",
    });
  }
}


/* =========================================================
   EXPORTAR CONTROLLER
========================================================= */

module.exports = {

  listarAdmins,

  alterarSenhaAdmin,
};