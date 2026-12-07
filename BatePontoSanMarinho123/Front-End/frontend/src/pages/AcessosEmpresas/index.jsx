import {
  useEffect,
  useState,
} from "react";

import { api } from "../../services/api";

import "./acessosEmpresas.css";

/* =========================================================
   CONFIGURAÇÕES DOS ACESSOS
========================================================= */

const TIPOS_ACESSO = [
  {
    role: "rh_empresa",
    titulo: "RH da Empresa",
    icone: "RH",
    duracaoPadrao: "8h",
    descricao:
      "Acesso ao painel administrativo, funcionários, relatórios e banco de horas.",
  },
  {
    role: "ponto_empresa",
    titulo: "Terminal de Ponto",
    icone: "⏱",
    duracaoPadrao: "30d",
    descricao:
      "Acesso destinado ao dispositivo utilizado para registrar o ponto.",
  },
];

/* =========================================================
   DURAÇÕES DAS SESSÕES
========================================================= */

const DURACOES_SESSAO = [
  { value: "4h", label: "4 horas" },
  { value: "8h", label: "8 horas" },
  { value: "12h", label: "12 horas" },
  { value: "1d", label: "1 dia" },
  { value: "7d", label: "7 dias" },
  { value: "15d", label: "15 dias" },
  { value: "30d", label: "30 dias" },
  { value: "60d", label: "60 dias" },
  { value: "90d", label: "90 dias" },
];

/* =========================================================
   ÍCONE DE MOSTRAR E OCULTAR SENHA
========================================================= */

function IconeSenha({ visivel }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {visivel ? (
        <>
          <path d="M3 3l18 18" />

          <path d="M10.6 10.7a2 2 0 002.7 2.7" />

          <path d="M9.8 5.2A10.8 10.8 0 0112 5c7 0 10 7 10 7a13.8 13.8 0 01-2.1 3.1" />

          <path d="M6.2 6.2C3.5 8.1 2 12 2 12s3 7 10 7a10 10 0 005.8-1.8" />
        </>
      ) : (
        <>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />

          <circle
            cx="12"
            cy="12"
            r="3"
          />
        </>
      )}
    </svg>
  );
}

/* =========================================================
   CARD INDIVIDUAL DE ACESSO
========================================================= */

