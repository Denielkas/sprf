const crypto = require("node:crypto");

function gerarVersaoSessao(admin) {
  return crypto
    .createHmac("sha256", process.env.JWT_SECRET)
    .update(
      JSON.stringify([
        String(admin.id),
        admin.password_hash,
        admin.username,
        admin.role,
        admin.empresa_id ?? null,
        admin.sessao_duracao ?? null,
      ])
    )
    .digest("hex");
}

module.exports = {
  gerarVersaoSessao,
};