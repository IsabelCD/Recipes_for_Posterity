import { useApp } from '../state/AppStateContext';
import { REPORT_KINDS } from '../data/reasons';

export function ReportDialog({ recipeId }: { recipeId: string }) {
  const { state, actions } = useApp();
  if (!state.reportOpen) return null;
  const kind = REPORT_KINDS.find((k) => k.label === state.reportKind) || REPORT_KINDS[0];

  return (
    <div className="dialog-backdrop print-hide">
      <div className="dialog">
        <div className="dialog-title">Reportar um problema com esta receita</div>
        <p className="dialog-body" style={{ margin: 0 }}>
          Os editores leem todos os reportes e respondem de uma forma ou de outra. As pequenas correções são normalmente feitas em poucos dias; nada é apagado automaticamente.
        </p>
        <div className="field">
          <label>O que está errado?</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {REPORT_KINDS.map((k) => (
              <label key={k.label} className="radio" style={{ display: 'flex', gap: 10, alignItems: 'baseline', padding: '6px 0', cursor: 'pointer' }}>
                <input type="radio" name="reportKind" checked={state.reportKind === k.label} onChange={() => actions.setReportKind(k.label)} />
                <span>
                  <span style={{ fontSize: 15 }}>{k.label}</span>
                  <span style={{ display: 'block', fontSize: 13 }} className="text-muted">{k.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <div className="field">
          <label>{state.reportKind === 'Devia ser retirada' ? 'Porque devia ser retirada?' : 'O que devia dizer em vez disso?'}</label>
          <textarea
            className="input"
            value={state.reportText}
            onChange={(e) => actions.setReportText(e.target.value)}
            placeholder={kind.placeholder}
          />
        </div>
        <div className="dialog-actions">
          <button className="btn btn-secondary" onClick={actions.closeReport}>Cancelar</button>
          <button className="btn btn-primary" onClick={() => actions.sendReport(recipeId)}>Enviar aos editores</button>
        </div>
      </div>
    </div>
  );
}
