import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  fetchSimpressInvoices,
  resumeInvoice,
  settleInvoice,
} from '../api/simpress/invoices'

const KEY = ['simpress', 'invoices'] as const

export function useSimpressInvoices(q?: string) {
  return useQuery({
    queryKey: [...KEY, { q }],
    queryFn: () => fetchSimpressInvoices(q),
  })
}

function useInvoiceAction(action: (id: number) => Promise<unknown>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => action(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY })
    },
  })
}

/** POST /settle — hard stop admin (PAID-02, D-05). */
export function useSettleInvoice() {
  return useInvoiceAction(settleInvoice)
}

/** POST /resume — desfaz o hard stop admin (D-06). */
export function useResumeInvoice() {
  return useInvoiceAction(resumeInvoice)
}
