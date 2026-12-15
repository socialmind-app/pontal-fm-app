// =====================================================================
//  CONFIGURAÇÃO DO APP — Pontal FM Linhares
//  Tudo o que a rádio pode querer mudar fica aqui. Não precisa mexer
//  nos outros arquivos.
// =====================================================================
window.RADIO_CONFIG = {
  nome: "Pontal FM Linhares",
  slogan: "na sua sintonia.",
  frase: "A voz que abraça Linhares. Aqui cada história importa, cada ouvinte faz parte da nossa essência.",

  // Endereço do áudio ao vivo (servidor Shoutcast da VoxHD)
  stream: "https://stm23.voxhd.com.br:12594/;",

  // De onde vem o "Tocando agora" (mesmo servidor). Deixe "" para desligar.
  metadados: "https://stm23.voxhd.com.br:12594/stats?sid=1&json=1",

  // Quando o nome do arquivo tocando bater com isto, o app mostra o nome do
  // programa em vez do arquivo (vinhetas, comerciais, chamadas...).
  ignorarMetadados: /^(jingle|vinheta|comercial|propaganda|spot|chamada|id |prefixo|hora certa)/i,

  // Número do WhatsApp com DDI e DDD, só números. Ex.: "5527999998888"
  // Enquanto estiver vazio, o botão "Peça sua música" não aparece.
  whatsapp: "5527996956874",
  mensagemWhatsapp: "Olá, Pontal FM! Quero pedir uma música: ",

  // Endereço do servidor da rádio (Render). É de onde o site e o app pegam o
  // que o painel salvou. Deixe "" para usar só o arquivo conteudo.js.
  api: "https://pontal-fm-servidor.onrender.com",

  instagram: "https://www.instagram.com/pontalfmlinhares/",
  facebook: "https://www.facebook.com/profile.php?id=61593416284521",
  site: "https://www.pontalfmlinhares.audiohd.com.br/",
  email: "pontalfmlinhares@gmail.com",

  // Fuso horário da rádio (usado para saber qual programa está no ar)
  fuso: "America/Sao_Paulo",

  // Grade de programação. "todos" vale para todos os dias.
  // Para um dia ter grade diferente, crie a chave do dia
  // (domingo, segunda, terca, quarta, quinta, sexta, sabado) com a lista dele.
  programacao: {
    // segunda a sexta
    todos: [
      { inicio: "00:00", fim: "02:00", programa: "Pontal Flash Back" },
      { inicio: "02:00", fim: "04:00", programa: "Pontal Madrugada Rock" },
      { inicio: "04:00", fim: "06:00", programa: "Pontal Sertanejo" },
      { inicio: "06:00", fim: "08:00", programa: "Pontal Gospel Manhã" },
      { inicio: "08:00", fim: "11:00", programa: "Manhã Pontal" },
      { inicio: "11:00", fim: "12:00", programa: "Hora do Amado" },
      { inicio: "12:00", fim: "13:00", programa: "Pontal Notícias" },
      { inicio: "13:00", fim: "17:00", programa: "Tarde Pontal" },
      { inicio: "17:00", fim: "19:00", programa: "Pontal Sampaxé" },
      { inicio: "19:00", fim: "21:00", programa: "Pontal Raiz Sertaneja" },
      { inicio: "21:00", fim: "23:00", programa: "Pontal Gospel Noite" },
      { inicio: "23:00", fim: "24:00", programa: "Pontal Jovem Guarda" }
    ],
    sabado: [
      { inicio: "00:00", fim: "02:00", programa: "Pontal Flash Back" },
      { inicio: "02:00", fim: "04:00", programa: "Pontal Madrugada Rock" },
      { inicio: "04:00", fim: "06:00", programa: "Sabadão Sertanejo" },
      { inicio: "06:00", fim: "08:00", programa: "Pontal Gospel Manhã" },
      { inicio: "08:00", fim: "12:00", programa: "Sabadaço Pontal" },
      { inicio: "13:00", fim: "16:00", programa: "Pontal Musical" },
      { inicio: "16:00", fim: "19:00", programa: "Pontal Chicleteiro" },
      { inicio: "19:00", fim: "21:00", programa: "Serestão da Pontal" },
      { inicio: "21:00", fim: "23:00", programa: "Pontal Gospel Noite" },
      { inicio: "23:00", fim: "24:00", programa: "Bregão da Pontal" }
    ],
    domingo: [
      { inicio: "00:00", fim: "02:00", programa: "Pontal Flash Back" },
      { inicio: "02:00", fim: "04:00", programa: "Pontal Madrugada Rock" },
      { inicio: "04:00", fim: "06:00", programa: "Domingão Sertanejo" },
      { inicio: "06:00", fim: "08:00", programa: "Pontal Gospel Manhã" },
      { inicio: "08:00", fim: "11:00", programa: "Pontal Musical" },
      { inicio: "11:00", fim: "15:00", programa: "Forró Pontal" },
      { inicio: "15:00", fim: "19:00", programa: "Pontal Sampaxé" },
      { inicio: "19:00", fim: "21:00", programa: "Serestão da Pontal" },
      { inicio: "21:00", fim: "23:00", programa: "Pontal Gospel Noite" },
      { inicio: "23:00", fim: "24:00", programa: "Pontal Hits" }
    ]
  }
};
