import { Navigate, Route, Routes } from 'react-router';
import type { ReactNode } from 'react';
import { useAuth } from './auth';
import { Layout } from './components/Layout';
import { TopSwitcher } from './components/TopSwitcher';
import { Landing } from './pages/Landing';
import { ClientApp } from './pages/ClientApp';
import { Login } from './pages/Login';
import { Signup } from './pages/Signup';
import { Overview } from './pages/Overview';
import { Keys } from './pages/Keys';
import { Videos } from './pages/Videos';
import { StorageEngine } from './pages/StorageEngine';

// Pages for logged-in people only
function RequireLogin({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  return session ? <>{children}</> : <Navigate to="/platform/login" replace />;
}

// Login/Signup: if already logged in, go to the Cloud Platform dashboard
function GuestOnly({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  return session ? <Navigate to="/platform" replace /> : <>{children}</>;
}

export function App() {
  return (
    <div className="min-h-screen bg-black text-white">
      <TopSwitcher />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/client" element={<ClientApp />} />

        <Route path="/platform/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/platform/signup" element={<GuestOnly><Signup /></GuestOnly>} />

        <Route path="/platform" element={<RequireLogin><Layout /></RequireLogin>}>
          <Route index element={<Overview />} />
          <Route path="videos" element={<Videos />} />
          <Route path="keys" element={<Keys />} />
          <Route path="engine" element={<StorageEngine />} />
        </Route>

        {/* Friendly redirects for legacy paths */}
        <Route path="/login" element={<Navigate to="/platform/login" replace />} />
        <Route path="/signup" element={<Navigate to="/platform/signup" replace />} />
        <Route path="/videos" element={<Navigate to="/platform/videos" replace />} />
        <Route path="/keys" element={<Navigate to="/platform/keys" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
