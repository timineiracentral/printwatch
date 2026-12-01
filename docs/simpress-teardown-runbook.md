# Runbook — Teardown do módulo Simpress (SEED-001)

O módulo Simpress foi construído para ser removível: DB próprio (`simpress.db`), `SimpressBase`, Alembic irmão (`backend/alembic_simpress/`), zero FK para jobs/chargeback e montagem condicionada a `SIMPRESS_ENABLED`. Este runbook permite que quem não construiu o módulo o desligue ou remova sem tocar o hot path (CUPS, watcher, `page_log`, chargeback).

Placeholders usados: `admin-user@VM_HOST`, `VM_HOST`, `192.0.2.x`, `PUBLIC_BASE_URL`. Substitua localmente; nunca commite valores reais (ver `CONTRIBUTING.md`).

## 1. Quando usar

- Fim do contrato/uso do portal Simpress ou do envio de lembretes via Zap.
- Incidente que exige isolar o módulo sem derrubar a impressão.

| Nível | Efeito | Reversível |
|---|---|---|
| 1 — Desligar | Módulo não é montado; dados e código ficam | Sim |
| 2 — Remover | Dados, env, borda e código apagados | Não (só via backup) |

## 2. Antes de começar

```bash
ssh admin-user@VM_HOST
cd ~/printwatch
docker compose ps    # backend healthy
# backup de simpress.db e documentos
docker compose exec backend sh -c 'tar czf /app/data/simpress-backup.tgz -C /app/data simpress.db simpress_docs'
docker compose cp backend:/app/data/simpress-backup.tgz ./simpress-backup-$(date +%F).tgz
# revisão Alembic Simpress (anotar)
docker compose exec backend alembic -c /app/alembic_simpress.ini current
```

- Confirmar que não há sync nem envio de lembretes em andamento (tela Simpress → Sync/Auditoria, ou `docker compose logs --tail=50 backend`).
- Guardar o backup fora da VM antes do Nível 2.

## 3. Nível 1 — Desligar (reversível)

1. No `.env` da VM: `SIMPRESS_ENABLED=false`.
2. `docker compose up -d backend`
3. Verificações:
   - `curl -s -o /dev/null -w "%{http_code}" http://localhost:8080/api/v1/simpress/health` → `404`
   - Seção Simpress some do menu lateral.
   - `curl -s -o /dev/null -w "%{http_code}" http://localhost:8080/api/v1/health` → `200`
   - Imprimir uma página de teste: nova linha no `page_log` e job no dashboard.
4. Religar: `SIMPRESS_ENABLED=true` + `docker compose up -d backend` (o entrypoint reaplica as migrations Simpress).

## 4. Nível 2 — Remover (definitivo)

Execute o Nível 1 e o backup da seção 2 antes. Ordem:

### (a) Desligar
Nível 1 concluído e verificado.

### (b) Borda (Cloudflare / Zap)
- Cloudflare Zero Trust → Access: remover os bypass de `/api/v1/simpress/public/docs/*` e `/api/v1/simpress/webhooks/zap`.
- No Zap: desregistrar o webhook que aponta para `PUBLIC_BASE_URL/api/v1/simpress/webhooks/zap`.
- O Tunnel (token/hostname) **não** muda.

### (c) Dados
```bash
docker compose exec backend sh -c 'rm -f /app/data/simpress.db* && rm -rf /app/data/simpress_docs'
```
Não tocar em `printwatch.db`.

### (d) Env e credenciais
Remover do `.env` da VM e do `.env.example` (remover código **não** apaga secret do host):

`SIMPRESS_ENABLED`, `SIMPRESS_DB_PATH`, `SIMPRESS_DOCS_PATH`, `SIMPRESS_EMAIL`, `SIMPRESS_PASSWORD`, `SIMPRESS_WEBHOOK_SECRET`, `ZAP_API_KEY`, `ZAP_SESSION_ID`, `ZAP_WHATSAPP_MODE`, `ZAP_TEMPLATE_REMIND`, `ZAP_TEMPLATE_LANG`, `ZAP_TEMPLATE_BUTTON_DYNAMIC`, `ZAP_TEMPLATE_PAGO`, `ZAP_PHONE_TEST`.

