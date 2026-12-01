import { format, parseISO } from 'date-fns'
import { FileText } from 'lucide-react'
import { Fragment, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../../components/layout/PageHeader'
import { ConfirmDialog } from '../../components/settings/ConfirmDialog'
import { SettingsSearch } from '../../components/settings/SettingsSearch'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorBanner } from '../../components/ui/ErrorBanner'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { Table, TableSkeletonRows, Tbody, Td, Th, Thead } from '../../components/ui/Table'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { useSimpressCnpjs } from '../../hooks/useSimpressCnpjs'
import {
  useResumeInvoice,
  useSettleInvoice,
  useSimpressInvoices,
} from '../../hooks/useSimpressInvoices'
import { formatBrl } from '../../lib/format'
import { formatTimestamp, stageLabel } from '../../lib/simpressLabels'
import type { InvoiceScope } from '../../types/api'
import { InvoiceOpsDetail } from '../../components/simpress/InvoiceOpsDetail'

const COLUMNS = 9
const SCOPES: { value: InvoiceScope; label: string }[] = [
  { value: 'open', label: 'Em aberto' },
  { value: 'closed', label: 'Encerradas' },
  { value: 'all', label: 'Todas' },
]

function formatDueDate(iso: string | null): string {
  if (!iso) return '—'
  return format(parseISO(iso), 'dd/MM/yyyy')
}

/** Notice pós-ação: hard-stop sai da lista, então o undo (D-06) vive no banner. */
type Notice = { kind: 'settled'; invoiceId: number } | { kind: 'resumed' }

