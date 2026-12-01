import { ImportCsvButton } from '../../components/settings/ImportCsvButton'
import { Wallet } from 'lucide-react'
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
import { Table, TableSkeletonRows, Tbody, Td, Th, Thead } from '../../components/ui/Table'
import { useCostCenters } from '../../hooks/useCostCenters'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { normalizeOrgCode } from '../../lib/normalize'
import type { CostCenterCreate, CostCenterRead, CostCenterUpdate } from '../../types/api'
import { Alert } from '../../components/ui/Alert'

export function CostCentersPage() {
  const { list, create, update, deactivate } = useCostCenters(false)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 300)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<CostCenterRead | null>(null)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [confirmId, setConfirmId] = useState<number | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const filtered = useMemo(() => {
    const items = list.data ?? []
    const q = debouncedSearch.trim().toLowerCase()
    if (!q) return items
    return items.filter(
      (c) =>
        c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q),
    )
  }, [list.data, debouncedSearch])

  function openCreate() {
    setEditing(null)
    setCode('')
    setName('')
    setFormError(null)
    setDialogOpen(true)
  }

  function openEdit(c: CostCenterRead) {
    setEditing(c)
    setCode(c.code)
    setName(c.name)
    setFormError(null)
    setDialogOpen(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const payload: CostCenterCreate = {
      code: normalizeOrgCode(code),
      name: name.trim(),
    }
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, body: payload as CostCenterUpdate })
        setSuccessMsg('Centro de custo atualizado.')
      } else {
        await create.mutateAsync(payload)
        setSuccessMsg('Centro de custo cadastrado.')
      }
      setDialogOpen(false)
    } catch {
      setFormError('Não foi possível salvar.')
    }
  }

  return (
    <>
      <PageHeader
        title="Centros de custo"
        actions={
          <>
            <ImportCsvButton entity="cost-centers" />
            <Button variant="primary" onClick={openCreate}>
              Novo centro de custo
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
        <ErrorBanner message="Erro ao carregar centros de custo." onRetry={() => void list.refetch()} />
      ) : (
        <Table>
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
                            icon={<Wallet className="mx-auto size-10" />}
                            heading="Nenhum centro de custo"
                            actionLabel="Cadastrar primeiro centro"
                            onAction={openCreate}
                          />
                        </Td>
                      </tr>
                    )
                  : filtered.map((c) => (
                      <tr key={c.id}>
                        <Td className="font-mono text-xs">{c.code}</Td>
                        <Td>{c.name}</Td>
                        <Td>
                          {c.is_active ? <Badge>Ativo</Badge> : <Badge variant="muted">Inativo</Badge>}
                        </Td>
                        <Td className="flex gap-2">
                          <Button variant="ghost" size="sm" onClick={() => openEdit(c)}>
                            Editar
                          </Button>
                          {c.is_active ? (
                            <Button variant="ghost" size="sm" onClick={() => setConfirmId(c.id)}>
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
        title={editing ? 'Editar centro de custo' : 'Novo centro de custo'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button variant="primary" type="submit" form="cc-form" disabled={create.isPending || update.isPending}>
              Salvar
            </Button>
          </>
        }
      >
        <form id="cc-form" onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
          {formError ? <ErrorBanner message={formError} /> : null}
          <Input label="Código" required value={code} onChange={(e) => setCode(normalizeOrgCode(e.target.value))} />
          <Input label="Nome" required value={name} onChange={(e) => setName(e.target.value)} />
        </form>
      </Dialog>
      <ConfirmDialog
        open={confirmId != null}
        title="Desativar centro de custo"
        message="O centro será marcado como inativo."
        loading={deactivate.isPending}
        onConfirm={() => {
          if (confirmId != null) {
            void deactivate.mutateAsync(confirmId).then(() => {
              setSuccessMsg('Centro desativado.')
              setConfirmId(null)
            })
          }
        }}
        onClose={() => setConfirmId(null)}
      />
    </>
  )
}
