import { useQuery } from '@tanstack/react-query'
import { fetchSimpressAudit } from '../api/simpress/audit'

const KEY = ['simpress', 'audit'] as const

export function useSimpressAudit(limit = 100, invoiceId?: number) {
  return useQuery({
    queryKey: [...KEY, { limit, invoiceId }],
    queryFn: () => fetchSimpressAudit(limit, invoiceId),
  })
}
