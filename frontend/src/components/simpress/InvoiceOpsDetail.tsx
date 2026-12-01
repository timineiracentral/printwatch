import { format, parseISO } from 'date-fns'
import { Badge } from '../ui/Badge'
import { ErrorBanner } from '../ui/ErrorBanner'
import { Table, TableSkeletonRows, Tbody, Td, Th, Thead } from '../ui/Table'
import { useSimpressAudit } from '../../hooks/useSimpressAudit'
import { contactDisplay, formatTimestamp, partLabel, stageLabel } from '../../lib/simpressLabels'
import type { InvoiceRead } from '../../types/api'

const dash = (v: string | null, fmt: string) => (v ? format(parseISO(v), fmt) : '—')

/** Overrides + linha do tempo de audit de uma fatura (OPS-01). */
export function InvoiceOpsDetail({ invoice }: { invoice: InvoiceRead }) {
  const { data, isLoading, isError, refetch } = useSimpressAudit(50, invoice.id)
  const rows = data ?? []

  return (
    <div className="space-y-4 py-2">
      <section>
        <h3 className="mb-2 text-sm font-semibold text-[var(--text-primary)]">Overrides</h3>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
          <div>
            <dt className="text-[var(--text-secondary)]">Quitada pelo admin</dt>
            <dd>{invoice.admin_settled ? 'Sim' : 'Não'}</dd>
          </div>
          <div>
            <dt className="text-[var(--text-secondary)]">Pago informado no WhatsApp</dt>
            <dd>{dash(invoice.user_paid_at, 'dd/MM/yyyy HH:mm')}</dd>
          </div>
          <div>
            <dt className="text-[var(--text-secondary)]">Recheck</dt>
            <dd>{dash(invoice.recheck_after, 'dd/MM/yyyy')}</dd>
          </div>
          <div>
            <dt className="text-[var(--text-secondary)]">Portal</dt>
            <dd>{invoice.status}</dd>
          </div>
        </dl>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-[var(--text-primary)]">Histórico</h3>
        {isError ? (
          <ErrorBanner message="Erro ao carregar o histórico." onRetry={() => void refetch()} />
        ) : !isLoading && rows.length === 0 ? (
          <div>
            <p className="text-sm text-[var(--text-secondary)]">Nenhum registro para esta fatura.</p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Envios anteriores a esta versão não estão vinculados à fatura; consulte o Audit geral.
            </p>
          </div>
        ) : (
          <Table>
            <Thead>
              <Th>Quando</Th>
              <Th>Estágio</Th>
              <Th>Parte</Th>
              <Th>Contato</Th>
              <Th>Resultado</Th>
              <Th>HTTP</Th>
            </Thead>
            <Tbody>
              {isLoading ? (
                <TableSkeletonRows columns={6} />
              ) : (
                rows.map((row) => {
                  const contact = contactDisplay(row)
                  return (
                    <tr key={row.id}>
                      <Td>{formatTimestamp(row.created_at)}</Td>
                      <Td>{stageLabel(row.stage)}</Td>
                      <Td>{partLabel(row.part)}</Td>
                      <Td className={contact.mono ? 'font-mono text-xs' : undefined}>
                        {contact.text}
                      </Td>
                      <Td>
                        {row.outcome === 'ok' ? (
                          <Badge>OK</Badge>
                        ) : (
                          <Badge variant="warning">Falha</Badge>
                        )}
                      </Td>
                      <Td className="font-mono text-xs">{row.http_status ?? '—'}</Td>
                    </tr>
                  )
                })
              )}
            </Tbody>
          </Table>
        )}
      </section>
    </div>
  )
}
