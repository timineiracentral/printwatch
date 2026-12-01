import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { triggerTemplateDownload } from '../../api/settings/import'
import { useImportCsv } from '../../hooks/useImport'
import type { ImportEntity, ImportResult } from '../../types/api'
import { Button } from '../ui/Button'
import { Checkbox } from '../ui/Checkbox'
import { Dialog } from '../ui/Dialog'
import { ErrorBanner } from '../ui/ErrorBanner'

const ENTITIES: Record<
  ImportEntity,
  { title: string; description: string; filename: string }
> = {
  departments: {
    title: 'departamentos',
    description: 'Código e nome; centro de custo opcional.',
    filename: 'departments.csv',
  },
  'cost-centers': {
    title: 'centros de custo',
    description: 'Código e nome únicos.',
    filename: 'cost_centers.csv',
  },
  users: {
    title: 'usuários',
    description: 'Usuário CUPS, nome e departamento.',
    filename: 'users.csv',
  },
  printers: {
    title: 'impressoras',
    description: 'Nome de exibição e fila CUPS.',
    filename: 'printers.csv',
  },
}

function ImportResultSummary({ result }: { result: ImportResult }) {
  return (
    <section aria-label="Resultado da importação">
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-[var(--text-secondary)]">Total</dt>
          <dd className="font-semibold">{result.total}</dd>
        </div>
        <div>
          <dt className="text-[var(--text-secondary)]">Criados</dt>
          <dd className="font-semibold text-[var(--accent)]">{result.created}</dd>
        </div>
        <div>
          <dt className="text-[var(--text-secondary)]">Atualizados</dt>
          <dd className="font-semibold">{result.updated}</dd>
        </div>
        <div>
          <dt className="text-[var(--text-secondary)]">Ignorados</dt>
          <dd className="font-semibold">{result.skipped}</dd>
        </div>
      </dl>
      {result.errors.length > 0 ? (
        <details className="mt-4" open>
          <summary className="cursor-pointer text-sm font-medium text-[var(--text-primary)]">
            Erros ({result.errors.length})
          </summary>
          <ul className="mt-2 max-h-48 overflow-y-auto text-sm text-[var(--text-secondary)]">
            {result.errors.map((err) => (
              <li
                key={`${err.line}-${err.message}`}
                className="border-b border-[var(--border-subtle)] py-1"
              >
                Linha {err.line}: {err.message}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  )
}

export function ImportCsvButton({ entity }: { entity: ImportEntity }) {
  const cfg = ENTITIES[entity]
  const queryClient = useQueryClient()
  const importMutation = useImportCsv()
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [strict, setStrict] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)

  const close = () => {
    setOpen(false)
    setFile(null)
    setStrict(false)
    setError(null)
    setResult(null)
  }

  const handleImport = () => {
    if (!file) return
    setError(null)
    setResult(null)
    void importMutation
      .mutateAsync({ entity, file, strict })
      .then((r) => {
        setResult(r)
        // A importação pode criar registros em outros cadastros relacionados.
        void queryClient.invalidateQueries()
      })
      .catch(() => setError('Falha na importação.'))
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Importar CSV
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={`Importar ${cfg.title}`}
        footer={
          <>
            <Button variant="ghost" onClick={close}>
              {result ? 'Fechar' : 'Cancelar'}
            </Button>
            <Button
              variant="primary"
              disabled={!file || importMutation.isPending}
              aria-busy={importMutation.isPending}
              onClick={handleImport}
            >
              {importMutation.isPending ? 'Importando…' : 'Importar'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--text-secondary)]">{cfg.description}</p>
        <div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void triggerTemplateDownload(entity, cfg.filename).catch(() =>
                setError('Falha ao baixar modelo.'),
              )
            }}
          >
            Baixar modelo
          </Button>
        </div>
        <input
          type="file"
          accept=".csv,text/csv"
          className="text-sm text-[var(--text-secondary)]"
          aria-label={`Arquivo CSV de ${cfg.title}`}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <Checkbox
          className="text-[var(--text-secondary)]"
          checked={strict}
          onChange={(e) => setStrict(e.target.checked)}
          label="Modo estrito (desfaz tudo se houver erro)"
        />
        {error ? <ErrorBanner message={error} /> : null}
        {result ? <ImportResultSummary result={result} /> : null}
      </Dialog>
    </>
  )
}
