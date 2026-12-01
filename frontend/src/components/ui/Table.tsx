import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react'
import { Skeleton } from './Skeleton'

type Align = 'left' | 'right' | 'center'

const alignClass: Record<Align, string> = {
  left: 'text-left',
  right: 'text-right',
  center: 'text-center',
}

function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ')
}

export interface TableProps extends HTMLAttributes<HTMLTableElement> {
  /** Sem moldura própria — para tabelas dentro de um Card. */
  bare?: boolean
  /** Classes do contêiner com scroll (ex.: `max-h-[...] overflow-y-auto`). */
  wrapperClassName?: string
}

export function Table({ bare, wrapperClassName, className, children, ...props }: TableProps) {
  return (
    <div
      className={cx(
        'overflow-x-auto',
        !bare && 'rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]',
        wrapperClassName,
      )}
    >
      <table className={cx('w-full border-collapse text-sm', className)} {...props}>
        {children}
      </table>
    </div>
  )
}

export function Thead({ className, children, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead className={className} {...props}>
      <tr className="border-b border-[var(--border-subtle)]">{children}</tr>
    </thead>
  )
}

export interface ThProps extends ThHTMLAttributes<HTMLTableCellElement> {
  align?: Align
}

export function Th({ align = 'left', className, scope = 'col', ...props }: ThProps) {
  return (
    <th
      scope={scope}
      className={cx(
        'px-3 py-2 text-xs font-medium uppercase tracking-wide text-[var(--text-secondary)]',
        alignClass[align],
        className,
      )}
      {...props}
    />
  )
}

export interface TbodyProps extends HTMLAttributes<HTMLTableSectionElement> {
  /** Zebra nas linhas pares (padrão: ligado). */
  striped?: boolean
}

export function Tbody({ striped = true, className, ...props }: TbodyProps) {
  return (
    <tbody
      className={cx(
        '[&>tr]:border-b [&>tr]:border-[var(--border-subtle)] [&>tr:last-child]:border-b-0',
        striped && '[&>tr:nth-child(even)]:bg-[var(--row-stripe)]',
        className,
      )}
      {...props}
    />
  )
}

export interface TdProps extends TdHTMLAttributes<HTMLTableCellElement> {
  align?: Align
  /** Números alinhados à direita com algarismos tabulares. */
  numeric?: boolean
}

export function Td({ align, numeric, className, ...props }: TdProps) {
  return (
    <td
      className={cx(
        'px-3 py-2',
        numeric && 'text-right tabular-nums',
        align && alignClass[align],
        className,
      )}
      {...props}
    />
  )
}

export function TableSkeletonRows({ rows = 5, columns }: { rows?: number; columns: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, i) => (
        <tr key={i}>
          {Array.from({ length: columns }, (_, j) => (
            <Td key={j}>
              <Skeleton className="h-4 w-full max-w-[140px]" />
            </Td>
          ))}
        </tr>
      ))}
    </>
  )
}

export function TableEmptyRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan}>{children}</td>
    </tr>
  )
}
