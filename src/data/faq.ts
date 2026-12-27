import type { FaqGroup } from '../types';

export const FAQ: FaqGroup[] = [
  { heading: 'Adicionar uma receita',
    items: [
      { id: 'q1', q: 'Quem pode adicionar uma?',
        a: 'Qualquer pessoa. Nesta versão não precisas de conta — escreves o teu nome no formulário como a pessoa que a está a submeter. Um editor lê todas as submissões antes de aparecerem, normalmente em três dias.' },
      { id: 'q2', q: 'E se eu não souber quem a inventou?',
        a: 'Deixa o autor em branco e diz onde a aprendeste, se conseguires. A submissão fica assinalada para que um editor te pergunte antes de ficar visível, em vez de creditar o cozinheiro errado.' },
      { id: 'q3', q: 'Porque pergunta a quantidade usada em cada passo?',
        a: 'Porque raramente se usa a quantidade toda de uma vez — metade do azeite agora, o resto no fim. Registar por passo é o que permite que as quantidades se ajustem corretamente quando outro cozinheiro muda as doses.' },
      { id: 'q4', q: 'O que significa q.b.?',
        a: 'Quanto baste: o quanto o cozinheiro achar bem. Marca o sal, a canela, o açúcar polvilhado ou a malagueta como q.b. e a linha mantém-se assim, sejam quais forem as doses.' },
      { id: 'q5', q: 'Posso restringir o acesso a certas pessoas?',
        a: 'Quando submetes uma receita nova, podes escolher restringir o acesso para que só tu a vejas, partilhá-la só com o teu círculo restrito ou partilhá-la com todos os que visitam o site. O "círculo restrito" pode ser alterado a qualquer momento em "A minha página".' },
    ] },
  { heading: 'Cozinhar a partir do arquivo',
    items: [
      { id: 'q6', q: 'Como funcionam as doses?',
        a: 'Cada receita é escrita para um número de doses. Muda-o na página da receita e tanto a lista de ingredientes como as quantidades em cada passo são recalculadas, exceto as linhas com q.b.' },
      { id: 'q7', q: 'Porque falta o sal na minha lista de compras?',
        a: 'Presume-se que já tens sal, pimenta e água em casa, por isso ficam de fora. Quando duas receitas precisam da mesma coisa, as quantidades são somadas em vez de aparecerem duas vezes.' },
      { id: 'q8', q: 'O que é o Cozinhar com a minha despensa?',
        a: 'Marca o que tens em casa e o arquivo é ordenado por quanto de cada receita já consegues fazer. Os básicos não contam como em falta, por isso uma receita que possas cozinhar já hoje fica no topo.' },
      { id: 'q9', q: 'O que eu faço fica guardado?',
        a: 'Por agora, as tuas avaliações e a lista de compras ficam guardadas apenas neste dispositivo. "A minha página" junta tudo: o que avaliaste, e como te comparas com os outros.' },
    ] },
  { heading: 'Editores e correções',
    items: [
      { id: 'q10', q: 'O que acontece depois de eu enviar uma receita?',
        a: 'Fica à espera na fila de aprovação. Um editor ou a publica, ou corrige um pequeno pormenor e publica-a de seguida, ou devolve-ta com o motivo e uma nota sobre o que falta.' },
      { id: 'q11', q: 'Uma receita publicada está incorreta, ou quero mudar o acesso da minha própria receita. O que faço?',
        a: 'Usa "Dizer a um editor que algo está errado" na receita. Escolhe o que está errado — um ingrediente, uma quantidade, um passo, um crédito — e um editor corrige a receita ou responde a explicar porque não.' },
      { id: 'q12', q: 'Posso pedir que a minha própria receita seja retirada?',
        a: 'Sim. Reporta-a como um pedido de remoção e diz que é tua. Só os editores podem apagar uma receita, e nada é apagado automaticamente.' },
    ] },
];
