import { useApp } from '../state/AppStateContext';
import { ImageSlot } from '../components/ImageSlot';
import { MEALS, TASTES } from '../data/taxonomy';
import { ACCESS_OPTIONS } from '../data/content';
import { me } from '../state/selectors';

const STEP_TITLES = ['1. O essencial', '2. Ingredientes e passos', '3. Verificar e enviar'];

export function ContributePage() {
  const { state, actions } = useApp();
  const form = state.form;
  const t = state.editTarget;
  const filledIng = form.ingredients.filter((i) => i.n.trim());
  const usedNames = new Set<string>();
  form.steps.forEach((s) => (s.uses || []).forEach((u) => usedNames.add(u.n)));
  const unassigned = filledIng.map((i) => i.n).filter((n) => !usedNames.has(n));
  const assignedCount = filledIng.length - unassigned.length;
  const stepsFilled = form.steps.filter((s) => s.text.trim());

  if (state.formDone) {
    return (
      <div className="page" style={{ maxWidth: 1080 }}>
        <div style={{ maxWidth: '58ch' }}>
          <h6 style={{ color: 'var(--color-accent)', margin: '0 0 10px' }}>Enviada para revisão</h6>
          <h1 style={{ fontSize: 44, lineHeight: 1.04, letterSpacing: '-0.03em', margin: '0 0 18px' }}>
            {state.lastTitle ? `“${state.lastTitle}” foi enviada` : 'A tua receita foi enviada'}
          </h1>
          <p style={{ fontSize: 18, lineHeight: 1.55 }}>Está agora na fila dos editores. Um deles lê todas as submissões antes de aparecerem no arquivo, normalmente em três dias. Nada é publicado sem ser verificado.</p>
          <p style={{ fontSize: 18, lineHeight: 1.55 }} className="text-muted">
            {state.role === 'editor' ? 'Podes vê-la à espera na página da fila de aprovação.' : 'Podes vê-la à espera na tua página.'}
          </p>
          <div style={{ display: 'flex', gap: 12, marginTop: 22 }}>
            {state.role === 'editor'
              ? <button className="btn btn-primary" onClick={() => actions.go('admin')}>Ver a fila</button>
              : <button className="btn btn-primary" onClick={() => actions.go('me')}>Ir para a minha página</button>}
            <button className="btn btn-secondary" onClick={actions.resetForm}>Adicionar outra receita</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page" style={{ maxWidth: 1080 }}>
      {!t ? (
        <>
          <h6 style={{ color: 'var(--color-accent)', margin: '0 0 10px' }}>Contribuir</h6>
          <h1 style={{ fontSize: 44, lineHeight: 1.04, letterSpacing: '-0.03em', margin: '0 0 10px' }}>Adicionar uma receita</h1>
          <p style={{ fontSize: 16, maxWidth: '58ch', margin: '0 0 28px' }} className="text-muted">Três páginas curtas de perguntas. Só o título, um ingrediente e um passo são obrigatórios — deixa o resto em branco se não souberes. Nada é publicado sem que um editor o tenha lido.</p>
        </>
      ) : t.kind === 'mine' ? (
        <>
          <h6 style={{ color: 'var(--color-accent-2)', margin: '0 0 10px' }}>A enviar uma cópia revista</h6>
          <h1 style={{ fontSize: 44, lineHeight: 1.04, letterSpacing: '-0.03em', margin: '0 0 10px' }}>Rever "{t.title}"</h1>
          <p style={{ fontSize: 16, maxWidth: '64ch', margin: '0 0 20px' }} className="text-muted">Corrige o que o editor pediu, depois envia de novo. Volta para a fila de espera de aprovação.</p>
          <p style={{ fontSize: 15, maxWidth: '64ch', margin: '0 0 28px' }}>Está tudo nas mesmas três páginas do formulário de submissão. Podes enviar a partir de qualquer página — um erro de escrita não precisa do formulário todo outra vez.</p>
        </>
      ) : t.kind === 'amendment' ? (
        <>
          <h6 style={{ color: 'var(--color-accent)', margin: '0 0 10px' }}>Propor alterações</h6>
          <h1 style={{ fontSize: 44, lineHeight: 1.04, letterSpacing: '-0.03em', margin: '0 0 10px' }}>Alterações a "{t.title}"</h1>
          <p style={{ fontSize: 16, maxWidth: '64ch', margin: '0 0 20px' }} className="text-muted">A receita publicada não muda enquanto um editor não aprovar as tuas alterações. Se ele pedir mudanças, vais encontrá-las na tua página.</p>
          <p style={{ fontSize: 15, maxWidth: '64ch', margin: '0 0 28px' }}>Está tudo nas mesmas três páginas do formulário de submissão, já preenchidas com a receita tal como está agora.</p>
        </>
      ) : (
        <>
          <h6 style={{ color: 'var(--color-accent-2)', margin: '0 0 10px' }}>Só editores · a corrigir</h6>
          <h1 style={{ fontSize: 44, lineHeight: 1.04, letterSpacing: '-0.03em', margin: '0 0 10px' }}>Corrigir "{t.title}"</h1>
          <p style={{ fontSize: 16, maxWidth: '64ch', margin: '0 0 20px' }} className="text-muted">
            {t.kind === 'pending'
              ? `Corrige tu mesmo pequenos pormenores — um erro de escrita, uma unidade, uma quantidade em falta — e depois publica-a, em vez de a devolveres a ${state.pending.find((x) => x.id === t.id)?.submitter || ''} para revisão.`
              : 'A editar a receita publicada. Guardar substitui-a por esta versão; as avaliações e as notas mantêm-se como estão.'}
          </p>
          <p style={{ fontSize: 15, maxWidth: '64ch', margin: '0 0 28px' }}>Está tudo nas mesmas três páginas do formulário de submissão. Podes guardar a partir de qualquer página — um erro de escrita não precisa do formulário todo outra vez.</p>
        </>
      )}

      <div style={{ display: 'flex', gap: 30, paddingBottom: 10, borderBottom: '1px solid var(--color-text)', marginBottom: 32 }}>
        {STEP_TITLES.map((label, i) => (
          <div key={label} style={{ fontFamily: state.formStep === i + 1 ? 'var(--font-heading)' : undefined, fontWeight: state.formStep === i + 1 ? 600 : undefined, fontSize: 16, color: state.formStep === i + 1 ? 'var(--color-accent)' : 'color-mix(in srgb, var(--color-text) 45%, transparent)' }}>
            {label}
          </div>
        ))}
      </div>

      {state.formStep === 1 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '24px 40px', maxWidth: 840 }}>
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>Como se chama a receita?</label>
            <input className="input" type="text" value={form.title} onChange={(e) => actions.setFormField('title', e.target.value)} placeholder="Bolo de limão" />
          </div>
          <div className="field">
            <label>Quem a escreveu ou inventou?</label>
            <input className="input" type="text" value={form.author} onChange={(e) => actions.setFormField('author', e.target.value)} placeholder="O cozinheiro de onde veio" />
          </div>
          <div className="field">
            <label>Quem a está a submeter? (tu)</label>
            <input className="input" type="text" value={form.submitter} onChange={(e) => actions.setFormField('submitter', e.target.value)} placeholder={me(state).name} />
          </div>
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>Se a viste nalgum lado, cola o link — opcional</label>
            <input className="input" type="text" value={form.source} onChange={(e) => actions.setFormField('source', e.target.value)} placeholder="https://  um site, um vídeo, uma publicação" />
          </div>
          <div className="field">
            <label>Nacionalidade ou região</label>
            <input className="input" type="text" value={form.nationality} onChange={(e) => actions.setFormField('nationality', e.target.value)} placeholder="Portuguesa, Coreana, Transmontana" />
          </div>
          <div className="field">
            <label>Tipo de refeição</label>
            <select className="input" value={form.meal} onChange={(e) => actions.setFormField('meal', e.target.value)}>
              {MEALS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>Que etiquetas se aplicam? Escolhe as que quiseres</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {TASTES.map((tt) => {
                const on = form.tastes.indexOf(tt) !== -1;
                return (
                  <button
                    key={tt}
                    onClick={() => actions.toggleFormTaste(tt)}
                    style={{
                      cursor: 'pointer', font: 'inherit', fontSize: 13, padding: '5px 12px', borderRadius: 2,
                      border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-divider)'}`,
                      background: on ? 'var(--color-accent)' : 'transparent',
                      color: on ? 'var(--color-bg)' : 'var(--color-text)',
                    }}
                  >
                    {tt}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="field">
            <label>Quantas doses rende?</label>
            <input className="input" type="number" value={form.portions} onChange={(e) => actions.setFormField('portions', e.target.value)} min={1} />
          </div>
          <div className="field">
            <label>Quanto tempo demora, em minutos?</label>
            <input className="input" type="number" value={form.time} onChange={(e) => actions.setFormField('time', e.target.value)} min={1} />
          </div>
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label>Qual é a dificuldade, de 5?</label>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="radio">
                  <input type="radio" name="difficulty" checked={Number(form.difficulty) === n} onChange={() => actions.setFormField('difficulty', n)} />
                  <span className="dot" />
                  <span>{n === 1 ? '1 — muito fácil' : n === 5 ? '5 — difícil' : String(n)}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="field" style={{ gridColumn: '1 / -1', marginTop: 14 }}>
            <label>Quem pode ver esta receita?</label>
            <p style={{ fontSize: 14, margin: '0 0 12px', maxWidth: '64ch' }} className="text-muted">Algumas receitas são para toda a gente e outras não. Podes mudar isto mais tarde, e um editor lê sempre a receita antes de ser publicada.</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {ACCESS_OPTIONS.map((o) => (
                <label key={o.v} className="radio" style={{ alignItems: 'flex-start' }}>
                  <input type="radio" name="access" checked={(form.access || 'public') === o.v} disabled={!!t?.amendsRecipeId} onChange={() => actions.setFormField('access', o.v)} />
                  <span className="dot" style={{ marginTop: 4 }} />
                  <span>
                    <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 17 }}>{o.label}</span>
                    <span style={{ display: 'block', fontSize: 14, maxWidth: '56ch' }} className="text-muted">{o.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            {!!t?.amendsRecipeId && <p style={{ fontSize: 14, margin: '14px 0 0' }} className="text-muted">O acesso não muda por aqui.</p>}
            {form.access === 'circle' && (
              <p style={{ fontSize: 14, margin: '14px 0 0' }}>
                Neste momento {state.circle.length === 1 ? 'há uma pessoa no teu círculo restrito' : `há ${state.circle.length} pessoas no teu círculo restrito`}. Adiciona ou remove pessoas n{'a'}{' '}
                <a href="#" onClick={(e) => { e.preventDefault(); actions.go('me'); }} style={{ color: 'var(--color-accent-700)' }}>minha página</a>.
              </p>
            )}
          </div>
        </div>
      )}

      {state.formStep === 2 && (
        <div style={{ maxWidth: 880 }}>
          <h3 style={{ margin: '0 0 4px' }}>Ingredientes e quantidades</h3>
          <p style={{ fontSize: 14, margin: '0 0 16px' }} className="text-muted">
            Uma linha por ingrediente. Deixa o sal e a pimenta de fora a não ser que a quantidade importe. Se não houver quantidade fixa — canela, açúcar polvilhado, malagueta — marca <strong>q.b.</strong> (quanto baste: o quanto o cozinheiro achar bem). Essas linhas mantêm-se assim quando as doses mudam.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '90px 100px 92px minmax(0,1fr) 40px', gap: 10, marginBottom: 8, fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'color-mix(in srgb, var(--color-text) 60%, transparent)' }}>
            <span>Quantidade</span><span>Unidade</span><span>A gosto</span><span>Ingrediente</span><span />
          </div>
          {form.ingredients.map((row, i) => (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: '90px 100px 92px minmax(0,1fr) 40px', gap: 10, marginBottom: 8, alignItems: 'center' }}>
              {!row.qb ? (
                <input className="input" type="text" value={row.q} onChange={(e) => actions.setIngredient(i, { q: e.target.value })} placeholder="400" />
              ) : (
                <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 16, color: 'var(--color-accent-700)' }}>q.b.</span>
              )}
              {!row.qb ? (
                <input className="input" type="text" value={row.u} onChange={(e) => actions.setIngredient(i, { u: e.target.value })} placeholder="g" />
              ) : (
                <span style={{ fontSize: 14 }} className="text-muted">a gosto</span>
              )}
              {!row.qb ? (
                <button className="tag tag-outline" onClick={() => actions.toggleIngredientQb(i)} style={{ cursor: 'pointer', background: 'transparent' }}>q.b.</button>
              ) : (
                <button className="tag tag-accent" onClick={() => actions.toggleIngredientQb(i)} style={{ cursor: 'pointer', border: '1px solid var(--color-accent)' }}>q.b. ✓</button>
              )}
              <input className="input" type="text" value={row.n} onChange={(e) => actions.setIngredient(i, { n: e.target.value })} placeholder="tomate maduro, picado" />
              <button className="btn btn-ghost" onClick={() => actions.removeIngredient(i)} aria-label="Remover este ingrediente" style={{ color: 'var(--color-accent-2)' }}>✕</button>
            </div>
          ))}
          <button className="btn btn-secondary" onClick={actions.addIngredient} style={{ marginTop: 6 }}>+ Outro ingrediente</button>

          <h3 style={{ margin: '40px 0 4px' }}>Passos</h3>
          <p style={{ fontSize: 14, margin: '0 0 16px' }} className="text-muted">
            Um passo por caixa, pela ordem em que os fazes. Em cada passo, diz quanto de um ingrediente é usado nesse momento — raramente se usa a quantidade toda de uma vez, e é isto que permite que as quantidades se ajustem corretamente quando um cozinheiro muda as doses.
            <br />No texto principal do passo não escrevas "400g de açúcar", escreve antes "metade do açúcar" ou "o açúcar" e indica na caixa abaixo a quantidade.
          </p>
          {form.steps.map((s, i) => (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: '32px minmax(0,1fr) 40px', gap: 12, marginBottom: 22, alignItems: 'start' }}>
              <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 19, paddingTop: 6, color: 'var(--color-accent)' }}>{i + 1}</span>
              <div>
                <textarea className="input" value={s.text} onChange={(e) => actions.setStepText(i, e.target.value)} placeholder="Refoga a cebola em azeite em lume brando durante dez minutos." style={{ minHeight: 68 }} />
                {s.uses.length > 0 && (
                  <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 7 }}>
                    {s.uses.map((u, j) => (
                      <div key={j} style={{ display: 'grid', gridTemplateColumns: '84px 62px minmax(0,1fr) 34px', gap: 10, alignItems: 'center' }}>
                        {!u.qb ? (
                          <input className="input" type="text" value={u.q} onChange={(e) => actions.setStepUseQty(i, j, e.target.value)} placeholder="250" style={{ minHeight: 32 }} />
                        ) : (
                          <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 15, color: 'var(--color-accent-700)' }}>q.b.</span>
                        )}
                        <span style={{ fontSize: 14 }} className="text-muted">{u.qb ? '' : (u.u || '—')}</span>
                        <span style={{ fontSize: 15 }}>{u.n}</span>
                        <button className="btn btn-ghost" onClick={() => actions.removeStepUse(i, j)} aria-label="Remover esta quantidade" style={{ color: 'var(--color-accent-2)', padding: 0 }}>✕</button>
                      </div>
                    ))}
                  </div>
                )}
                {filledIng.length > 0 && (
                  <select className="input" value="Adicionar um ingrediente usado neste passo" onChange={(e) => actions.addStepUse(i, e.target.value)} style={{ marginTop: 10, width: 'auto', minWidth: 280, minHeight: 32, fontSize: 13 }}>
                    <option>Adicionar um ingrediente usado neste passo</option>
                    {filledIng.map((ing) => <option key={ing.n} value={ing.n}>{ing.n}</option>)}
                  </select>
                )}
                <div style={{ marginTop: 10 }}>
                  {!s.photo ? (
                    <button className="btn btn-ghost" onClick={() => actions.toggleStepPhoto(i)} style={{ paddingLeft: 0, fontSize: 13 }}>+ Fotografia deste passo</button>
                  ) : (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 5 }}>
                        <span style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase' }} className="text-muted">Como deve estar neste ponto</span>
                        <button className="btn btn-ghost" onClick={() => actions.toggleStepPhoto(i)} style={{ padding: 0, color: 'var(--color-accent-2)', fontSize: 13 }}>Remover</button>
                      </div>
                      <div style={{ width: 250, height: 165, border: '6px solid #fffdf8', boxShadow: '0 2px 10px color-mix(in srgb, var(--color-text) 16%, transparent)' }}>
                        <ImageSlot id={s.photoId || `step-${state.draftId}-${i + 1}`} shape="rect" placeholder="Larga aqui uma fotografia deste passo" />
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <button className="btn btn-ghost" onClick={() => actions.removeStep(i)} aria-label="Remover este passo" style={{ color: 'var(--color-accent-2)' }}>✕</button>
            </div>
          ))}
          <button className="btn btn-secondary" onClick={actions.addStep} style={{ marginTop: 6 }}>+ Outro passo</button>
        </div>
      )}

      {state.formStep === 3 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 48, maxWidth: 920, alignItems: 'start' }}>
          <div>
            <h3 style={{ margin: '0 0 4px' }}>Mais alguma coisa a saber?</h3>
            <p style={{ fontSize: 14, margin: '0 0 14px' }} className="text-muted">Com o que se serve, o que fazer com as sobras, como a tua família lhe chama.</p>
            <div className="field" style={{ marginBottom: 24 }}>
              <label>Notas — opcional</label>
              <textarea className="input" value={form.notes} onChange={(e) => actions.setFormField('notes', e.target.value)} style={{ minHeight: 130 }} />
            </div>
            <div className="field">
              <label>Fotografias — até três, opcional</label>
              <p style={{ fontSize: 14, margin: '4px 0 12px' }} className="text-muted">
                Adiciona uma moldura e arrasta uma fotografia para lá. A primeira representa o prato; as outras podem ser qualquer coisa que valha a pena ver. {form.photos.length} de 3 usadas
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {form.photos.map((id, i) => (
                  <div key={id}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 5 }}>
                      <span style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase' }} className="text-muted">{i === 0 ? 'O prato terminado' : 'Outra fotografia'}</span>
                      <button className="btn btn-ghost" onClick={() => actions.removePhoto(i)} style={{ marginLeft: 'auto', padding: 0, color: 'var(--color-accent-2)', fontSize: 13 }}>Remover</button>
                    </div>
                    <div style={{ height: 170, border: '6px solid #fffdf8', boxShadow: '0 2px 10px color-mix(in srgb, var(--color-text) 16%, transparent)' }}>
                      <ImageSlot id={id} shape="rect" placeholder="Larga aqui uma fotografia do prato" />
                    </div>
                  </div>
                ))}
              </div>
              {form.photos.length === 0 && <p style={{ fontSize: 15, margin: 0 }} className="text-muted">Ainda sem fotografias — uma receita pode ser enviada sem nenhuma.</p>}
              {form.photos.length < 3 && <button className="btn btn-secondary" onClick={actions.addPhoto} style={{ marginTop: 12 }}>{form.photos.length === 0 ? '+ Adicionar uma fotografia' : '+ Outra fotografia'}</button>}
            </div>
          </div>
          <div>
            <h3 style={{ margin: '0 0 14px' }}>Verificar antes de enviar</h3>
            <div style={{ display: 'flex', flexDirection: 'column', fontSize: 15, lineHeight: 1.5 }}>
              {[
                { k: 'Título', v: form.title || 'não preenchido' },
                { k: 'Autor', v: form.author || 'não indicado' },
                { k: 'Submetida por', v: form.submitter || 'não preenchido' },
                { k: 'Link original', v: form.source || 'nenhum' },
                { k: 'Nacionalidade', v: form.nationality || 'não preenchida' },
                { k: 'Tipo de refeição', v: form.meal },
                { k: 'Etiquetas', v: form.tastes.length ? form.tastes.join(', ') : 'não preenchidas' },
                { k: 'Doses', v: String(form.portions) },
                { k: 'Tempo', v: `${form.time} minutos` },
                { k: 'Dificuldade', v: `${form.difficulty} de 5` },
                { k: 'Quem pode ver', v: ACCESS_OPTIONS.find((o) => o.v === (form.access || 'public'))?.label || 'Todos' },
                { k: 'Ingredientes', v: `${filledIng.length} listados` },
                { k: 'Passos', v: `${stepsFilled.length} escritos` },
                { k: 'Quantidades por passo', v: `${assignedCount} de ${filledIng.length} ingredientes com uma quantidade em pelo menos um passo` },
                { k: 'Fotografias', v: `${form.photos.length} do prato, ${form.steps.filter((s) => s.text.trim() && s.photo).length} em passos` },
              ].map((row) => (
                <div key={row.k} style={{ display: 'grid', gridTemplateColumns: '130px minmax(0,1fr)', gap: 14, padding: '8px 0', borderBottom: '1px solid var(--color-divider)' }}>
                  <span className="text-muted">{row.k}</span>
                  <span>{row.v}</span>
                </div>
              ))}
            </div>
            {unassigned.length > 0 && (
              <p style={{ fontSize: 14, lineHeight: 1.55, margin: '16px 0 0', color: 'var(--color-accent-2-700)' }}>
                Ainda não usados em nenhum passo: {unassigned.join(', ')}. Podes enviar na mesma — a quantidade toda aparece simplesmente na lista de ingredientes.
              </p>
            )}
            <p style={{ fontSize: 14, lineHeight: 1.55, margin: '20px 0 0' }} className="text-muted">
              Ao enviar isto confirmas que a receita é tua, ou que indicaste a pessoa de quem veio. Um editor pode escrever-te com uma pergunta antes de ficar visível.
            </p>
          </div>
        </div>
      )}

      {!!state.formError && <p style={{ color: 'var(--color-accent-2-700)', fontSize: 15, margin: '24px 0 0' }}>{state.formError}</p>}
      <div style={{ display: 'flex', gap: 12, margin: '34px 0 0', alignItems: 'center' }}>
        {state.formStep > 1 && <button className="btn btn-secondary" onClick={actions.prevStep}>← Voltar</button>}
        {state.formStep < 3 && <button className="btn btn-primary" onClick={actions.nextStep}>Continuar →</button>}
        {state.formStep === 3 && (!t || t.kind === 'amendment') && <button className="btn btn-primary" onClick={actions.submitForm}>{t ? 'Enviar alterações para revisão' : 'Enviar para revisão'}</button>}
        {t?.kind === 'pending' && (
          <>
            <button className="btn btn-primary" onClick={actions.saveEditAndPublish}>Guardar e publicar</button>
            <button className="btn btn-secondary" onClick={actions.saveEdit}>Guardar, manter na fila</button>
          </>
        )}
        {t?.kind === 'mine' && <button className="btn btn-primary" onClick={actions.resubmitOwnSubmission}>Enviar a cópia revista</button>}
        {t?.kind === 'recipe' && <button className="btn btn-primary" onClick={actions.saveEdit}>Guardar a nova versão</button>}
        {!!t && <button className="btn btn-ghost" onClick={actions.cancelEdit} style={{ color: 'var(--color-accent-2)' }}>Cancelar</button>}
        <span className="text-muted" style={{ fontSize: 14, marginLeft: 6 }}>
          {state.formStep === 1 ? 'Página 1 de 3 — sobre a receita' : state.formStep === 2 ? 'Página 2 de 3 — o que leva e o que fazer' : 'Página 3 de 3 — nada é publicado sem a aprovação de um editor'}
        </span>
      </div>
    </div>
  );
}
