import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { SeniorProvider } from '../contexts/SeniorContext';

export function ProtectedRoute() {
  const { session, loading } = useAuth();

  if (loading) return null;
  if (!session) return <Navigate to="/login" replace />;

  return (
    <SeniorProvider>
      <Outlet />
    </SeniorProvider>
  );
}
