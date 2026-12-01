import type { ReactNode } from 'react'
import { X } from 'lucide-react'

export type AlertVariant = 'success' | 'warning' | 'error'

export interface AlertProps {
  variant: AlertVariant
  children: ReactNode
  /** Ação à direita (botão, link). */
  action?: ReactNode
  /** Quando informado, exibe o botão de fechar. */
  onDismiss?: () => void
  className?: string
}

const variantClasses: Record<AlertVariant, string> = {
  success: 'border-[var(--success)] bg-[var(--success-bg)] text-[var(--success)]',
  warning: 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--text-primary)]',
  error: 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--text-primary)]',
}

export function Alert({ variant, children, action, onDismiss, className = '' }: AlertProps) {
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={[
        'flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm',
        variantClasses[variant],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="min-w-0 flex-1">{children}</div>
      {action}
      {onDismiss ? (
        <button
          type="button"
          className="rounded p-1 hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          aria-label="Fechar aviso"
          onClick={onDismiss}
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </div>
  )
}
