import type { HistoryEntry, Metric, RequestStatus, SpecComparison } from '../../api/types';
import { AUDIT_LABEL, REQUEST_FLOW } from '../../lib/labels';
import { dateTime, num } from '../../lib/format';

export function MetricRow({ metrics }: { metrics: Metric[] }) {
  return (
    <div className="metric-row">
      {metrics.map((m) => (
        <div className="metric" key={m.key} title={m.method}>
          <div className="metric__label">
            {m.label}
            {m.basis === 'estimated' && <span className="basis basis--estimated">Estimate</span>}
          </div>
          <div className="metric__value">
            {m.value == null ? '—' : num(m.value)}
            {m.value != null && m.unit && <small>{m.unit}</small>}
          </div>
        </div>
      ))}
    </div>
  );
}

export function SpecTable({ specs }: { specs: { label: string; value: string; unit: string | null; tolerance?: number | null }[] }) {
  if (specs.length === 0) return <p className="text-sm text-muted">No technical specifications stated.</p>;
  return (
    <table className="spec-table">
      <tbody>
        {specs.map((s, i) => (
          <tr key={i}>
            <th scope="row">{s.label}</th>
            <td>
              {s.value}
              {s.unit && !s.value.toLowerCase().endsWith(s.unit.toLowerCase()) ? ` ${s.unit}` : ''}
              {s.tolerance ? <span className="text-muted"> ± {s.tolerance}</span> : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const RESULT_LABEL = { match: 'Meets', conflict: 'Conflicts', unknown: 'Unconfirmed', missing: 'Not stated' } as const;

export function SpecComparisonTable({ rows }: { rows: SpecComparison[] }) {
  if (rows.length === 0) return null;
  return (
    <table className="spec-table">
      <thead>
        <tr>
          <th scope="col">Requirement</th>
          <th scope="col" style={{ color: 'var(--muted)', fontFamily: 'var(--font-sans)' }}>Listed</th>
          <th scope="col" style={{ color: 'var(--muted)', fontFamily: 'var(--font-sans)' }}>Result</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <th scope="row">
              {r.label} <span className="code">{r.required}</span>
            </th>
            <td>{r.listed ?? '—'}</td>
            <td className={`spec-result spec-result--${r.result}`}>
              {RESULT_LABEL[r.result]}
              {r.note && <span className="text-subtle"> · {r.note}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function RequestStepper({ status, history }: { status: RequestStatus; history: HistoryEntry[] }) {
  const halted = status === 'cancelled' || status === 'expired';
  const reachedAt = (s: RequestStatus) => history.find((h) => h.action === `request.${s === 'open' ? 'created' : s}`)?.createdAt;
  const currentIdx = REQUEST_FLOW.findIndex((f) => f.status.includes(status));
  const lastReached = halted
    ? Math.max(...REQUEST_FLOW.map((f, i) => (reachedAt(f.status[0]!) ? i : 0)))
    : currentIdx;
  return (
    <ol className="stepper" aria-label="Request lifecycle">
      {REQUEST_FLOW.map((f, i) => {
        const done = i < lastReached || (i === lastReached && status === 'completed');
        const current = i === lastReached && !done;
        const cls = ['step', done && 'step--done', current && (halted ? 'step--halted' : 'step--current')].filter(Boolean).join(' ');
        const at = reachedAt(f.status[0]!);
        return (
          <li key={f.label} className={cls} aria-current={current ? 'step' : undefined}>
            <span className="step__label">{current && halted ? (status === 'cancelled' ? 'Cancelled' : 'Expired') : f.label}</span>
            <span className="step__meta">{at && (done || current) ? dateTime(at) : ''}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function Timeline({ entries }: { entries: HistoryEntry[] }) {
  if (entries.length === 0) return <p className="text-sm text-muted">No activity recorded yet.</p>;
  return (
    <ol className="timeline">
      {entries.map((e) => {
        const accent = /accepted|completed|confirmed|submitted/.test(e.action);
        const danger = /cancelled|expired/.test(e.action);
        return (
          <li key={e.id} className={`timeline__item${accent ? ' timeline__item--accent' : ''}${danger ? ' timeline__item--danger' : ''}`}>
            <span className="timeline__dot" aria-hidden />
            <div>
              <div className="timeline__text">
                <strong style={{ fontWeight: 500 }}>{AUDIT_LABEL[e.action] ?? e.action}</strong>
                {e.summary && <span className="text-muted"> — {e.summary}</span>}
              </div>
              <div className="timeline__meta">
                {dateTime(e.createdAt)}
                {e.actorOrgName && ` · ${e.actorOrgName}`}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function BarChart({ data }: { data: { month: string; requests: number; completed: number }[] }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.requests, d.completed]));
  const label = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short' });
  return (
    <figure>
      <div className="legend" style={{ marginBottom: 8 }}>
        <span><i style={{ background: 'var(--ink)' }} /> Requests created</span>
        <span><i style={{ background: 'var(--green-500)' }} /> Procurements completed</span>
      </div>
      <div className="bars" role="img" aria-label={`Monthly requests and completed procurements: ${data.map((d) => `${label(d.month)} ${d.requests} requests, ${d.completed} completed`).join('; ')}`}>
        {data.map((d) => (
          <div key={d.month} className="bars__col" style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3 }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' }}>
              <span className="bars__value">{d.requests || ''}</span>
              <div className="bars__bar bars__bar--primary" style={{ height: `${(d.requests / max) * 100}%` }} />
            </div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%' }}>
              <span className="bars__value">{d.completed || ''}</span>
              <div className="bars__bar bars__bar--accent" style={{ height: `${(d.completed / max) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="bars__labels">
        {data.map((d) => (
          <span key={d.month}>{label(d.month)}</span>
        ))}
      </div>
    </figure>
  );
}
