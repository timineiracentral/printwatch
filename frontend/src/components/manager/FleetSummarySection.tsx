import { Table, Tbody, Td, Th, Thead } from '../ui/Table'
import { Link } from 'react-router-dom'
import { Badge } from '../ui/Badge'
import { TonerBar } from '../fleet/TonerBar'
import type { FleetSummaryBlock } from '../../types/api'
import { Card } from '../ui/Card'

export interface FleetSummarySectionProps {
  fleetSummary: FleetSummaryBlock
}

function statusBadgeVariant(status: string): 'default' | 'warning' | 'muted' {
  if (status === 'online') return 'default'
  if (status === 'offline') return 'warning'
  return 'muted'
}

function statusLabel(status: string): string {
  if (status === 'online') return 'Online'
  if (status === 'offline') return 'Offline'
  return 'Desconhecido'
}

export function FleetSummarySection({ fleetSummary }: FleetSummarySectionProps) {
  const { counts, items } = fleetSummary

  return (
    <Card as="section">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-[var(--text-primary)]">Frota</h2>
        <Link
          to="/fleet"
          className="text-sm font-medium text-[var(--accent)] hover:underline"
        >
          Ver frota completa
        </Link>
      </div>

      <p className="mb-3 text-sm text-[var(--text-secondary)]">
        {counts.online} online · {counts.offline} offline · {counts.unknown} desconhecido
      </p>

      {items.length === 0 ? (
        <p className="text-sm text-[var(--text-tertiary)]">Nenhuma impressora ativa.</p>
      ) : (
        <Table bare wrapperClassName="-mx-3" className="min-w-[480px]">
            <Thead>
                <Th>Impressora</Th>
                <Th>Status</Th>
                <Th>Toner</Th>
              </Thead>
            <Tbody striped={false}>
              {items.map((row) => (
                <tr key={row.printer_id}>
                  <Td>{row.display_name}</Td>
                  <Td>
                    <Badge variant={statusBadgeVariant(row.fleet_status)}>
                      {statusLabel(row.fleet_status)}
                    </Badge>
                  </Td>
                  <Td>
                    <TonerBar
                      snmpEnabled={row.snmp_enabled}
                      toner={
                        row.toner_status
                          ? {
                              status: row.toner_status as 'ok' | 'unavailable',
                              black_pct: row.black_pct,
                              color_pct: null,
                              partial_color: false,
                            }
                          : null
                      }
                    />
                  </Td>
                </tr>
              ))}
            </Tbody>
          </Table>
      )}
    </Card>
  )
}
