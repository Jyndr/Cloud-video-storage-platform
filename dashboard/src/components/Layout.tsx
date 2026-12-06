import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../auth';

const links = [
  { to: '/platform', label: 'Overview', end: true },
  { to: '/platform/videos', label: 'Videos', end: false },
  { to: '/platform/keys', label: 'API Keys', end: false },
  { to: '/platform/engine', label: 'Storage Engine (Try)', end: false },
];

export function Layout() {
  const { session, logout } = useAuth();

  return (
    <div className="flex min-h-[calc(100vh-53px)] flex-col md:flex-row">
      {/* Mobile sub-navigation bar */}
      <div className="border-b border-neutral-800 bg-neutral-950 px-4 py-3 md:hidden">
        <div className="mb-2.5 flex items-center justify-between text-xs">
          <span className="truncate font-mono text-neutral-400">
            Cloud: <strong className="text-white">{session?.cloudName}</strong>
          </span>
          <button onClick={logout} className="text-neutral-400 transition hover:text-white">
            Log out →
          </button>
        </div>
        <nav className="flex flex-wrap gap-1.5">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                `border px-2.5 py-1.5 text-xs transition ${
                  isActive
                    ? 'border-white bg-white text-black'
                    : 'border-neutral-800 text-neutral-400 hover:text-white'
                }`
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
      </div>

      {/* Desktop sidebar */}
      <aside className="sticky top-[53px] hidden h-[calc(100vh-53px)] w-60 shrink-0 flex-col border-r border-neutral-800 p-6 md:flex">
        <p className="font-mono text-xs uppercase tracking-widest text-neutral-500">Cloud Console</p>

        <nav className="mt-6 space-y-1">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                `block px-3 py-2 text-sm transition ${isActive ? 'bg-white text-black' : 'text-neutral-400 hover:text-white'}`
              }
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto border-t border-neutral-800 pt-5">
          <p className="text-xs uppercase tracking-widest text-neutral-600">Cloud</p>
          <p className="mt-1 truncate font-mono text-sm">{session?.cloudName}</p>
          <button onClick={logout} className="mt-4 text-sm text-neutral-500 transition hover:text-white">
            Log out →
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 md:px-10 md:py-12">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
