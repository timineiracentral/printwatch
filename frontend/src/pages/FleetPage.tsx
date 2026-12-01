import { Card } from '../components/ui/Card'
import { Table, TableSkeletonRows, Tbody, Td, Th, Thead } from '../components/ui/Table'
import { useMemo, useState } from 'react'
import { AppShell } from '../components/layout/AppShell'
import { PageHeader } from '../components/layout/PageHeader'
import { FleetDetailDrawer } from '../components/fleet/FleetDetailDrawer'
import { TonerBar } from '../components/fleet/TonerBar'
import { Badge } from '../components/ui/Badge'
import { ErrorBanner } from '../components/ui/ErrorBanner'
import { Skeleton } from '../components/ui/Skeleton'
import { useFleet } from '../hooks/useFleet'
import type { FleetPrinterRow } from '../types/api'
import { formatDateTime } from '../lib/format'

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

export function FleetPage() {
  const { data, isLoading, isError, refetch } = useFleet()
  const [selected, setSelected] = useState<FleetPrinterRow | null>(null)

  const sorted = useMemo(() => {
    const items = [...(data?.items ?? [])]
    items.sort((a, b) => a.display_name.localeCompare(b.display_name, 'pt-BR'))
    return items
  }, [data?.items])

  const summary = data?.summary

  return (
    <AppShell header={<PageHeader title="Frota" />}>
      <div className="flex min-h-0 flex-1 flex-col gap-6">
        {isError ? (
          <ErrorBanner
            message="Erro ao carregar frota."
            onRetry={() => {
              void refetch()
            }}
          />
        ) : null}

        {isLoading && !data ? (
          <Skeleton className="h-24 rounded-xl" />
        ) : summary ? (
          <div className="grid gap-3 sm:grid-cols-4">
            {(
              [
                ['Online', summary.online],
                ['Offline', summary.offline],
                ['Desconhecido', summary.unknown],
                ['Total', summary.total],
              ] as const
            ).map(([label, count]) => (
              <Card key={label}>
                <p className="text-xs text-[var(--text-tertiary)]">{label}</p>
                <p className="text-2xl font-semibold tabular-nums text-[var(--text-primary)]">
                  {count}
                </p>
                </Card>
            ))}
          </div>
        ) : null}

        <Table className="min-w-[720px]">
            <Thead>
                <Th>Nome</Th>
                <Th>Status</Th>
                <Th>IP</Th>
                <Th>Última verificação</Th>
                <Th>Toner</Th>
              </Thead>
            <Tbody>
              {isLoading
                ? <TableSkeletonRows columns={5} />
                : sorted.map((row) => (
                    <tr
                      key={row.printer_id}
                      className="cursor-pointer hover:bg-[var(--row-hover)]!"
                      onClick={() => setSelected(row)}
                    >
                      <Td className="font-medium text-[var(--text-primary)]">
                        {row.display_name}
                      </Td>
                      <Td>
                        <Badge variant={statusBadgeVariant(row.fleet_status)}>
                          {statusLabel(row.fleet_status)}
                        </Badge>
                      </Td>
                      <Td className="text-[var(--text-secondary)]">
                        {row.ip_address ?? '—'}
                      </Td>
                      <Td className="whitespace-nowrap text-[var(--text-secondary)]">
                        {row.last_checked_at
                          ? formatDateTime(row.last_checked_at)
                          : '—'}
                      </Td>
                      <Td>
                        <TonerBar snmpEnabled={row.snmp_enabled} toner={row.toner} />
                      </Td>
                    </tr>
                  ))}
            </Tbody>
          </Table>
      </div>

      <FleetDetailDrawer
        row={selected}
        open={selected != null}
        onClose={() => setSelected(null)}
      />
    </AppShell>
  )
}
