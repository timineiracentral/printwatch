import { Building2 } from 'lucide-react'
import { useState } from 'react'
import { CnpjContactLinksSection } from '../../components/simpress/CnpjContactLinksSection'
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
import { useSimpressCnpjs } from '../../hooks/useSimpressCnpjs'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { isValidCnpj, normalizeCnpj } from '../../lib/simpressCnpj'
import type { CnpjCreate, CnpjRead, CnpjUpdate } from '../../types/api'
import { Alert } from '../../components/ui/Alert'

export function CnpjsPage() {
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 300)
  const { list, create, update, deactivate } = useSimpressCnpjs(
    false,
    debouncedSearch.trim() || undefined,
  )
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<CnpjRead | null>(null)
  const [cnpj, setCnpj] = useState('')
  const [name, setName] = useState('')
  const [confirmId, setConfirmId] = useState<number | null>(null)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const items = list.data ?? []

  function openCreate() {
    setEditing(null)
    setCnpj('')
    setName('')
    setFormError(null)
    setDialogOpen(true)
  }

  function openEdit(c: CnpjRead) {
    setEditing(c)
    setCnpj(c.cnpj)
    setName(c.name)
    setFormError(null)
    setDialogOpen(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const digits = normalizeCnpj(cnpj)
    if (!isValidCnpj(digits)) {
      setFormError('Informe um CNPJ válido com 14 dígitos.')
      return
    }
    const trimmedName = name.trim()
    if (!trimmedName) {
      setFormError('Não foi possível salvar. Verifique os campos e tente novamente.')
      return
    }
    const payload: CnpjCreate = { cnpj: digits, name: trimmedName }
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, body: payload as CnpjUpdate })
        setSuccessMsg('CNPJ atualizado.')
      } else {
        await create.mutateAsync(payload)
        setSuccessMsg('CNPJ cadastrado.')
      }
      setDialogOpen(false)
    } catch {
      setFormError('Não foi possível salvar. Verifique os campos e tente novamente.')
    }
  }

  return (
    <>
      <PageHeader
        title="CNPJs"
        actions={
          <Button variant="primary" onClick={openCreate}>
            Novo CNPJ
          </Button>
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
        <ErrorBanner message="Erro ao carregar CNPJs." onRetry={() => void list.refetch()} />
      ) : (
        <Table>
            <Thead>
                {['CNPJ', 'Nome', 'Status', 'Ações'].map((h) => (
                  <Th key={h}>
                    {h}
                  </Th>
                ))}
              </Thead>
            <Tbody>
              {list.isLoading
                ? <TableSkeletonRows columns={4} />
                : items.length === 0
                  ? (
                      <tr>
                        <Td colSpan={4}>
                          <EmptyState
                            icon={<Building2 className="mx-auto size-10" />}
                            heading="Nenhum CNPJ"
                            body="Cadastre o primeiro CNPJ para associar contatos WhatsApp."
                            actionLabel="Cadastrar primeiro CNPJ"
                            onAction={openCreate}
                          />
                        </Td>
                      </tr>
                    )
                  : items.map((c) => (
                      <tr key={c.id}>
                        <Td className="font-mono text-xs">{c.cnpj}</Td>
                        <Td>{c.name}</Td>
                        <Td>
                          <div className="flex gap-1">
                            {c.invoice_match_warning ? (
                              <Badge
                                variant="warning"
                                title="Nenhuma fatura encontrada no portal na última sincronização."
                              >
                                Sem fatura
                              </Badge>
                            ) : null}
                            <Badge>Ativo</Badge>
                          </div>
                        </Td>
                        <Td className="flex gap-2">
                          <Button variant="ghost" size="sm" onClick={() => openEdit(c)}>
                            Editar
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setConfirmError(null)
                              setConfirmId(c.id)
                            }}
                          >
                            Desativar
                          </Button>
                        </Td>
                      </tr>
                    ))}
            </Tbody>
          </Table>
      )}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editing ? 'Editar CNPJ' : 'Novo CNPJ'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>
              Descartar alterações
            </Button>
            <Button variant="primary" type="submit" form="cnpj-form" disabled={create.isPending || update.isPending}>
              Salvar CNPJ
            </Button>
          </>
        }
      >
        <form id="cnpj-form" onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3">
          {formError ? <ErrorBanner message={formError} /> : null}
          <Input label="CNPJ" required value={cnpj} onChange={(e) => setCnpj(e.target.value)} />
          <Input label="Nome" required value={name} onChange={(e) => setName(e.target.value)} />
          {editing ? <CnpjContactLinksSection cnpjId={editing.id} /> : null}
        </form>
      </Dialog>
      <ConfirmDialog
        open={confirmId != null}
        title="Desativar CNPJ"
        message={
          confirmError ??
          'O CNPJ será marcado como inativo. Vínculos com contatos serão desativados; contatos compartilhados permanecem.'
        }
        confirmLabel="Desativar CNPJ"
        loading={deactivate.isPending}
        onConfirm={() => {
          if (confirmId == null) return
          void (async () => {
            setConfirmError(null)
            try {
              await deactivate.mutateAsync(confirmId)
              setSuccessMsg('CNPJ desativado.')
              setConfirmId(null)
            } catch {
              setConfirmError('Não foi possível desativar o CNPJ. Tente novamente.')
            }
          })()
        }}
        onClose={() => {
          setConfirmId(null)
          setConfirmError(null)
        }}
      />
    </>
  )
}
