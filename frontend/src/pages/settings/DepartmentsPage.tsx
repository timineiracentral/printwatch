import { ImportCsvButton } from '../../components/settings/ImportCsvButton'
import { Building2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { PageHeader } from '../../components/layout/PageHeader'
import { ConfirmDialog } from '../../components/settings/ConfirmDialog'
import { SettingsSearch } from '../../components/settings/SettingsSearch'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { EmptyState } from '../../components/ui/EmptyState'
import { ErrorBanner } from '../../components/ui/ErrorBanner'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Table, TableSkeletonRows, Tbody, Td, Th, Thead } from '../../components/ui/Table'
import { useCostCenters } from '../../hooks/useCostCenters'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { useDepartments } from '../../hooks/useDepartments'
import { normalizeOrgCode } from '../../lib/normalize'
import type { DepartmentCreate, DepartmentRead, DepartmentUpdate } from '../../types/api'
import { Alert } from '../../components/ui/Alert'

export function DepartmentsPage() {
  const { list, create, update, deactivate } = useDepartments(false)
  const { list: ccList } = useCostCenters(false)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 300)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<DepartmentRead | null>(null)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [costCenterId, setCostCenterId] = useState('')
  const [confirmId, setConfirmId] = useState<number | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const ccOptions = useMemo(
    () =>
      (ccList.data ?? [])
        .filter((c) => c.is_active)
        .map((c) => ({ value: String(c.id), label: `${c.code} — ${c.name}` })),
    [ccList.data],
  )

  const filtered = useMemo(() => {
    const items = list.data ?? []
    const q = debouncedSearch.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (d) =>
        d.code.toLowerCase().includes(q) || d.name.toLowerCase().includes(q),
    )
  }, [list.data, debouncedSearch])

  function openCreate() {
    setEditing(null)
    setCode('')
    setName('')
    setCostCenterId('')
    setFormError(null)
    setDialogOpen(true)
  }

  function openEdit(d: DepartmentRead) {
    setEditing(d)
    setCode(d.code)
    setName(d.name)
    setCostCenterId(d.cost_center_id != null ? String(d.cost_center_id) : '')
    setFormError(null)
    setDialogOpen(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setFormError(null)
    const payload: DepartmentCreate = {
      code: normalizeOrgCode(code),
      name: name.trim(),
      cost_center_id: costCenterId ? Number(costCenterId) : null,
    }
    try {
      if (editing) {
        const patch: DepartmentUpdate = payload
        await update.mutateAsync({ id: editing.id, body: patch })
        setSuccessMsg('Departamento atualizado.')
      } else {
        await create.mutateAsync(payload)
        setSuccessMsg('Departamento cadastrado.')
      }
      setDialogOpen(false)
    } catch {
      setFormError('Não foi possível salvar.')
    }
  }

  const saving = create.isPending || update.isPending

  return (
    <>
      <PageHeader
        title="Departamentos"
        actions={
          <>
            <ImportCsvButton entity="departments" />
            <Button variant="primary" onClick={openCreate}>
              Novo departamento
            </Button>
          </>
        }
      />
      {successMsg ? (
        <Alert variant="success" className="mb-4" onDismiss={() => setSuccessMsg(null)}>
          {successMsg}
        </Alert>
      ) : null}
      <div className="mb-4 flex justify-end">
        <SettingsSearch value={search} onChange={setSearch} />
      </div>
      {list.isError ? (
        <ErrorBanner message="Erro ao carregar departamentos." onRetry={() => void list.refetch()} />
      ) : (
        <Table className="min-w-[560px]">
            <Thead>
                {['Código', 'Nome', 'Status', 'Ações'].map((h) => (
                  <Th key={h}>
                    {h}
                  </Th>
                ))}
              </Thead>
            <Tbody>
              {list.isLoading
                ? <TableSkeletonRows columns={4} />
                : filtered.length === 0
                  ? (
                      <tr>
                        <Td colSpan={4}>
                          <EmptyState
                            icon={<Building2 className="mx-auto size-10" />}
                            heading="Nenhum departamento"
                            actionLabel="Cadastrar primeiro departamento"
                            onAction={openCreate}
                          />
                        </Td>
                      </tr>
                    )
                  : filtered.map((d) => (
                      <tr key={d.id}>
                        <Td className="font-mono text-xs">{d.code}</Td>
                        <Td>{d.name}</Td>
                        <Td>
                          {d.is_active ? <Badge>Ativo</Badge> : <Badge variant="muted">Inativo</Badge>}
                        </Td>
                        <Td className="flex gap-2">
                          <Button variant="ghost" size="sm" onClick={() => openEdit(d)}>
                            Editar
                          </Button>
                          {d.is_active ? (
                            <Button variant="ghost" size="sm" onClick={() => setConfirmId(d.id)}>
                              Desativar
                            </Button>
                          ) : null}
                        </Td>
                      </tr>
                    ))}
            </Tbody>
          </Table>
      )}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editing ? 'Editar departamento' : 'Novo departamento'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button variant="primary" type="submit" form="dept-form" disabled={saving}>
              Salvar
            </Button>
          </>
        }
      >
        <form id="dept-form" onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
          {formError ? <ErrorBanner message={formError} /> : null}
          <Input
            label="Código"
            required
            value={code}
            onChange={(e) => setCode(normalizeOrgCode(e.target.value))}
          />
          <Input label="Nome" required value={name} onChange={(e) => setName(e.target.value)} />
          <Select
            label="Centro de custo"
            options={ccOptions}
            placeholder="Nenhum"
            value={costCenterId}
            onChange={(e) => setCostCenterId(e.target.value)}
          />
        </form>
      </Dialog>
      <ConfirmDialog
        open={confirmId != null}
        title="Desativar departamento"
        message="O departamento será marcado como inativo."
        loading={deactivate.isPending}
        onConfirm={() => {
          if (confirmId != null) {
            void deactivate.mutateAsync(confirmId).then(() => {
              setSuccessMsg('Departamento desativado.')
              setConfirmId(null)
            })
          }
        }}
        onClose={() => setConfirmId(null)}
      />
    </>
  )
}
