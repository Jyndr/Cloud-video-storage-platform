import { Link } from 'react-router';
import { useAuth } from '../auth';
import { Button, Card } from '../components/ui';

export function Landing() {
  const { session } = useAuth();

  return (
    <div className="mx-auto max-w-5xl px-6 py-14">
      <div className="border-b border-neutral-800 pb-10">
        <p className="font-mono text-xs uppercase tracking-widest text-neutral-500">
          Interactive Distributed Systems Demo
        </p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight md:text-5xl">
          Two sides of a cloud video platform.
        </h1>
        <p className="mt-4 max-w-2xl text-base text-neutral-400">
          Like Cloudinary for video — explore both the <span className="text-white">Cloud Storage Platform</span>{' '}
          (where accounts, API keys, and 9 erasure-coded nodes live) and{' '}
          <span className="text-white">Your Backend / Client App</span> (a customer server that signs upload URLs and
          streams adaptive HLS).
        </p>
      </div>

      {/* How to test in 3 steps */}
      <div className="mt-10 grid gap-4 border border-neutral-800 bg-neutral-950 p-6 md:grid-cols-3">
        <div>
          <p className="font-mono text-xs text-neutral-500">STEP 01</p>
          <p className="mt-2 font-medium">Generate an API Key</p>
          <p className="mt-1 text-sm text-neutral-400">
            Open <strong className="text-white">Cloud Storage Platform</strong>, sign up (or use 1-Click Demo), go to{' '}
            <span className="font-mono text-neutral-200">API Keys</span>, create an{' '}
            <span className="font-mono text-neutral-200">upload</span> key, and copy the{' '}
            <span className="font-mono text-neutral-200">.env</span> block.
          </p>
        </div>
        <div>
          <p className="font-mono text-xs text-neutral-500">STEP 02</p>
          <p className="mt-2 font-medium">Paste into Your Backend</p>
          <p className="mt-1 text-sm text-neutral-400">
            Open <strong className="text-white">Your Backend (Client App)</strong> and paste{' '}
            <span className="font-mono text-neutral-200">CLOUD_NAME</span>,{' '}
            <span className="font-mono text-neutral-200">API_KEY</span>, and{' '}
            <span className="font-mono text-neutral-200">API_SECRET</span> into the server credentials panel.
          </p>
        </div>
        <div>
          <p className="font-mono text-xs text-neutral-500">STEP 03</p>
          <p className="mt-2 font-medium">Upload &amp; Stream Everywhere</p>
          <p className="mt-1 text-sm text-neutral-400">
            Upload any video (with Pause/Resume + SHA-256 chunks), watch <span className="font-mono text-neutral-200">ffmpeg</span>{' '}
            transcode 360p/720p/1080p across 9 nodes, and play it in both dashboards.
          </p>
        </div>
      </div>

      {/* Two Dashboard Entry Cards */}
      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <Card className="flex flex-col justify-between p-8">
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs uppercase tracking-widest text-neutral-500">Dashboard 01</span>
              <span className="border border-neutral-800 px-2 py-0.5 font-mono text-xs text-neutral-400">
                {session ? `Signed in: ${session.cloudName}` : 'Cloudinary-style Console'}
              </span>
            </div>
            <h2 className="mt-4 text-2xl font-semibold">Cloud Storage Platform</h2>
            <p className="mt-3 text-sm leading-relaxed text-neutral-400">
              Manage your cloud account, inspect the live 9-node cluster across Zones A/B/C, generate and revoke scoped
              API keys (<code className="text-neutral-200">upload</code>, <code className="text-neutral-200">read</code>,{' '}
              <code className="text-neutral-200">admin</code>), and browse transcoded HLS videos.
            </p>
          </div>
          <div className="mt-8">
            <Link to="/platform">
              <Button className="w-full py-3">
                {session ? 'Open Cloud Storage Platform →' : 'Start Here: Open Cloud Platform →'}
              </Button>
            </Link>
          </div>
        </Card>

        <Card className="flex flex-col justify-between p-8">
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs uppercase tracking-widest text-neutral-500">Dashboard 02</span>
              <span className="border border-neutral-800 px-2 py-0.5 font-mono text-xs text-neutral-400">
                Customer Server + App
              </span>
            </div>
            <h2 className="mt-4 text-2xl font-semibold">Your Backend (Client App)</h2>
            <p className="mt-3 text-sm leading-relaxed text-neutral-400">
              Simulates a developer&apos;s app server + browser uploader. Paste your API credentials from Dashboard 01,
              sign upload URLs via HMAC-SHA256, upload 10 MB chunks directly to the Gateway, and stream the resulting HLS
              video.
            </p>
          </div>
          <div className="mt-8">
            <Link to="/client">
              <Button variant="outline" className="w-full py-3">
                Open Your Backend (Client App) →
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
