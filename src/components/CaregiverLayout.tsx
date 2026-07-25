import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';

type NavKey = 'elders' | 'routes' | 'alerts' | 'diary';

const NAV_ITEMS: { key: NavKey; label: string; to: string }[] = [
  { key: 'elders', label: 'Elders', to: '/dashboard' },
  { key: 'routes', label: 'Routes', to: '/routes' },
  { key: 'alerts', label: 'Alerts', to: '/alerts' },
  { key: 'diary', label: 'Diary', to: '/diary' },
];

export function CaregiverLayout({ active, children }: { active: NavKey; children: ReactNode }) {
  const { session, signOut } = useAuth();
  const initial = session?.user.email?.[0]?.toUpperCase() ?? '?';

  return (
    <div className="app-shell">
      <header className="topbar">
        <span className="wordmark">KAKI</span>
        <span className="topbar-divider" />
        <span className="topbar-label">for Caregivers</span>
        <button type="button" className="avatar-btn" onClick={signOut} title="Sign out">
          {initial}
        </button>
      </header>
      <div className="shell-body">
        <nav className="sidebar">
          {NAV_ITEMS.map((item) => (
            <Link key={item.key} to={item.to} className={`nav-item${item.key === active ? ' active' : ''}`}>
              {item.label}
            </Link>
          ))}
        </nav>
        <main className="shell-content">{children}</main>
      </div>
    </div>
  );
}
