import { Link } from 'react-router';
import { useAuth } from '../auth';
import { Button, Card } from '../components/ui';

export function Landing() {
  const { session } = useAuth();

  return (
    <div className="mx-auto max-w-5xl px-6 py-14">
      <div className="border-b border-neutral-800 pb-8">
        <h1 className="text-4xl font-semibold tracking-tight">
          Upload videos from Your Backend to Our Backend.
        </h1>
        <p className="mt-3 max-w-2xl text-sm text-neutral-400">
          This project has two sides: <strong className="text-white">Our Backend</strong> (our cloud video storage
          platform, like Cloudinary) and <strong className="text-white">Your Backend</strong> (your own app server
          uploading and playing videos).
        </p>
      </div>

      {/* Simple 3-step flow */}
      <div className="mt-8 grid gap-4 border border-neutral-800 bg-neutral-950 p-6 md:grid-cols-3">
        <div>
          <p className="font-mono text-xs text-neutral-500">STEP 1</p>
          <p className="mt-2 font-medium">Open Our Backend</p>
          <p className="mt-1 text-sm text-neutral-400">
            Sign up or log in to our cloud storage platform, go to <span className="font-mono text-white">API Keys</span>,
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
          <p className="mt-2 font-medium">Upload &amp; play in Your Backend</p>
          <p className="mt-1 text-sm text-neutral-400">
            Open <strong className="text-white">Your Backend</strong>, paste your API credentials, upload any video to
            our server, and watch it play.
          </p>
        </div>
      </div>

      {/* Two options */}
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <Card className="flex flex-col justify-between p-8">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-neutral-500">Option 1</p>
            <h2 className="mt-3 text-2xl font-semibold">Our Backend</h2>
            <p className="mt-2 text-sm text-neutral-400">
              Our cloud video storage platform. Create your cloud account, generate API keys, view uploaded videos, and
              check the 9 storage nodes.
            </p>
          </div>
          <div className="mt-8">
            <Link to="/platform">
              <Button className="w-full py-3">
                {session ? `Open Our Backend (${session.cloudName}) →` : 'Go to Our Backend (Login / Sign Up) →'}
              </Button>
            </Link>
          </div>
        </Card>

        <Card className="flex flex-col justify-between p-8">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-neutral-500">Option 2</p>
            <h2 className="mt-3 text-2xl font-semibold">Your Backend</h2>
            <p className="mt-2 text-sm text-neutral-400">
              Your own app server. Paste the API credentials you got from Our Backend, upload a video to our server, and
              play the stream.
            </p>
          </div>
          <div className="mt-8">
            <Link to="/client">
              <Button variant="outline" className="w-full py-3">
                Go to Your Backend (Paste API &amp; Upload) →
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
