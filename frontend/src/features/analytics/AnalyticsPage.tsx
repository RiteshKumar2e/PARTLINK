import { useMe } from '../../api/auth';
import { useAnalytics } from '../../api/network';
import type { Metric } from '../../api/types';
import { PageHeader } from '../../components/ui/PageHeader';
import { BarChart } from '../../components/ui/DataDisplay';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/States';
import { BarChart3 } from 'lucide-react';
import { dateTime, num } from '../../lib/format';

function MetricTable({ title, intro, metrics }: { title: string; intro: string; metrics: Metric[] }) {
  return (
    <section className="panel">
      <header className="panel__header"><div><h2 className="panel__title">{title}</h2><p className="text-sm text-muted">{intro}</p></div></header>
      <div className="analytics-metrics">
        {metrics.map((m) => (
          <div key={m.key} className="analytics-metric">
            <div className="analytics-metric__head">
              <span className="analytics-metric__label">{m.label}</span>
              <span className={`basis basis--${m.basis}`}>{m.basis === 'measured' ? 'Measured' : 'Estimate'}</span>
            </div>
            <div className="analytics-metric__value">
              {m.value == null ? '—' : num(m.value)}
              {m.value != null && m.unit && <small>{m.unit}</small>}
            </div>
            <p className="analytics-metric__method">{m.method}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function AnalyticsPage() {
  const { data: me } = useMe();
  const { data, isLoading, error, refetch } = useAnalytics();
  const isBuyer = !!me?.permissions.includes('requests.create');
  const supplies = !!me?.permissions.includes('inventory.manage');

  return (
    <>
      <PageHeader
        title="Analytics"
        subtitle="Figures computed from your organization’s own records. Each metric states whether it is measured directly or estimated, and how."
        meta={data && <span className="text-sm text-muted">Computed {dateTime(data.generatedAt)}</span>}
      />
      {isLoading ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <EmptyState icon={<BarChart3 />} title="No data yet" />
      ) : (
        <div className="stack-lg">
          <section className="panel">
            <header className="panel__header"><h2 className="panel__title">Last six months</h2></header>
            <div className="panel__body">
              {data.monthly.every((m) => m.requests === 0 && m.completed === 0) ? (
                <p className="text-sm text-muted">No requests or completed procurements in this period yet.</p>
              ) : (
                <BarChart data={data.monthly} />
              )}
            </div>
          </section>
          {isBuyer && data.buyer.length > 0 && <MetricTable title="Buying" intro="Requests your organization raised and how quickly they were resolved." metrics={data.buyer} />}
          {supplies && data.supplier.length > 0 && <MetricTable title="Supplying" intro="How your listings and quotations performed on the network." metrics={data.supplier} />}
        </div>
      )}
    </>
  );
}
