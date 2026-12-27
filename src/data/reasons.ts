import type { RejectReason, ReportKind } from '../types';

// Picking a reason fills the note to the submitter, which the editor can edit.
export const REJECT_REASONS: RejectReason[] = [
  { label: 'Não é uma receita suficientemente boa',
    note: 'Obrigado por nos teres enviado isto. Como está escrita, é demasiado pouco para outra pessoa conseguir cozinhar a partir dela, por isso não a vamos publicar.' },
  { label: 'Já está no arquivo',
    note: 'Já temos uma receita muito parecida com esta, por isso vamos manter a versão publicada em vez de teres as duas.' },
  { label: 'Copiada palavra por palavra',
    note: 'Isto parece estar copiado palavra por palavra de outro sítio. Só podemos publicar receitas escritas nas tuas próprias palavras, com o cozinheiro original creditado.' },
  { label: 'Quantidades ou método incompletos',
    note: 'A receita não pode ser cozinhada tal como está escrita — faltam algumas quantidades e passos. Por favor acrescenta-os e envia-a de novo.' },
  { label: 'Sem autor ou fonte indicados',
    note: 'Diz-nos de quem é esta receita, ou onde a aprendeste, para podermos creditar o cozinheiro como deve ser.' },
  { label: 'Não é uma receita',
    note: 'Isto não parece ser uma receita, por isso não a colocámos no arquivo.' },
];

export const REPORT_KINDS: ReportKind[] = [
  { label: 'Ingrediente errado', hint: 'Algo listado que não devia estar lá, ou um que falta.',
    placeholder: 'Pede farinha simples, mas só resulta com farinha com fermento.' },
  { label: 'Quantidade a corrigir', hint: 'Uma quantidade que não funciona tal como está escrita.',
    placeholder: '500 ml de água fica sopa. Mais perto de 300 ml.' },
  { label: 'Um passo está errado ou falta', hint: 'O método salta algo, ou a ordem não está certa.',
    placeholder: 'A manteiga tem de ser esfarelada antes de o leitelho entrar.' },
  { label: 'Crédito ou fonte errados', hint: 'O cozinheiro indicado não é o certo, ou a origem está errada.',
    placeholder: 'Isto veio da minha avó, não do autor indicado.' },
  { label: 'O tempo ou a dificuldade não batem certo', hint: 'Demora muito mais tempo, ou é mais difícil do que o indicado.',
    placeholder: 'Quarenta minutos não chega — o dal precisa de uma hora.' },
  { label: 'Devia ser retirada', hint: 'Copiada palavra por palavra, uma duplicada, ou a tua própria receita usada sem autorização.',
    placeholder: 'É a minha receita de uma newsletter de 2019 e gostava que fosse creditada ou removida.' },
];
