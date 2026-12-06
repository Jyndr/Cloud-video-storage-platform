import { Link } from 'react-router';
import { useAuth } from '../auth';
import { Button, Card } from '../components/ui';

export function Landing() {
  const { session } = useAuth();

  return (
    <div className="mx-auto max-w-5xl px-6 py-14">
      <div className="border-b border-neutral-800 pb-8">
        <h1 className="text-4xl font-semibold tracking-tight">
          Cloud Video Storage &amp; Streaming
        </h1>
        <p className="mt-3 max-w-2xl text-sm text-neutral-400">
          Explore both sides of the platform: <strong className="text-white">StreamVault Cloud</strong> (Cloudinary-style
          video storage &amp; API keys) and <strong className="text-white">Your App Server</strong> (your own backend
          uploading and streaming videos).
        </p>
      </div>

      {/* Simple 4-step flow */}
      <div className="mt-8 grid gap-4 border border-neutral-800 bg-neutral-950 p-6 md:grid-cols-4">
        <div>
          <p className="font-mono text-xs text-neutral-500">STEP 1</p>
          <p className="mt-2 font-medium">Open StreamVault Cloud</p>
          <p className="mt-1 text-sm text-neutral-400">
            Sign up or log in to the cloud storage platform, go to <span className="font-mono text-white">API Keys</span>,
            and create an <span className="font-mono text-white">upload</span> key.
          </p>
        </div>
        <div>
          <p className="font-mono text-xs text-neutral-500">STEP 2</p>
          <p className="mt-2 font-medium">Copy your API credentials</p>
          <p className="mt-1 text-sm text-neutral-400">
            Copy your <span className="font-mono text-white">CLOUD_NAME</span>,{' '}
            <span className="font-mono text-white">API_KEY</span>, and{' '}
            <span className="font-mono text-white">API_SECRET</span>, then come back here.
          </p>
        </div>
        <div>
          <p className="font-mono text-xs text-neutral-500">STEP 3</p>
          <p className="mt-2 font-medium">Upload &amp; play</p>
          <p className="mt-1 text-sm text-neutral-400">
            Open <strong className="text-white">Your App Server</strong>, paste your credentials, upload a video (or use
            our built-in 720p sample), and play it.
          </p>
        </div>
        <div>
          <p className="font-mono text-xs text-neutral-500">STEP 4</p>
          <p className="mt-2 font-medium">Break the cluster</p>
          <p className="mt-1 text-sm text-neutral-400">
            Open <span className="font-mono text-white">Storage Engine</span> in StreamVault Cloud, kill up to 4 of 9
            nodes, and watch playback still work.
          </p>
        </div>
      </div>

      {/* Two options */}
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <Card className="flex flex-col justify-between p-8">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-neutral-500">Cloud Storage Platform</p>
            <h2 className="mt-3 text-2xl font-semibold">StreamVault Cloud</h2>
            <p className="mt-2 text-sm text-neutral-400">
              Like Cloudinary for video. Create your cloud account, generate API keys, and manage uploaded videos.
            </p>
          </div>
          <div className="mt-8">
            <Link to="/platform">
              <Button className="w-full py-3">
                {session
                  ? `Open StreamVault Cloud (${session.cloudName}) →`
                  : 'Go to StreamVault Cloud (Login / Sign Up) →'}
              </Button>
            </Link>
          </div>
        </Card>

        <Card className="flex flex-col justify-between p-8">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-neutral-500">Customer Server + Uploader</p>
            <h2 className="mt-3 text-2xl font-semibold">Your App Server</h2>
            <p className="mt-2 text-sm text-neutral-400">
              Your own backend &amp; client app. Paste the API credentials from StreamVault Cloud, upload a video, and
              stream it.
            </p>
          </div>
          <div className="mt-8">
            <Link to="/client">
              <Button variant="outline" className="w-full py-3">
                Go to Your App Server (Paste API &amp; Upload) →
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
