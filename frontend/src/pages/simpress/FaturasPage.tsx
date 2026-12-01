import { format, parseISO } from 'date-fns'
import { FileText } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../../components/layout/PageHeader'
import { SettingsSearch } from '../../components/settings/SettingsSearch'
import { Badge } from '../../components/ui/Badge'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorBanner } from '../../components/ui/ErrorBanner'
import { Table, TableSkeletonRows, Tbody, Td, Th, Thead } from '../../components/ui/Table'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { useSimpressCnpjs } from '../../hooks/useSimpressCnpjs'
import { useSimpressInvoices } from '../../hooks/useSimpressInvoices'
import { formatBrl } from '../../lib/format'

function formatDueDate(iso: string | null): string {
  if (!iso) return '—'
  return format(parseISO(iso), 'dd/MM/yyyy')
}

export function FaturasPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 300)
  const { data, isLoading, isError, refetch } = useSimpressInvoices(
    debouncedSearch.trim() || undefined,
  )
  const { list: cnpjList } = useSimpressCnpjs()

  const items = data ?? []
  // Sem CNPJ cadastrado a sync nunca traz faturas — o próximo passo é o cadastro,
  // não disparar a sincronização de novo.
  const noActiveCnpjs = cnpjList.isSuccess && (cnpjList.data?.length ?? 0) === 0

  return (
    <>
      <PageHeader title="Faturas" />
      <div className="mb-4 flex justify-end">
        <SettingsSearch value={search} onChange={setSearch} placeholder="Buscar por CNPJ ou nota" />
      </div>

      {isError ? (
        <ErrorBanner message="Erro ao carregar faturas." onRetry={() => void refetch()} />
      ) : (
        <Table>
            <Thead>
                <Th>CNPJ</Th>
                <Th>Nota</Th>
                <Th>Status</Th>
                <Th>Valor</Th>
                <Th>Vencimento</Th>
                <Th>Boleto (ZIP)</Th>
              </Thead>
            <Tbody>
              {isLoading ? (
                <TableSkeletonRows columns={6} />
              ) : items.length === 0 ? (
                <tr>
                  <Td colSpan={6}>
                    {noActiveCnpjs ? (
                      <EmptyState
                        icon={<FileText className="mx-auto size-10" />}
                        heading="Nenhum CNPJ cadastrado"
                        body="A sincronização só busca faturas dos CNPJs cadastrados. Cadastre o primeiro para que as faturas da Simpress apareçam aqui."
                        actionLabel="Cadastrar CNPJ"
                        onAction={() => navigate('/simpress/cnpjs')}
                      />
                    ) : (
                      <EmptyState
                        icon={<FileText className="mx-auto size-10" />}
                        heading="Nenhuma fatura em aberto"
                        body="Quando a sincronização encontrar faturas vencidas ou a vencer, elas aparecerão aqui."
                        actionLabel="Ir para Sincronização"
                        onAction={() => navigate('/simpress/sync')}
                      />
                    )}
                  </Td>
                </tr>
              ) : (
                items.map((inv) => (
                  <tr key={inv.id}>
                    <Td className="font-mono text-xs">{inv.cnpj}</Td>
                    <Td className="font-mono text-xs">{inv.invoice_number}</Td>
                    <Td>
                      {inv.status === 'Vencido' ? (
                        <Badge variant="warning">Vencido</Badge>
                      ) : (
                        <Badge>A vencer</Badge>
                      )}
                    </Td>
                    <Td className="font-mono text-xs">
                      {formatBrl(Number(inv.amount))}
                    </Td>
                    <Td>{formatDueDate(inv.due_at)}</Td>
                    <Td>
                      {inv.has_zip ? (
                        <Badge>Sim</Badge>
                      ) : (
                        <span className="text-[var(--text-tertiary)]">Não</span>
                      )}
                    </Td>
                  </tr>
                ))
              )}
            </Tbody>
          </Table>
      )}
    </>
  )
}
