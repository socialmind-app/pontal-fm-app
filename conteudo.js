// =====================================================================
//  CONTEÚDO DO SITE E DO APP — Pontal FM Linhares
//  O jeito fácil de mudar é pelo painel (painel/ → "Conteúdo do site" e
//  "Publicidade") e depois o botão "Baixar conteudo.js" para publicar.
//  Listas vazias [] mostram um aviso amigável no site até ganharem itens.
// =====================================================================
window.RADIO_CONTEUDO = {
  demo: false,

  // Banners do carrossel da tela inicial (publicidade digital)
  banners: [
    {
      id: "b-anuncie", anunciante: "Anuncie aqui",
      titulo: "Sua marca na Pontal FM",
      texto: "Banners, spots e patrocínio de programas",
      botao: "Quero anunciar", link: "anuncie",
      cores: ["#ff7a1a", "#0b60de"], ativo: true
    },
    {
      id: "b-autoguia", anunciante: "Autoguia Proteção Veicular",
      titulo: "Proteção completa para seu veículo",
      texto: "Furto, roubo, colisão e assistência 24h",
      botao: "Falar no WhatsApp", link: "https://wa.me/5527999332082",
      cores: ["#0f5132", "#1c8c4e"], arte: "assets/anunciantes/autoguia.jpg",
      ativo: true
    },
    {
      id: "b-meuguia", anunciante: "Meu Guia Cidade",
      titulo: "Tudo de Linhares em um só lugar",
      texto: "Empresas, serviços e contatos da cidade",
      botao: "Conhecer o guia", link: "https://www.meuguiacidade.com.br/",
      cores: ["#0e2a47", "#1f8fd8"], arte: "assets/anunciantes/meu-guia-cidade.jpg",
      ativo: true
    },
    {
      id: "b-ferrovelho", anunciante: "Ferro Velho WF",
      titulo: "Ferro velho com busca a domicílio",
      texto: "Chame no WhatsApp que a gente busca",
      botao: "Falar no WhatsApp", link: "https://wa.me/5527996997278",
      cores: ["#2b2f8f", "#e5262b"], arte: "assets/anunciantes/ferro-velho-wf.jpg",
      ativo: true
    },
    {
      id: "b-belezaebrilho", anunciante: "Beleza & Brilho",
      titulo: "Até 10% de desconto em maquiagem",
      texto: "Loja online de maquiagem",
      botao: "Falar no WhatsApp", link: "https://wa.me/5527998188416?text=Ol%C3%A1!%20Vi%20o%20an%C3%BAncio%20da%20Beleza%20%26%20Brilho%20na%20Pontal%20FM%20e%20quero%20aproveitar%20o%20desconto.",
      cores: ["#e84999", "#f7c948"], arte: "assets/anunciantes/beleza-e-brilho.jpg",
      ativo: true
    }
  ],

  // Ofertas exclusivas para ouvintes (empresas locais que pagam para divulgar)
  // Ex.: { id: "o1", empresa: "", categoria: "", oferta: "", preco: "", desconto: "-20%",
  //        cupom: "PONTAL", validade: "31/12", whatsapp: "", cor: "#338ced", ativo: true }
  ofertas: [],

  // Sorteio em andamento (o ouvinte participa pelo WhatsApp da rádio)
  sorteio: {
    ativo: false,
    titulo: "",
    descricao: "",
    patrocinador: "",
    data: "",
    palavraChave: "QUERO PARTICIPAR"
  },

  // Patrocínio de programa: { "Nome do programa": "Nome do patrocinador" }
  patrocinioProgramas: {},

  // Publicidade em áudio: spot tocado antes do ao vivo (pré-roll)
  audioAnuncio: {
    ativo: false,
    anunciante: "",
    arquivo: "",
    intervaloMinutos: 30
  },

  // =================== SITE ===================
  noticias: [
    {
      id: "n1", categoria: "Pontal FM", data: "14/12/2026",
      titulo: "Pontal FM ganha site e aplicativo próprios",
      resumo: "Agora dá para ouvir a rádio com um toque, ver a programação, pedir música e aproveitar ofertas exclusivas.",
      texto: "A Pontal FM Linhares estreia seu site e aplicativo oficiais. Pelo app, o ouvinte escuta a programação ao vivo com o celular bloqueado, vê qual música está tocando, confere a grade de programas, pede música pelo WhatsApp e participa de sorteios.\n\nPara instalar, basta abrir o site no celular e tocar em \"Instalar o app\". No iPhone, use Compartilhar e depois \"Adicionar à Tela de Início\"."
    }
  ],
  eventos: [],
  podcasts: [],
  galeria: [],
  recados: [],
  equipe: [
    { nome: "Gevá Caitano", funcao: "Locutor", foto: "assets/equipe/geva-caitano.jpg" }
  ],

  sobre: {
    texto: "A Pontal FM Linhares é uma rádio online feita para quem vive e ama Linhares, com música, informação, prestação de serviço e muita participação dos ouvintes.\n\nAqui cada história importa e cada ouvinte faz parte da nossa essência.",
    cidade: "Linhares - ES"
  }
};
