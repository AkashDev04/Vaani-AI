import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import Layout from './components/Layout';
import AuthPage from './pages/AuthPage';
import Conversations from './pages/Conversations';
import Dashboard from './pages/Dashboard';
import Settings from './pages/Settings';
import ConversationDetail from './pages/ConversationDetail';
import NewRecording from './pages/NewRecording';
import { Planned } from './pages/Static';

function Protected() {
  const { user, loading } = useAuth();
  if (loading) return <p className="p-8 text-sm text-muted" aria-busy="true">Loading…</p>;
  return user ? <Layout /> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route element={<Protected />}>
        <Route index element={<Dashboard />} />
        <Route path="new" element={<NewRecording />} />
        <Route path="conversations" element={<Conversations />} />
        <Route path="conversations/:id" element={<ConversationDetail />} />
        <Route path="tasks" element={<Planned title="Tasks" phase={5}>Edit, assign and complete tasks, and see pending work across every conversation.</Planned>} />
        <Route path="decisions" element={<Planned title="Decisions" phase={4}>Every decision links to the exact transcript lines that support it.</Planned>} />
        <Route path="analytics" element={<Planned title="Analytics" phase={3}>Speaking time, percentages and a turn-by-turn timeline for each conversation.</Planned>} />
        <Route path="search" element={<Planned title="Search" phase={5}>Search transcripts, decisions and tasks across all conversations.</Planned>} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
