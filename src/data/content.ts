import type { PageKey } from '../types';

export interface NavPage {
  key: PageKey;
  label: string;
  n: string;
  desc: string;
}

// The nine pages listed in the sidebar and on the home page's "Where
// everything is" index.
export const PAGES: NavPage[] = [
  { key: 'home', label: 'Página principal', n: '01', desc: 'Para que serve o site e como se usa.' },
  { key: 'search', label: 'Pesquisar', n: '02', desc: 'Encontra receitas e afina a pesquisa com filtros.' },
  { key: 'recipe', label: 'Páginas de receitas', n: '03', desc: 'Ingredientes, método, doses e avaliações.' },
  { key: 'contribute', label: 'Adicionar uma receita', n: '04', desc: 'Um formulário breve que envia uma receita para revisão.' },
  { key: 'list', label: 'Lista de compras', n: '05', desc: 'O que comprar para as receitas escolhidas, somado e ajustado às tuas doses.' },
  { key: 'me', label: 'A minha página', n: '06', desc: 'O que avaliaste, o que contribuíste, e as avaliações de ambos.' },
  { key: 'cupboard', label: 'Cozinhar com a minha despensa', n: '07', desc: 'Marca o que tens em casa e vê o que podes fazer hoje.' },
  { key: 'about', label: 'Sobre nós', n: '08', desc: 'Quem mantém o arquivo, como as submissões são lidas, e o que não publicamos.' },
  { key: 'faq', label: 'Perguntas e respostas', n: '09', desc: 'Como as doses se ajustam, o que significa q.b., e um formulário para perguntar outra coisa a um editor.' },
];

export const PURPOSES = [
  { title: 'Mantém as receitas num só lugar', body: 'Escritas como deve ser, com quantidades reais, para poderem voltar a ser cozinhadas daqui a anos.' },
  { title: 'Dá crédito ao cozinheiro', body: 'A pessoa que inventou a receita é sempre creditada, mesmo quando é outra pessoa a submetê-la.' },
  { title: 'Pesquisa pelo que procuras', body: 'Nacionalidade, tipo de refeição, etiquetas, autor, data, avaliação, tempo e dificuldade.' },
  { title: 'Verificada antes de ser publicada', body: 'Um editor lê todas as submissões. Só os editores podem apagar uma receita.' },
];

export const TUTORIAL = [
  { n: '01', title: 'Pesquisa ou explora', body: 'Usa a página de pesquisa. Escreve uma palavra ou escolhe filtros — a lista vai-se estreitando à medida que avanças.', link: 'Ir para a pesquisa', go: 'search' as PageKey },
  { n: '02', title: 'Abre uma receita', body: 'Ingredientes à esquerda, passos numerados em baixo. Muda as doses e as quantidades acompanham.', link: 'Ver um exemplo', recipeId: 'dal' },
  { n: '03', title: 'Avalia e deixa uma nota', body: 'Depois de a cozinhares, dá-lhe estrelas e conta à próxima pessoa o que aprendeste.', link: 'Ver as notas', recipeId: 'bacalhau' },
  { n: '04', title: 'Adiciona a tua', body: 'Responde a três páginas curtas de perguntas. Um editor lê antes de ficar visível.', link: 'Adicionar uma receita', go: 'contribute' as PageKey },
];

export const GATE_ROWS = [
  { what: 'Pesquisar e ler', why: 'Todas as receitas publicadas, na íntegra.', open: true },
  { what: 'Ajustar as doses', why: 'As quantidades de cada passo ajustam-se na página.', open: true },
  { what: 'Imprimir uma receita', why: 'A versão de uma folha só para a cozinha.', open: true },
  { what: 'Lista de compras e despensa', why: 'Guardadas apenas neste navegador.', open: true },
  { what: 'Submeter uma receita', why: 'Para que um editor possa responder com comentários.', open: false },
  { what: 'Avaliar uma receita', why: 'A avaliação fica associada a ti.', open: false },
  { what: 'Escrever uma nota', why: 'As notas são assinadas com o teu nome.', open: false },
  { what: 'A minha página', why: 'As tuas submissões, estatísticas e respostas.', open: false },
  { what: 'Perguntas a um editor', why: 'A resposta tem de te chegar.', open: false },
  { what: 'A fila de aprovação', why: 'Só para editores.', open: false },
];

export const ASK_KINDS = [
  { label: 'Uma pergunta', hint: 'Algo que queiras saber sobre o arquivo ou sobre uma receita.' },
  { label: 'Uma sugestão', hint: 'Algo que o site devia fazer de outra forma.' },
];

export const ACCESS_OPTIONS: { v: 'public' | 'circle' | 'owner'; label: string; hint: string }[] = [
  { v: 'public', label: 'Todos', hint: 'Aparece na pesquisa para qualquer pessoa que visite o site.' },
  { v: 'circle', label: 'O meu círculo restrito', hint: 'Só as pessoas cujos emails listares na tua página. Podes mudar essa lista quando quiseres.' },
  { v: 'owner', label: 'Só eu', hint: 'Mais ninguém a encontra ou abre. Os editores continuam a lê-la antes de ser publicada.' },
];

export const SIGN_ROLES: { key: 'reader' | 'editor'; label: string }[] = [
  { key: 'reader', label: 'Um leitor ou cozinheiro' },
  { key: 'editor', label: 'Um editor' },
];

export const ADMIN_RULES = [
  { n: '1', text: 'Confirma que as quantidades fazem sentido para o número de doses indicado.' },
  { n: '2', text: 'Se não vier nenhum autor indicado, pergunta a quem submeteu antes de aprovar.' },
  { n: '3', text: 'Um link submetido é uma cortesia, não uma autorização. Receitas copiadas palavra por palavra são recusadas.' },
  { n: '4', text: 'Se uma receita só precisar de correções, devolve-a com o motivo em vez de a rejeitar.' },
  { n: '5', text: 'Os leitores reportam o que estiver errado — um ingrediente, uma quantidade, um passo, um crédito. Os editores corrigem, ou respondem a explicar porque não.' },
  { n: '6', text: 'Só os editores apagam, e sempre com uma resposta a quem pediu.' },
];

// Non-basic ingredients the cupboard starts out ticked with.
// These have to already be in normalizeIngredient() canonical-key form
// (src/state/helpers.ts) — state.pantry stores keys, not display text, so
// an entry here has to spell an ingredient exactly the way normalizing a
// recipe's line for it would, e.g. 'egg' (recipes say "eggs") not 'eggs'.
export const INITIAL_PANTRY = [
  'egg', 'onion', 'garlic', 'olive oil', 'potato', 'tomato', 'lemon', 'caster sugar',
  'ground almonds', 'ground cinnamon', 'cucumber', 'red onion', 'red wine vinegar', 'basil leaves',
  'icing sugar', 'stale sourdough',
];
