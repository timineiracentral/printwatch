import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createMeterReading } from '../../api/manager'
import type { MeterReadingCreate } from '../../types/api'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { ErrorBanner } from '../ui/ErrorBanner'
import { Input } from '../ui/Input'

export interface MeterReadingDialogProps {
  printerId: number
  printerName: string
  open: boolean
  onClose: () => void
}

const FORM_ID = 'meter-reading-form'

export function MeterReadingDialog({
  printerId,
  printerName,
  open,
  onClose,
}: MeterReadingDialogProps) {
  const queryClient = useQueryClient()
  const [counterTotal, setCounterTotal] = useState('')
  const [counterMono, setCounterMono] = useState('')
  const [counterColor, setCounterColor] = useState('')
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: (payload: MeterReadingCreate) =>
      createMeterReading(printerId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['manager'] })
      onClose()
      setCounterTotal('')
      setCounterMono('')
      setCounterColor('')
      setError(null)
    },
    onError: (err: Error) => {
      setError(err.message)
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const total = Number(counterTotal)
    if (counterTotal.trim() === '' || Number.isNaN(total) || total < 0) {
      setError('Informe um contador total válido.')
      return
    }
    const payload: MeterReadingCreate = {
      timestamp: new Date().toISOString(),
      counter_total: total,
      counter_mono: counterMono ? Number(counterMono) : null,
      counter_color: counterColor ? Number(counterColor) : null,
      source: 'manual',
    }
    mutation.mutate(payload)
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Leitura de contador — ${printerName}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            type="submit"
            form={FORM_ID}
            disabled={mutation.isPending}
            aria-busy={mutation.isPending}
          >
            {mutation.isPending ? 'Salvando…' : 'Salvar'}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} className="flex flex-col gap-3">
        {error ? <ErrorBanner message={error} /> : null}
        <Input
          label="Contador total"
          type="number"
          min={0}
          required
          value={counterTotal}
          onChange={(e) => setCounterTotal(e.target.value)}
        />
        <Input
          label="Mono (opcional)"
          type="number"
          min={0}
          value={counterMono}
          onChange={(e) => setCounterMono(e.target.value)}
        />
        <Input
          label="Colorido (opcional)"
          type="number"
          min={0}
          value={counterColor}
          onChange={(e) => setCounterColor(e.target.value)}
        />
      </form>
    </Dialog>
  )
}
