import { Alert } from '../ui/Alert'
import { Button } from '../ui/Button'

export interface UnmappedQueuesBannerProps {
  queues: string[]
  onRegisterQueue: (cupsQueueName: string) => void
}

export function UnmappedQueuesBanner({
  queues,
  onRegisterQueue,
}: UnmappedQueuesBannerProps) {
  if (queues.length === 0) return null

  const n = queues.length
  const label =
    n === 1
      ? '1 fila detectada ainda não cadastrada'
      : `${n} filas detectadas ainda não cadastradas`

  return (
    <Alert
      variant="warning"
      className="mb-6"
      action={
        <Button
          variant="secondary"
          onClick={() => onRegisterQueue(queues[0] ?? '')}
        >
          Cadastrar fila detectada
        </Button>
      }
    >
          <p className="text-sm font-medium text-[var(--text-primary)]">{label}</p>
          <details className="mt-2">
            <summary className="cursor-pointer text-sm text-[var(--accent)]">
              Ver filas
            </summary>
            <ul className="mt-2 list-inside list-disc text-sm text-[var(--text-secondary)]">
              {queues.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </details>
        </Alert>
  )
}
