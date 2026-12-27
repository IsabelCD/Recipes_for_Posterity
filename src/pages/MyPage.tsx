import { useApp } from '../state/AppStateContext';
import { me, myRatedIds, myRatingFor, myContributions } from '../state/selectors';
import { mealIcon, stars, dateLabel } from '../state/helpers';

export function MyPage() {
  const { state, actions } = useApp();
  const person = me(state);
  const ratedIds = myRatedIds(state).filter((id) => myRatingFor(state, id));
  const meAvgGiven = ratedIds.length ? (ratedIds.reduce((a, id) => a + myRatingFor(state, id), 0) / ratedIds.length).toFixed(1) : '—';
  const meRated = ratedIds
    .map((id) => ({ id, r: state.recipes.find((x) => x.id === id) }))
    .filter((x): x is { id: string; r: NonNullable<typeof x.r> } => !!x.r)
    .sort((a, b) => myRatingFor(state, b.id) - myRatingFor(state, a.id) || a.r.title.localeCompare(b.r.title));

  const givenCounts = [0, 0, 0, 0, 0];
  myRatedIds(state).forEach((id) => { const v = myRatingFor(state, id); if (v) givenCounts[v - 1]++; });
  const givenMax = Math.max(...givenCounts, 1);

  const mine = myContributions(state);
  const contribVotes = mine.reduce((a, r) => a + r.votes, 0);
  const meContribAvg = contribVotes ? (mine.reduce((a, r) => a + r.rating * r.votes, 0) / contribVotes).toFixed(1) : '—';
  const contribNotes = mine.reduce((a, r) => a + (r.comments || []).length + (state.extraComments[r.id] || []).length, 0);
  const bestContribution = mine.slice().sort((a, b) => b.rating - a.rating)[0];

  const needsWork = state.mySubmissions.filter((p) => p.status === 'needs_revision');
  const turnedDown = state.mySubmissions.filter((p) => p.status === 'rejected');
  const waiting = state.mySubmissions.filter((p) => p.status === 'pending');
  const myAsks = state.myAsks.slice().sort((a, b) => (b.sentOn || '').localeCompare(a.sentOn || ''));

  return (
    <div className="page" style={{ maxWidth: 1180 }}>
      <h6 style={{ color: 'var(--color-accent)', margin: '0 0 10px' }}>A minha página</h6>
      <h1 style={{ fontSize: 44, lineHeight: 1.04, letterSpacing: '-0.03em', margin: '0 0 8px' }}>{person.name}</h1>
      <p style={{ fontSize: 16, margin: '0 0 40px' }} className="text-muted">A ler e a cozinhar aqui desde {dateLabel(person.joined)}</p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(150px,1fr))', gap: 36, marginBottom: 12 }}>
        <div>
          <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 52, lineHeight: 1, letterSpacing: '-0.03em', color: 'var(--color-accent)' }}>{ratedIds.length}</div>
          <div style={{ fontSize: 15, marginTop: 6 }}>Receitas que avaliei</div>
          <div style={{ fontSize: 13 }} className="text-muted">{myRatedIds(state).length} de {state.recipes.length} receitas no arquivo</div>
        </div>
        <div>
          <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 52, lineHeight: 1, letterSpacing: '-0.03em', color: 'var(--color-accent)' }}>{meAvgGiven}</div>
          <div style={{ fontSize: 15, marginTop: 6 }}>Média que dou</div>
          <div style={{ fontSize: 13 }} className="text-muted">Em {ratedIds.length} receitas que avaliei</div>
        </div>
        <div>
          <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 52, lineHeight: 1, letterSpacing: '-0.03em', color: 'var(--color-accent-2)' }}>{meContribAvg}</div>
          <div style={{ fontSize: 15, marginTop: 6 }}>Média que as minhas receitas recebem</div>
          <div style={{ fontSize: 13 }} className="text-muted">De {contribVotes} avaliações de outros cozinheiros</div>
        </div>
      </div>

      <h2 style={{ margin: '56px 0 6px', fontSize: 28 }}>O meu círculo restrito</h2>
      <p style={{ fontSize: 15, maxWidth: '64ch', margin: '0 0 22px' }} className="text-muted">
        As pessoas que podem abrir as receitas que marcaste para o teu círculo restrito. Escreve aqui o email que elas usam — todos os outros só veem as tuas receitas públicas.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,420px) auto', gap: 12, alignItems: 'end', maxWidth: 660 }}>
        <div className="field" style={{ margin: 0 }}>
          <label>Endereço de email</label>
          <input className="input" type="email" value={state.circleDraft} onChange={(e) => actions.setCircleDraft(e.target.value)} placeholder="tia.lurdes@exemplo.pt" />
        </div>
        <button className="btn btn-primary" onClick={actions.addCircleEmail}>Adicionar ao meu círculo</button>
      </div>
      {!!state.circleError && <p style={{ fontSize: 14, margin: '10px 0 0', color: 'var(--color-accent-2)' }}>{state.circleError}</p>}
      <div style={{ marginTop: 26, maxWidth: 660 }}>
        {state.circle.map((email) => (
          <div key={email} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 20, padding: '13px 0', borderBottom: '1px solid var(--color-divider)' }}>
            <span style={{ fontFamily: 'var(--font-heading)', fontSize: 17 }}>{email}</span>
            <button className="btn btn-ghost" onClick={() => actions.removeCircleEmail(email)} style={{ color: 'var(--color-accent-2)', paddingRight: 0 }}>Remover</button>
          </div>
        ))}
        {state.circle.length === 0 && <p style={{ fontSize: 16, margin: 0 }} className="text-muted">Ainda ninguém no teu círculo. As receitas que marcares para o círculo restrito ficam só contigo até adicionares alguém.</p>}
      </div>

      <h2 style={{ margin: '64px 0 6px', fontSize: 28 }}>Receitas que avaliei</h2>
      <p style={{ fontSize: 15, maxWidth: '60ch', margin: '0 0 20px' }} className="text-muted">Todas as receitas a que deste estrelas, com a tua avaliação ao lado da que todos os outros deram.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 170px 170px', gap: 24, paddingBottom: 10, borderBottom: '1px solid var(--color-text)', fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'color-mix(in srgb, var(--color-text) 55%, transparent)' }}>
        <span>Receita</span><span>A minha avaliação</span><span>Todos</span>
      </div>
      {meRated.map(({ id, r }) => (
        <div key={id} className="rating-row">
          <div>
            <a href="#" onClick={(e) => { e.preventDefault(); actions.openRecipe(id); }} style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 19, color: 'inherit', textDecoration: 'none' }}>{r.title}</a>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginTop: 3 }} className="text-muted">
              <i className={`ph-duotone ${mealIcon(r.meal)}`} style={{ fontSize: 16, color: 'var(--color-accent)' }} aria-hidden="true" />{r.nationality} · {r.meal}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 16, color: 'var(--color-accent-700)', letterSpacing: '0.08em' }}>{stars(myRatingFor(state, id))}</div>
            <div style={{ fontSize: 13 }} className="text-muted">{myRatingFor(state, id)} de 5</div>
          </div>
          <span style={{ fontSize: 15 }} className="text-muted">{r.rating.toFixed(1)} de todos</span>
        </div>
      ))}
      {meRated.length === 0 && <p style={{ fontSize: 16, padding: '18px 0 0' }} className="text-muted">Ainda não avaliaste nada. Abre uma receita e carrega numa estrela.</p>}

      <div style={{ marginTop: 56, maxWidth: 520 }}>
        <h2 style={{ margin: '0 0 6px', fontSize: 26 }}>As avaliações que dou</h2>
        <p style={{ fontSize: 15, margin: '0 0 18px' }} className="text-muted">Quão generoso és a avaliar.</p>
        {[5, 4, 3, 2, 1].map((n) => (
          <div key={n} style={{ display: 'grid', gridTemplateColumns: '78px minmax(0,1fr) 30px', gap: 14, alignItems: 'center', padding: '6px 0' }}>
            <span style={{ fontSize: 15, color: 'var(--color-accent-700)', letterSpacing: '0.06em' }}>{stars(n)}</span>
            <div style={{ height: 12, background: 'var(--color-neutral-200)' }}>
              <div style={{ height: 12, background: 'var(--color-accent)', width: `${Math.round((givenCounts[n - 1] / givenMax) * 100)}%` }} />
            </div>
            <span style={{ fontSize: 14, textAlign: 'right' }} className="text-muted">{givenCounts[n - 1]}</span>
          </div>
        ))}
      </div>

      <h2 style={{ margin: '64px 0 6px', fontSize: 28 }}>Receitas que trouxe para o arquivo</h2>
      <p style={{ fontSize: 15, maxWidth: '62ch', margin: '0 0 20px' }} className="text-muted">Receitas que escreveste e submeteste — o cozinheiro de onde vieram é creditado em cada uma. Estas são as avaliações que outras pessoas deixaram ao teu trabalho.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 38, marginBottom: 26, fontSize: 15 }}>
        <span><strong>{mine.length}</strong> publicadas</span>
        <span><strong>{contribVotes}</strong> avaliações recebidas</span>
        <span><strong>{contribNotes}</strong> notas de outros cozinheiros</span>
        <span className="text-muted">Melhor recebida: {bestContribution ? `${bestContribution.title} — ${bestContribution.rating.toFixed(1)} de 5 de ${bestContribution.votes} cozinheiros` : '—'}</span>
      </div>
      {mine.slice().sort((a, b) => b.rating - a.rating).map((r) => (
        <div key={r.id} className="contribution-row">
          <div>
            <a href="#" onClick={(e) => { e.preventDefault(); actions.openRecipe(r.id); }} style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 20, color: 'inherit', textDecoration: 'none' }}>{r.title}</a>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginTop: 3 }} className="text-muted">
              <i className={`ph-duotone ${mealIcon(r.meal)}`} style={{ fontSize: 16, color: 'var(--color-accent)' }} aria-hidden="true" />{r.nationality} · {r.meal}
            </div>
            <div style={{ fontSize: 14, marginTop: 4 }}>{r.author === person.name ? 'Receita tua' : `Escrita a partir de ${r.author}`}</div>
          </div>
          <div>
            <div style={{ fontSize: 16, color: 'var(--color-accent-700)', letterSpacing: '0.08em' }}>{stars(r.rating)}</div>
            <div style={{ fontSize: 13 }} className="text-muted">{r.rating.toFixed(1)} de 5</div>
          </div>
          <span style={{ fontSize: 15 }} className="text-muted">{r.votes} avaliações · {((r.comments || []).length + (state.extraComments[r.id] || []).length) === 1 ? '1 nota' : `${(r.comments || []).length + (state.extraComments[r.id] || []).length} notas`}</span>
          <span style={{ fontSize: 14 }} className="text-muted">Publicada {dateLabel(r.date)}</span>
        </div>
      ))}

      {needsWork.length > 0 && (
        <div style={{ marginTop: 34, padding: '16px 18px', background: 'var(--color-accent-100)', maxWidth: '74ch' }}>
          <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 17, marginBottom: 4 }}>Precisa de algo da tua parte</div>
          <p style={{ fontSize: 14, margin: '0 0 10px' }} className="text-muted">Submissões que um editor devolveu. Corrige o que foi pedido e envia de novo, ou descarta o rascunho.</p>
          {needsWork.map((w) => (
            <div key={w.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 170px', gap: 20, padding: '12px 0', borderTop: '1px solid var(--color-divider)', alignItems: 'start' }}>
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 6 }}>
                  <span className="tag tag-accent">Pendente de revisão</span>
                  <span className="tag tag-outline">{w.reason}</span>
                  {w.kind === 'amendment' && <span className="tag tag-accent-2">Alteração a uma receita publicada</span>}
                </div>
                <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 19 }}>{w.title}</div>
                <div style={{ fontSize: 14 }} className="text-muted">Escrita a partir de {w.author}</div>
                {!!w.note && <div style={{ fontSize: 14, lineHeight: 1.5, fontStyle: 'italic', marginTop: 5, maxWidth: '60ch' }}>“{w.note}”</div>}
                {!!w.decidedOn && <div style={{ fontSize: 13, marginTop: 5 }} className="text-muted">Devolvida a {dateLabel(w.decidedOn)} por {w.decidedBy}</div>}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <a className="btn btn-secondary" href="#" onClick={(e) => { e.preventDefault(); actions.loadIntoForm(w, 'mine'); }}>Enviar uma cópia revista</a>
                <button className="btn btn-ghost" onClick={() => actions.discardOwnSubmission(w.id)} style={{ color: 'var(--color-accent-2)' }}>Descartar este rascunho</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {turnedDown.length > 0 && (
        <div style={{ marginTop: 34, padding: '16px 18px', background: 'var(--color-neutral-200)', maxWidth: '74ch' }}>
          <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 17, marginBottom: 4 }}>Recusadas</div>
          <p style={{ fontSize: 14, margin: '0 0 10px' }} className="text-muted">Submissões que um editor decidiu não publicar. Podes descartá-las quando quiseres.</p>
          {turnedDown.map((w) => (
            <div key={w.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 170px', gap: 20, padding: '12px 0', borderTop: '1px solid var(--color-divider)', alignItems: 'start' }}>
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 6 }}>
                  <span className="tag tag-neutral">Rejeitada</span>
                  <span className="tag tag-outline">{w.reason}</span>
                  {w.kind === 'amendment' && <span className="tag tag-accent-2">Alteração a uma receita publicada</span>}
                </div>
                <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 19 }}>{w.title}</div>
                <div style={{ fontSize: 14 }} className="text-muted">Escrita a partir de {w.author}</div>
                {!!w.note && <div style={{ fontSize: 14, lineHeight: 1.5, fontStyle: 'italic', marginTop: 5, maxWidth: '60ch' }}>“{w.note}”</div>}
                {!!w.decidedOn && <div style={{ fontSize: 13, marginTop: 5 }} className="text-muted">Rejeitada a {dateLabel(w.decidedOn)} por {w.decidedBy}</div>}
              </div>
              <button className="btn btn-ghost" onClick={() => actions.discardOwnSubmission(w.id)} style={{ color: 'var(--color-accent-2)' }}>Descartar</button>
            </div>
          ))}
        </div>
      )}

      {waiting.length > 0 && (
        <div style={{ marginTop: 34, padding: '16px 18px', background: 'var(--color-accent-2-100)', maxWidth: '70ch' }}>
          <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 17, marginBottom: 8 }}>À espera de um editor</div>
          {waiting.map((w) => (
            <div key={w.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'baseline', padding: '5px 0', fontSize: 15 }}>
              <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 600 }}>{w.title}</span>
              {w.kind === 'amendment' && <span className="tag tag-accent-2">Alteração a uma receita publicada</span>}
              <span className="text-muted">Escrita a partir de {w.author}</span>
              <span className="text-muted" style={{ marginLeft: 'auto' }}>{w.wait}</span>
            </div>
          ))}
        </div>
      )}

      <h2 style={{ margin: '64px 0 6px', fontSize: 28 }}>Perguntas que enviei</h2>
      <p style={{ fontSize: 15, maxWidth: '62ch', margin: '0 0 20px' }} className="text-muted">Perguntas e sugestões que enviaste pela página de perguntas, das mais recentes, com a resposta do editor sempre que já chegou.</p>
      {myAsks.map((a) => (
        <div key={a.id} className="ask-me-row">
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 7 }}>
              <span className="tag tag-accent">{a.kind}</span>
              {a.published && <span className="tag tag-outline">Publicada para todos</span>}
            </div>
            <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 20, lineHeight: 1.2, marginBottom: 5 }}>{a.subject}</div>
            <p style={{ fontSize: 15, lineHeight: 1.55, margin: 0, maxWidth: '64ch', fontStyle: 'italic' }}>“{a.text}”</p>
            {a.status === 'Answered' && (
              <div style={{ marginTop: 12, padding: '12px 14px', background: 'var(--color-accent-100)', maxWidth: '64ch' }}>
                <div style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'color-mix(in srgb, var(--color-text) 55%, transparent)', marginBottom: 5 }}>{a.repliedBy} respondeu a {dateLabel(a.repliedOn)}</div>
                <p style={{ fontSize: 15, lineHeight: 1.6, margin: 0 }}>{a.reply}</p>
              </div>
            )}
            {a.status === 'Closed' && <p style={{ fontSize: 14, margin: '10px 0 0' }} className="text-muted">Encerrada por um editor sem resposta escrita.</p>}
          </div>
          <div>
            {a.status === 'Waiting' && <span className="tag tag-accent-2">À espera de resposta</span>}
            {a.status === 'Answered' && <span className="tag tag-neutral">Respondida</span>}
            <div style={{ fontSize: 13, marginTop: 7 }} className="text-muted">Enviada a {dateLabel(a.sentOn)}</div>
          </div>
        </div>
      ))}
      {myAsks.length === 0 && (
        <p style={{ fontSize: 16 }} className="text-muted">
          Ainda não perguntaste nada. A <a href="#" onClick={(e) => { e.preventDefault(); actions.go('faq'); }}>página de perguntas</a> tem um formulário ao fundo.
        </p>
      )}

      <div style={{ display: 'flex', gap: 12, marginTop: 44 }}>
        <a className="btn btn-primary" href="#" onClick={(e) => { e.preventDefault(); actions.go('contribute'); }}>Adicionar outra receita</a>
        <a className="btn btn-secondary" href="#" onClick={(e) => { e.preventDefault(); actions.go('search'); }}>Encontrar algo para cozinhar</a>
      </div>
    </div>
  );
}
