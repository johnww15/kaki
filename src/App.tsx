import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AlertsPage } from './pages/AlertsPage';
import { CaregiverDashboard } from './pages/CaregiverDashboard';
import { CaregiverLogin } from './pages/CaregiverLogin';
import { DiaryPage } from './pages/DiaryPage';
import { ElderDiary } from './pages/ElderDiary';
import { ElderPair } from './pages/ElderPair';
import { ElderView } from './pages/ElderView';
import { RoutesPage } from './pages/RoutesPage';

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
        <Route path="/routes" element={<RoutesPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/diary" element={<DiaryPage />} />
      </Route>
    </Routes>
  );
}

export default App;
