export interface BadgeProps {
  children: string
  variant?: 'default' | 'muted' | 'warning' | 'danger'
  title?: string
}

const variantClasses: Record<NonNullable<BadgeProps['variant']>, string> = {
  default: 'bg-[var(--accent-tint)] text-[var(--accent)]',
  muted: 'bg-[var(--bg-muted)] text-[var(--text-secondary)]',
  warning: 'bg-[var(--warning-bg)] text-[var(--warning-text)]',
  danger: 'bg-[var(--danger-bg)] text-[var(--destructive)]',
}

export function Badge({ children, variant = 'default', title }: BadgeProps) {
  return (
    <span
      title={title}
      className={[
        'inline-flex rounded px-2 py-0.5 text-xs font-medium',
        variantClasses[variant],
      ].join(' ')}
    >
      {children}
    </span>
  )
}
