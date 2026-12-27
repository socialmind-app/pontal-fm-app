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

  // ---- visitas do site ----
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
  console.log("ok  conta visitantes, telas vistas, plays e quem está online");

  srv._zerarTentativas();
  for (let i = 0; i < 12; i++) r = await pedir("POST", "/api/entrar", { email: "dono@teste.com", senha: "x" });
  assert.equal(r.status, 429); console.log("ok  bloqueia depois de muitas tentativas");

  // ----- avisos no celular -----
  const enviados = [];
  srv.push._trocarEnvio(async (sub, corpo) => {
    if (sub.endpoint.includes("sumiu")) { const e = new Error("gone"); e.statusCode = 410; throw e; }
    enviados.push({ ep: sub.endpoint, aviso: JSON.parse(corpo) });
  });
  r = await pedir("GET", "/api/push/chave"); assert.equal(r.status, 200); assert.ok(r.corpo.chave && r.corpo.chave.length > 40); console.log("ok  chave pública dos avisos");
  const sub = (n) => ({ endpoint: "https://push.exemplo.com/" + n, keys: { p256dh: "chave-" + n, auth: "auth-" + n } });
  r = await pedir("POST", "/api/push/inscrever", { sub: { endpoint: "http://inseguro" , keys: {} } }); assert.equal(r.status, 400); console.log("ok  inscrição inválida é recusada");
  r = await pedir("POST", "/api/push/inscrever", { sub: sub("ana"), programas: ["Manhã Pontal", "Manhã Pontal", "Hora do Amado"] }); assert.equal(r.status, 200);
  r = await pedir("POST", "/api/push/inscrever", { sub: sub("beto"), programas: ["Hora do Amado"] }); assert.equal(r.status, 200);
  r = await pedir("POST", "/api/push/inscrever", { sub: sub("sumiu"), programas: ["Manhã Pontal"] }); assert.equal(r.status, 200);
  r = await pedir("POST", "/api/push/inscrever", { sub: sub("beto"), programas: [] }); assert.equal(r.status, 200); console.log("ok  inscreve e atualiza os programas");
  r = await pedir("GET", "/api/push/resumo"); assert.equal(r.status, 401);
  r = await pedir("GET", "/api/push/resumo", null, cracha); assert.equal(r.corpo.inscritos, 3);
  assert.deepEqual(r.corpo.programas.find(x => x.programa === "Manhã Pontal").n, 2); console.log("ok  resumo só com senha e conta por programa");

  r = await pedir("PUT", "/api/conteudo", { conteudo: { banners: [], programacao: { todos: [{ inicio: "08:00", fim: "11:00", programa: "Manhã Pontal" }, { inicio: "11:00", fim: "12:00", programa: "Hora do Amado" }] } } }, cracha);
  assert.equal(r.status, 200);
  // 15/12/2026 é terça; 11:05 em UTC = 08:05 em Linhares
  let n = await srv.push.conferirProgramas(new Date("2026-12-15T11:05:00Z"));
  assert.equal(n, 1); assert.equal(enviados.length, 1); assert.equal(enviados[0].ep, "https://push.exemplo.com/ana");
  assert.match(enviados[0].aviso.titulo, /Manhã Pontal começou/); console.log("ok  avisa só quem pediu quando o programa começa");
  n = await srv.push.conferirProgramas(new Date("2026-12-15T11:09:00Z")); assert.equal(n, 0); assert.equal(enviados.length, 1); console.log("ok  não repete o aviso");
  n = await srv.push.conferirProgramas(new Date("2026-12-15T11:40:00Z")); assert.equal(n, 0); console.log("ok  fora da hora não avisa");
  r = await pedir("GET", "/api/push/resumo", null, cracha); assert.equal(r.corpo.inscritos, 2); console.log("ok  tira quem desinstalou");

  r = await pedir("POST", "/api/push/enviar", { titulo: "Sorteio", msg: "No ar agora!" }); assert.equal(r.status, 401);
  r = await pedir("POST", "/api/push/enviar", { titulo: "Sorteio", msg: "No ar agora!" }, cracha); assert.equal(r.status, 200); assert.equal(r.corpo.enviados, 2);
  r = await pedir("POST", "/api/push/enviar", { titulo: "Sorteio", msg: "No ar agora!" }, cracha); assert.equal(r.status, 409); console.log("ok  painel manda aviso para todos (e não repete sem querer)");

  // ----- aviso de notícia de Linhares -----
  enviados.length = 0;
  r = await pedir("POST", "/api/push/inscrever", { sub: sub("leitor"), programas: [srv.push.AVISO_NOTICIAS] }); assert.equal(r.status, 200);
  let fonte = [{ area: "regiao", link: "https://x/1", titulo: "Velha 1", data: "2026-12-16T10:00:00Z" }, { area: "es", link: "https://x/2", titulo: "Do ES", data: "2026-12-16T10:00:00Z" }];
  srv.push._trocarNoticias(async () => fonte);
  n = await srv.push.conferirNoticias(new Date("2026-12-16T13:00:00Z")); assert.equal(n, 0); assert.equal(enviados.length, 0); console.log("ok  primeira vez só marca as notícias que já existem");
  fonte = fonte.concat([{ area: "regiao", link: "https://x/3", titulo: "Ponte nova em Linhares", data: "2026-12-16T12:50:00Z" }, { area: "brasil", link: "https://x/4", titulo: "Do Brasil", data: "2026-12-16T12:55:00Z" }]);
  n = await srv.push.conferirNoticias(new Date("2026-12-16T13:10:00Z")); assert.equal(n, 1); assert.equal(enviados[0].ep, "https://push.exemplo.com/leitor"); assert.equal(enviados[0].aviso.corpo, "Ponte nova em Linhares"); console.log("ok  notícia nova de Linhares vai para quem pediu");
  fonte = fonte.concat([{ area: "regiao", link: "https://x/5", titulo: "Outra de Linhares", data: "2026-12-16T13:30:00Z" }]);
  n = await srv.push.conferirNoticias(new Date("2026-12-16T13:40:00Z")); assert.equal(n, 0); console.log("ok  espera 2 horas entre um aviso e outro");
  fonte = fonte.concat([{ area: "regiao", link: "https://x/6", titulo: "De madrugada", data: "2026-12-17T04:00:00Z" }]);
  n = await srv.push.conferirNoticias(new Date("2026-12-17T04:10:00Z")); assert.equal(n, 0); console.log("ok  de noite não manda aviso");

  // ----- ouvintes cadastrados -----
  r = await pedir("POST", "/api/ouvintes", { id: "x", nome: "Ana" }); assert.equal(r.status, 400);
  r = await pedir("POST", "/api/ouvintes", { id: "abc12345xyz", nome: "A" }); assert.equal(r.status, 400); console.log("ok  cadastro sem nome ou com código estranho é recusado");
  r = await pedir("POST", "/api/ouvintes", { id: "abc12345xyz", nome: "Ana Souza", bairro: "Centro", whatsapp: "(27) 99999-1111" }); assert.equal(r.status, 200);
  r = await pedir("POST", "/api/ouvintes", { id: "abc12345xyz", nome: "Ana Souza", bairro: "Shell", whatsapp: "27999991111" }); assert.equal(r.status, 200);
  r = await pedir("GET", "/api/ouvintes"); assert.equal(r.status, 401);
  r = await pedir("GET", "/api/ouvintes", null, cracha); assert.equal(r.corpo.ouvintes.length, 1);
  assert.equal(r.corpo.ouvintes[0].bairro, "Shell"); assert.equal(r.corpo.ouvintes[0].whatsapp, "27999991111"); assert.equal(r.corpo.ouvintes[0].cidade, "Linhares");
  console.log("ok  cadastro do ouvinte vai para a lista (só com senha) e atualiza sem repetir");

  // ----- mural aberto -----
  const JPG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==";
  r = await pedir("POST", "/api/recados", { id: "abc12345xyz", texto: "Alô Linhares!" }); assert.equal(r.status, 403); console.log("ok  sem foto não publica no mural");
  r = await pedir("POST", "/api/ouvintes", { id: "abc12345xyz", nome: "Ana Souza", bairro: "Shell", whatsapp: "27999991111", foto: "data:image/png;base64,AAAA" }); assert.equal(r.status, 400);
  r = await pedir("POST", "/api/ouvintes", { id: "abc12345xyz", nome: "Ana Souza", bairro: "Shell", whatsapp: "27999991111", foto: JPG }); assert.equal(r.status, 200); assert.match(r.corpo.foto, /\/img\/[a-f0-9]{32}\.jpg$/);
  r = await pedir("POST", "/api/ouvintes", { id: "abc12345xyz", nome: "Ana Souza", bairro: "Shell", whatsapp: "27999991111" }); assert.equal(r.status, 200);
  r = await pedir("GET", "/api/ouvintes", null, cracha); assert.ok(r.corpo.ouvintes[0].foto); console.log("ok  foto do cadastro é guardada e não some ao atualizar");
  r = await pedir("POST", "/api/ouvintes", { id: "outroaparelho1", nome: "Ana S.", bairro: "Shell", whatsapp: "27999991111" }); assert.equal(r.status, 200);
  r = await pedir("GET", "/api/ouvintes", null, cracha); assert.equal(r.corpo.ouvintes.length, 1); assert.ok(r.corpo.ouvintes[0].foto); console.log("ok  mesma pessoa em dois aparelhos aparece uma vez só");
  r = await pedir("POST", "/api/recados", { id: "abc12345xyz", texto: "Visitem www.golpe.com" }); assert.equal(r.status, 400);
  r = await pedir("POST", "/api/recados", { id: "abc12345xyz", texto: "que porra é essa" }); assert.equal(r.status, 400); console.log("ok  recado com link ou palavrão é recusado");
  r = await pedir("POST", "/api/recados", { id: "abc12345xyz", texto: "Um alô para minha mãe!" }); assert.equal(r.status, 200); const rid = r.corpo.recado.id;
  r = await pedir("GET", "/api/recados"); assert.equal(r.corpo.recados.length, 1); assert.equal(r.corpo.recados[0].bairro, "Shell"); assert.ok(r.corpo.recados[0].foto); console.log("ok  recado aparece no mural com foto, nome e bairro");
  for (let i = 0; i < 4; i++) { r = await pedir("POST", "/api/recados", { id: "abc12345xyz", texto: "Recado número " + i }); assert.equal(r.status, 200); }
  r = await pedir("POST", "/api/recados", { id: "abc12345xyz", texto: "Mais um" }); assert.equal(r.status, 429); console.log("ok  no máximo 5 recados por dia");
  r = await pedir("POST", "/api/recados/" + rid + "/ocultar", { oculto: true }); assert.equal(r.status, 401);
  r = await pedir("POST", "/api/recados/" + rid + "/ocultar", { oculto: true }, cracha); assert.equal(r.status, 200);
  r = await pedir("GET", "/api/recados"); assert.equal(r.corpo.recados.length, 4);
  r = await pedir("GET", "/api/recados/todos", null, cracha); assert.equal(r.corpo.recados.length, 5); assert.equal(r.corpo.recados.find(x => String(x.id) === String(rid)).oculto, true);
  console.log("ok  painel tira recado do mural sem apagar");

  // ---------- comentários nas notícias ----------
  r = await pedir("POST", "/api/comentarios", { id: "semcadastro1", noticia: "n1", texto: "Que notícia boa" }); assert.equal(r.status, 403);
  r = await pedir("POST", "/api/comentarios", { id: "abc12345xyz", noticia: "n1", texto: "vai se foder" }); assert.equal(r.status, 400);
  r = await pedir("POST", "/api/comentarios", { id: "abc12345xyz", noticia: "n1", texto: "Muito bom ver a cidade crescendo" }); assert.equal(r.status, 200); assert.equal(r.corpo.comentario.anonimo, false);
  r = await pedir("POST", "/api/comentarios", { id: "abc12345xyz", noticia: "n1", texto: "Tomara que a obra acabe logo", anonimo: true }); assert.equal(r.status, 200); const cid = r.corpo.comentario.id;
  assert.equal(r.corpo.comentario.nome, "Anônimo"); assert.equal(r.corpo.comentario.foto, null);
  r = await pedir("GET", "/api/comentarios?noticia=n1"); assert.equal(r.corpo.comentarios.length, 0); console.log("ok  comentário novo só aparece depois de aprovado");
  r = await pedir("GET", "/api/comentarios/todos", null, cracha);
  for (const c of r.corpo.comentarios) { assert.equal(c.aprovado, false); const a = await pedir("POST", "/api/comentarios/" + c.id + "/aprovar", { aprovado: true }, cracha); assert.equal(a.status, 200); }
  r = await pedir("POST", "/api/comentarios/" + cid + "/aprovar", {}); assert.equal(r.status, 401);
  r = await pedir("GET", "/api/comentarios?noticia=n1"); assert.equal(r.corpo.comentarios.length, 2);
  const anon = r.corpo.comentarios.find(x => x.anonimo); assert.equal(anon.nome, "Anônimo"); assert.equal(anon.bairro, null); assert.equal(anon.foto, null);
  assert.ok(!JSON.stringify(r.corpo).includes("abc12345xyz"));
  r = await pedir("GET", "/api/comentarios?noticia=n2"); assert.equal(r.corpo.comentarios.length, 0);
  console.log("ok  comentário anônimo não mostra nome, foto nem bairro");
  r = await pedir("GET", "/api/comentarios/todos"); assert.equal(r.status, 401);
  r = await pedir("GET", "/api/comentarios/todos", null, cracha); const real = r.corpo.comentarios.find(x => String(x.id) === String(cid));
  assert.equal(real.anonimo, true); assert.notEqual(real.nome, "Anônimo"); console.log("ok  no painel a rádio vê quem fez o comentário anônimo");
  r = await pedir("POST", "/api/comentarios/" + cid + "/ocultar", { oculto: true }, cracha); assert.equal(r.status, 200);
  r = await pedir("GET", "/api/comentarios?noticia=n1"); assert.equal(r.corpo.comentarios.length, 1); console.log("ok  painel tira comentário do ar sem apagar");

  // ---------- escrever com IA ----------
  const R = srv.redacao;
  r = await pedir("GET", "/api/redacao", null, cracha); assert.equal(r.corpo.ligada, false); console.log("ok  sem chave a IA aparece desligada");
  r = await pedir("POST", "/api/redacao", { link: "https://jornal.test/a" }, cracha); assert.equal(r.status, 503);
  const LISTA_T = JSON.stringify({ noticias: [{ titulo: "Ponte nova em Linhares", resumo: "Obra começa segunda.", link: "https://jornal.test/a", fonte: "A Gazeta" }] });
  const MATERIA = "<html><nav><p>Menu do site com muitos links para outras partes</p></nav><p>A prefeitura de Linhares anunciou nesta terça-feira a construção de uma ponte nova sobre o rio.</p><p>A obra deve durar oito meses e vai ligar dois bairros da cidade, segundo a prefeitura.</p><p>Leia também: outra coisa qualquer que não é da matéria</p></html>";
  let pedidoIA = "";
  R._trocar(async (sis, ped) => { pedidoIA = ped; return 'Aqui está: {"titulo":"Linhares vai ganhar ponte nova","resumo":"Obra liga dois bairros.","texto":"A prefeitura anunciou.\\n\\nA obra dura oito meses."}'; },
    async (url) => url.startsWith("https://pontalfmlinhares") ? LISTA_T : MATERIA);
  r = await pedir("POST", "/api/redacao", { link: "https://jornal.test/a" }); assert.equal(r.status, 401);
  r = await pedir("POST", "/api/redacao", { link: "https://outro.test/x" }, cracha); assert.equal(r.status, 404); console.log("ok  IA só lê notícia que está na lista do robô");
  r = await pedir("POST", "/api/redacao", { link: "https://jornal.test/a" }, cracha); assert.equal(r.status, 200);
  assert.equal(r.corpo.titulo, "Linhares vai ganhar ponte nova"); assert.equal(r.corpo.fonte, "A Gazeta"); assert.equal(r.corpo.link, "https://jornal.test/a");
  assert.ok(pedidoIA.includes("oito meses")); assert.ok(!pedidoIA.includes("Menu do site")); assert.ok(!pedidoIA.includes("Leia também"));
  console.log("ok  IA escreve com a matéria (sem menu) e devolve a fonte");
  R._trocar(async () => "não sei", async (url) => url.startsWith("https://pontalfmlinhares") ? LISTA_T : MATERIA);
  r = await pedir("POST", "/api/redacao", { link: "https://jornal.test/a" }, cracha); assert.equal(r.status, 502); console.log("ok  resposta estranha da IA vira aviso, não erro");
  R._trocar(null, null);

  // ---- relatório para anunciantes ----
  {
    const mandar2 = (corpo) => fetch(base + "/api/visita", { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(corpo) }).then(x => x.status);
    assert.equal(await mandar2({ v: "visitante0001", e: "anuncio", p: "/b/b1" }), 200);
    assert.equal(await mandar2({ v: "visitante0002", e: "anuncio", p: "/b/b1" }), 200);
    assert.equal(await mandar2({ v: "visitante0002", e: "anuncio", p: "/b/b1" }), 200);
    assert.equal(await mandar2({ v: "visitante0002", e: "clique", p: "/b/b1" }), 200);
    assert.equal(await mandar2({ v: "visitante0002", e: "ver", p: "/n/n1" }), 200);
    assert.equal(await mandar2({ v: "visitante0002", e: "play", p: "/n/n1" }), 200);
    r = await pedir("GET", "/api/relatorio"); assert.equal(r.status, 401); console.log("ok  relatório só com senha");
    r = await pedir("GET", "/api/relatorio?dias=7", null, cracha); assert.equal(r.status, 200);
    const b1 = r.corpo.banners.find(x => x.id === "b1");
    assert.deepEqual([b1.vezes, b1.pessoas, b1.cliques], [3, 2, 1]); assert.equal(r.corpo.dias, 7); assert.ok(r.corpo.bannersDesde);
    console.log("ok  relatório conta banner visto, pessoas e cliques");
    r = await pedir("GET", "/api/relatorio/publico?t=errada"); assert.equal(r.status, 404); console.log("ok  link com chave errada não abre");
    r = await pedir("POST", "/api/relatorio/link", {}, cracha); const ch = r.corpo.chave; assert.ok(ch.length > 10);
    r = await pedir("POST", "/api/relatorio/link", {}, cracha); assert.equal(r.corpo.chave, ch); console.log("ok  o link do relatório não muda sozinho");
    r = await pedir("PUT", "/api/relatorio/instagram", { seguidores: 4321 }, cracha); assert.equal(r.status, 200);
    r = await pedir("GET", "/api/relatorio/publico?t=" + ch + "&b=b1"); assert.equal(r.status, 200);
    assert.equal(r.corpo.banners.length, 1); assert.equal(r.corpo.instagram.seguidores, 4321);
    assert.ok(!JSON.stringify(r.corpo).includes("whatsapp")); console.log("ok  link público mostra só totais, por anunciante");
  }

  // ---- reportagem nova vai para a Fila do Upost ----
  {
    const enviados = [];
    srv.upost._trocarEnviar(async c => { enviados.push(c); return { ok: true, status: 201 }; });
    const espera = () => new Promise(r => setTimeout(r, 150));
    const antiga = { id: "n100", titulo: "Antiga", resumo: "x", texto: "y" };
    r = await pedir("PUT", "/api/conteudo", { conteudo: { banners: [], noticias: [antiga] } }, cracha); assert.equal(r.status, 200); await espera();
    assert.equal(enviados.length, 0); console.log("ok  reportagens que já existiam não vão para o Upost");
    const nova = { id: "n200", titulo: "Nova reportagem", resumo: "Resumo curto.", fonte: "Prefeitura", texto: "Texto.\nFoto: Prefeitura de Linhares.", imagem: "https://pontal-fm-servidor.onrender.com/img/abc.jpg" };
    const exemplo = { id: "n300", titulo: "Exemplo", exemplo: true };
    r = await pedir("PUT", "/api/conteudo", { conteudo: { banners: [], noticias: [nova, exemplo, antiga] } }, cracha); assert.equal(r.status, 200); await espera();
    assert.equal(enviados.length, 1); assert.equal(enviados[0].id, "n200");
    assert.equal(enviados[0].link, "https://pontalfmlinhares.com.br/n/n200.html");
    assert.match(enviados[0].legenda, /^Nova reportagem\n\nResumo curto\./); assert.match(enviados[0].legenda, /Fonte: Prefeitura\nFoto: Prefeitura de Linhares$/);
    assert.ok(!enviados[0].legenda.includes("#")); console.log("ok  reportagem nova vai uma vez, com legenda, fonte e crédito, sem hashtag");
    r = await pedir("PUT", "/api/conteudo", { conteudo: { banners: [], noticias: [nova, antiga] } }, cracha); await espera();
    assert.equal(enviados.length, 1); console.log("ok  salvar de novo não manda repetido");
    srv.upost._trocarEnviar(async () => ({ ok: false, status: 409 }));
    const outra = { id: "n400", titulo: "Outra" };
    r = await pedir("PUT", "/api/conteudo", { conteudo: { banners: [], noticias: [outra, nova, antiga] } }, cracha); assert.equal(r.status, 200); await espera();
    srv.upost._trocarEnviar(async c => { enviados.push(c); return { ok: true, status: 201 }; });
    r = await pedir("PUT", "/api/conteudo", { conteudo: { banners: [], noticias: [outra, nova, antiga] } }, cracha); await espera();
    assert.equal(enviados.length, 2); assert.equal(enviados[1].id, "n400"); console.log("ok  se o Upost recusar, tenta de novo no próximo salvar");
  }

  // ---- reportagem do dia (automática, às 8h) ----
  {
    const RD = require("./reportagem-do-dia");
    const { createCanvas } = require("@napi-rs/canvas");
    const cv = createCanvas(600, 400); const g2 = cv.getContext("2d"); g2.fillStyle = "#3a7"; g2.fillRect(0, 0, 600, 400);
    for (let i = 0; i < 400; i += 7) { g2.fillStyle = "rgb(" + (i % 255) + ",80,140)"; g2.fillRect(i, i / 2, 90, 40); }
    const fotoJpg = cv.encode ? await cv.encode("jpeg", 90) : null;
    const agoraISO = new Date().toISOString();
    const LISTA_D = JSON.stringify({ noticias: [
      { titulo: "Polícia prende suspeito no Centro", resumo: "x", link: "https://jornal.test/policia", fonte: "A Gazeta", area: "regiao", data: agoraISO },
      { titulo: "Festa no bairro", resumo: "x", link: "https://blog.test/festa", fonte: "Blog Qualquer", area: "regiao", data: agoraISO },
      { titulo: "Notícia velha", resumo: "x", link: "https://jornal.test/velha", fonte: "A Gazeta", area: "regiao", data: "2020-01-01T10:00:00Z" },
      { titulo: "Praça nova no Centro de Linhares", resumo: "Obra entregue.", link: "https://linhares.es.gov.br/praca", fonte: "linhares.es.gov.br", area: "regiao", data: agoraISO, imagem: "https://linhares.es.gov.br/foto-praca.jpg" }
    ] });
    const PAGINA = "<html><p>A prefeitura entregou a praça nova no Centro, com brinquedos e iluminação para as famílias.</p><p>A obra levou seis meses e foi feita com recursos do município, segundo a prefeitura.</p><figure><img src='x.jpg'><figcaption>Foto: Felipe Reis</figcaption></figure></html>";
    R._trocar(async () => '{"titulo":"Centro de Linhares ganha praça nova","resumo":"A prefeitura entregou a obra.","texto":"A praça tem brinquedos.\\n\\nA obra levou seis meses."}',
      async (url) => url.startsWith("https://pontalfmlinhares") ? LISTA_D : PAGINA);
    RD._trocar(async (url, tipo) => {
      if (url.startsWith("https://pontalfmlinhares")) return LISTA_D;
      if (tipo === "bytes") return { bytes: Buffer.from(fotoJpg), tipo: "image/jpeg" };
      return PAGINA;
    });
    // ir atrás da foto: jornal sem crédito oficial -> foto da Prefeitura sobre o mesmo assunto
    {
      const FEED = "<rss><item><title>Prefeitura entrega nova UBS em Pontal do Ipiranga com investimento</title><description>&lt;img src=&quot;https://linhares.es.gov.br/wp-content/uploads/2026/12/UBS-PONTAL.jpeg&quot;&gt; &lt;p&gt;Foto: Gustavo da Silva&lt;/p&gt;</description></item>"
        + "<item><title>Cacau de Linhares avança</title><description>&lt;img src=&quot;https://linhares.es.gov.br/wp-content/uploads/cacau.jpg&quot;&gt;</description></item></rss>";
      RD._trocar(async (url, tipo) => {
        if (url === "https://linhares.es.gov.br/feed/") return FEED;
        if (tipo === "bytes") return { bytes: Buffer.from(fotoJpg), tipo: "image/jpeg" };
        return "<html><p>Matéria sem crédito de foto.</p></html>";
      });
      const f = await RD.fotoLiberada({ titulo: "Pontal do Ipiranga recebe nova UBS", resumo: "Unidade com investimento da prefeitura", link: "https://jornal.test/ubs", fonte: "A Gazeta", imagem: "https://jornal.test/foto.jpg" });
      assert.ok(f); assert.equal(f.credito, "Gustavo da Silva/Prefeitura de Linhares");
      const nada = await RD.fotoLiberada({ titulo: "Show de Natal na praça", resumo: "", link: "https://jornal.test/show", fonte: "A Gazeta", imagem: "https://jornal.test/f.jpg" });
      assert.equal(nada, null);
      console.log("ok  vai atrás da foto oficial da Prefeitura quando o jornal não tem foto liberada");
    }
    RD._trocar(async (url, tipo) => {
      if (url.startsWith("https://pontalfmlinhares")) return LISTA_D;
      if (tipo === "bytes") return { bytes: Buffer.from(fotoJpg), tipo: "image/jpeg" };
      return PAGINA;
    });
    const enviados = [];
    srv.upost._trocarEnviar(async c => { enviados.push(c); return { ok: true, status: 201 }; });
    r = await pedir("POST", "/api/reportagem-do-dia?esperar=1"); assert.equal(r.status, 401); console.log("ok  reportagem do dia não abre sem a chave ou o login");
    r = await pedir("POST", "/api/reportagem-do-dia?esperar=1", {}, cracha); assert.equal(r.status, 200);
    assert.equal(r.corpo.ok, true, JSON.stringify(r.corpo)); assert.equal(r.corpo.foto, true); assert.equal(r.corpo.fonte, "linhares.es.gov.br");
    assert.equal(r.corpo.instagram, "agendada para as 12h + Story de chamada");
    const c2 = (await pedir("GET", "/api/conteudo")).corpo.conteudo;
    const n0 = c2.noticias[0];
    assert.equal(n0.titulo, "Centro de Linhares ganha praça nova"); assert.equal(n0.categoria, "Linhares");
    assert.equal(n0.fonteLink, "https://linhares.es.gov.br/praca"); assert.match(n0.texto, /Foto: Felipe Reis\/Prefeitura de Linhares$/);
    assert.match(n0.imagem, /\/img\/[0-9a-f]{32}\.jpg$/);
    console.log("ok  escolhe a notícia boa (sem polícia, sem site desconhecido, sem notícia velha) e publica no site com foto e crédito");
    const ult = enviados.find(e => !e.tipo);
    const stCh = enviados.find(e => e.tipo === "STORY");
    assert.equal(stCh.id, n0.id + "-st"); assert.match(stCh.imagem, /\/img\/[0-9a-f]{32}\.jpg$/); assert.ok(new Date(stCh.agendarPara) > new Date()); assert.ok(new Date(stCh.agendarPara) > new Date(ult.agendarPara) || new Date(ult.agendarPara) < new Date());
    console.log("ok  manda também o Story de chamada da reportagem");
    assert.equal(ult.id, n0.id); assert.match(ult.imagem, /\/img\/[0-9a-f]{32}\.jpg$/); assert.notEqual(ult.imagem, n0.imagem);
    assert.ok(ult.agendarPara && /T15:00:00\.000Z$/.test(ult.agendarPara)); assert.ok(!ult.legenda.includes("#"));
    console.log("ok  manda a arte de jornal para o Upost, agendada para as 12h");
    const arte = await fetch(ult.imagem.replace(/^https?:\/\/[^/]+/, base)); assert.equal(arte.headers.get("content-type"), "image/jpeg");
    console.log("ok  a arte fica guardada no servidor");
    r = await pedir("POST", "/api/reportagem-do-dia?esperar=1", {}, cracha); assert.equal(r.corpo.pulado, "já fez hoje"); console.log("ok  não faz duas no mesmo dia");
    r = await pedir("POST", "/api/reportagem-do-dia?esperar=1&forcar=1", {}, cracha); assert.equal(r.corpo.pulado, "nenhuma notícia boa hoje"); console.log("ok  nunca usa a mesma notícia de novo");
    {
      const l = { noticias: [{ titulo: "Show de Natal na praça", resumo: "x", link: "https://www.agazeta.com.br/show", fonte: "A Gazeta", area: "regiao", data: agoraISO, imagem: "https://www.agazeta.com.br/f.jpg" }] };
      RD._trocar(async (url, tipo) => {
        if (url.startsWith("https://pontalfmlinhares")) return JSON.stringify(l);
        if (tipo === "bytes") return { bytes: Buffer.from(fotoJpg), tipo: "image/jpeg" };
        return url.endsWith("/feed/") ? "<rss></rss>" : "<html><figcaption>Foto: Leitor</figcaption></html>";
      });
      const antesEnv = enviados.length;
      r = await pedir("POST", "/api/reportagem-do-dia?esperar=1&forcar=1", {}, cracha);
      assert.equal(r.corpo.pulado, "nenhuma notícia com foto liberada hoje"); assert.equal(enviados.length, antesEnv);
      console.log("ok  se nenhuma notícia tem foto liberada, não publica nada (nunca sai sem foto)");
      RD._trocar(async (url, tipo) => {
        if (url.startsWith("https://pontalfmlinhares")) return LISTA_D;
        if (tipo === "bytes") return { bytes: Buffer.from(fotoJpg), tipo: "image/jpeg" };
        return PAGINA;
      });
    }
    // a Prefeitura é lida na hora, sem esperar o robô do GitHub
    {
      const it = (t, l, d) => "<item><title>" + t + "</title><link>https://linhares.es.gov.br/" + l + "/</link><pubDate>" + d + "</pubDate><description>&lt;img src=&quot;https://linhares.es.gov.br/wp-content/uploads/" + l + ".jpg&quot;&gt; Resumo.</description></item>";
      const d = new Date().toUTCString();
      RD._trocar(async () => "<rss>" + it("Feiras livres mudam no Natal", "feiras", d) + it("Publica edital de seleção", "edital", d) + it("Obra antiga", "antiga", "Mon, 01 Jan 2024 10:00:00 +0000") + it("Já veio na lista", "praca", d) + "</rss>");
      const l = await RD.comPrefeitura({ noticias: [{ titulo: "Praça", link: "https://linhares.es.gov.br/praca/", fonte: "A Gazeta", area: "es", data: agoraISO }] });
      assert.deepEqual(RD.candidatas(l, new Set()).map(n => n.link), ["https://linhares.es.gov.br/feiras/", "https://linhares.es.gov.br/praca/"]);
      RD._trocar(async () => { throw new Error("fora do ar"); });
      assert.equal((await RD.comPrefeitura({ noticias: [{ link: "x" }] })).noticias.length, 1);
      console.log("ok  a reportagem do dia lê o site da Prefeitura na hora (sem edital, sem notícia velha, sem repetir)");
    }
    {
      const h = (x) => new Date(Date.now() - x * 3600000).toISOString();
      const l = { noticias: [["velha", 20], ["nova", 3]].map(([k, x]) => ({ titulo: "Notícia " + k, resumo: "x", link: "https://nortenoticia.com.br/" + k, fonte: "Norte Notícia", area: "regiao", data: h(x) })) };
      assert.deepEqual(RD.candidatas(l, new Set()).map(n => n.titulo), ["Notícia nova"]);
      console.log("ok  notícia com mais de 15 horas não sai");
    }
    // Instagram: às 8h30 só Linhares; às 10h aceita notícia do Estado
    {
      const cfg = {}; let doc = { noticias: [] }; const foi = []; let hora = "11:30";
      const quando = () => new Date("2027-01-05T" + hora + ":00Z");
      const item = (k, area) => ({ titulo: "Notícia " + k, resumo: "x", link: "https://nortenoticia.com.br/" + k, fonte: "Norte Notícia", area, data: "2027-01-05T10:00:00Z", imagem: "https://nortenoticia.com.br/" + k + ".jpg" });
      let itens = [item("capital", "es")];
      RD._trocar(async (url, tipo) => {
        if (url.startsWith("https://pontalfmlinhares")) return JSON.stringify({ noticias: itens });
        if (tipo === "bytes") return { bytes: Buffer.from(fotoJpg), tipo: "image/jpeg" };
        return url.endsWith("/feed/") ? "<rss></rss>" : "<html><figcaption>Foto: Divulgação/Prefeitura</figcaption></html>";
      }, quando);
      const dep = {
        redacao: { ligada: () => true, escrever: async (l) => ({ titulo: "Sobre " + l.split("/").pop(), resumo: "r", texto: "t" }) },
        upost: { ligado: () => true, enviarAgendada: async (n) => { foi.push(n.titulo); return { ok: true }; }, enviarStory: async () => ({ ok: true }), jaEnviada: async () => {} },
        arte: { gerarArte: async () => Buffer.from("a"), gerarStoryNoticia: async () => Buffer.from("s") },
        lerDocumento: async () => ({ dados: JSON.parse(JSON.stringify(doc)) }), gravarDocumento: async (k, d) => { doc = d; },
        lerConfig: async (k) => cfg[k], gravarConfig: async (k, v) => { cfg[k] = v; }, guardarFotos: async (x) => x, base: ""
      };
      let x = await RD.rodar(dep, {}); assert.match(x.pulado, /tenta de novo às 10h/); assert.equal(foi.length, 0);
      hora = "13:02"; x = await RD.rodar(dep, { soSite: true }); assert.equal(x.ok, true, JSON.stringify(x)); assert.deepEqual(foi, ["Sobre capital"]);
      hora = "15:02"; itens = [item("tarde", "regiao")]; x = await RD.rodar(dep, { soSite: true }); assert.equal(x.instagram, "só no site"); assert.equal(foi.length, 1);
      for (const k of Object.keys(cfg)) delete cfg[k]; doc = { noticias: [] }; foi.length = 0; hora = "11:30"; itens = [item("capital", "es"), item("praia", "regiao")];
      x = await RD.rodar(dep, {}); assert.deepEqual(foi, ["Sobre praia"]);
      RD._trocar(null, () => new Date());
      console.log("ok  Instagram: Linhares primeiro; notícia de fora só às 10h, e continua 1 por dia");
    }
    // foto da Prefeitura: usa a cópia do nosso site quando a página deles não mostra a foto
    {
      RD._trocar(async (url, tipo) => {
        if (tipo === "bytes" && url === "https://pontalfmlinhares.com.br/dados/fotos/a.jpg") return { bytes: Buffer.from(fotoJpg), tipo: "image/jpeg" };
        if (tipo === "bytes") return { bytes: Buffer.from("<html>"), tipo: "text/html" };
        return "<html></html>";
      });
      const n = { titulo: "Feira de Natal", link: "https://linhares.es.gov.br/feira/", fonte: "Prefeitura de Linhares", imagem: "https://linhares.es.gov.br/x.jpg", credito: "Felipe Reis/Prefeitura de Linhares", fotoPontal: "https://pontalfmlinhares.com.br/dados/fotos/a.jpg" };
      const f = await RD.fotoLiberada(n); assert.ok(f); assert.equal(f.credito, "Felipe Reis/Prefeitura de Linhares");
      assert.equal(await RD.fotoLiberada(Object.assign({}, n, { link: "https://outro.test/feira" })), null);
      console.log("ok  foto da Prefeitura vem da cópia guardada pelo robô, com o crédito");
    }
    // no site saem várias por dia; no Instagram, nenhuma dessas
    {
      const dBase = Date.now(); let passo = 0;
      const l = JSON.stringify({ noticias: [
        { titulo: "Hospital recebe mutirão de catarata", resumo: "x", link: "https://nortenoticia.com.br/es", fonte: "Norte Notícia", area: "es", data: agoraISO, imagem: "https://nortenoticia.com.br/a.jpg" },
        { titulo: "Centro de Linhares ganha praça nova hoje", resumo: "x", link: "https://nortenoticia.com.br/repetida", fonte: "Norte Notícia", area: "regiao", data: agoraISO, imagem: "https://nortenoticia.com.br/b.jpg" },
        { titulo: "Senac abre vagas em cursos gratuitos", resumo: "x", link: "https://nortenoticia.com.br/senac", fonte: "Norte Notícia", area: "regiao", data: agoraISO, imagem: "https://nortenoticia.com.br/c.jpg" }
      ] });
      const antesLista = (await pedir("GET", "/api/conteudo")).corpo;
      R._trocar(async () => '{"titulo":"Senac abre vagas em cursos","resumo":"Inscrições abertas.","texto":"São cursos gratuitos."}', async (url) => url.startsWith("https://pontalfmlinhares") ? l : PAGINA);
      RD._trocar(async (url, tipo) => {
        if (url.startsWith("https://pontalfmlinhares")) return l;
        if (tipo === "bytes") return { bytes: Buffer.from(fotoJpg), tipo: "image/jpeg" };
        return url.endsWith("/feed/") ? "<rss></rss>" : "<html><figcaption>Foto: Divulgação/Prefeitura</figcaption></html>";
      }, () => new Date(dBase + passo * 3600000));
      const antesEnv = enviados.length;
      assert.equal((await pedir("POST", "/api/reportagem-do-dia?site=1&esperar=1")).status, 401);
      r = await pedir("POST", "/api/reportagem-do-dia?site=1&esperar=1", {}, cracha);
      assert.equal(r.corpo.ok, true, JSON.stringify(r.corpo)); assert.equal(r.corpo.instagram, "só no site"); assert.equal(enviados.length, antesEnv);
      const idSite = r.corpo.id;
      assert.equal((await pedir("GET", "/api/conteudo")).corpo.conteudo.noticias[0].fonteLink, "https://nortenoticia.com.br/senac");
      r = await pedir("POST", "/api/reportagem-do-dia?site=1&esperar=1", {}, cracha); assert.equal(r.corpo.pulado, "já olhou nesta hora");
      r = await pedir("POST", "/api/reportagem-do-dia?site=1&esperar=1&forcar=1", {}, cracha); assert.equal(r.corpo.pulado, "nenhuma notícia boa hoje");
      console.log("ok  notícia só do site: Linhares, sem repetir assunto, e nada vai para o Instagram");
      // painel aberto antes da notícia: salvar não apaga; e não vira rascunho na Fila
      r = await pedir("PUT", "/api/conteudo", { conteudo: antesLista.conteudo, lido: antesLista.atualizado }, cracha); await new Promise(x => setTimeout(x, 150));
      assert.ok(r.corpo.conteudo.noticias.some(n => n.id === idSite)); assert.equal(enviados.length, antesEnv);
      // painel aberto depois: a equipe consegue apagar
      const depois = (await pedir("GET", "/api/conteudo")).corpo;
      depois.conteudo.noticias = depois.conteudo.noticias.filter(n => n.id !== idSite);
      r = await pedir("PUT", "/api/conteudo", { conteudo: depois.conteudo, lido: depois.atualizado }, cracha);
      assert.ok(!r.corpo.conteudo.noticias.some(n => n.id === idSite));
      console.log("ok  painel aberto não apaga notícia nova do robô, e a equipe continua podendo apagar");
      R._trocar(async () => '{"titulo":"Centro de Linhares ganha praça nova","resumo":"A prefeitura entregou a obra.","texto":"A praça tem brinquedos."}', async (url) => url.startsWith("https://pontalfmlinhares") ? LISTA_D : PAGINA);
      RD._trocar(null, () => new Date());
    }
    // horóscopo, tarot e coluna de opinião não são notícia
    {
      const d = new Date().toISOString();
      const l = { noticias: [
        { titulo: "Tarot do sábado: cartas indicam revisão", resumo: "Previsão para os 12 signos", link: "https://www.agazeta.com.br/hz/astrologia/tarot-1", fonte: "A Gazeta", area: "es", data: d },
        { titulo: "Lula 4: expectativas", resumo: "x", link: "https://www.agazeta.com.br/colunas/fulano/lula-4", fonte: "A Gazeta", area: "es", data: d },
        { titulo: "Espetáculo de Natal em Linhares", resumo: "x", link: "https://nortenoticia.com.br/natal", fonte: "Norte Notícia", area: "regiao", data: d }
      ] };
      assert.deepEqual(RD.candidatas(l, new Set()).map(n => n.link), ["https://nortenoticia.com.br/natal"]);
      console.log("ok  horóscopo, tarot e coluna de opinião não viram reportagem do dia");
    }
    // a equipe troca a reportagem de hoje por uma notícia escolhida, e a antiga sai do site
    {
      const LISTA_T = JSON.stringify({ noticias: JSON.parse(LISTA_D).noticias.concat([
        { titulo: "Tarot do dia", resumo: "Signos", link: "https://www.agazeta.com.br/hz/astrologia/tarot-2", fonte: "A Gazeta", area: "es", data: agoraISO },
        { titulo: "Natal na praça de Linhares", resumo: "Espetáculo no fim de semana.", link: "https://nortenoticia.com.br/natal-praca", fonte: "Norte Notícia", area: "regiao", data: agoraISO, imagem: "https://nortenoticia.com.br/natal.jpg" },
        { titulo: "Feira de artesanato em Linhares", resumo: "Sábado na praça.", link: "https://nortenoticia.com.br/feira", fonte: "Norte Notícia", area: "regiao", data: agoraISO }
      ]) });
      R._trocar(async () => '{"titulo":"Natal na praça de Linhares","resumo":"Espetáculo no fim de semana.","texto":"Haverá espetáculo."}',
        async (url) => url.startsWith("https://pontalfmlinhares") ? LISTA_T : PAGINA);
      RD._trocar(async (url, tipo) => {
        if (url.startsWith("https://pontalfmlinhares")) return LISTA_T;
        if (tipo === "bytes") return { bytes: Buffer.from(fotoJpg), tipo: "image/jpeg" };
        if (url === "https://nortenoticia.com.br/natal-praca") return "<html><p>Espetáculo.</p><figcaption>Foto: Divulgação/Prefeitura de Linhares</figcaption></html>";
        return url.endsWith("/feed/") ? "<rss></rss>" : "<html><p>Feira.</p><figcaption>Foto: Leitor</figcaption></html>";
      });
      r = await pedir("POST", "/api/reportagem-do-dia?esperar=1", { link: "https://www.agazeta.com.br/hz/astrologia/tarot-2" }, cracha);
      assert.equal(r.corpo.pulado, "essa notícia não pode ser usada");
      r = await pedir("POST", "/api/reportagem-do-dia?esperar=1", { link: "https://nortenoticia.com.br/feira" }, cracha);
      assert.equal(r.corpo.pulado, "essa notícia não tem foto liberada");
      console.log("ok  notícia sem foto liberada não vira reportagem (sem foto não sai)");
      const antiga = (await pedir("GET", "/api/conteudo")).corpo.conteudo.noticias[0].id;
      r = await pedir("POST", "/api/reportagem-do-dia?esperar=1", { link: "https://nortenoticia.com.br/natal-praca", substituir: antiga }, cracha);
      assert.equal(r.corpo.ok, true, JSON.stringify(r.corpo)); assert.equal(r.corpo.fonte, "Norte Notícia");
      const ns = (await pedir("GET", "/api/conteudo")).corpo.conteudo.noticias;
      assert.equal(ns[0].fonteLink, "https://nortenoticia.com.br/natal-praca"); assert.ok(!ns.some(x => x.id === antiga));
      r = await pedir("POST", "/api/reportagem-do-dia", { link: "https://nortenoticia.com.br/natal-praca" }); assert.equal(r.status, 401);
      console.log("ok  a equipe troca a reportagem de hoje pela notícia escolhida e a antiga sai do site");
      RD._trocar(async (url, tipo) => {
        if (url.startsWith("https://pontalfmlinhares")) return LISTA_D;
        if (tipo === "bytes") return { bytes: Buffer.from(fotoJpg), tipo: "image/jpeg" };
        return PAGINA;
      });
      c2.noticias = ns;
    }
    const antes = enviados.length;
    r = await pedir("PUT", "/api/conteudo", { conteudo: c2 }, cracha); await new Promise(x => setTimeout(x, 150));
    assert.equal(enviados.length, antes); console.log("ok  salvar o painel depois não manda a reportagem do dia de novo como rascunho");
    R._trocar(null, null);
  }

  // ---- Stories da programação ----
  {
    const ST = require("./stories-programacao");
    const grade = { todos: [
      { inicio: "04:00", fim: "06:00", programa: "Madrugada" },
      { inicio: "08:00", fim: "11:00", programa: "Manhã Pontal" },
      { inicio: "13:00", fim: "17:00", programa: "Tarde Pontal" },
      { inicio: "21:00", fim: "23:00", programa: "Noite" }
    ], sabado: [{ inicio: "08:00", fim: "12:00", programa: "Sabadaço Pontal" }] };
    // sexta 18/12/2026 às 8h de Brasília (11h UTC)
    const plano = ST.planejar(grade, new Date("2026-12-18T11:00:00Z"));
    assert.deepEqual(plano.map(s => s.id), ["st-20261218-1300", "st-20261219-0800"]);
    assert.equal(plano[0].quando.toISOString(), "2026-12-18T15:45:00.000Z");
    console.log("ok  Stories só de dia (6h às 21h), 15 min antes, com a grade de cada dia da semana");
    const enviados = [];
    srv.upost._trocarEnviar(async c => { enviados.push(c); return { ok: true, status: 201 }; });
    r = await pedir("PUT", "/api/conteudo", { conteudo: Object.assign((await pedir("GET", "/api/conteudo")).corpo.conteudo, { programacao: grade }) }, cracha); assert.equal(r.status, 200);
    await new Promise(x => setTimeout(x, 150)); enviados.length = 0;
    r = await pedir("POST", "/api/stories-programacao?esperar=1"); assert.equal(r.status, 401); console.log("ok  Stories não abrem sem a chave ou o login");
    r = await pedir("POST", "/api/stories-programacao?esperar=1", {}, cracha); assert.equal(r.status, 200, JSON.stringify(r.corpo));
    const qtd = r.corpo.agendados.length;
    assert.equal(enviados.length, qtd); assert.ok(enviados.every(e => e.tipo === "STORY" && /\/img\/[0-9a-f]{32}\.jpg$/.test(e.imagem) && e.agendarPara));
    r = await pedir("POST", "/api/stories-programacao?esperar=1", {}, cracha); assert.equal(r.corpo.agendados.length, 0);
    console.log("ok  Story vai para o Upost com a arte, agendado, e não repete (" + qtd + " agora)");
    const { gerarStory } = require("./arte-jornal");
    const jpg = await gerarStory({ programa: "Tarde Pontal", inicio: "13:00", fim: "17:00" });
    assert.ok(jpg.length > 20000 && jpg[0] === 0xff && jpg[1] === 0xd8); console.log("ok  arte do Story é JPG em pé");
  }

  // ---- posts da rádio planejados ----
  {
    const enviados = [];
    srv.upost._trocarEnviar(async c => { enviados.push(c); return { ok: true, status: 201 }; });
    r = await pedir("POST", "/api/posts-radio", { lote: "dezembro" }); assert.equal(r.status, 401);
    r = await pedir("POST", "/api/posts-radio", { lote: "../segredo" }, cracha); assert.equal(r.status, 400);
    r = await pedir("POST", "/api/posts-radio", { lote: "dezembro" }, cracha); assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.equal(r.corpo.total, 26); assert.equal(enviados.length, r.corpo.enviados);
    assert.ok(enviados.every(e => !e.tipo && /\/img\/[0-9a-f]{32}\.jpg$/.test(e.imagem) && e.agendarPara && !e.legenda.includes("#")));
    assert.ok(enviados.every(e => e.origem === "radio"));
    console.log("ok  posts da rádio planejados vão para o Upost com arte, agendados (" + r.corpo.enviados + ")");
  }

  // ---- Stories: cores girando e refazer a arte dos já agendados ----
  {
    const sp = require("./stories-programacao");
    const grade = { todos: [{ programa: "A", inicio: "08:00", fim: "11:00" }, { programa: "B", inicio: "11:00", fim: "13:00" }, { programa: "C", inicio: "13:00", fim: "17:00" }] };
    const plano = sp.planejar(grade, new Date("2026-12-19T09:00:00Z"));
    const cores = plano.map(s => s.estilo);
    assert.ok(cores.every(c => ["azul", "laranja", "branco"].includes(c)));
    for (let i = 1; i < plano.length; i++) if (plano[i].quando - plano[i - 1].quando < 864e5 / 2 && plano[i].id.slice(0, 11) === plano[i - 1].id.slice(0, 11)) assert.notEqual(cores[i], cores[i - 1]);
    for (const c of ["azul", "laranja", "branco"]) {
      const jpg = await require("./arte-jornal").gerarStory({ programa: "Pontal Teste", inicio: "08:00", fim: "11:00", estilo: c });
      assert.ok(jpg.length > 20000);
    }
    const enviados = [];
    srv.upost._trocarEnviar(async c => { enviados.push(c); return { ok: true, status: 200 }; });
    r = await pedir("POST", "/api/stories-programacao?refazer=1", {}); assert.equal(r.status, 401);
    console.log("ok  Stories em azul, laranja e branco, girando; refazer a arte pede login");
  }

  console.log("\nTODOS OS TESTES PASSARAM");
  process.exit(0);
})().catch(e => { console.error("FALHOU:", e); process.exit(1); });
