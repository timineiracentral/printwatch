import { Table, Tbody, Td, Th, Thead } from '../ui/Table'
import type { ManagerTopEntry } from '../../types/api'
import { formatBrl, formatNumberPtBr } from '../../lib/format'
import { Card } from '../ui/Card'

export interface ManagerTopTablesProps {
  topUsers: ManagerTopEntry[]
  topPrinters: ManagerTopEntry[]
  topDepartments: ManagerTopEntry[]
  hasRates: boolean
}

function TopTable({
  title,
  rows,
  hasRates,
}: {
  title: string
  rows: ManagerTopEntry[]
  hasRates: boolean
}) {
  return (
    <Card as="section">
      <h3 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">Sem dados no período</p>
      ) : (
        <Table bare wrapperClassName="-mx-3">
          <Thead>
              <Th>Nome</Th>
              <Th align="right">Páginas</Th>
              {hasRates ? (
                <Th align="right">Custo</Th>
              ) : null}
            </Thead>
          <Tbody striped={false}>
            {rows.map((row) => (
              <tr key={row.name}>
                <Td className="text-[var(--text-primary)]">{row.name}</Td>
                <Td numeric>
                  {formatNumberPtBr(row.pages)}
                </Td>
                {hasRates ? (
                  <Td numeric className="text-[var(--text-secondary)]">
                    {row.estimated_cost != null
                      ? formatBrl(Number(row.estimated_cost))
                      : '—'}
                  </Td>
                ) : null}
              </tr>
            ))}
          </Tbody>
        </Table>
      )}
    </Card>
  )
}

export function ManagerTopTables({
  topUsers,
  topPrinters,
  topDepartments,
  hasRates,
}: ManagerTopTablesProps) {
  return (
    <div className="flex flex-col gap-4">
      <TopTable title="Top 10 usuários" rows={topUsers} hasRates={hasRates} />
      <TopTable title="Top 10 impressoras" rows={topPrinters} hasRates={hasRates} />
      <TopTable
        title="Top 10 departamentos"
        rows={topDepartments}
        hasRates={hasRates}
      />
    </div>
  )
}
