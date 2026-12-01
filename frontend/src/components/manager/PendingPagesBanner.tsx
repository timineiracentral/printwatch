import { Alert } from '../ui/Alert'
import { Link } from 'react-router-dom'

export interface PendingPagesBannerProps {
  pendingPct: number
  pendingCount: number
}

export function PendingPagesBanner({
  pendingPct,
  pendingCount,
}: PendingPagesBannerProps) {
  if (pendingCount === 0) {
    return null
  }

  return (
    <Alert variant="warning">
        {pendingPct.toFixed(1)}% das páginas ({pendingCount}) estão sem classificação
        de cor no período.{' '}
        <Link to="/" className="font-medium text-[var(--accent)] underline">
          Revisar no histórico de impressão
        </Link>
      </Alert>
  )
}
