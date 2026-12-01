import { Card } from '../../components/ui/Card'
import { Coins } from 'lucide-react'
import { useState } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorBanner } from '../../components/ui/ErrorBanner'
import { Input } from '../../components/ui/Input'
import { Skeleton } from '../../components/ui/Skeleton'
import { Table, TableSkeletonRows, Tbody, Td, Th, Thead } from '../../components/ui/Table'
import { useCostRates } from '../../hooks/useCostRates'
import { formatBrl, formatDateTime } from '../../lib/format'
import type { CostRateCreate } from '../../types/api'
import { Alert } from '../../components/ui/Alert'

function parseRateInput(value: string): number | null {
  const normalized = value.trim().replace(',', '.')
  if (!normalized) return null
  const n = Number(normalized)
  return Number.isFinite(n) && n >= 0 ? n : null
}

function formatRateDisplay(rate: string): string {
  const n = Number(rate)
  return Number.isFinite(n) ? formatBrl(n) : rate
}

export function CostRatesPage() {
  const { list, current, create } = useCostRates()
  const [rateMono, setRateMono] = useState('')
  const [rateColor, setRateColor] = useState('')
  const [validFrom, setValidFrom] = useState('')
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setFormError(null)
    const mono = parseRateInput(rateMono)
    const color = parseRateInput(rateColor)
    if (mono === null || color === null) {
      setFormError('Informe tarifas mono e color válidas (≥ 0).')
      return
    }
    const payload: CostRateCreate = {
      rate_mono: mono,
      rate_color: color,
    }
    if (validFrom.trim()) {
      payload.valid_from = `${validFrom.trim()}T00:00:00`
    }
    try {
      await create.mutateAsync(payload)
      setRateMono('')
      setRateColor('')
      setValidFrom('')
      setSuccessMsg('Nova vigência cadastrada.')
    } catch {
      setFormError('Não foi possível salvar a tarifa.')
    }
  }

  return (
    <>
      <PageHeader title="Tarifas" />
      {successMsg ? (
        <Alert variant="success" className="mb-4" onDismiss={() => setSuccessMsg(null)}>
          {successMsg}
        </Alert>
      ) : null}

      <Card as="section" className="mb-8">
        <h2 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">Tarifa vigente</h2>
        {current.isLoading ? (
          <Skeleton className="h-6 w-48" />
        ) : current.isError ? (
          <p className="text-sm text-[var(--text-secondary)]">Nenhuma tarifa configurada.</p>
        ) : current.data ? (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-[var(--text-secondary)]">Mono</dt>
              <dd className="font-medium tabular-nums">{formatRateDisplay(current.data.rate_mono)}</dd>
            </div>
            <div>
              <dt className="text-[var(--text-secondary)]">Colorido</dt>
              <dd className="font-medium tabular-nums">{formatRateDisplay(current.data.rate_color)}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[var(--text-secondary)]">Vigente desde</dt>
              <dd>{formatDateTime(current.data.valid_from)}</dd>
            </div>
          </dl>
        ) : null}
      </Card>

      <Card as="section" className="mb-8">
        <h2 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">Nova vigência</h2>
        <form onSubmit={(e) => void handleSubmit(e)} className="flex max-w-md flex-col gap-3">
          {formError ? <ErrorBanner message={formError} /> : null}
          <Input
            label="Tarifa mono (R$)"
            required
            inputMode="decimal"
            value={rateMono}
            onChange={(e) => setRateMono(e.target.value)}
          />
          <Input
            label="Tarifa colorido (R$)"
            required
            inputMode="decimal"
            value={rateColor}
            onChange={(e) => setRateColor(e.target.value)}
          />
          <Input
            label="Vigente a partir de (opcional)"
            type="date"
            value={validFrom}
            onChange={(e) => setValidFrom(e.target.value)}
          />
          <Button variant="primary" type="submit" disabled={create.isPending}>
            Cadastrar vigência
          </Button>
        </form>
      </Card>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">Histórico</h2>
        {list.isError ? (
          <ErrorBanner message="Erro ao carregar histórico." onRetry={() => void list.refetch()} />
        ) : (
          <Table>
              <Thead>
                  {['Vigência desde', 'Mono', 'Colorido', 'Cadastro'].map((h) => (
                    <Th key={h}>
                      {h}
                    </Th>
                  ))}
                </Thead>
              <Tbody>
                {list.isLoading
                  ? <TableSkeletonRows columns={4} />
                  : (list.data ?? []).length === 0
                    ? (
                        <tr>
                          <Td colSpan={4}>
                            <EmptyState
                              icon={<Coins className="mx-auto size-10" />}
                              heading="Nenhuma tarifa cadastrada"
                            />
                          </Td>
                        </tr>
                      )
                    : (list.data ?? []).map((row) => {
                        const isCurrent = current.data?.id === row.id
                        return (
                          <tr key={row.id}>
                            <Td className="whitespace-nowrap">
                              {formatDateTime(row.valid_from)}
                              {isCurrent ? (
                                <span className="ml-2 inline-block">
                                  <Badge>Vigente</Badge>
                                </span>
                              ) : null}
                            </Td>
                            <Td className="tabular-nums">{formatRateDisplay(row.rate_mono)}</Td>
                            <Td className="tabular-nums">{formatRateDisplay(row.rate_color)}</Td>
                            <Td className="text-[var(--text-secondary)]">
                              {formatDateTime(row.created_at)}
                            </Td>
                          </tr>
                        )
                      })}
              </Tbody>
            </Table>
        )}
      </section>
    </>
  )
}
