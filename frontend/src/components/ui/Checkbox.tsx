import type { InputHTMLAttributes, ReactNode } from 'react'

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode
  /** Classes do <label> que envolve o controle. */
  className?: string
}

export function Checkbox({ label, className = '', disabled, ...props }: CheckboxProps) {
  return (
    <label
      className={[
        'flex items-center gap-2 text-sm text-[var(--text-primary)]',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <input
        type="checkbox"
        disabled={disabled}
        className="size-4 shrink-0 rounded border-[var(--border)] accent-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        {...props}
      />
      {label}
    </label>
  )
}
