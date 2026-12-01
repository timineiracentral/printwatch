import {
  presetLast7Days,
  presetMonthToDate,
  presetToday,
} from '../../lib/dates'
import type { JobFilters } from '../../types/api'
import type { DatePresetName } from '../../hooks/useUrlFilters'
import { SegmentedControl } from '../ui/SegmentedControl'

const PRESETS: { value: DatePresetName; label: string }[] = [
  { value: 'today', label: 'Hoje' },
  { value: 'last7', label: '7 dias' },
  { value: 'month', label: 'Mês atual' },
]

function presetMatches(filters: JobFilters, name: DatePresetName): boolean {
  const expected =
    name === 'today'
      ? presetToday()
      : name === 'last7'
        ? presetLast7Days()
        : presetMonthToDate()
  return (
    filters.date_from === expected.date_from &&
    filters.date_to === expected.date_to
  )
}

export interface DatePresetGroupProps {
  filters: JobFilters
  onPreset: (name: DatePresetName) => void
}

export function DatePresetGroup({ filters, onPreset }: DatePresetGroupProps) {
  const active = PRESETS.find((p) => presetMatches(filters, p.value))?.value ?? null

  return (
    <SegmentedControl
      aria-label="Período rápido"
      options={PRESETS}
      value={active}
      onChange={onPreset}
    />
  )
}
