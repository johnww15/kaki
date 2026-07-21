import { useAuth } from '../lib/AuthContext';

export function CaregiverDashboard() {
  const { session, signOut } = useAuth();

  return (
    <section id="dashboard">
      <h1>Caregiver dashboard</h1>
      <p>Signed in as {session?.user.email}</p>
      <button type="button" onClick={signOut}>
        Sign out
      </button>
      <p>Route notes, pairing, and alerts land here next.</p>
    </section>
  );
}
