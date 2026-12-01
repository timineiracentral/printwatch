import { useSearchParams } from 'react-router-dom'
import { SegmentedControl } from '../../components/ui/SegmentedControl'
import { CostCentersPage } from './CostCentersPage'
import { DepartmentsPage } from './DepartmentsPage'

type OrgTab = 'departments' | 'cost-centers'

const OPTIONS: { value: OrgTab; label: string }[] = [
  { value: 'departments', label: 'Departamentos' },
  { value: 'cost-centers', label: 'Centros de custo' },
]

export function OrganizationPage() {
  const [params, setParams] = useSearchParams()
  const tab: OrgTab = params.get('tab') === 'cost-centers' ? 'cost-centers' : 'departments'

  return (
    <>
      <div className="mb-4">
        <SegmentedControl
          aria-label="Cadastro da organização"
          options={OPTIONS}
          value={tab}
          onChange={(next) => setParams({ tab: next }, { replace: true })}
        />
      </div>
      {tab === 'departments' ? <DepartmentsPage /> : <CostCentersPage />}
    </>
  )
}