export function FaturasPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 300)
  const [scope, setScope] = useState<InvoiceScope>('open')
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const { data, isLoading, isError, refetch } = useSimpressInvoices(
    debouncedSearch.trim() || undefined,
    scope,
  )
  const changeScope = (s: InvoiceScope) => {
    setScope(s)
    setExpandedId(null)
  }
  const { list: cnpjList } = useSimpressCnpjs()
  const settle = useSettleInvoice()
  const resume = useResumeInvoice()

  const [settleId, setSettleId] = useState<number | null>(null)
  const [resumeId, setResumeId] = useState<number | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const items = data ?? []
  // Sem CNPJ cadastrado a sync nunca traz faturas — o próximo passo é o cadastro,
  // não disparar a sincronização de novo.
  const noActiveCnpjs = cnpjList.isSuccess && (cnpjList.data?.length ?? 0) === 0

  const confirmSettle = () => {
    if (settleId === null) return
    const invoiceId = settleId
    setActionError(null)
    settle.mutate(invoiceId, {
      onSuccess: () => {
        setSettleId(null)
        setNotice({ kind: 'settled', invoiceId })
      },
      onError: () => {
        setSettleId(null)
        setActionError('Não foi possível marcar a fatura como quitada. Tente novamente.')
      },
    })
  }

  const confirmResume = () => {
    if (resumeId === null) return
    setActionError(null)
    resume.mutate(resumeId, {
      onSuccess: () => {
        setResumeId(null)
        setNotice({ kind: 'resumed' })
      },
      onError: () => {
        setResumeId(null)
        setActionError('Não foi possível retomar os lembretes. Tente novamente.')
      },
    })
  }

  return (
    <>
      <PageHeader title="Faturas" />

      {notice ? (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--accent-tint)] px-4 py-3 text-sm text-[var(--text-primary)]"
        >
          <p className="flex-1">
            {notice.kind === 'settled'
              ? 'Fatura marcada como quitada. Lembretes interrompidos.'
              : 'Lembretes retomados.'}
          </p>
          {notice.kind === 'settled' ? (
            <Button
              variant="secondary"
              size="sm"
              className="shrink-0"
              onClick={() => setResumeId(notice.invoiceId)}
            >
              Retomar lembretes
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0"
            onClick={() => setNotice(null)}
          >
            Dispensar
          </Button>
        </div>
      ) : null}

      {actionError ? (
        <div className="mb-4">
          <ErrorBanner message={actionError} />
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          options={SCOPES}
          value={scope}
          onChange={changeScope}
          aria-label="Escopo das faturas"
        />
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
                <Th>Estágio</Th>
                <Th>Envios</Th>
                <Th>Ações</Th>
              </Thead>
            <Tbody>
              {isLoading ? (
                <TableSkeletonRows columns={COLUMNS} />
              ) : items.length === 0 ? (
                <tr>
                  <Td colSpan={COLUMNS}>
                    {noActiveCnpjs ? (
                      <EmptyState
                        icon={<FileText className="mx-auto size-10" />}
                        heading="Nenhum CNPJ cadastrado"
                        body="A sincronização só busca faturas dos CNPJs cadastrados. Cadastre o primeiro para que as faturas da Simpress apareçam aqui."
                        actionLabel="Cadastrar CNPJ"
                        onAction={() => navigate('/simpress/cnpjs')}
                      />
                    ) : scope === 'closed' ? (
                      <EmptyState
                        icon={<FileText className="mx-auto size-10" />}
                        heading="Nenhuma fatura encerrada"
                        body="Faturas pagas no portal ou quitadas manualmente aparecem aqui."
                      />
                    ) : (
                      <EmptyState
                        icon={<FileText className="mx-auto size-10" />}
                        heading={scope === 'all' ? 'Nenhuma fatura' : 'Nenhuma fatura em aberto'}
                        body="Quando a sincronização encontrar faturas vencidas ou a vencer, elas aparecerão aqui."
                        actionLabel="Ir para Sincronização"
                        onAction={() => navigate('/simpress/sync')}
                      />
                    )}
                  </Td>
                </tr>
              ) : (
                items.map((inv) => {
                  const recheck = inv.recheck_after
                    ? format(parseISO(inv.recheck_after), 'dd/MM/yyyy')
                    : null

                  return (
                  <Fragment key={inv.id}>
                  <tr>
                    <Td className="font-mono text-xs">{inv.cnpj}</Td>
                    <Td className="font-mono text-xs">{inv.invoice_number}</Td>
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        {inv.stop_origin === 'portal' ? (
                          <Badge variant="muted">{inv.status}</Badge>
                        ) : inv.status === 'Vencido' ? (
                          <Badge variant="warning">Vencido</Badge>
                        ) : (
                          <Badge>A vencer</Badge>
                        )}
                        {inv.stop_origin === 'admin' ? (
                          <Badge variant="warning">Quitada (admin)</Badge>
                        ) : null}
                        {inv.user_paid_pending_recheck ? (
                          <Badge
                            variant="warning"
                            title={
                              recheck
                                ? `Contato confirmou “Pago” no WhatsApp. Aguardando o portal; recheck em ${recheck}.`
                                : 'Contato confirmou “Pago” no WhatsApp. Aguardando o portal.'
                            }
                          >
                            Aguardando confirmação portal
                          </Badge>
                        ) : null}
                      </div>
                      {inv.user_paid_pending_recheck && recheck ? (
                        <p className="mt-1 text-xs text-[var(--text-secondary)]">
                          Recheck: {recheck}
                        </p>
                      ) : null}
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
                    <Td>
                      <div>{stageLabel(inv.reminder_stage)}</div>
                      {inv.launch_date ? (
                        <p className="text-xs text-[var(--text-secondary)]">
                          Lançada em {format(parseISO(inv.launch_date), 'dd/MM/yyyy')}
                        </p>
                      ) : (
                        <p
                          className="text-xs text-[var(--text-secondary)]"
                          title="Entra na cadência na próxima sincronização."
                        >
                          Sem lançamento
                        </p>
                      )}
                    </Td>
                    <Td>
                      {inv.last_send_at ? (
                        <span>
                          {formatTimestamp(inv.last_send_at)}
                          {inv.last_send_stage ? ` · ${stageLabel(inv.last_send_stage)}` : ''}
                        </span>
                      ) : (
                        <span className="text-[var(--text-tertiary)]">Nenhum envio</span>
                      )}
                      {inv.fail_count > 0 ? (
                        <div className="mt-1">
                          <Badge
                            variant="danger"
                            title={
                              inv.last_fail_at
                                ? `Última falha: ${formatTimestamp(inv.last_fail_at)}`
                                : undefined
                            }
                          >
                            {`${inv.fail_count} ${inv.fail_count === 1 ? 'falha' : 'falhas'}`}
                          </Badge>
                        </div>
                      ) : null}
                    </Td>
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-expanded={expandedId === inv.id}
                          aria-controls={`invoice-detail-${inv.id}`}
                          onClick={() => setExpandedId(expandedId === inv.id ? null : inv.id)}
                        >
                          Detalhes
                        </Button>
                        {inv.stop_origin === null || inv.stop_origin === 'soft' ? (
                          <Button variant="ghost" size="sm" onClick={() => setSettleId(inv.id)}>
                            Marcar quitada
                          </Button>
                        ) : null}
                        {inv.admin_settled && !inv.portal_paid ? (
                          <Button variant="ghost" size="sm" onClick={() => setResumeId(inv.id)}>
                            Retomar lembretes
                          </Button>
                        ) : null}
                      </div>
                    </Td>
                  </tr>
                  {expandedId === inv.id ? (
                    <tr id={`invoice-detail-${inv.id}`} className="!bg-[var(--row-stripe)]">
                      <Td colSpan={COLUMNS}>
                        <InvoiceOpsDetail invoice={inv} />
                      </Td>
                    </tr>
                  ) : null}
                  </Fragment>
                  )
                })
              )}
            </Tbody>
          </Table>
      )}

      <ConfirmDialog
        open={settleId !== null}
        title="Marcar quitada"
        message="Lembretes serão interrompidos e o ZIP removido. Continuar?"
        confirmLabel="Marcar quitada"
        loading={settle.isPending}
        onConfirm={confirmSettle}
        onClose={() => setSettleId(null)}
      />

      <ConfirmDialog
        open={resumeId !== null}
        title="Retomar lembretes"
        message="A fatura voltará à cadência de lembretes enquanto o portal estiver pendente. Continuar?"
        confirmLabel="Retomar lembretes"
        loading={resume.isPending}
        onConfirm={confirmResume}
        onClose={() => setResumeId(null)}
      />
    </>
  )
}
