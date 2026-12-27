import { useApp } from '../state/AppStateContext';
import { HeroBanner } from '../components/HeroBanner';
import { CmykNumeral } from '../components/CmykNumeral';
import { visibleRecipes } from '../state/selectors';
import heroCollage from '../images/Presentation1.png';
import aboutPhoto from '../images/IMG_3605.jpg';

export function AboutPage() {
  const { state, actions } = useApp();
  const vis = visibleRecipes(state);
  const aboutCounts = [
    { n: String(vis.length), k: 'receitas publicadas' },
    { n: String(new Set(vis.map((r) => r.submitter)).size), k: 'pessoas já submeteram uma' },
    { n: String(vis.reduce((a, r) => a + (r.comments || []).length, 0)), k: 'notas deixadas por cozinheiros' },
    { n: String(state.pending.length + state.rejected.length), k: 'à espera de serem lidas' },
  ];

  return (
    <>
      <HeroBanner
        height={300}
        kicker="Sobre nós"
        title="Recipes for Posterity"
        titleSize={46}
        src={heroCollage}
        alt="Uma colagem de pratos do arquivo"
      />
      <div className="page" style={{ maxWidth: 1180, position: 'relative' }}>
        <div style={{ display: 'flex', gap: 40, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 480px' }}>
            <h1 style={{ fontSize: 44, lineHeight: 1.04, letterSpacing: '-0.03em', margin: '0 0 16px', maxWidth: '24ch' }}>
              Um arquivo doméstico, guardado como deve ser.
            </h1>
            <p style={{ fontSize: 19, lineHeight: 1.55, maxWidth: '60ch', margin: '0 0 12px' }}>
              Chamo-me Isabel Couto Dias e sou a criadora deste site. Este site é uma tentativa de centralizar todas as receitas que resultaram bem em minha casa e de introduzir funcionalidades que ajudem a organizar o planeamento diário dessas refeições.{' '}
              <br />Como este pretende ser um ponto de partida limpo, há um nível mais elevado de controlo sobre as receitas aceites neste repositório. Queremos garantir que as instruções são claras e que as pessoas conseguem reproduzir as receitas.
            </p>
            <p style={{ fontSize: 17, lineHeight: 1.6, maxWidth: '60ch', margin: 0 }} className="text-muted">
              Qualquer pessoa pode adicionar uma receita e qualquer pessoa pode pesquisar o que aqui está. Nada é publicado sem que um editor o tenha lido, e o cozinheiro de onde a receita veio é sempre indicado, mesmo quando foi outra pessoa a escrevê-la.
            </p>
          </div>
          <div style={{ width: 402, maxWidth: '100%', height: 272, background: '#b6b0a7', borderRadius: 8, overflow: 'hidden' }}>
            <img
              src={aboutPhoto}
              alt=""
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
            />
          </div>
        </div>

        <div className="grid-4" style={{ padding: '44px 0 0' }}>
          {aboutCounts.map((c) => (
            <div key={c.k}>
              <CmykNumeral value={c.n} style={{ display: 'block', fontFamily: 'var(--font-heading)', fontWeight: 600, fontSize: 52, lineHeight: 1 }} />
              <div style={{ fontSize: 15, lineHeight: 1.4, marginTop: 8, maxWidth: '22ch' }}>{c.k}</div>
            </div>
          ))}
        </div>

        <div className="grid-3" style={{ padding: '60px 0 0' }}>
          <div>
            <h6 style={{ color: 'var(--color-accent)', margin: '0 0 8px' }}>Quem mantém isto</h6>
            <h3 style={{ fontSize: 22, margin: '0 0 8px' }}>Por agora, uma editora (a Isabel)</h3>
            <p style={{ fontSize: 16, lineHeight: 1.6, margin: 0 }}>O arquivo é gerido pelas pessoas que cozinham a partir dele. Os editores leem todas as submissões, verificam as quantidades face ao número de doses, e respondem com uma pergunta quando algo não pode ser cozinhado tal como está escrito.</p>
          </div>
          <div>
            <h6 style={{ color: 'var(--color-accent)', margin: '0 0 8px' }}>O que publicamos</h6>
            <h3 style={{ fontSize: 22, margin: '0 0 8px' }}>Receitas que alguém realmente cozinha</h3>
            <p style={{ fontSize: 16, lineHeight: 1.6, margin: 0 }}>Receitas de família, básicos da casa, aquilo que se faz quando não há nada em casa. Escritas nas tuas próprias palavras, com as quantidades que realmente usas e os passos pela ordem em que os fazes.</p>
          </div>
          <div>
            <h6 style={{ color: 'var(--color-accent-2)', margin: '0 0 8px' }}>O que não fazemos</h6>
            <h3 style={{ fontSize: 22, margin: '0 0 8px' }}>Receitas duplicadas ou pouco claras</h3>
            <p style={{ fontSize: 16, lineHeight: 1.6, margin: 0 }}>Não queremos encher este repositório com receitas muito parecidas que sobrecarreguem os utilizadores com a ilusão de escolha. Além disso, todas as receitas devem ser suficientemente claras para que um principiante as entenda.</p>
          </div>
        </div>

        <div style={{ padding: '60px 0 0', maxWidth: '60ch' }}>
          <h2 style={{ fontSize: 30, margin: '0 0 10px' }}>Adicionar a tua</h2>
          <p style={{ fontSize: 17, lineHeight: 1.6, margin: '0 0 18px' }}>Três páginas curtas de perguntas: como se chama e de quem veio, depois os ingredientes e os passos com a quantidade usada em cada um, depois qualquer outra coisa que valha a pena saber. Só o título e um ingrediente são obrigatórios.</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <a className="btn btn-primary" href="#" onClick={(e) => { e.preventDefault(); actions.go('contribute'); }}>Adicionar uma receita</a>
            <a className="btn btn-secondary" href="#" onClick={(e) => { e.preventDefault(); actions.go('search'); }}>Ler o que já está aqui</a>
          </div>
        </div>
      </div>
    </>
  );
}
