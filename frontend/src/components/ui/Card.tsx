import type { HTMLAttributes } from 'react'

export interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section' | 'article'
  padding?: 'none' | 'md' | 'lg'
}

const paddingClass = { none: '', md: 'p-4', lg: 'p-5' } as const

export function Card({ as: Tag = 'div', padding = 'md', className = '', ...props }: CardProps) {
  return (
    <Tag
      className={[
        'rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]',
        paddingClass[padding],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    />
  )
}
