import { NavLink, Outlet } from 'react-router-dom'
import { AppShell } from '../../components/layout/AppShell'

const TABS = [
  { to: '/settings/printers', label: 'Impressoras' },
  { to: '/settings/users', label: 'Usuários' },
  { to: '/settings/organization', label: 'Organização' },
  { to: '/settings/cost-rates', label: 'Tarifas' },
]

export function SettingsLayout() {
  return (
    <AppShell header={null}>
      <nav
        aria-label="Configurações"
        className="mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-[var(--border-subtle)]"
      >
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            className={({ isActive }) =>
              [
                'whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
                isActive
                  ? 'border-[var(--accent)] text-[var(--accent)]'
                  : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
              ].join(' ')
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </AppShell>
  )
}
