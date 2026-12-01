import { Printer } from 'lucide-react'
import { EmptyState } from '../components/ui/EmptyState'
import { fleetStatusBadgeVariant, fleetStatusLabel } from '../lib/fleetStatus'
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
                <p className="text-xs text-[var(--text-secondary)]">{label}</p>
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
                : sorted.length === 0 && !isError
                  ? (
                      <tr>
                        <Td colSpan={5}>
                          <EmptyState
                            icon={<Printer className="mx-auto size-10" />}
                            heading="Nenhuma impressora na frota"
                            body="Cadastre impressoras em Configurações para acompanhar status e toner."
                          />
                        </Td>
                      </tr>
                    )
                : sorted.map((row) => (
                    <tr
                      key={row.printer_id}
                      className="cursor-pointer hover:bg-[var(--row-hover)]! focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                      tabIndex={0}
                      aria-label={`Ver detalhes de ${row.display_name}`}
                      onClick={() => setSelected(row)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setSelected(row)
                        }
                      }}
                    >
                      <Td className="font-medium text-[var(--text-primary)]">
                        {row.display_name}
                      </Td>
                      <Td>
                        <Badge variant={fleetStatusBadgeVariant(row.fleet_status)}>
                          {fleetStatusLabel(row.fleet_status)}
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
