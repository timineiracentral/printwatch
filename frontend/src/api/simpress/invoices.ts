import { getJson, postJson } from '../client'
import type { InvoiceRead, InvoiceScope } from '../../types/api'

export function fetchSimpressInvoices(
  q?: string,
  scope: InvoiceScope = 'open',
): Promise<InvoiceRead[]> {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (scope !== 'open') params.set('scope', scope)
  return getJson<InvoiceRead[]>('/simpress/invoices', params)
}

/** Hard stop admin: interrompe lembretes e purga o ZIP (PAID-02). */
export function settleInvoice(id: number): Promise<InvoiceRead> {
  return postJson<InvoiceRead>(`/simpress/invoices/${id}/settle`, {})
}

/** Desfaz o hard stop admin enquanto o portal ainda está aberto (D-06). */
export function resumeInvoice(id: number): Promise<InvoiceRead> {
  return postJson<InvoiceRead>(`/simpress/invoices/${id}/resume`, {})
}
