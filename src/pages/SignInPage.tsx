import { useApp } from '../state/AppStateContext';
import { GATE_ROWS, SIGN_ROLES } from '../data/content';

export function SignInPage() {
  const { state, actions } = useApp();
  const { signMode, pendingPage, signRole } = state;

  const signHeadline = signMode === 'new'
    ? 'Cria uma conta de leitor.'
    : pendingPage === 'admin' ? 'Os editores iniciam sessão aqui.'
      : pendingPage === 'contribute' ? 'Adicionar uma receita precisa de uma conta.'
        : pendingPage === 'me' ? 'A tua página precisa de uma conta.'
          : 'Inicia sessão para guardar as coisas em teu nome.';

  const signIntro = signMode === 'new'
    ? 'Um nome, um endereço de email e uma palavra-passe. Não se pergunta mais nada, e nada fica guardado em teu nome até iniciares sessão.'
    : pendingPage === 'admin'
      ? 'A fila de aprovação, os reportes e as perguntas enviadas pelos leitores só são visíveis para editores.'
      : pendingPage === 'contribute'
        ? 'Um editor lê todas as submissões e muitas vezes responde com comentários — uma pergunta sobre uma quantidade, um passo que precisa de mais uma linha. Esses comentários precisam de um sítio para te chegar.'
        : 'Pesquisar, ler, ajustar doses, a lista de compras, cozinhar com a tua despensa e imprimir funcionam tudo sem conta. Iniciar sessão só é preciso onde o site tem de se lembrar de algo sobre ti.';

  const signButtonLabel = signMode === 'new'
    ? 'Criar a conta e iniciar sessão'
    : signRole === 'editor' ? 'Iniciar sessão como editor' : 'Iniciar sessão';

  const signRoleHint = signRole === 'editor'
    ? 'Os editores leem submissões, publicam-nas ou devolvem-nas, e respondem às perguntas enviadas pelos leitores.'
    : 'Avalia receitas, escreve notas e submete as tuas próprias receitas.';

  return (
    <div className="page" style={{ maxWidth: 1180 }}>
      <h6 style={{ color: 'var(--color-accent)', margin: '0 0 10px' }}>Contas</h6>
      <h1 style={{ fontSize: 52, lineHeight: 1, letterSpacing: '-0.03em', margin: '0 0 16px', maxWidth: '22ch' }}>{signHeadline}</h1>
      <p style={{ fontSize: 18, lineHeight: 1.55, maxWidth: '56ch', margin: '0 0 44px' }} className="text-muted">{signIntro}</p>

      <div className="grid-2">
        <div style={{ maxWidth: '44ch' }}>
          {signMode !== 'new' && (
            <div className="field">
              <label>A iniciar sessão como</label>
              <div className="seg">
                {SIGN_ROLES.map((sr) => (
                  <button
                    key={sr.key}
                    className="seg-opt"
                    aria-pressed={signRole === sr.key}
                    onClick={() => actions.pickSignRole(sr.key)}
                    style={signRole === sr.key ? { background: sr.key === 'editor' ? 'var(--color-accent-2)' : 'var(--color-accent)', color: 'var(--color-bg)' } : undefined}
                  >
                    {sr.label}
                  </button>
                ))}
              </div>
              <p style={{ fontSize: 14, lineHeight: 1.5, margin: '8px 0 0' }} className="text-muted">{signRoleHint}</p>
            </div>
          )}
          {signMode === 'new' && (
            <p style={{ fontSize: 15, lineHeight: 1.55, margin: '0 0 18px', padding: '12px 14px', background: 'var(--color-accent-100)', maxWidth: '46ch' }}>
              As contas novas são contas de leitor: avaliar receitas, escrever notas e submeter as tuas próprias. As contas de editor são atribuídas pelos próprios editores.
            </p>
          )}
          <div className="field">
            <label>O teu nome</label>
            <input className="input" value={state.signName} onChange={(e) => actions.setSignName(e.target.value)} placeholder="Ana Ribeiro" />
            <p style={{ fontSize: 13, margin: '5px 0 0' }} className="text-muted">É este o nome que aparece nas tuas notas e nas receitas que submetes.</p>
          </div>
          <div className="field">
            <label>Email</label>
            <input className="input" type="email" value={state.signEmail} onChange={(e) => actions.setSignEmail(e.target.value)} placeholder="tu@exemplo.com" />
          </div>
          <div className="field">
            <label>Palavra-passe</label>
            <input className="input" type="password" value={state.signPass} onChange={(e) => actions.setSignPass(e.target.value)} placeholder="Pelo menos oito caracteres" />
          </div>
          {!!state.signError && (
            <p style={{ fontSize: 14, margin: '0 0 12px', color: 'var(--color-accent-2-700)', maxWidth: '46ch', lineHeight: 1.5 }}>{state.signError}</p>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            <button className="btn btn-primary" onClick={actions.doSignIn}>{signButtonLabel}</button>
            {signMode !== 'new' && <button className="btn btn-secondary" onClick={actions.toCreate}>Criar uma conta</button>}
            {signMode === 'new' && <button className="btn btn-secondary" onClick={actions.toSignIn}>Já tenho uma</button>}
          </div>
          <a className="btn btn-ghost" href="#" onClick={(e) => { e.preventDefault(); actions.go('search'); }} style={{ paddingLeft: 0, marginTop: 8 }}>
            Continuar a ver sem conta →
          </a>
        </div>

        <div>
          <h2 style={{ fontSize: 26, margin: '0 0 4px', paddingBottom: 8, borderBottom: '1px solid var(--color-text)' }}>O que precisa de conta</h2>
          {GATE_ROWS.map((g) => (
            <div key={g.what} style={{ display: 'grid', gridTemplateColumns: '136px minmax(0,1fr)', gap: 16, padding: '11px 0', borderBottom: '1px solid var(--color-divider)', alignItems: 'baseline' }}>
              <span className={`tag ${g.open ? 'tag-neutral' : 'tag-accent'}`}>{g.open ? 'Sem conta' : 'Iniciar sessão'}</span>
              <span>
                <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 16, display: 'block' }}>{g.what}</span>
                <span style={{ fontSize: 14, lineHeight: 1.5 }} className="text-muted">{g.why}</span>
              </span>
            </div>
          ))}
          <p style={{ fontSize: 14, lineHeight: 1.55, margin: '16px 0 0', maxWidth: '48ch' }} className="text-muted">
            Nada fica guardado em teu nome a não ser que inicies sessão. Sem conta, a lista de compras e as doses que definires ficam só neste navegador.
          </p>
        </div>
      </div>
    </div>
  );
}