Depois: trocar a senha/revogar acesso da conta de serviço no portal Simpress e revogar/rotacionar a API key e a sessão no Zap.

### (e) Código backend
- Apagar `backend/app/simpress/`, `backend/alembic_simpress/`, `backend/alembic_simpress.ini`.
- `backend/app/main.py`: remover o import `simpress_settings` e o bloco `if simpress_settings.enabled:` com `mount_simpress(app)` (≈ linhas 184–189).
- `backend/entrypoint.sh`: remover o bloco `if [[ "${SIMPRESS_ENABLED...` (mkdir + `alembic -c /app/alembic_simpress.ini upgrade head`).
- `docker-compose.yml`: remover `SIMPRESS_ENABLED`, `SIMPRESS_DB_PATH`, `SIMPRESS_DOCS_PATH` do serviço backend.
- `backend/tests/`: apagar `test_simpress_*.py`, `conftest_simpress.py`; em `conftest.py` remover `pytest_plugins = ["tests.conftest_simpress"]`.

### (f) Código frontend
- Apagar `frontend/src/pages/simpress/`, `frontend/src/components/simpress/`, `frontend/src/api/simpress/`, `frontend/src/lib/simpressPhone.ts`, `frontend/src/lib/simpressCnpj.ts`, `frontend/src/hooks/useSimpress*.ts`.
- `components/layout/Sidebar.tsx`: remover `useSimpressHealth` e o bloco condicional do menu Simpress.
- `routes/index.tsx`: remover imports e a rota `/simpress`.
- `types/api.ts`: remover os tipos do módulo Simpress.

### (g) Docs e planejamento
- Apagar este runbook ao final; remover menções ao módulo em `AGENTS.md` e `.planning/` locais.

## 5. Verificação pós-remoção

```bash
rg -i simpress backend frontend/src docker-compose.yml          # vazio
cd backend && .venv/bin/python -m pytest -q                      # verde
cd frontend && npm run build                                     # verde
docker compose exec backend sqlite3 /app/data/printwatch.db ".tables"   # mesmas tabelas de antes
docker compose exec backend sqlite3 /app/data/printwatch.db "select count(*) from page_log;"  # contagem >= anterior
docker compose exec backend alembic current                      # revisão do core inalterada
```

Registre `.tables` e contagens **antes** do Nível 2 para comparar.

## 6. Gate do hot path

Prova de que nenhum commit das fases 16–20 tocou o hot path (f5a602a = primeiro commit da fase 16):

```bash
git log --oneline f5a602a^..HEAD -- cups backend/app/watcher backend/app/db backend/alembic backend/app/services backend/app/api
```

Critério: nenhum commit listado tem escopo `(16-` a `(20-` nem menciona Simpress; cada commit listado deve ser explicável como trabalho core (v2.0/CUPS).

Gate automatizado de fronteira de import:

```bash
cd backend
.venv\Scripts\python -m pytest tests/test_simpress_hot_path.py tests/test_simpress_isolation.py -q
```

`test_simpress_hot_path.py` falha se o core (exceto `app/main.py`) importar `app.simpress`, se o módulo importar watcher/db/services/api/models do core, ou se o Alembic core criar tabelas Simpress.

## 7. O que NÃO é tocado

- CUPS (`cups/`), watcher, `page_log`, `printwatch.db`, chargeback.
- Cloudflare Tunnel (token/hostname) e nginx.
- Nenhum passo deste runbook altera `backend/alembic/` (core).

## 8. Fora do repo

- Os templates Meta `printwatch_fatura_*` permanecem na conta WhatsApp/Meta. Decida e registre se devem ser apagados (apagar é irreversível e exige nova aprovação para recriar).
- Backups `simpress-backup-*.tgz`: definir prazo de retenção e descarte seguro (contêm dados de clientes).
