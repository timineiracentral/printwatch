import { format, parseISO } from 'date-fns'
import { ScrollText } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../../components/layout/PageHeader'
import { Badge } from '../../components/ui/Badge'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorBanner } from '../../components/ui/ErrorBanner'
import { Table, TableSkeletonRows, Tbody, Td, Th, Thead } from '../../components/ui/Table'
import { useSimpressAudit } from '../../hooks/useSimpressAudit'
import type { MessageAuditRead } from '../../types/api'

const STAGE_LABELS: Record<string, string> = {
  new: 'Lançamento',
  reminded_5d: '+5 dias',
  reminded_10d: '+10 dias',
  overdue_urgent: 'Urgente',
  // D-13 — estágios Pago (19-04/19-05 emitem estas chaves).
  pago_buttons: 'Confirmação Pago',
  pago_reconfirm: 'Recheck Pago',
  pago_inbound: 'Pago (WhatsApp)',
}

const PART_LABELS: Record<string, string> = {
  text: 'Texto',
  document: 'Documento',
  buttons: 'Botões',
  inbound: 'Resposta',
}

function formatTimestamp(iso: string): string {
  return format(parseISO(iso), 'dd/MM/yyyy HH:mm')
}

function stageLabel(stage: string): string {
  return STAGE_LABELS[stage] ?? stage
}

function partLabel(part: string): string {
  return PART_LABELS[part] ?? part
}

function contactDisplay(row: MessageAuditRead): { text: string; mono: boolean } {
  if (row.contact_name?.trim()) return { text: row.contact_name.trim(), mono: false }
  if (row.contact_phone?.trim()) return { text: row.contact_phone.trim(), mono: true }
  return { text: '—', mono: false }
}

function truncateMid(value: string, max = 24): { display: string; title?: string } {
  if (value.length <= max) return { display: value }
  const half = Math.floor((max - 1) / 2)
  return {
    display: `${value.slice(0, half)}…${value.slice(-half)}`,
    title: value,
  }
}

function variantDisplay(row: MessageAuditRead): string {
  if (row.part === 'document' || !row.variant_id) return '—'
  return row.variant_id
}

function providerDisplay(row: MessageAuditRead): { display: string; title?: string } {
  if (!row.provider_message_id) return { display: '—' }
  return truncateMid(row.provider_message_id)
}

export function AuditPage() {
  const navigate = useNavigate()
  const { data, isLoading, isError, refetch } = useSimpressAudit(100)

  const items = data ?? []

  return (
    <>
      <PageHeader title="Envios" />
      <p className="mb-4 text-xs text-[var(--text-secondary)]">
        Tentativas de envio WhatsApp (resumo). Mais recentes primeiro.
      </p>

      {isError ? (
        <ErrorBanner message="Erro ao carregar envios." onRetry={() => void refetch()} />
      ) : (
        <Table>
            <Thead>
                <Th>
                  Quando
                </Th>
                <Th>
                  Resultado
                </Th>
                <Th>
                  Estágio
                </Th>
                <Th>
                  Tipo
                </Th>
                <Th>
                  Contato
                </Th>
                <Th>
                  HTTP
                </Th>
                <Th>
                  Variant
                </Th>
                <Th>
                  Provider
                </Th>
              </Thead>
            <Tbody>
              {isLoading ? (
                <TableSkeletonRows columns={8} />
              ) : items.length === 0 ? (
                <tr>
                  <Td colSpan={8}>
                    <EmptyState
                      icon={<ScrollText className="mx-auto size-10" />}
                      heading="Nenhum envio registrado"
                      body="Quando o pipeline de lembretes enviar mensagens, os registros aparecerão aqui."
                      actionLabel="Ir para Sincronização"
                      onAction={() => navigate('/simpress/sync')}
                    />
                  </Td>
                </tr>
              ) : (
                items.map((row) => {
                  const contact = contactDisplay(row)
                  const provider = providerDisplay(row)
                  const variant = variantDisplay(row)

                  return (
                    <tr key={row.id}>
                      <Td>{formatTimestamp(row.created_at)}</Td>
                      <Td>
                        {row.outcome === 'ok' ? (
                          <Badge>OK</Badge>
                        ) : (
                          <Badge variant="warning">Falha</Badge>
                        )}
                      </Td>
                      <Td>{stageLabel(row.stage)}</Td>
                      <Td>{partLabel(row.part)}</Td>
                      <Td className={contact.mono ? 'font-mono text-xs' : undefined}>
                        {contact.text}
                      </Td>
                      <Td className="font-mono text-xs">
                        {row.http_status ?? '—'}
                      </Td>
                      <Td className="font-mono text-xs">{variant}</Td>
                      <Td className="font-mono text-xs" title={provider.title}>
                        {provider.display}
                      </Td>
                    </tr>
                  )
                })
              )}
            </Tbody>
          </Table>
      )}
    </>
  )
}
