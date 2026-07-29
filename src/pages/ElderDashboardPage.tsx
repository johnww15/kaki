import { Link, NavLink, Outlet, useOutletContext, useParams } from 'react-router-dom';
import { useElders } from '../lib/ElderContext';
import { CaregiverLayout } from '../components/CaregiverLayout';

export type ElderDashboardContext = { elderId: string; elderName: string; elderPhone: string | null };

export function useElderDashboardContext() {
  return useOutletContext<ElderDashboardContext>();
}

export function ElderDashboardPage() {
  const { elderId } = useParams<{ elderId: string }>();
  const { elders, loading, error } = useElders();
  const elder = elders.find((e) => e.id === elderId);

  if (loading) {
    return (
      <CaregiverLayout active="elders">
        <p className="info">Loading…</p>
      </CaregiverLayout>
    );
  }

  if (!elder) {
    return (
      <CaregiverLayout active="elders">
        <p className="error">{error ?? 'Elder not found.'}</p>
        <Link to="/dashboard" className="btn-link">
          ← All elders
        </Link>
      </CaregiverLayout>
    );
  }

  const context: ElderDashboardContext = { elderId: elder.id, elderName: elder.name, elderPhone: elder.phone };

  return (
    <CaregiverLayout active="elders">
      <div className="page-header">
        <Link to="/dashboard" className="btn-link">
          ← All elders
        </Link>
        <h1>{elder.name}</h1>
      </div>

      <nav className="subtabs">
        <NavLink to={`/dashboard/${elder.id}`} end className={({ isActive }) => `subtab-item${isActive ? ' active' : ''}`}>
          Overview
        </NavLink>
        <NavLink to={`/dashboard/${elder.id}/routes`} className={({ isActive }) => `subtab-item${isActive ? ' active' : ''}`}>
          Routes
        </NavLink>
        <NavLink to={`/dashboard/${elder.id}/diary`} className={({ isActive }) => `subtab-item${isActive ? ' active' : ''}`}>
          Diary
        </NavLink>
      </nav>

      <Outlet context={context} />
    </CaregiverLayout>
  );
}
