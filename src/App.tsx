import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { CaregiverDashboard } from './pages/CaregiverDashboard';
import { CaregiverLogin } from './pages/CaregiverLogin';
import { ElderPair } from './pages/ElderPair';
import { ElderView } from './pages/ElderView';

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<CaregiverLogin />} />
      <Route path="/elder" element={<ElderView />} />
      <Route path="/elder/pair/:token" element={<ElderPair />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<CaregiverDashboard />} />
      </Route>
    </Routes>
  );
}

export default App;
