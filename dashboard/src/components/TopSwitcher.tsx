import { NavLink } from 'react-router';
import { Logo } from './ui';

export function TopSwitcher() {
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `px-2.5 py-1.5 font-mono text-[11px] sm:px-3 sm:text-xs transition whitespace-nowrap ${
      isActive ? 'bg-white text-black' : 'text-neutral-400 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-800 bg-black/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6 sm:py-3">
        <NavLink to="/" className="flex items-center gap-3">
          <Logo />
        </NavLink>

        <nav className="flex flex-wrap items-center gap-1 border border-neutral-800 p-1">
          <NavLink to="/" end className={linkClass}>
            Guide
          </NavLink>
          <NavLink to="/platform" className={linkClass}>
            StreamVault Cloud
          </NavLink>
          <NavLink to="/client" className={linkClass}>
            Your App Server
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