function CardAcesso({
  empresaId,
  configuracao,
  acesso,
  onAtualizado,
}) {
  const {
    role,
    titulo,
    icone,
    descricao,
    duracaoPadrao,
  } = configuracao;

  /* =======================================================
     ESTADOS
  ======================================================= */

  const [username, setUsername] =
    useState(acesso?.username || "");

  const [password, setPassword] =
    useState("");

  const [mostrarSenha, setMostrarSenha] =
    useState(false);

  const [sessaoDuracao, setSessaoDuracao] =
    useState(
      acesso?.sessao_duracao ||
      duracaoPadrao
    );

  const [loading, setLoading] =
    useState(false);

  const [erro, setErro] =
    useState("");

  const [sucesso, setSucesso] =
    useState("");

  const acessoExiste =
    Boolean(acesso?.id);

  /* =======================================================
     ATUALIZAR CAMPOS QUANDO O ACESSO MUDAR
  ======================================================= */

  useEffect(() => {
    setUsername(
      acesso?.username || ""
    );

    setSessaoDuracao(
      acesso?.sessao_duracao ||
      duracaoPadrao
    );

    setPassword("");
    setMostrarSenha(false);

  }, [
    empresaId,
    acesso?.id,
    acesso?.username,
    acesso?.sessao_duracao,
    duracaoPadrao,
  ]);

  /* =======================================================
     LIMPAR MENSAGENS
  ======================================================= */

  function limparMensagens() {
    setErro("");
    setSucesso("");
  }

  /* =======================================================
     CRIAR OU ATUALIZAR ACESSO
  ======================================================= */

  async function salvarAcesso(event) {
    event.preventDefault();

    if (loading) {
      return;
    }

    limparMensagens();

    /* =====================================================
       VALIDAR EMPRESA
    ===================================================== */

    if (!empresaId) {
      setErro(
        "Selecione uma empresa."
      );

      return;
    }

    /* =====================================================
       VALIDAR USUÁRIO
    ===================================================== */

    const usuario =
      username.trim();

    if (
      usuario.length < 3 ||
      usuario.length > 100
    ) {
      setErro(
        "O usuário deve possuir entre 3 e 100 caracteres."
      );

      return;
    }

    /* =====================================================
       VALIDAR SENHA

       Obrigatória somente ao criar um acesso.
    ===================================================== */

    if (
      !acessoExiste &&
      !password
    ) {
      setErro(
        "Informe uma senha para criar o acesso."
      );

      return;
    }

    if (
      password &&
      password.trim().length < 6
    ) {
      setErro(
        "A senha deve possuir pelo menos 6 caracteres."
      );

      return;
    }

    if (
      password &&
      new TextEncoder()
        .encode(password).length > 72
    ) {
      setErro(
        "A senha excede o limite de 72 bytes."
      );

      return;
    }

    /* =====================================================
       VALIDAR DURAÇÃO
    ===================================================== */

    if (
      !DURACOES_SESSAO.some(
        (item) =>
          item.value === sessaoDuracao
      )
    ) {
      setErro(
        "Duração da sessão inválida."
      );

      return;
    }

    try {
      setLoading(true);

      const dados = {
        username: usuario,

        sessao_duracao:
          sessaoDuracao,
      };

      /*
        Se o campo estiver vazio,
        não enviamos uma nova senha.
      */

      if (password) {
        dados.password = password;
      }

      let response;

      /* ===================================================
         ATUALIZAR ACESSO EXISTENTE
      =================================================== */

      if (acessoExiste) {
        response = await api.put(
          `/auth/admin-empresa/${empresaId}/${role}`,
          dados
        );

      } else {

        /* =================================================
           CRIAR NOVO ACESSO
        ================================================= */

        response = await api.post(
          "/auth/admin-empresa",
          {
            ...dados,

            empresa_id:
              Number(empresaId),

            role,
          }
        );
      }

      /* ===================================================
         ATUALIZAR DADOS NA TELA
      =================================================== */

      if (response.data?.admin) {
        onAtualizado(
          empresaId,
          role,
          response.data.admin
        );
      }

      setSucesso(
        response.data?.message ||
        (
          acessoExiste
            ? "Acesso atualizado com sucesso."
            : "Acesso criado com sucesso."
        )
      );

      /*
        Por segurança, limpar a senha
        após salvar.
      */

      setPassword("");
      setMostrarSenha(false);

    } catch (error) {
      setErro(
        error.response?.data?.error ||
        "Não foi possível salvar o acesso."
      );

    } finally {
      setLoading(false);
    }
  }

  /* =======================================================
     VERIFICAR ALTERAÇÕES
  ======================================================= */

  const possuiAlteracoes =
    !acessoExiste ||
    username.trim() !== acesso?.username ||
    Boolean(password) ||
    sessaoDuracao !==
      (
        acesso?.sessao_duracao ||
        duracaoPadrao
      );

  /* =======================================================
     JSX
  ======================================================= */

  return (
    <section className="acessoCard">

      {/* CABEÇALHO */}

      <div className="acessoCardHeader">

        <div className="acessoIcon">
          {icone}
        </div>

        <div className="acessoCardTitulo">

          <h2>
            {titulo}
          </h2>

          <p>
            {descricao}
          </p>

        </div>

      </div>

      {/* STATUS DO ACESSO */}

      <div className="acessoStatusLinha">

        <span
          className={
            `acessoStatus ${
              acessoExiste
                ? acesso.ativo
                  ? "ativo"
                  : "inativo"
                : "pendente"
            }`
          }
        >
          {acessoExiste
            ? acesso.ativo
              ? "Acesso ativo"
              : "Acesso desativado"
            : "Acesso não cadastrado"}
        </span>

      </div>

      {/* USUÁRIO ATUAL */}

      {acessoExiste && (
        <div className="acessoAtual">

          <span>
            Usuário cadastrado
          </span>

          <strong>
            {acesso.username}
          </strong>

          <small>
            Senha cadastrada e protegida
          </small>

        </div>
      )}

      {/* MENSAGENS */}

      {erro && (
        <div
          className="acessoMensagem erro"
          role="alert"
        >
          {erro}
        </div>
      )}

      {sucesso && (
        <div
          className="acessoMensagem sucesso"
          role="status"
        >
          {sucesso}
        </div>
      )}

      {/* FORMULÁRIO */}

      <form
        className="acessoForm"
        onSubmit={salvarAcesso}
      >

        {/* USUÁRIO */}

        <div className="acessoCampo">

          <label
            htmlFor={`username-${role}`}
          >
            Nome de usuário
          </label>

          <input
            id={`username-${role}`}
            type="text"
            value={username}
            onChange={(e) => {
              setUsername(
                e.target.value
              );

              limparMensagens();
            }}
            placeholder={
              role === "rh_empresa"
                ? "Ex.: empresa.rh"
                : "Ex.: empresa.ponto"
            }
            autoComplete="off"
            maxLength={100}
            disabled={loading}
            required
          />

          <small>
            {acessoExiste
              ? "Você pode alterar o usuário atual."
              : "Defina o usuário utilizado no login."}
          </small>

        </div>

        {/* SENHA */}

        <div className="acessoCampo">

          <label
            htmlFor={`password-${role}`}
          >
            {acessoExiste
              ? "Nova senha"
              : "Senha"}
          </label>

          <div className="acessoSenhaWrapper">

            <input
              id={`password-${role}`}
              type={
                mostrarSenha
                  ? "text"
                  : "password"
              }
              value={password}
              onChange={(e) => {
                setPassword(
                  e.target.value
                );

                limparMensagens();
              }}
              placeholder={
                acessoExiste
                  ? "Digite para alterar a senha"
                  : "Mínimo 6 caracteres"
              }
              autoComplete="new-password"
              disabled={loading}
              required={!acessoExiste}
            />

            <button
              type="button"
              className="btnMostrarSenha"
              onClick={() => {
                setMostrarSenha(
                  (anterior) =>
                    !anterior
                );
              }}
              title={
                mostrarSenha
                  ? "Ocultar senha"
                  : "Mostrar senha"
              }
              aria-label={
                mostrarSenha
                  ? "Ocultar senha"
                  : "Mostrar senha"
              }
              aria-pressed={mostrarSenha}
              disabled={loading}
            >
              <IconeSenha
                visivel={mostrarSenha}
              />
            </button>

          </div>

          <small>
            {acessoExiste
              ? "Deixe em branco para manter a senha atual."
              : "Recomendamos uma senha forte e exclusiva."}
          </small>

        </div>

        {/* DURAÇÃO DA SESSÃO */}

        <div className="acessoCampo">

          <label
            htmlFor={`sessao-${role}`}
          >
            Duração da sessão
          </label>

          <select
            id={`sessao-${role}`}
            value={sessaoDuracao}
            onChange={(e) => {
              setSessaoDuracao(
                e.target.value
              );

              limparMensagens();
            }}
            disabled={loading}
          >
            {DURACOES_SESSAO.map(
              (duracao) => (
                <option
                  key={duracao.value}
                  value={duracao.value}
                >
                  {duracao.label}
                </option>
              )
            )}
          </select>

          <small>
            {role === "rh_empresa"
              ? "Padrão recomendado: 8 horas."
              : "Padrão recomendado: 30 dias."}
          </small>

        </div>

        {/* BOTÃO SALVAR */}

        <button
          type="submit"
          className="btnCriarAcesso"
          disabled={
            loading ||
            !possuiAlteracoes
          }
        >
          {loading
            ? "Salvando..."
            : acessoExiste
              ? "Salvar alterações"
              : "Criar acesso"}
        </button>

        {/* CANCELAR ALTERAÇÕES */}

        {acessoExiste &&
          possuiAlteracoes && (
            <button
              type="button"
              className="btnCancelarAcesso"
              disabled={loading}
              onClick={() => {
                setUsername(
                  acesso.username
                );

                setPassword("");

                setMostrarSenha(false);

                setSessaoDuracao(
                  acesso.sessao_duracao ||
                  duracaoPadrao
                );

                limparMensagens();
              }}
            >
              Cancelar alterações
            </button>
          )}

      </form>

    </section>
  );
}

