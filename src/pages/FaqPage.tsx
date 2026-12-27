import { useApp } from '../state/AppStateContext';
import { FAQ } from '../data/faq';
import { ASK_KINDS } from '../data/content';
import { dateLabel } from '../state/helpers';

export function FaqPage() {
  const { state, actions } = useApp();
  const publicAsks = state.publicAsks
    .slice()
    .sort((a, b) => (b.repliedOn || '').localeCompare(a.repliedOn || ''));

  const askTextLabel = state.askKind === 'Uma sugestão' ? 'O que devia mudar, e porquê?' : 'O que gostarias de saber?';
  const askPlaceholder = state.askKind === 'Uma sugestão'
    ? 'Descreve o que acrescentarias ou mudarias, e o que isso permitiria fazer.'
    : 'Pergunta como perguntarias a alguém na cozinha.';

  return (
    <div className="page" style={{ maxWidth: 1180 }}>
      <h6 style={{ color: 'var(--color-accent)', margin: '0 0 10px' }}>Perguntas e respostas</h6>
      <h1 style={{ fontSize: 44, lineHeight: 1.04, letterSpacing: '-0.03em', margin: '0 0 14px', maxWidth: '22ch' }}>O que nos costumam perguntar</h1>
      <p style={{ fontSize: 17, lineHeight: 1.6, maxWidth: '58ch', margin: '0 0 40px' }} className="text-muted">
        Doze perguntas, pela ordem em que costumam surgir. Se a tua não estiver aqui, pergunta ao fundo desta página — um editor responde a todas.
      </p>
      <div className="split-faq">
        <div>
          <h3 style={{ fontSize: 22, margin: '0 0 8px' }}>Continuas com dúvidas?</h3>
          <p style={{ fontSize: 16, lineHeight: 1.6, margin: '0 0 16px' }}>Todas as páginas de receitas têm uma linha ao fundo para reportar algo errado — uma quantidade que não resulta, um passo em falta, o cozinheiro creditado errado. Um editor responde de uma forma ou de outra.</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
            <a className="btn btn-primary" href="#" onClick={(e) => { e.preventDefault(); actions.go('contribute'); }}>Adicionar uma receita</a>
            <a className="btn btn-ghost" href="#" onClick={(e) => { e.preventDefault(); actions.go('about'); }} style={{ paddingLeft: 0 }}>Ler sobre nós →</a>
          </div>
        </div>
        <div>
          {FAQ.map((g) => (
            <div key={g.heading} style={{ padding: '0 0 34px' }}>
              <h2 style={{ fontSize: 26, margin: '0 0 4px', paddingBottom: 8, borderBottom: '1px solid var(--color-text)' }}>{g.heading}</h2>
              {g.items.map((it) => {
                const open = state.openQ === it.id;
                return (
                  <div key={it.id} style={{ borderBottom: '1px solid var(--color-divider)' }}>
                    <a
                      href="#"
                      onClick={(e) => { e.preventDefault(); actions.toggleFaq(it.id); }}
                      style={{ display: 'flex', gap: 16, alignItems: 'baseline', padding: '15px 4px', color: 'inherit', textDecoration: 'none' }}
                    >
                      <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 18, lineHeight: 1.35, maxWidth: '52ch' }}>{it.q}</span>
                      <span style={{ marginLeft: 'auto', fontSize: 20, lineHeight: 1, color: 'var(--color-accent)' }}>{open ? '−' : '+'}</span>
                    </a>
                    {open && <p style={{ fontSize: 17, lineHeight: 1.65, margin: 0, padding: '0 4px 20px', maxWidth: '64ch' }}>{it.a}</p>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="split-faq" style={{ paddingTop: 70 }}>
        <div>
          <h2 style={{ fontSize: 28, margin: '0 0 8px' }}>Pergunta-nos algo</h2>
          <p style={{ fontSize: 16, lineHeight: 1.6, margin: '0 0 20px' }} className="text-muted">
            Uma pergunta sobre como funciona o arquivo, ou uma sugestão para o próprio site. Um editor lê todas e responde; as respostas que ajudariam outros cozinheiros são publicadas ao lado deste formulário.
          </p>
          <div className="field">
            <label>O que estás a enviar?</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {ASK_KINDS.map((k) => (
                <label key={k.label} className="radio" style={{ display: 'flex', gap: 10, alignItems: 'baseline', padding: '7px 0', cursor: 'pointer' }}>
                  <input type="radio" name="askKind" checked={state.askKind === k.label} onChange={() => actions.setAskKind(k.label)} />
                  <span className="dot" />
                  <span>
                    <span style={{ fontSize: 16 }}>{k.label}</span>
                    <span style={{ display: 'block', fontSize: 14 }} className="text-muted">{k.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="field">
            <label>Em poucas palavras</label>
            <input className="input" value={state.askSubject} onChange={(e) => actions.setAskSubject(e.target.value)} placeholder="Converter chávenas em gramas" />
          </div>
          <div className="field">
            <label>{askTextLabel}</label>
            <textarea className="input" rows={5} value={state.askText} onChange={(e) => actions.setAskText(e.target.value)} placeholder={askPlaceholder} style={{ fontSize: 15 }} />
          </div>
          {!!state.askError && <p style={{ fontSize: 14, margin: '0 0 12px', color: 'var(--color-accent-2-700)' }}>{state.askError}</p>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            {state.signedIn ? (
              <>
                <button className="btn btn-primary" onClick={actions.sendAsk}>Enviar a um editor</button>
                <a className="btn btn-ghost" href="#" onClick={(e) => { e.preventDefault(); actions.go('me'); }} style={{ paddingLeft: 0 }}>Ver as minhas perguntas →</a>
              </>
            ) : (
              <>
                <a className="btn btn-secondary" href="#" onClick={(e) => { e.preventDefault(); actions.go('signin'); }}>Inicia sessão para enviar isto</a>
                <span style={{ fontSize: 14, maxWidth: '32ch' }} className="text-muted">A resposta tem de te chegar nalgum sítio, por isso enviar precisa de uma conta.</span>
              </>
            )}
          </div>
          <p style={{ fontSize: 14, lineHeight: 1.55, margin: '14px 0 0', maxWidth: '44ch' }} className="text-muted">
            A resposta chega à tua própria página, em "Perguntas que enviei". Serás avisado se também for publicada aqui.
          </p>
        </div>
        <div>
          <h2 style={{ fontSize: 26, margin: '0 0 4px', paddingBottom: 8, borderBottom: '1px solid var(--color-text)' }}>Respondidas para todos</h2>
          <p style={{ fontSize: 15, lineHeight: 1.6, margin: '14px 0 22px' }} className="text-muted">Perguntas e sugestões enviadas por leitores, com a resposta do editor tal como foi escrita.</p>
          {publicAsks.map((a) => (
            <div key={a.id} style={{ padding: '0 0 26px', marginBottom: 26, borderBottom: '1px solid var(--color-divider)' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 8 }}>
                <span className="tag tag-accent">{a.kind}</span>
                <span className="tag tag-outline">Perguntado a {dateLabel(a.sentOn)}</span>
              </div>
              <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 20, lineHeight: 1.25, marginBottom: 6 }}>{a.subject}</div>
              <p style={{ fontSize: 16, lineHeight: 1.6, fontStyle: 'italic', margin: '0 0 10px', maxWidth: '62ch' }}>“{a.text}”</p>
              <p style={{ fontSize: 16, lineHeight: 1.65, margin: 0, maxWidth: '64ch' }}>{a.reply}</p>
              <div style={{ fontSize: 13, marginTop: 8 }} className="text-muted">Respondido por {a.repliedBy} · {dateLabel(a.repliedOn)}</div>
            </div>
          ))}
          {publicAsks.length === 0 && <p style={{ fontSize: 16 }} className="text-muted">Ainda nada publicado. A tua podia ser a primeira.</p>}
        </div>
      </div>
    </div>
  );
}
