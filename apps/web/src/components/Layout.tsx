import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

const NAV = [
  ['/', 'Dashboard'], ['/new', 'New recording'], ['/conversations', 'Conversations'], ['/tasks', 'Tasks'],
  ['/decisions', 'Decisions'], ['/analytics', 'Analytics'], ['/search', 'Search'], ['/settings', 'Settings'],
] as const;

export default function Layout() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen md:grid md:grid-cols-[15rem_1fr]">
      <aside className="border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r">
        <div className="flex items-center justify-between px-5 py-4 md:block">
          <p className="font-display text-2xl font-bold tracking-tight">Vaani<span className="text-accent"> AI</span></p>
          <p className="truncate text-xs text-muted md:mt-1">{user?.name}</p>
        </div>
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
          {NAV.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === '/'}
              className={({ isActive }) =>
                `whitespace-nowrap rounded-md border-l-2 px-3 py-2 text-sm ${isActive ? 'border-accent bg-bg font-medium' : 'border-transparent text-muted hover:text-ink'}`}>
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="mx-auto w-full max-w-5xl px-5 py-8 md:px-10"><Outlet /></main>
    </div>
  );
}
