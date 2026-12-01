import type { ManagerDatePreset } from '../../hooks/useUrlManagerFilters'
import type { ManagerFilters } from '../../types/api'
import { Card } from '../ui/Card'
import { Input } from '../ui/Input'
import { SegmentedControl } from '../ui/SegmentedControl'

type QuickPreset = Exclude<ManagerDatePreset, 'custom'>

const PRESETS: { value: QuickPreset; label: string }[] = [
  { value: 'today', label: 'Hoje' },
  { value: 'last7', label: '7 dias' },
  { value: 'last30', label: '30 dias' },
  { value: 'last90', label: '90 dias' },
  { value: 'month', label: 'Mês atual' },
]

export interface ManagerFilterBarProps {
  filters: ManagerFilters
  onPreset: (preset: ManagerDatePreset) => void
  onCustomDates: (date_from: string, date_to: string) => void
}

export function ManagerFilterBar({
  filters,
  onPreset,
  onCustomDates,
}: ManagerFilterBarProps) {
  const active = PRESETS.some((p) => p.value === filters.preset)
    ? (filters.preset as QuickPreset)
    : null

  return (
    <Card as="section" className="flex flex-col gap-4" aria-label="Filtros">
      <SegmentedControl
        aria-label="Período rápido"
        options={PRESETS}
        value={active}
        onChange={onPreset}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <Input
          label="De"
          type="date"
          value={filters.date_from}
          onChange={(e) => onCustomDates(e.target.value, filters.date_to)}
        />
        <Input
          label="Até"
          type="date"
          value={filters.date_to}
          onChange={(e) => onCustomDates(filters.date_from, e.target.value)}
        />
      </div>
    </Card>
  )
}
