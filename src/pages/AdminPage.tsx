import { useApp } from '../state/AppStateContext';
import { REJECT_REASONS } from '../data/reasons';
import { ADMIN_RULES } from '../data/content';
import { mealIcon, timeText, dateLabel, host, accessWords } from '../state/helpers';
import type { Access } from '../types';

export function AdminPage() {
  const { state, actions } = useApp();

  return (
    <div className="page" style={{ maxWidth: 1200 }}>
      <h6 style={{ color: 'var(--color-accent)', margin: '0 0 10px' }}>Só editores</h6>
      <h1 style={{ fontSize: 44, lineHeight: 1.04, letterSpacing: '-0.03em', margin: '0 0 10px' }}>Fila de aprovação</h1>
      <p style={{ fontSize: 16, maxWidth: '60ch', margin: '0 0 32px' }} className="text-muted">
        As receitas novas esperam aqui até um editor as aprovar. Os leitores não veem esta página no site final — está aqui para poderes experimentar os dois lados. Aprovar publica a receita. Caso contrário, escolhe um motivo: devolve-a para ser revista, e fica em Pendente de revisão até quem a submeteu responder, ou rejeita-a de vez e sai do site.
      </p>

      <div style={{ display: 'flex', gap: 22, alignItems: 'baseline', paddingBottom: 10, borderBottom: '1px solid var(--color-text)', marginBottom: 6 }}>
        <h2 style={{ margin: 0, fontSize: 26 }}>À espera de aprovação</h2>
        <span className="tag tag-accent-2">{state.pending.length}</span>
      </div>
      {state.pending.map((p) => {
        const reason = state.queueReason[p.id];
        const dish = (p.photos || []).length;
        const steps = p.steps.filter((st) => st.photoSlotId).length;
        const photoLine = !dish && !steps ? 'Sem fotografias anexadas.'
          : `${dish === 1 ? 'Uma fotografia do prato' : `${dish} fotografias do prato`}, ${steps === 0 ? 'nenhuma nos passos' : steps === 1 ? 'uma num passo' : `${steps} nos passos`}.`;
        return (
          <div key={p.id} className="queue-row">
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 8 }}>
                <span className="tag tag-accent">{p.nationality}</span>
                <span className="tag tag-neutral" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <i className={`ph-duotone ${mealIcon(p.meal)}`} style={{ fontSize: 15, color: 'var(--color-accent-700)' }} aria-hidden="true" />{p.meal}
                </span>
                <span className="tag tag-outline" style={{ whiteSpace: 'nowrap' }}>{p.tastes.join(' · ')}</span>
                {p.kind === 'amendment' && <span className="tag tag-accent-2">Alteração a uma receita publicada</span>}
              </div>
              <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 24, lineHeight: 1.15, marginBottom: 4 }}>{p.title}</div>
              <div style={{ fontSize: 14, marginBottom: 8 }} className="text-muted">
                Autor: {p.author} · submetida por {p.submitter} · {p.portions} doses · {timeText(p.time)} · dificuldade {p.difficulty} de 5 · visível para: {accessWords((p.access || 'public') as Access).toLowerCase()}
              </div>
              <div style={{ fontSize: 15, lineHeight: 1.5, maxWidth: '64ch' }}>{p.summary}</div>
              {!!p.source && <div style={{ fontSize: 14, marginTop: 6 }}>Link submetido: <a href={p.source} target="_blank" rel="noreferrer">{host(p.source)}</a></div>}
              {!!p.flag && <div style={{ fontSize: 14, marginTop: 8, color: 'var(--color-accent-2-700)' }}>{p.flag}</div>}
              {p.kind === 'amendment' && !!p.targetRecipeId && (
                <div style={{ fontSize: 14, marginTop: 6 }}>
                  Propõe alterações a uma receita já publicada. <a href="#" onClick={(e) => { e.preventDefault(); actions.openRecipe(p.targetRecipeId as string); }}>Ver a receita atual</a>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 13 }} className="text-muted">{p.wait}</div>
              <div style={{ fontSize: 13 }} className="text-muted">{photoLine}</div>
              <button className="btn btn-primary" onClick={() => actions.approveSubmission(p.id)}>{p.kind === 'amendment' ? 'Aprovar e aplicar alteração' : 'Aprovar e publicar'}</button>
              <button className="btn btn-secondary" onClick={() => actions.loadIntoForm(p, 'pending')}>Corrigir antes de aprovar</button>
              <p style={{ fontSize: 12, margin: 0 }} className="text-muted">Para pequenas correções — um erro de escrita, uma unidade, uma quantidade em falta — sem escrever ao autor.</p>
              <div style={{ paddingTop: 10, borderTop: '1px solid var(--color-divider)' }}>
                <div style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'color-mix(in srgb, var(--color-text) 55%, transparent)', marginBottom: 7 }}>Caso contrário, escolhe um motivo</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 9 }}>
                  {REJECT_REASONS.map((k) => (
                    <button
                      key={k.label}
                      className={reason === k.label ? 'tag tag-accent-2' : 'tag tag-outline'}
                      onClick={() => actions.pickQueueReason(p.id, k.label)}
                      style={reason === k.label ? { cursor: 'pointer', border: '1px solid var(--color-accent-2)' } : { cursor: 'pointer', background: 'transparent' }}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>
                {reason ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <textarea className="input" value={state.queueNote[p.id] || ''} onChange={(e) => actions.setQueueNote(p.id, e.target.value)} rows={4} style={{ fontSize: 14 }} />
                    <button className="btn btn-secondary" onClick={() => actions.resendSubmission(p.id)}>Devolver para revisão</button>
                    <button className="btn btn-ghost" onClick={() => actions.rejectSubmission(p.id)} style={{ color: 'var(--color-accent-2)' }}>Rejeitar de vez</button>
                  </div>
                ) : (
                  <p style={{ fontSize: 13, margin: 0 }} className="text-muted">Escolher um motivo escreve a mensagem para quem submeteu, que podes editar antes de enviar.</p>
                )}
              </div>
            </div>
          </div>
        );
      })}
      {state.pending.length === 0 && <p style={{ fontSize: 16, padding: '22px 0 0' }} className="text-muted">Nada à espera. Todas as submissões foram lidas.</p>}

      <div style={{ padding: '52px 0 0' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'baseline', paddingBottom: 10, borderBottom: '1px solid var(--color-text)' }}>
          <h2 style={{ margin: 0, fontSize: 26 }}>Pendente de revisão</h2>
          <span className="tag tag-neutral">{state.rejected.length}</span>
          <span style={{ fontSize: 14 }} className="text-muted">Devolvidas a quem submeteu, à espera de resposta. Quando reenviarem, voltam sozinhas para À espera de aprovação.</span>
        </div>
        {state.rejected.map((p) => (
          <div key={p.id} className="rejected-row">
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 8 }}>
                <span className="tag tag-accent">Pendente de revisão</span>
                <span className="tag tag-outline">{p.reason}</span>
                {p.kind === 'amendment' && <span className="tag tag-accent-2">Alteração a uma receita publicada</span>}
              </div>
              <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 22, lineHeight: 1.15, marginBottom: 4 }}>{p.title}</div>
              <div style={{ fontSize: 14, marginBottom: 6 }} className="text-muted">Autor: {p.author} · submetida por {p.submitter}</div>
              <div style={{ fontSize: 15, lineHeight: 1.5, maxWidth: '64ch' }}>{p.summary}</div>
              {!!p.note && <div style={{ fontSize: 14, lineHeight: 1.5, marginTop: 6, fontStyle: 'italic', maxWidth: '64ch' }} className="text-muted">“{p.note}”</div>}
              <div style={{ fontSize: 13, marginTop: 6 }} className="text-muted">Devolvida a {dateLabel(p.rejectedOn)} por {p.by} · ainda sem resposta</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button className="btn btn-ghost" onClick={() => actions.dropRejected(p.id)} style={{ color: 'var(--color-accent-2)' }}>Encerrar sem publicar</button>
            </div>
          </div>
        ))}
        {state.rejected.length === 0 && <p style={{ fontSize: 16, padding: '20px 0 0' }} className="text-muted">Nada em revisão.</p>}
      </div>

      <div style={{ padding: '52px 0 0' }}>
        <div style={{ display: 'flex', gap: 22, alignItems: 'baseline', paddingBottom: 10, borderBottom: '1px solid var(--color-text)' }}>
          <h2 style={{ margin: 0, fontSize: 26 }}>Reportes de leitores</h2>
          <span className="tag tag-neutral">{state.takedowns.length}</span>
          <span style={{ fontSize: 14 }} className="text-muted">Correções e pedidos de remoção</span>
        </div>
        {state.takedowns.map((t) => {
          const isTakedown = (t.kind || 'Devia ser retirada') === 'Devia ser retirada';
          return (
            <div key={t.id} className="queue-row">
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                  <span className={isTakedown ? 'tag tag-accent-2' : 'tag tag-accent'}>{t.kind}</span>
                </div>
                <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 20, marginBottom: 4 }}>{t.title}</div>
                <div style={{ fontSize: 14, marginBottom: 6 }} className="text-muted">Reportado por {t.by}</div>
                <div style={{ fontSize: 15, lineHeight: 1.5, maxWidth: '64ch', fontStyle: 'italic' }}>“{t.reason}”</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {!isTakedown && <button className="btn btn-primary" onClick={() => actions.fixTakedown(t.recipeId, t.id)}>Corrigir a receita</button>}
                <button className="btn btn-secondary" onClick={() => actions.dismissTakedown(t.id)}>Deixar como está</button>
                <button className="btn btn-ghost" onClick={() => actions.removeTakedownRecipe(t.id, t.recipeId)} style={{ color: 'var(--color-accent-2)' }}>Apagar a receita</button>
              </div>
            </div>
          );
        })}
        {state.takedowns.length === 0 && <p style={{ fontSize: 16, padding: '20px 0 0' }} className="text-muted">Nada reportado.</p>}
      </div>

      <div style={{ padding: '52px 0 0' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'baseline', paddingBottom: 10, borderBottom: '1px solid var(--color-text)' }}>
          <h2 style={{ margin: 0, fontSize: 26 }}>Perguntas e sugestões</h2>
          <span className="tag tag-accent-2">{state.asks.filter((a) => a.status === 'Waiting').length}</span>
          <span style={{ fontSize: 14 }} className="text-muted">Enviadas pela página de perguntas. A tua resposta vai para a própria página de quem enviou; marca a caixa para também a publicar para todos.</span>
        </div>
        {state.asks.filter((a) => a.status !== 'Closed').map((a) => {
          const draft = state.askReply[a.id] === undefined ? a.reply : state.askReply[a.id];
          const willPublish = state.askPublish[a.id] === undefined ? a.published : state.askPublish[a.id];
          const answered = a.status === 'Answered';
          return (
            <div key={a.id} className="ask-row">
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 8 }}>
                  <span className="tag tag-accent">{a.kind}</span>
                  {!answered && <span className="tag tag-accent-2">À espera de resposta</span>}
                  {answered && <span className="tag tag-neutral">Respondida</span>}
                  {a.published && <span className="tag tag-outline">Na página de perguntas</span>}
                </div>
                <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 21, lineHeight: 1.2, marginBottom: 4 }}>{a.subject}</div>
                <div style={{ fontSize: 14, marginBottom: 8 }} className="text-muted">De {a.by} · {dateLabel(a.sentOn)}</div>
                <p style={{ fontSize: 15, lineHeight: 1.55, margin: 0, maxWidth: '64ch', fontStyle: 'italic' }}>“{a.text}”</p>
                {answered && (
                  <div style={{ marginTop: 12, padding: '12px 14px', background: 'var(--color-accent-100)', maxWidth: '64ch' }}>
                    <div style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'color-mix(in srgb, var(--color-text) 55%, transparent)', marginBottom: 5 }}>Resposta enviada</div>
                    <p style={{ fontSize: 15, lineHeight: 1.6, margin: 0 }}>{a.reply}</p>
                    <div style={{ fontSize: 13, marginTop: 6 }} className="text-muted">{a.repliedBy} · {dateLabel(a.repliedOn)}</div>
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <textarea className="input" rows={5} value={draft} onChange={(e) => actions.setAdminAskDraft(a.id, e.target.value)} placeholder={answered ? 'Rever a resposta…' : `Escrever a resposta a ${a.by.split(' ')[0]}…`} style={{ fontSize: 14 }} />
                <label style={{ display: 'flex', gap: 9, alignItems: 'baseline', fontSize: 14, cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!willPublish} onChange={() => actions.toggleAdminAskPublish(a.id)} />
                  <span>Publicar esta resposta na página de perguntas</span>
                </label>
                <button className="btn btn-primary" onClick={() => actions.sendAdminAskReply(a.id)}>{answered ? 'Atualizar a resposta' : 'Enviar a resposta'}</button>
                {answered && <button className="btn btn-secondary" onClick={() => actions.unpublishAdminAsk(a.id)}>{a.published ? 'Retirar da página de perguntas' : 'Publicar esta resposta'}</button>}
                <button className="btn btn-ghost" onClick={() => actions.closeAdminAsk(a.id)} style={{ color: 'var(--color-accent-2)' }}>Encerrar sem responder</button>
              </div>
            </div>
          );
        })}
        {state.asks.filter((a) => a.status !== 'Closed').length === 0 && <p style={{ fontSize: 16, padding: '20px 0 0' }} className="text-muted">Nada perguntado. Todas as perguntas foram respondidas ou encerradas.</p>}
      </div>

      <div style={{ padding: '52px 0 0' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'baseline', paddingBottom: 10, borderBottom: '1px solid var(--color-text)' }}>
          <h2 style={{ margin: 0, fontSize: 26 }}>Editores</h2>
          <span className="tag tag-neutral">{state.editors.length === 1 ? '1 editor' : `${state.editors.length} editores`}</span>
          <span style={{ fontSize: 14 }} className="text-muted">Os editores podem publicar, devolver submissões e responder a perguntas. Dá o cargo só a quem lê submissões.</span>
        </div>
        {state.editors.slice().sort((a, b) => a.displayName.localeCompare(b.displayName)).map((ac) => {
          const self = ac.uid === state.currentUser?.uid;
          return (
            <div key={ac.uid} className="account-row">
              <div>
                <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 18, lineHeight: 1.2 }}>{ac.displayName}</div>
                <div style={{ fontSize: 14 }} className="text-muted">{ac.email}{ac.createdAt ? ` · desde ${dateLabel(ac.createdAt)}` : ''}</div>
              </div>
              <div><span className="tag tag-accent-2">Editor</span></div>
              <div>
                {!self && <button className="btn btn-secondary" onClick={() => actions.demoteEditor(ac.uid)} style={{ width: '100%', justifyContent: 'center' }}>Voltar a leitor</button>}
                {self && <span style={{ fontSize: 14 }} className="text-muted">Esta é a tua própria conta.</span>}
              </div>
            </div>
          );
        })}

        <div style={{ padding: '30px 0 0', maxWidth: 660 }}>
          <h3 style={{ margin: '0 0 4px', fontSize: 20 }}>Adicionar um editor</h3>
          <p style={{ fontSize: 14, margin: '0 0 14px' }} className="text-muted">Escreve o endereço de email da conta. Já têm de ter criado conta — nada é enviado para um endereço que não temos.</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 12, alignItems: 'end' }}>
            <div className="field" style={{ margin: 0 }}>
              <label>Endereço de email</label>
              <input className="input" type="email" value={state.editorDraft} onChange={(e) => actions.setEditorDraft(e.target.value)} placeholder="whitcombe@exemplo.pt" />
            </div>
            <button className="btn btn-primary" onClick={actions.addEditor}>Tornar editor</button>
          </div>
          {!!state.editorError && <p style={{ fontSize: 14, margin: '10px 0 0', color: 'var(--color-accent-2)' }}>{state.editorError}</p>}
        </div>
      </div>

      <div style={{ padding: '52px 0 0', maxWidth: '70ch' }}>
        <h2 style={{ margin: '0 0 10px', fontSize: 26 }}>As regras dos editores</h2>
        {ADMIN_RULES.map((ru) => (
          <div key={ru.n} style={{ display: 'grid', gridTemplateColumns: '26px minmax(0,1fr)', gap: 12, padding: '9px 0', borderBottom: '1px solid var(--color-divider)', fontSize: 15, lineHeight: 1.5 }}>
            <span style={{ color: 'var(--color-accent)', fontFamily: 'var(--font-heading)', fontWeight: 600 }}>{ru.n}</span>
            <span>{ru.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
