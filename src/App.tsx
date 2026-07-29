import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AlertsPage } from './pages/AlertsPage';
import { CaregiverDashboard } from './pages/CaregiverDashboard';
import { CaregiverLogin } from './pages/CaregiverLogin';
import { ElderDashboardPage } from './pages/ElderDashboardPage';
import { ElderDiary } from './pages/ElderDiary';
import { ElderDiaryTab } from './pages/ElderDiaryTab';
import { ElderOverviewTab } from './pages/ElderOverviewTab';
import { ElderPair } from './pages/ElderPair';
import { ElderRoutesTab } from './pages/ElderRoutesTab';
import { ElderView } from './pages/ElderView';

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<CaregiverLogin />} />
      <Route path="/elder" element={<ElderView />} />
      <Route path="/elder/diary" element={<ElderDiary />} />
      <Route path="/elder/pair/:token" element={<ElderPair />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<CaregiverDashboard />} />
        <Route path="/dashboard/:elderId" element={<ElderDashboardPage />}>
          <Route index element={<ElderOverviewTab />} />
          <Route path="routes" element={<ElderRoutesTab />} />
          <Route path="diary" element={<ElderDiaryTab />} />
        </Route>
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/routes" element={<Navigate to="/dashboard" replace />} />
        <Route path="/diary" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  );
}

export default App;
