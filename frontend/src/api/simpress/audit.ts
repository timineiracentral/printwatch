import { getJson } from '../client'
import type { MessageAuditRead } from '../../types/api'

export function fetchSimpressAudit(limit = 100, invoiceId?: number): Promise<MessageAuditRead[]> {
  const params = new URLSearchParams()
  params.set('limit', String(limit))
  if (invoiceId !== undefined) params.set('invoice_id', String(invoiceId))
  return getJson<MessageAuditRead[]>('/simpress/audit', params)
}
