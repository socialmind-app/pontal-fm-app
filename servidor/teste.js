// Teste do servidor com banco de teste (não usa o Neon). Rode: npm run teste
"use strict";
process.env.ADMIN_EMAILS = "dono@teste.com, outra@teste.com";
process.env.CODIGO_ACESSO = "codigo-de-teste-123";
process.env.GOOGLE_CLIENT_ID = "id-do-google-de-teste";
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

  // ---- entrar com o Google (o Google de verdade é trocado por um falso) ----
  const daqui = s => Math.floor(Date.now() / 1000) + s;
  const CARTOES = {
    bom: { aud: "id-do-google-de-teste", iss: "https://accounts.google.com", email: "Outra@Teste.com", email_verified: "true", exp: String(daqui(600)), name: "Maria" },
    outroApp: { aud: "id-de-outro-site", iss: "accounts.google.com", email: "outra@teste.com", email_verified: true, exp: String(daqui(600)) },
    estranho: { aud: "id-do-google-de-teste", iss: "accounts.google.com", email: "estranho@teste.com", email_verified: true, exp: String(daqui(600)) },
    naoConfirmado: { aud: "id-do-google-de-teste", iss: "accounts.google.com", email: "outra@teste.com", email_verified: "false", exp: String(daqui(600)) },
    vencido: { aud: "id-do-google-de-teste", iss: "accounts.google.com", email: "outra@teste.com", email_verified: true, exp: String(daqui(-60)) }
  };
  srv._trocarConferirGoogle(async c => CARTOES[c] || null);
  srv._zerarTentativas();
  r = await pedir("GET", "/api/config"); assert.equal(r.corpo.google, "id-do-google-de-teste"); console.log("ok  painel sabe que o Google está ligado");
  r = await pedir("POST", "/api/entrar-google", { credencial: "falso" }); assert.equal(r.status, 401); console.log("ok  cartão do Google falso não entra");
  r = await pedir("POST", "/api/entrar-google", { credencial: "outroApp" }); assert.equal(r.status, 401); console.log("ok  cartão feito para outro site não entra");
  r = await pedir("POST", "/api/entrar-google", { credencial: "naoConfirmado" }); assert.equal(r.status, 401); console.log("ok  e-mail não confirmado no Google não entra");
  r = await pedir("POST", "/api/entrar-google", { credencial: "vencido" }); assert.equal(r.status, 401); console.log("ok  cartão vencido não entra");
  r = await pedir("POST", "/api/entrar-google", { credencial: "estranho" }); assert.equal(r.status, 403); console.log("ok  Google de quem não está na lista não entra");
  r = await pedir("POST", "/api/entrar-google", { credencial: "bom" }); assert.equal(r.status, 200); assert.equal(r.corpo.email, "outra@teste.com");
  r = await pedir("GET", "/api/eu", null, r.corpo.cracha); assert.equal(r.status, 200); assert.equal(r.corpo.nome, "Maria"); console.log("ok  entra com o Google e o painel abre");
  r = await pedir("POST", "/api/entrar", { email: "outra@teste.com", senha: "qualquer" }); assert.equal(r.status, 401); console.log("ok  quem entrou pelo Google não ganha senha sozinho");

  // ---- visitas do site novo + números do site antigo ----
  const mandar = async (corpo) => {
    const x = await fetch(base + "/api/visita", { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(corpo) });
    return x.status;
  };
  assert.equal(await mandar({ v: "abc", e: "ver", p: "/" }), 400); console.log("ok  visita com código estranho é recusada");
  assert.equal(await mandar({ v: "visitante0001", e: "hackear", p: "/" }), 400); console.log("ok  tipo de visita estranho é recusado");
  assert.equal(await mandar({ v: "visitante0001", e: "ver", p: "/" }), 200);
  assert.equal(await mandar({ v: "visitante0001", e: "ver", p: "/tela/equipe" }), 200);
  assert.equal(await mandar({ v: "visitante0001", e: "play", p: "/" }), 200);
  assert.equal(await mandar({ v: "visitante0002", e: "ver", p: "/" }), 200);
  assert.equal(await mandar({ v: "visitante0003", e: "ping", p: "/" }), 200);
  r = await pedir("GET", "/api/estatisticas"); assert.equal(r.status, 401); console.log("ok  números só com senha");
  r = await pedir("GET", "/api/estatisticas", null, cracha);
  assert.equal(r.status, 200);
  assert.equal(r.corpo.novo.visitantes, 2); assert.equal(r.corpo.novo.visualizacoes, 3); assert.equal(r.corpo.novo.plays, 1);
  assert.equal(r.corpo.novo.online, 3); assert.equal(r.corpo.novo.paginas[0].p, "/"); assert.equal(r.corpo.novo.paginas[0].n, 2);
  assert.equal(r.corpo.antigo.erro, "sem-login");
  console.log("ok  conta visitantes, telas vistas, plays e quem está online");

  const HTML_ANTIGO = `<div class="panel-heading"> Esta Semana </div>
    <div class="bar-container"> <div title="19 - Dec 08" rel="tooltip" class="bar-fill " style="height:90%;"></div></div>
    <div class="bar-container"> <div title="7 - Dec 31" rel="tooltip" class="bar-fill " style="height:30%;"></div></div>
    <div class="panel-heading"> Estatísticas de hoje </div>
    <div class="black"> <p class="num">1</p> <p class="desc">Online</p></div>
    <div class="black"> <p class="num">10</p> <p class="desc">Visitantes</p></div>
    <div class="black"> <p class="num">12</p> <p class="desc">Visualizações de Páginas</p></div>
    <div class="black"> <p class="num">1.2</p> <p class="desc">Visualizações por visita</p></div>
    <div class="black"> <p class="num">90%</p> <p class="desc">Taxa de rejeição</p></div>
    <div class="panel-heading"> Top páginas </div><div class="stats-list">6<a target="_blank" class="stats-link" href='/'>/</a><br> 2<a target="_blank" class="stats-link" href='/news'>/news</a><br></div>
    <div class="panel-heading"> Top Referências </div>`;
  const lido = srv.lerPainelAntigo(HTML_ANTIGO, "2026-12-15");
  assert.equal(lido.online, 1); assert.equal(lido.visitantes, 10); assert.equal(lido.visualizacoes, 12);
  assert.equal(lido.porVisita, 1.2); assert.equal(lido.rejeicao, 90);
  assert.deepEqual(lido.semana, [{ dia: "2026-12-08", visitantes: 19 }, { dia: "2025-12-31", visitantes: 7 }]);
  assert.deepEqual(lido.paginas, [{ p: "/", n: 6 }, { p: "/news", n: 2 }]);
  assert.throws(() => srv.lerPainelAntigo("<form>Entrar</form>"));
  console.log("ok  lê os números do painel antigo (e percebe quando o login falha)");

  process.env.SITE_ANTIGO_USUARIO = "usuario-de-teste"; process.env.SITE_ANTIGO_SENHA = "senha-de-teste";
  let buscas = 0;
  srv._trocarBuscarAntigo(async () => { buscas++; return srv.lerPainelAntigo(HTML_ANTIGO, "2026-12-15"); });
  r = await pedir("GET", "/api/estatisticas", null, cracha); assert.equal(r.corpo.antigo.visitantes, 10);
  r = await pedir("GET", "/api/estatisticas", null, cracha); assert.equal(buscas, 1); console.log("ok  junta o site antigo e guarda por 10 minutos");
  srv._trocarBuscarAntigo(async () => { throw new Error("fora do ar"); });
  r = await pedir("GET", "/api/estatisticas", null, cracha); assert.equal(r.status, 200); assert.equal(r.corpo.antigo.erro, "falhou");
  console.log("ok  se o site antigo cair, o painel continua abrindo");
  delete process.env.SITE_ANTIGO_USUARIO; delete process.env.SITE_ANTIGO_SENHA;

  srv._zerarTentativas();
  for (let i = 0; i < 12; i++) r = await pedir("POST", "/api/entrar", { email: "dono@teste.com", senha: "x" });
  assert.equal(r.status, 429); console.log("ok  bloqueia depois de muitas tentativas");

  console.log("\nTODOS OS TESTES PASSARAM");
  process.exit(0);
})().catch(e => { console.error("FALHOU:", e); process.exit(1); });
