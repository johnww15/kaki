import { Link, NavLink, Outlet, useOutletContext, useParams } from 'react-router-dom';
import { useSeniors } from '../contexts/SeniorContext';
import { CaregiverLayout } from '../components/CaregiverLayout';

export type SeniorDashboardContext = { seniorId: string; seniorName: string; seniorPhone: string | null };

export function useSeniorDashboardContext() {
  return useOutletContext<SeniorDashboardContext>();
}

export function SeniorDashboardPage() {
  const { seniorId } = useParams<{ seniorId: string }>();
  const { seniors, loading, error } = useSeniors();
  const senior = seniors.find((e) => e.id === seniorId);

  if (loading) {
    return (
      <CaregiverLayout active="seniors">
        <p className="info">Loading…</p>
      </CaregiverLayout>
    );
  }

  if (!senior) {
    return (
      <CaregiverLayout active="seniors">
        <p className="error">{error ?? 'Senior not found.'}</p>
        <Link to="/dashboard" className="btn-link">
          ← All seniors
        </Link>
      </CaregiverLayout>
    );
  }

  const context: SeniorDashboardContext = { seniorId: senior.id, seniorName: senior.name, seniorPhone: senior.phone };

  return (
    <CaregiverLayout active="seniors">
      <div className="page-header">
        <Link to="/dashboard" className="btn-link">
          ← All seniors
        </Link>
        <h1>{senior.name}</h1>
      </div>

      <nav className="subtabs">
        <NavLink to={`/dashboard/${senior.id}`} end className={({ isActive }) => `subtab-item${isActive ? ' active' : ''}`}>
          Overview
        </NavLink>
        <NavLink to={`/dashboard/${senior.id}/routes`} className={({ isActive }) => `subtab-item${isActive ? ' active' : ''}`}>
          Routes
        </NavLink>
        <NavLink to={`/dashboard/${senior.id}/diary`} className={({ isActive }) => `subtab-item${isActive ? ' active' : ''}`}>
          Diary
        </NavLink>
      </nav>

      <Outlet context={context} />
    </CaregiverLayout>
  );
}
