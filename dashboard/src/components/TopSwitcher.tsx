import { NavLink } from 'react-router';
import { Logo } from './ui';

export function TopSwitcher() {
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `px-3 py-1.5 font-mono text-xs transition ${
      isActive ? 'bg-white text-black' : 'text-neutral-400 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-800 bg-black/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3">
        <NavLink to="/" className="flex items-center gap-3">
          <Logo />
          <span className="hidden border border-neutral-800 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-neutral-500 sm:inline">
            9 nodes · 3 zones · 5+4 EC
          </span>
        </NavLink>

        <nav className="flex flex-wrap items-center gap-1 border border-neutral-800 p-1">
          <NavLink to="/" end className={linkClass}>
            00 · Guide
          </NavLink>
          <NavLink to="/platform" className={linkClass}>
            01 · Cloud Storage Platform
          </NavLink>
          <NavLink to="/client" className={linkClass}>
            02 · Your Backend (Client App)
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
