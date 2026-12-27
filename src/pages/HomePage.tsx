import { useApp } from '../state/AppStateContext';
import { HeroBanner } from '../components/HeroBanner';
import { ImageSlot } from '../components/ImageSlot';
import { CmykNumeral } from '../components/CmykNumeral';
import { PAGES, PURPOSES, TUTORIAL } from '../data/content';
import { visibleRecipes } from '../state/selectors';
import { mealIcon, stars, timeText, dateLabel } from '../state/helpers';
import heroCollage from '../images/Presentation1.png';
import waffleCutout from '../images/Picturewaffle.jpg';
import tomatoesCutout from '../images/Picture3.jpg';
import cakeCutout from '../images/eat-the-rainbow-chopped-salad-with-basil-mozzarella-beauty-184-278133-4000x4000-ef8f3f0ad7134d2b860c51f5e7b38ce5.jpg';

export function HomePage() {
  const { state, actions } = useApp();
  const vis = visibleRecipes(state);
  const latest = vis.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3);
  const indexItems = PAGES.concat(
    state.signedIn && state.role === 'editor'
      ? [{ key: 'admin', label: 'Fila de aprovação', n: '10', desc: 'Para editores: aprova ou rejeita receitas novas, e trata os reportes de leitores e os pedidos de remoção.' }]
      : [],
  );

  return (
    <>
      <HeroBanner
        height={340}
        kicker="Arquivo de receitas de família"
        title="Recipes for Posterity"
        titleSize={52}
        src={heroCollage}
        alt="Uma colagem de pratos do arquivo"
      />
      <div className="page" style={{ maxWidth: 1180, position: 'relative' }}>
        <div style={{ display: 'flex', gap: 24, alignItems: 'baseline', paddingBottom: 7, fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', borderBottom: '1px solid var(--color-text)' }}>
          <span>{vis.length} receitas no arquivo</span>
          <span style={{ marginLeft: 'auto' }}>{dateLabel('2026-08-14')}</span>
        </div>

        <div className="split-hero">
          <div>
            <h1 style={{ fontSize: 64, lineHeight: 1, letterSpacing: '-0.03em', margin: '0 0 22px', maxWidth: '18ch' }}>
              Um lugar para guardar as receitas que realmente cozinhamos.
            </h1>
            <p style={{ fontSize: 19, lineHeight: 1.55, maxWidth: '54ch', margin: '0 0 16px' }}>
              Este site guarda receitas de família e da casa para que possam voltar a ser encontradas. Qualquer pessoa pode adicionar uma receita. Qualquer pessoa pode pesquisar o que já foi adicionado. Todas as submissões são lidas por um editor antes de aparecerem, para que o arquivo se mantenha rigoroso.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <a className="btn btn-primary" href="#" onClick={(e) => { e.preventDefault(); actions.go('search'); }}>Encontrar uma receita</a>
              <a className="btn btn-secondary" href="#" onClick={(e) => { e.preventDefault(); actions.go('contribute'); }}>Adicionar uma receita</a>
            </div>
          </div>
          <div className="cutouts" style={{ display: 'flex', flexDirection: 'column', gap: 30, alignItems: 'flex-end', opacity: 0.75 }}>
            <div style={{ width: 286, height: 230, rotate: '-5deg', border: '7px solid #fffdf8', boxShadow: '0 8px 18px color-mix(in srgb, var(--color-text) 20%, transparent)' }}>
              <ImageSlot id="cut-waffle" shape="rect" placeholder="Larga aqui um recorte de waffle" src={waffleCutout} />
            </div>
            <div style={{ width: 220, height: 220, rotate: '4deg', border: '7px solid #fffdf8', boxShadow: '0 8px 18px color-mix(in srgb, var(--color-text) 20%, transparent)' }}>
              <ImageSlot id="cut-tomatoes" shape="rect" placeholder="Larga aqui um recorte de tomate" src={tomatoesCutout} />
            </div>
          </div>
        </div>

        <div style={{ padding: '52px 0 0' }}>
          <h6 style={{ margin: '0 0 14px', color: 'var(--color-accent)' }}>O que este site faz</h6>
          <div className="grid-4" style={{ gap: '0 34px', borderTop: '1px solid var(--color-text)' }}>
            {PURPOSES.map((p) => (
              <div key={p.title} style={{ padding: '14px 0 16px' }}>
                <div style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 17, marginBottom: 3 }}>{p.title}</div>
                <div style={{ fontSize: 15, lineHeight: 1.5 }}>{p.body}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ padding: '64px 0 0' }}>
          <h6 style={{ color: 'var(--color-accent)', margin: '0 0 10px' }}>Como usar este site</h6>
          <h2 style={{ fontSize: 34, margin: '0 0 36px' }}>Quatro passos, do início ao fim</h2>
          <div className="grid-4">
            {TUTORIAL.map((step) => (
              <div key={step.n}>
                <CmykNumeral value={step.n} style={{ display: 'block', fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 58, marginBottom: 16 }} />
                <h4 style={{ fontSize: 20, margin: '0 0 7px' }}>{step.title}</h4>
                <p style={{ fontSize: 15, lineHeight: 1.55, margin: '0 0 8px' }}>{step.body}</p>
                <a
                  className="btn btn-ghost" href="#" style={{ paddingLeft: 0 }}
                  onClick={(e) => { e.preventDefault(); if (step.go) actions.go(step.go); else if (step.recipeId) actions.openRecipe(step.recipeId); }}
                >
                  {step.link} →
                </a>
              </div>
            ))}
          </div>
        </div>

        <div style={{ padding: '66px 0 0', display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.5fr)', gap: 64, alignItems: 'start' }}>
          <div>
            <h6 style={{ color: 'var(--color-accent)', margin: '0 0 10px' }}>Índice</h6>
            <h2 style={{ fontSize: 30, margin: '0 0 16px' }}>Onde está cada coisa</h2>
            <p style={{ fontSize: 15, maxWidth: '32ch' }} className="text-muted">A mesma lista está na barra à esquerda, em todas as páginas. Há mais cinco páginas a ser construídas, também listadas ali.</p>
            <ImageSlot id="cut-cake" shape="rect" placeholder="Larga aqui um recorte de bolo" src={cakeCutout} style={{ width: 314, height: 283 }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {indexItems.map((row) => (
              <a
                key={row.key}
                href="#"
                onClick={(e) => { e.preventDefault(); actions.go(row.key); }}
                style={{ display: 'grid', gridTemplateColumns: '30px minmax(0,200px) minmax(0,1fr)', gap: 18, alignItems: 'baseline', padding: '14px 8px 14px 0', color: 'inherit', textDecoration: 'none', borderBottom: '1px solid var(--color-divider)' }}
              >
                <span style={{ fontSize: 12, letterSpacing: '0.08em', color: 'var(--color-accent)' }}>{row.n}</span>
                <span style={{ fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 18 }}>{row.label}</span>
                <span style={{ fontSize: 14, lineHeight: 1.45, color: 'color-mix(in srgb, var(--color-text) 62%, transparent)' }}>{row.desc}</span>
              </a>
            ))}
          </div>
        </div>

        <div style={{ padding: '66px 0 0' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 18, marginBottom: 22 }}>
            <h2 style={{ fontSize: 30, margin: 0 }}>Adicionadas mais recentemente</h2>
            <a className="btn btn-ghost" href="#" onClick={(e) => { e.preventDefault(); actions.go('search'); }}>Ver todas as {vis.length} →</a>
          </div>
          <div className="grid-3">
            {latest.map((r) => (
              <a key={r.id} className="card" href="#" onClick={(e) => { e.preventDefault(); actions.openRecipe(r.id); }} style={{ textDecoration: 'none', color: 'inherit' }}>
                <span className="card-kicker" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <i className={`ph-duotone ${mealIcon(r.meal)}`} style={{ fontSize: 17, color: 'var(--color-accent)' }} aria-hidden="true" />
                  {r.nationality} · {r.meal}
                </span>
                <span className="card-title" style={{ fontSize: 20 }}>{r.title}</span>
                <p className="card-body">{r.blurb}</p>
                <span className="card-meta">{stars(r.rating)}  {r.rating.toFixed(1)} · {timeText(r.time)}</span>
              </a>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
