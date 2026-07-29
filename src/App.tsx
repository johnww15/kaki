import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AlertsPage } from './pages/AlertsPage';
import { CaregiverDashboard } from './pages/CaregiverDashboard';
import { CaregiverLogin } from './pages/CaregiverLogin';
import { SeniorDashboardPage } from './pages/SeniorDashboardPage';
import { SeniorDiary } from './pages/SeniorDiary';
import { SeniorDiaryTab } from './tabs/SeniorDiaryTab';
import { SeniorOverviewTab } from './tabs/SeniorOverviewTab';
import { SeniorPair } from './pages/SeniorPair';
import { SeniorRoutesTab } from './tabs/SeniorRoutesTab';
import { SeniorView } from './pages/SeniorView';

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<CaregiverLogin />} />
      <Route path="/senior" element={<SeniorView />} />
      <Route path="/senior/diary" element={<SeniorDiary />} />
      <Route path="/senior/pair/:token" element={<SeniorPair />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<CaregiverDashboard />} />
        <Route path="/dashboard/:seniorId" element={<SeniorDashboardPage />}>
          <Route index element={<SeniorOverviewTab />} />
          <Route path="routes" element={<SeniorRoutesTab />} />
          <Route path="diary" element={<SeniorDiaryTab />} />
        </Route>
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/routes" element={<Navigate to="/dashboard" replace />} />
        <Route path="/diary" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  );
}

export default App;
