"""SEED-001: gate estático de fronteira Simpress <-> core (só stdlib + pytest)."""
import ast
from pathlib import Path

APP = Path(__file__).resolve().parents[1] / "app"
VERSIONS = Path(__file__).resolve().parents[1] / "alembic" / "versions"
# ponytail: só o main.py pode montar o módulo; limite: não pega importlib dinâmico.
CORE_ALLOWED = {APP / "main.py"}
FORBIDDEN_FROM_SIMPRESS = (
    "app.watcher", "app.db", "app.services", "app.api", "app.models",
)
# Allowlist atual vazia: o módulo não importa nada do core (app.core.* é permitido).
SIMPRESS_TABLES = ("cnpjs", "cnpj_contacts", "invoices", "sync_runs", "send_claims", "message_audit")


def _imports(path: Path):
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            for a in node.names:
                yield node.lineno, a.name
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            yield node.lineno, node.module


def _hits(files, prefixes):
    return [
        f"{p.relative_to(APP.parent)}:{ln}"
        for p in files
        for ln, mod in _imports(p)
        if any(mod == x or mod.startswith(x + ".") for x in prefixes)
    ]


def test_core_does_not_import_simpress():
    files = [p for p in APP.rglob("*.py") if "simpress" not in p.relative_to(APP).parts and p not in CORE_ALLOWED]
    assert not _hits(files, ("app.simpress",)), _hits(files, ("app.simpress",))


def test_simpress_does_not_import_hot_path():
    files = list((APP / "simpress").rglob("*.py"))
    assert files
    assert not _hits(files, FORBIDDEN_FROM_SIMPRESS), _hits(files, FORBIDDEN_FROM_SIMPRESS)


def test_core_alembic_has_no_simpress_tables():
    bad = []
    for p in VERSIONS.glob("*.py"):
        text = p.read_text(encoding="utf-8")
        for t in SIMPRESS_TABLES:
            if f'create_table(\n        "{t}"' in text or f'create_table("{t}"' in text or f"create_table('{t}'" in text:
                bad.append(f"{p.name}:{t}")
    assert not bad, bad
