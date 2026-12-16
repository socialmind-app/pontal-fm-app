// Banco de dados: Postgres do Neon (DATABASE_URL).
// Sem DATABASE_URL (só no computador, para testar) usa um Postgres de
// teste dentro do próprio Node, que some quando o servidor desliga.
"use strict";
const crypto = require("crypto");

const URL_BANCO = process.env.DATABASE_URL || "";
let consultar;

if (URL_BANCO) {
  const { Pool } = require("pg");
  const pool = new Pool({ connectionString: URL_BANCO, max: 5, idleTimeoutMillis: 30000, connectionTimeoutMillis: 15000 });
  pool.on("error", e => console.error("banco:", e.message));
  consultar = (sql, params) => pool.query(sql, params);
} else {
  let db = null;
  consultar = async (sql, params) => {
    if (!db) { const { PGlite } = await import("@electric-sql/pglite"); db = new PGlite(); }
    return db.query(sql, params);
  };
}

async function query(sql, params) {
  // o Neon "cochila" quando ninguém usa; se a primeira tentativa falhar, tenta de novo
  try { return await consultar(sql, params || []); }
  catch (e) {
    if (/terminat|ECONNRESET|timeout|Connection/i.test(e.message || "")) return consultar(sql, params || []);
    throw e;
  }
}

async function preparar() {
  const comandos = [
    `CREATE TABLE IF NOT EXISTS documentos (chave text PRIMARY KEY, dados jsonb NOT NULL, atualizado timestamptz NOT NULL DEFAULT now(), autor text)`,
    `CREATE TABLE IF NOT EXISTS versoes (id bigserial PRIMARY KEY, chave text NOT NULL, dados jsonb NOT NULL, autor text, criado timestamptz NOT NULL DEFAULT now())`,
    `CREATE INDEX IF NOT EXISTS versoes_chave ON versoes (chave, id DESC)`,
    `CREATE TABLE IF NOT EXISTS imagens (id text PRIMARY KEY, tipo text NOT NULL, dados bytea NOT NULL, criado timestamptz NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS usuarios (email text PRIMARY KEY, nome text, senha text, senha_em timestamptz, criado timestamptz NOT NULL DEFAULT now(), ultimo_acesso timestamptz)`,
    `CREATE TABLE IF NOT EXISTS config (chave text PRIMARY KEY, valor text NOT NULL)`,
    // visitas do site novo: uma linha quando alguém abre uma tela ou dá play
    `CREATE TABLE IF NOT EXISTS visitas (id bigserial PRIMARY KEY, visitante text NOT NULL, pagina text NOT NULL, evento text NOT NULL, criado timestamptz NOT NULL DEFAULT now())`,
    `CREATE INDEX IF NOT EXISTS visitas_criado ON visitas (criado)`,
    // quem está com o site aberto agora (uma linha por pessoa, só atualiza a hora)
    `CREATE TABLE IF NOT EXISTS presenca (visitante text PRIMARY KEY, visto timestamptz NOT NULL DEFAULT now())`,
    // avisos no celular: quem ativou e quais programas quer
    `CREATE TABLE IF NOT EXISTS push_inscritos (endpoint text PRIMARY KEY, dados jsonb NOT NULL, programas jsonb NOT NULL DEFAULT '[]', criado timestamptz NOT NULL DEFAULT now(), atualizado timestamptz NOT NULL DEFAULT now())`,
    `CREATE TABLE IF NOT EXISTS push_enviados (chave text PRIMARY KEY, criado timestamptz NOT NULL DEFAULT now())`,
    // ouvintes que se cadastraram pelo card do app (nome, bairro e WhatsApp)
    `CREATE TABLE IF NOT EXISTS ouvintes (id text PRIMARY KEY, nome text NOT NULL, bairro text, cidade text, whatsapp text, criado timestamptz NOT NULL DEFAULT now(), atualizado timestamptz NOT NULL DEFAULT now())`,
    `ALTER TABLE ouvintes ADD COLUMN IF NOT EXISTS foto text`,
    // mural aberto: recados que os ouvintes cadastrados publicam pelo app
    `CREATE TABLE IF NOT EXISTS recados (id bigserial PRIMARY KEY, ouvinte text NOT NULL, nome text NOT NULL, bairro text, foto text, texto text NOT NULL, criado timestamptz NOT NULL DEFAULT now(), oculto boolean NOT NULL DEFAULT false)`,
    `CREATE INDEX IF NOT EXISTS recados_criado ON recados (criado DESC)`,
    // comentários nas notícias do app (a pessoa pode aparecer como "Anônimo"; a rádio vê quem foi)
    `CREATE TABLE IF NOT EXISTS comentarios (id bigserial PRIMARY KEY, noticia text NOT NULL, ouvinte text NOT NULL, nome text NOT NULL, bairro text, foto text, anonimo boolean NOT NULL DEFAULT false, texto text NOT NULL, criado timestamptz NOT NULL DEFAULT now(), oculto boolean NOT NULL DEFAULT false)`,
    `CREATE INDEX IF NOT EXISTS comentarios_noticia ON comentarios (noticia, criado DESC)`,
    // comentário só aparece depois que a rádio aprova no painel
    `ALTER TABLE comentarios ADD COLUMN IF NOT EXISTS aprovado boolean NOT NULL DEFAULT false`
  ];
  for (const c of comandos) await query(c);
}

// segredo que assina as sessões do painel: criado uma vez e guardado no banco
async function segredo() {
  const novo = crypto.randomBytes(48).toString("hex");
  await query("INSERT INTO config (chave, valor) VALUES ('segredo_sessao', $1) ON CONFLICT (chave) DO NOTHING", [novo]);
  return (await query("SELECT valor FROM config WHERE chave = 'segredo_sessao'")).rows[0].valor;
}

module.exports = { query, preparar, segredo, local: !URL_BANCO };
