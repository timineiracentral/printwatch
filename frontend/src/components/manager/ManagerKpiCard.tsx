import { formatBrl, formatNumberPtBr } from '../../lib/format'
import { Card } from '../ui/Card'

export interface ManagerKpiCardProps {
  label: string
  value: string
  subtitle?: string
  deltaPct?: number | null
  previousLabel?: string
}

function DeltaBadge({ delta }: { delta: number }) {
  const positive = delta >= 0
  return (
    <span
      className={[
        'ml-2 text-xs font-medium tabular-nums',
        positive ? 'text-[var(--success)]' : 'text-[var(--destructive)]',
      ].join(' ')}
    >
      {positive ? '+' : ''}
      {delta.toFixed(1)}%
    </span>
  )
}

export function ManagerKpiCard({
  label,
  value,
  subtitle,
  deltaPct,
  previousLabel,
}: ManagerKpiCardProps) {
  return (
    <Card as="article">
      <p className="text-xs text-[var(--text-secondary)]">{label}</p>
      <p className="mt-2 flex flex-wrap items-baseline gap-1 text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
        {value}
        {deltaPct != null ? <DeltaBadge delta={deltaPct} /> : null}
      </p>
      {subtitle ? (
        <p className="mt-1 text-xs text-[var(--text-secondary)]">{subtitle}</p>
      ) : null}
      {previousLabel ? (
        <p className="mt-1 text-xs text-[var(--text-tertiary)]">{previousLabel}</p>
      ) : null}
    </Card>
  )
}

export function formatCostValue(
  cost: number | null | undefined,
  hasRates: boolean,
): string {
  if (!hasRates || cost == null) {
    return '—'
  }
  return formatBrl(cost)
}

export function formatPagesSubtitle(mono: number, color: number): string {
  return `${formatNumberPtBr(mono)} mono · ${formatNumberPtBr(color)} color`
}
