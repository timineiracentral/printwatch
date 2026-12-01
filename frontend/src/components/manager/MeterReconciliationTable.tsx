import { Table, Tbody, Td, Th, Thead } from '../ui/Table'
import type { MeterReconciliationRow } from '../../types/api'
import { formatBrl, formatNumberPtBr } from '../../lib/format'
import { Card } from '../ui/Card'

export interface MeterReconciliationTableProps {
  rows: MeterReconciliationRow[]
  hasRates: boolean
}

export function MeterReconciliationTable({
  rows,
  hasRates,
}: MeterReconciliationTableProps) {
  const withReadings = rows.filter(
    (r) => r.pages_meter != null || r.pages_jobs > 0,
  )

  return (
    <Card as="section">
      <h3 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">
        Contador vs jobs
      </h3>
      {withReadings.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">
          Nenhuma leitura de contador no período.
        </p>
      ) : (
        <Table bare wrapperClassName="-mx-3" className="min-w-[640px]">
            <Thead>
                <Th>Impressora</Th>
                <Th align="right">Pág. contador</Th>
                <Th align="right">Pág. jobs</Th>
                <Th align="right">Divergência</Th>
                {hasRates ? (
                  <Th align="right">Custo contador</Th>
                ) : null}
                <Th>Obs.</Th>
              </Thead>
            <Tbody striped={false}>
              {withReadings.map((row) => (
                <tr key={row.printer_id}>
                  <Td>{row.printer_name}</Td>
                  <Td numeric>
                    {row.pages_meter != null
                      ? formatNumberPtBr(row.pages_meter)
                      : '—'}
                  </Td>
                  <Td numeric>
                    {formatNumberPtBr(row.pages_jobs)}
                  </Td>
                  <Td numeric>
                    {row.divergence_pct != null
                      ? `${row.divergence_pct.toFixed(1)}%`
                      : '—'}
                  </Td>
                  {hasRates ? (
                    <Td numeric>
                      {row.cost_meter != null
                        ? formatBrl(Number(row.cost_meter))
                        : '—'}
                    </Td>
                  ) : null}
                  <Td className="text-xs text-[var(--text-secondary)]">
                    {[
                      row.partial_interval ? 'intervalo parcial' : null,
                      row.counter_reset ? 'reset contador' : null,
                      row.proportional_cost_note,
                    ]
                      .filter(Boolean)
                      .join(' · ') || '—'}
                  </Td>
                </tr>
              ))}
            </Tbody>
          </Table>
      )}
    </Card>
  )
}