/* =========================================================
   PÁGINA PRINCIPAL
========================================================= */

export default function AcessosEmpresas() {

  /* =======================================================
     ESTADOS
  ======================================================= */

  const [empresas, setEmpresas] =
    useState([]);

  const [empresaId, setEmpresaId] =
    useState("");

  const [dadosAcessos, setDadosAcessos] =
    useState(null);

  const [
    loadingEmpresas,
    setLoadingEmpresas,
  ] = useState(true);

  const [
    loadingAcessos,
    setLoadingAcessos,
  ] = useState(false);

  const [
    erroEmpresas,
    setErroEmpresas,
  ] = useState("");

  const [
    erroAcessos,
    setErroAcessos,
  ] = useState("");

  const [
    versaoConsulta,
    setVersaoConsulta,
  ] = useState(0);

  /* =======================================================
     CARREGAR EMPRESAS
  ======================================================= */

  async function carregarEmpresas() {
    try {
      setLoadingEmpresas(true);
      setErroEmpresas("");

      const response =
        await api.get(
          "/empresas"
        );

      const dados =
        response.data;

      const lista =
        Array.isArray(dados)
          ? dados
          : Array.isArray(
              dados?.empresas
            )
          ? dados.empresas
          : [];

      setEmpresas(lista);

      /*
        Limpar seleção caso a empresa
        não esteja mais disponível.
      */

      setEmpresaId((atual) => {
        if (
          atual &&
          !lista.some(
            (empresa) =>
              String(empresa.id) === atual
          )
        ) {
          return "";
        }

        return atual;
      });

    } catch (error) {
      setErroEmpresas(
        error.response?.data?.error ||
        "Não foi possível carregar as empresas."
      );

    } finally {
      setLoadingEmpresas(false);
    }
  }

  /* =======================================================
     CARREGAR EMPRESAS AO ABRIR
  ======================================================= */

  useEffect(() => {
    carregarEmpresas();
  }, []);

  /* =======================================================
     BUSCAR ACESSOS DA EMPRESA SELECIONADA
  ======================================================= */

  useEffect(() => {

    let cancelado = false;

    setDadosAcessos(null);
    setErroAcessos("");

    if (!empresaId) {
      setLoadingAcessos(false);

      return;
    }

    async function carregarAcessos() {
      try {
        setLoadingAcessos(true);

        const response = await api.get(
          `/auth/admin-empresa/${empresaId}`
        );

        if (cancelado) {
          return;
        }

        if (
          !response.data?.acessos ||
          String(
            response.data?.empresa?.id
          ) !== String(empresaId)
        ) {
          throw new Error(
            "Resposta inválida ao consultar os acessos."
          );
        }

        setDadosAcessos({
          empresaId:
            String(empresaId),

          acessos:
            response.data.acessos,
        });

      } catch (error) {
        if (cancelado) {
          return;
        }

        setDadosAcessos(null);

        setErroAcessos(
          error.response?.data?.error ||
          "Não foi possível consultar os acessos."
        );

      } finally {
        if (!cancelado) {
          setLoadingAcessos(false);
        }
      }
    }

    carregarAcessos();

    return () => {
      cancelado = true;
    };

  }, [
    empresaId,
    versaoConsulta,
  ]);

  /* =======================================================
     ATUALIZAR ACESSO APÓS SALVAR
  ======================================================= */

  function atualizarAcessoNaTela(
    empresaAlterada,
    role,
    acessoAtualizado
  ) {
    setDadosAcessos((anterior) => {

      if (
        !anterior ||
        anterior.empresaId !==
          String(empresaAlterada)
      ) {
        return anterior;
      }

      return {
        ...anterior,

        acessos: {
          ...anterior.acessos,

          [role]:
            acessoAtualizado,
        },
      };
    });
  }

  /* =======================================================
     EMPRESA SELECIONADA
  ======================================================= */

  const empresaSelecionada =
    empresas.find(
      (empresa) =>
        String(empresa.id) ===
        String(empresaId)
    );

  const acessosCarregados =
    dadosAcessos?.empresaId ===
      String(empresaId) &&
    Boolean(dadosAcessos?.acessos);

  /* =======================================================
     JSX
  ======================================================= */

  return (
    <div className="acessosPage">

      {/* ===================================================
          CABEÇALHO
      =================================================== */}

      <section className="acessosHeader">

        <div>

          <span className="acessosTag">
            Super Administrador
          </span>

          <h1>
            Acessos das Empresas
          </h1>

          <p>
            Consulte, crie e gerencie os
            usuários de RH e do terminal
            de ponto de cada empresa.
          </p>

        </div>

        <button
          type="button"
          className="btnAtualizarEmpresas"
          onClick={carregarEmpresas}
          disabled={loadingEmpresas}
        >
          {loadingEmpresas
            ? "Carregando..."
            : "↻ Atualizar empresas"}
        </button>

      </section>

      {/* ===================================================
          SELEÇÃO DA EMPRESA
      =================================================== */}

      <section className="acessoCard acessoEmpresaCard">

        <div className="acessoCardHeader">

          <div className="acessoIcon">
            🏢
          </div>

          <div>

            <h2>
              Selecionar empresa
            </h2>

            <p>
              Escolha a empresa que deseja
              gerenciar.
            </p>

          </div>

        </div>

        {erroEmpresas && (
          <div
            className="acessoMensagem erro"
            role="alert"
          >
            {erroEmpresas}
          </div>
        )}

        <div className="acessoCampo">

          <label htmlFor="empresa">
            Empresa
          </label>

          <select
            id="empresa"
            value={empresaId}
            onChange={(e) => {
              setDadosAcessos(null);
              setErroAcessos("");

              setEmpresaId(
                e.target.value
              );
            }}
            disabled={
              loadingEmpresas
            }
          >

            <option value="">
              {loadingEmpresas
                ? "Carregando empresas..."
                : "Selecione uma empresa"}
            </option>

            {empresas.map(
              (empresa) => (
                <option
                  key={empresa.id}
                  value={empresa.id}
                >
                  {empresa.nome_fantasia ||
                    empresa.nome ||
                    `Empresa ${empresa.id}`}
                </option>
              )
            )}

          </select>

        </div>

        {/* EMPRESA ATUAL */}

        {empresaSelecionada && (
          <div className="acessoResumo">

            <span>
              Empresa selecionada
            </span>

            <strong>
              {empresaSelecionada.nome_fantasia ||
                empresaSelecionada.nome}
            </strong>

            <small>
              {empresaSelecionada.ativo === false
                ? "Empresa desativada"
                : "Gerenciamento dos acessos de RH e Ponto"}
            </small>

          </div>
        )}

      </section>

      {/* ===================================================
          NENHUMA EMPRESA SELECIONADA
      =================================================== */}

      {!empresaId && (
        <section className="acessoEstadoVazio">

          <div className="acessoEstadoIcone">
            🏢
          </div>

          <h2>
            Selecione uma empresa
          </h2>

          <p>
            Os acessos de RH e do terminal
            de ponto serão exibidos aqui.
          </p>

        </section>
      )}

      {/* ===================================================
          CARREGANDO ACESSOS
      =================================================== */}

      {empresaId &&
        loadingAcessos && (
          <section className="acessoEstadoVazio">

            <div className="acessoSpinner" />

            <h2>
              Carregando acessos...
            </h2>

            <p>
              Consultando os usuários
              cadastrados.
            </p>

          </section>
        )}

      {/* ===================================================
          ERRO AO CONSULTAR ACESSOS
      =================================================== */}

      {empresaId &&
        erroAcessos && (
          <section className="acessoCard">

            <div
              className="acessoMensagem erro"
              role="alert"
            >
              {erroAcessos}
            </div>

            <button
              type="button"
              className="btnAtualizarEmpresas"
              onClick={() => {
                setVersaoConsulta(
                  (anterior) =>
                    anterior + 1
                );
              }}
            >
              Tentar novamente
            </button>

          </section>
        )}

      {/* ===================================================
          ACESSOS RH E PONTO
      =================================================== */}

      {empresaId &&
        !loadingAcessos &&
        !erroAcessos &&
        acessosCarregados && (

          <div className="acessosGrid">

            {TIPOS_ACESSO.map(
              (configuracao) => (

                <CardAcesso
                  key={
                    `${empresaId}-${configuracao.role}`
                  }
                  empresaId={
                    empresaId
                  }
                  configuracao={
                    configuracao
                  }
                  acesso={
                    dadosAcessos.acessos[
                      configuracao.role
                    ] || null
                  }
                  onAtualizado={
                    atualizarAcessoNaTela
                  }
                />

              )
            )}

          </div>
        )}

      {/* ===================================================
          INFORMAÇÃO DE SEGURANÇA
      =================================================== */}

      {empresaId &&
        acessosCarregados && (
          <div className="acessoAvisoSeguranca">

            <span>
              🔒
            </span>

            <div>

              <strong>
                Segurança dos acessos
              </strong>

              <p>
                As senhas são armazenadas
                de forma protegida e não
                podem ser recuperadas.
                Para alterar uma senha,
                informe uma nova no campo
                correspondente.
              </p>

            </div>

          </div>
        )}

    </div>
  );
}