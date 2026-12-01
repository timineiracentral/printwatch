import { format, parseISO } from 'date-fns'
import { FileText } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../../components/layout/PageHeader'
import { ConfirmDialog } from '../../components/settings/ConfirmDialog'
import { SettingsSearch } from '../../components/settings/SettingsSearch'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorBanner } from '../../components/ui/ErrorBanner'
import { Table, TableSkeletonRows, Tbody, Td, Th, Thead } from '../../components/ui/Table'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { useSimpressCnpjs } from '../../hooks/useSimpressCnpjs'
import {
  useResumeInvoice,
  useSettleInvoice,
  useSimpressInvoices,
} from '../../hooks/useSimpressInvoices'
import { formatBrl } from '../../lib/format'

const COLUMNS = 7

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
  const { data, isLoading, isError, refetch } = useSimpressInvoices(
    debouncedSearch.trim() || undefined,
  )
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
                items.map((inv) => {
                  const recheck = inv.recheck_after
                    ? format(parseISO(inv.recheck_after), 'dd/MM/yyyy')
                    : null

                  return (
                  <tr key={inv.id}>
                    <Td className="font-mono text-xs">{inv.cnpj}</Td>
                    <Td className="font-mono text-xs">{inv.invoice_number}</Td>
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        {inv.status === 'Vencido' ? (
                          <Badge variant="warning">Vencido</Badge>
                        ) : (
                          <Badge>A vencer</Badge>
                        )}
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
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSettleId(inv.id)}
                      >
                        Marcar quitada
                      </Button>
                    </Td>
                  </tr>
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
