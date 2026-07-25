import { CaregiverLayout } from '../components/CaregiverLayout';

export function AlertsPage() {
  return (
    <CaregiverLayout active="alerts">
      <div className="page-header">
        <h1>Alerts</h1>
        <p>Tier 2 quiet alerts land here next.</p>
      </div>
    </CaregiverLayout>
  );
}
