// Teste do servidor com banco de teste (não usa o Neon). Rode: npm run teste
"use strict";
process.env.ADMIN_EMAILS = "dono@teste.com, outra@teste.com";
process.env.CODIGO_ACESSO = "codigo-de-teste-123";
process.env.PORT = "0";
delete process.env.DATABASE_URL;
const assert = require("assert");
const banco = require("./banco");
const { app } = require("./servidor");

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

(async () => {
  await banco.preparar();
  const srv = require("./servidor");
  // inicia sem listen fixo
  const segredo = await banco.segredo();
  process.env.SEGREDO_SESSAO = segredo;
  await new Promise(r => setTimeout(r, 10));
  const server = app.listen(0);
  // o SEGREDO é lido no iniciar(); aqui chamamos só a parte que importa
  await srv.iniciar().catch(() => {});
  const base = "http://127.0.0.1:" + server.address().port;
  const pedir = async (metodo, url, corpo, cracha) => {
    const r = await fetch(base + url, { method: metodo, headers: Object.assign({ "Content-Type": "application/json" }, cracha ? { Authorization: "Bearer " + cracha } : {}), body: corpo ? JSON.stringify(corpo) : undefined });
    const tipo = r.headers.get("content-type") || "";
    return { status: r.status, corpo: tipo.includes("json") ? await r.json() : await r.arrayBuffer(), tipo, cors: r.headers.get("access-control-allow-origin") };
  };
  let r;

  r = await pedir("GET", "/api/saude"); assert.equal(r.status, 200); console.log("ok  servidor responde");
  r = await pedir("GET", "/api/conteudo"); assert.equal(r.corpo.conteudo, null); assert.equal(r.cors, "*"); console.log("ok  conteúdo vazio no começo (site usa o arquivo)");

  r = await pedir("PUT", "/api/conteudo", { conteudo: { banners: [] } }); assert.equal(r.status, 401); console.log("ok  sem senha não grava");
  r = await pedir("PUT", "/api/conteudo", { conteudo: { banners: [] } }, "falso.cracha"); assert.equal(r.status, 401); console.log("ok  crachá falso não grava");

  r = await pedir("POST", "/api/entrar", { email: "dono@teste.com", senha: "qualquer" }); assert.equal(r.status, 401); assert.match(r.corpo.erro, /Primeiro acesso/); console.log("ok  sem senha criada pede primeiro acesso");
  r = await pedir("POST", "/api/primeiro-acesso", { email: "estranho@teste.com", codigo: "codigo-de-teste-123", senha: "12345678" }); assert.equal(r.status, 403); console.log("ok  e-mail fora da lista não cria senha");
  r = await pedir("POST", "/api/primeiro-acesso", { email: "dono@teste.com", codigo: "errado", senha: "12345678" }); assert.equal(r.status, 403); console.log("ok  código errado não cria senha");
  r = await pedir("POST", "/api/primeiro-acesso", { email: "dono@teste.com", codigo: "codigo-de-teste-123", senha: "123" }); assert.equal(r.status, 400); console.log("ok  senha curta recusada");
  r = await pedir("POST", "/api/primeiro-acesso", { email: "Dono@Teste.com", codigo: "codigo-de-teste-123", senha: "senha-boa-1", nome: "Tio" }); assert.equal(r.status, 200); assert.ok(r.corpo.cracha); console.log("ok  primeiro acesso cria a senha");

  r = await pedir("POST", "/api/entrar", { email: "dono@teste.com", senha: "errada" }); assert.equal(r.status, 401); console.log("ok  senha errada não entra");
  r = await pedir("POST", "/api/entrar", { email: "dono@teste.com", senha: "senha-boa-1" }); assert.equal(r.status, 200); const cracha = r.corpo.cracha; console.log("ok  entra com a senha certa");
  r = await pedir("GET", "/api/eu", null, cracha); assert.equal(r.corpo.nome, "Tio"); console.log("ok  sabe quem entrou");

  const conteudo = { banners: [{ id: "b1", titulo: "Promo", imagem: PNG, ativo: true }], ofertas: [{ id: "o1", imagem: PNG }], galeria: [{ src: PNG, legenda: "x" }] };
  r = await pedir("PUT", "/api/conteudo", { conteudo }, cracha); assert.equal(r.status, 200);
  const img = r.corpo.conteudo.banners[0].imagem;
  assert.match(img, /\/img\/[a-f0-9]{32}\.png$/); assert.equal(r.corpo.conteudo.galeria[0].src, img); assert.equal(r.corpo.fotos, 3);
  console.log("ok  fotos viram link (mesma foto não duplica)");
  r = await pedir("GET", "/api/conteudo"); assert.equal(r.corpo.conteudo.banners[0].titulo, "Promo"); console.log("ok  site lê o conteúdo salvo");
  r = await pedir("GET", new URL(img).pathname); assert.equal(r.status, 200); assert.equal(r.tipo, "image/png"); assert.ok(r.corpo.byteLength > 50); console.log("ok  foto abre pelo link");
  r = await pedir("GET", "/img/naoexiste"); assert.equal(r.status, 404); console.log("ok  foto inexistente dá 404");

  r = await pedir("PUT", "/api/painel/anunciantes", { dados: [{ nome: "Loja" }] }, cracha); assert.equal(r.status, 200);
  r = await pedir("PUT", "/api/painel/qualquercoisa", { dados: 1 }, cracha); assert.equal(r.status, 404);
  r = await pedir("GET", "/api/painel"); assert.equal(r.status, 401);
  r = await pedir("GET", "/api/painel", null, cracha); assert.deepEqual(r.corpo.dados.anunciantes, [{ nome: "Loja" }]); console.log("ok  dados do painel só com senha");

  r = await pedir("PUT", "/api/conteudo", { conteudo: { banners: [{ imagem: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" }] } }, cracha); assert.equal(r.status, 400); console.log("ok  formato de imagem perigoso (SVG) é recusado");

  const v = (await banco.query("SELECT count(*)::int AS n FROM versoes WHERE chave = 'conteudo'")).rows[0].n; assert.equal(v, 1); console.log("ok  guarda versões anteriores");

  for (let i = 0; i < 12; i++) r = await pedir("POST", "/api/entrar", { email: "dono@teste.com", senha: "x" });
  assert.equal(r.status, 429); console.log("ok  bloqueia depois de muitas tentativas");

  console.log("\nTODOS OS TESTES PASSARAM");
  process.exit(0);
})().catch(e => { console.error("FALHOU:", e); process.exit(1); });
