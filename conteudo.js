// =====================================================================
//  CONTEÚDO COMERCIAL — banners, ofertas, sorteio e anúncio em áudio
//  O painel da direção edita estes dados. Enquanto não houver banco de
//  dados, as edições do painel ficam salvas só no navegador de quem editou;
//  para valer para todos os ouvintes, a alteração precisa vir para este arquivo.
//
//  demo: true  -> os itens são EXEMPLOS (empresas fictícias) e o app mostra
//                 o selo "Exemplo". Troque pelos anunciantes reais e mude
//                 para false.
// =====================================================================
window.RADIO_CONTEUDO = {
  demo: true,

  // Banners do carrossel da tela inicial (publicidade digital)
  banners: [
    {
      id: "b1", anunciante: "Supermercado Bom Preço",
      titulo: "Feirão de fim de ano",
      texto: "Até 40% off em hortifrúti toda quarta",
      botao: "Ver ofertas", link: "",
      cores: ["#ff7a1a", "#e8231a"], ativo: true
    },
    {
      id: "b2", anunciante: "Auto Center Linhares",
      titulo: "Revisão completa",
      texto: "Alinhamento + balanceamento grátis na troca de óleo",
      botao: "Agendar", link: "",
      cores: ["#0b60de", "#00a888"], ativo: true
    },
    {
      id: "b3", anunciante: "Anuncie aqui",
      titulo: "Sua marca na Pontal FM",
      texto: "Banners, spots e patrocínio de programas",
      botao: "Quero anunciar", link: "anuncie",
      cores: ["#6a4ce2", "#0b60de"], ativo: true
    }
  ],

  // Ofertas exclusivas para ouvintes (empresas locais que pagam para divulgar)
  ofertas: [
    {
      id: "o1", empresa: "Pizzaria Forno a Lenha", categoria: "Alimentação",
      oferta: "Pizza grande + refri 2L", preco: "R$ 49,90", desconto: "-25%",
      cupom: "PONTAL25", validade: "31/12", whatsapp: "", cor: "#e76624", ativo: true
    },
    {
      id: "o2", empresa: "Ótica Visão Clara", categoria: "Saúde",
      oferta: "Exame de vista grátis na compra dos óculos", preco: "", desconto: "Grátis",
      cupom: "OUVINTE", validade: "15/01", whatsapp: "", cor: "#338ced", ativo: true
    },
    {
      id: "o3", empresa: "Studio Bella", categoria: "Beleza",
      oferta: "Escova + hidratação", preco: "R$ 59,00", desconto: "-30%",
      cupom: "PONTALBELLA", validade: "20/12", whatsapp: "", cor: "#e24d8b", ativo: true
    },
    {
      id: "o4", empresa: "Academia Força Total", categoria: "Esporte",
      oferta: "Matrícula grátis + 1º mês pela metade", preco: "", desconto: "-50%",
      cupom: "FORCAPONTAL", validade: "10/01", whatsapp: "", cor: "#00a888", ativo: true
    }
  ],

  // Sorteio em andamento (o ouvinte participa pelo WhatsApp da rádio)
  sorteio: {
    ativo: true,
    titulo: "Kit Churrasco de Fim de Ano",
    descricao: "Concorra a um kit churrasco completo para a virada!",
    patrocinador: "Açougue Boi de Ouro",
    data: "28/12",
    palavraChave: "QUERO O KIT"
  },

  // Patrocínio de programa: aparece no player durante o programa
  patrocinioProgramas: {
    "Pontal Musical": "Supermercado Bom Preço",
    "Forró Pontal": "Auto Center Linhares",
    "Pontal Sampaxé": "Pizzaria Forno a Lenha"
  },

  // Publicidade em áudio: spot tocado antes do ao vivo (pré-roll)
  audioAnuncio: {
    ativo: true,
    anunciante: "Pontal FM (spot de exemplo)",
    arquivo: "assets/spots/spot-exemplo.wav",
    // no máximo 1 vez a cada X minutos para o mesmo ouvinte
    intervaloMinutos: 30
  },

  // =================== SITE ===================
  // "exemplo: true" mostra o selo EXEMPLO. Troque pelos conteúdos reais.

  noticias: [
    {
      id: "n1", categoria: "Pontal FM", data: "14/12/2026", exemplo: false,
      titulo: "Pontal FM ganha site e aplicativo próprios",
      resumo: "Agora dá para ouvir a rádio com um toque, ver a programação, pedir música e aproveitar ofertas exclusivas.",
      texto: "A Pontal FM Linhares estreia seu site e aplicativo oficiais. Pelo app, o ouvinte escuta a programação ao vivo com o celular bloqueado, vê qual música está tocando, confere a grade de programas, pede música pelo WhatsApp e participa de sorteios.\n\nPara instalar, basta abrir o site no celular e tocar em \"Instalar o app\". No iPhone, use Compartilhar e depois \"Adicionar à Tela de Início\"."
    },
    {
      id: "n2", categoria: "Programação", data: "12/12/2026", exemplo: true,
      titulo: "Programação especial de Natal e Ano-Novo",
      resumo: "Músicas temáticas, mensagens dos ouvintes e sorteios até a virada.",
      texto: "Entre os dias 20 e 31 de dezembro, a Pontal FM prepara uma programação especial com clássicos de Natal, mensagens de fim de ano dos ouvintes e sorteios diários.\n\nMande sua mensagem pelo WhatsApp da rádio e ela pode ir ao ar."
    },
    {
      id: "n3", categoria: "Promoção", data: "10/12/2026", exemplo: true,
      titulo: "Sorteio do Kit Churrasco de fim de ano",
      resumo: "Participe pelo WhatsApp e concorra a um kit churrasco completo.",
      texto: "Para participar, mande QUERO O KIT para o WhatsApp da Pontal FM. O sorteio será ao vivo no dia 28 de dezembro.\n\nOferecimento: Açougue Boi de Ouro."
    },
    {
      id: "n4", categoria: "Linhares", data: "08/12/2026", exemplo: true,
      titulo: "Feira de artesanato movimenta o centro de Linhares",
      resumo: "Expositores locais apresentam trabalhos manuais e comidas típicas no fim de semana.",
      texto: "A feira acontece no sábado e no domingo, das 9h às 18h, com entrada gratuita. A Pontal FM acompanha tudo ao vivo durante o Pontal Musical."
    }
  ],

  eventos: [
    { id: "e1", titulo: "Sorteio ao vivo: Kit Churrasco", data: "28/12/2026", hora: "18:00", local: "Ao vivo na Pontal FM", descricao: "Sorteio do kit churrasco de fim de ano.", exemplo: true },
    { id: "e2", titulo: "Virada Pontal", data: "31/12/2026", hora: "22:00", local: "Ao vivo na Pontal FM", descricao: "Contagem regressiva com os maiores sucessos do ano.", exemplo: true },
    { id: "e3", titulo: "Pontal na Praça", data: "17/01/2027", hora: "16:00", local: "Centro de Linhares", descricao: "Estúdio móvel, brindes e música ao vivo.", exemplo: true }
  ],

  // Podcasts e programas gravados: use "audio" (arquivo mp3) ou "link" (YouTube, Spotify...)
  podcasts: [
    { id: "p1", titulo: "Melhores momentos do Forró Pontal", programa: "Forró Pontal", data: "13/12/2026", duracao: "42 min", audio: "", link: "", exemplo: true },
    { id: "p2", titulo: "Entrevista: comércio de Linhares no fim de ano", programa: "Pontal Musical", data: "11/12/2026", duracao: "18 min", audio: "", link: "", exemplo: true },
    { id: "p3", titulo: "Serestão especial de aniversário", programa: "Serestão da Pontal", data: "05/12/2026", duracao: "55 min", audio: "", link: "", exemplo: true }
  ],

  // Fotos: coloque os arquivos em assets/galeria/ e liste aqui. Vazio = mostra o Instagram.
  galeria: [],

  // Mural de recados (os ouvintes enviam pelo WhatsApp; a rádio publica aqui)
  recados: [
    { nome: "Dona Lurdes", cidade: "Linhares", texto: "Bom dia, Pontal! Um abraço para todos do bairro Shell. Toca um forró pra mim!", data: "14/12", exemplo: true },
    { nome: "Gilmar", cidade: "Sooretama", texto: "Ouvindo direto do trabalho. Parabéns pelo aplicativo, ficou top!", data: "13/12", exemplo: true },
    { nome: "Kelly e família", cidade: "Rio Bananal", texto: "Mandando um alô pra minha mãe que faz aniversário hoje!", data: "13/12", exemplo: true }
  ],

  equipe: [
    { nome: "Nome do locutor", funcao: "Locutor", programa: "Forró Pontal", foto: "", exemplo: true },
    { nome: "Nome da locutora", funcao: "Locutora", programa: "Pontal Musical", foto: "", exemplo: true },
    { nome: "Nome do locutor", funcao: "Locutor", programa: "Serestão da Pontal", foto: "", exemplo: true },
    { nome: "Nome do diretor", funcao: "Direção", programa: "", foto: "", exemplo: true }
  ],

  sobre: {
    texto: "A Pontal FM Linhares é uma rádio online feita para quem vive e ama Linhares. Tocamos o melhor do forró, do sertanejo, do samba, do pagode, do gospel e dos flashbacks, com informação, prestação de serviço e muita participação dos ouvintes.\n\nAqui cada história importa e cada ouvinte faz parte da nossa essência.",
    cidade: "Linhares - ES"
  }
};
