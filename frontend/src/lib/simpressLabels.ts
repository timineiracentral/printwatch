import { format, parseISO } from 'date-fns'
import type { MessageAuditRead } from '../types/api'

export const STAGE_LABELS: Record<string, string> = {
  new: 'Lançamento',
  reminded_5d: '+5 dias',
  reminded_10d: '+10 dias',
  overdue_urgent: 'Urgente',
  // D-13 — estágios Pago (19-04/19-05 emitem estas chaves).
  pago_buttons: 'Confirmação Pago',
  pago_reconfirm: 'Recheck Pago',
  pago_inbound: 'Pago (WhatsApp)',
  // Fase 20 — overrides do admin.
  admin_settle: 'Quitada (admin)',
  admin_resume: 'Lembretes retomados',
}

export const PART_LABELS: Record<string, string> = {
  text: 'Texto',
  document: 'Documento',
  buttons: 'Botões',
  inbound: 'Resposta',
  override: 'Override',
}

export function stageLabel(stage: string): string {
  return STAGE_LABELS[stage] ?? stage
}

export function partLabel(part: string): string {
  return PART_LABELS[part] ?? part
}

export function formatTimestamp(iso: string): string {
  return format(parseISO(iso), 'dd/MM/yyyy HH:mm')
}

export function contactDisplay(row: MessageAuditRead): { text: string; mono: boolean } {
  if (row.contact_name?.trim()) return { text: row.contact_name.trim(), mono: false }
  if (row.contact_phone?.trim()) return { text: row.contact_phone.trim(), mono: true }
  return { text: '—', mono: false }
}
