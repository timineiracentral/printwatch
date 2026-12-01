import type { BadgeProps } from '../components/ui/Badge'

export function fleetStatusLabel(status: string): string {
  if (status === 'online') return 'Online'
  if (status === 'offline') return 'Offline'
  return 'Desconhecido'
}

export function fleetStatusBadgeVariant(status: string): NonNullable<BadgeProps['variant']> {
  if (status === 'online') return 'default'
  if (status === 'offline') return 'danger'
  return 'muted'
}
