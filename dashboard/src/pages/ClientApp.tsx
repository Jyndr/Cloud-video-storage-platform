import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { API_BASE, gatewayBase, playUrl, publicPlayUrl } from '../api';
import type { UploadStartResponse, UploadStatusResponse, VideoStatus } from '../api';
import { formatBytes } from '../format';
import { Button, Card, CopyButton, ErrorText, Input, PageHeader, StatusBadge } from '../components/ui';
import { Player } from '../components/Player';

const PARALLEL = 3;
const RETRIES = 3;
const UPLOAD_STORAGE_KEY = 'streamvault.client.upload';
const ENV_STORAGE_KEY = 'streamvault.client.env';

type ClientEnv = { cloudName: string; apiKey: string; apiSecret: string };
type ChunkState = 'idle' | 'sending' | 'done' | 'failed';
type ActiveUpload = UploadStartResponse & { fileName: string; fileSize: number };

function loadEnv(): ClientEnv {
  try {
    localStorage.removeItem('ourcloud.client.env');
    localStorage.removeItem('streamvault.client.env');
    const parsed = JSON.parse(sessionStorage.getItem(ENV_STORAGE_KEY) || 'null') as Partial<ClientEnv> | null;
    if (parsed) {
      return {
        cloudName: parsed.cloudName || '',
        apiKey: parsed.apiKey || '',
        apiSecret: parsed.apiSecret || '',
      };
    }
  } catch {
    /* ignore */
  }
  return { cloudName: '', apiKey: '', apiSecret: '' };
}

function newPublicId(prefix = 'vid') {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return `${prefix}_${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

async function sha256Hex(blob: Blob): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Mirrors sdk/index.js createSignature + createUploadUrl using browser WebCrypto HMAC-SHA256
async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function createSignedUploadUrl({
  cloudName,
  apiKey,
  apiSecret,
  publicId,
  maxBytes,
  expiresInSeconds = 3600,
}: ClientEnv & { publicId: string; maxBytes: number; expiresInSeconds?: number }) {
  const params: Record<string, string> = {
    cloud: cloudName.trim(),
    public_id: publicId,
    api_key: apiKey.trim(),
    max_bytes: String(maxBytes),
    expires: String(Math.floor(Date.now() / 1000) + expiresInSeconds),
  };
  const signable: Record<string, string> = { action: 'upload', ...params };
  const textToSign = Object.keys(signable)
    .sort()
    .map((k) => `${k}=${signable[k]}`)
    .join('&');
  const signature = await hmacSha256Hex(apiSecret.trim(), textToSign);
  const query = new URLSearchParams({ ...params, signature });
  return `${API_BASE}/uploads/start?${query}`;
}

export function ClientApp() {
  const [env, setEnv] = useState<ClientEnv>(loadEnv);
  const [envPaste, setEnvPaste] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);
  const [upload, setUpload] = useState<ActiveUpload | null>(null);
  const [chunks, setChunks] = useState<ChunkState[]>([]);
  const [logs, setLogs] = useState<string[]>([
    '1. Need API keys? Open StreamVault Cloud, log in, and create an upload key.',
    '2. Paste CLOUD_NAME, API_KEY, and API_SECRET on the left.',
    '3. Choose a video file and click Upload.',
  ]);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'paused' | 'processing' | 'ready' | 'failed'>('idle');
  const [videoStatus, setVideoStatus] = useState<VideoStatus | null>(null);
  const [renditions, setRenditions] = useState<string[]>([]);

  // Standalone Watch-by-ID player (like aman-demo/watch.html)
  const [watchCloud, setWatchCloud] = useState(() => loadEnv().cloudName);
  const [watchId, setWatchId] = useState('');
  const [activeWatch, setActiveWatch] = useState<{ cloud: string; id: string } | null>(null);

  const fileRef = useRef<File | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const cancelledRef = useRef(false);

  const appendLog = (line: string) => setLogs((prev) => [...prev.slice(-80), line]);

  useEffect(() => {
    sessionStorage.setItem(ENV_STORAGE_KEY, JSON.stringify(env));
  }, [env]);

  useEffect(() => {
    cancelledRef.current = false;
    return () => {
      cancelledRef.current = true;
      controllerRef.current?.abort();
    };
  }, []);

  const credentialsReady = Boolean(env.cloudName.trim() && env.apiKey.trim() && env.apiSecret.trim());

  const savedUpload = (() => {
    try {
      return JSON.parse(sessionStorage.getItem(UPLOAD_STORAGE_KEY) || 'null') as ActiveUpload | null;
    } catch {
      return null;
    }
  })();

  function parseEnvBlock(raw: string) {
    setEnvPaste(raw);
    const next = { ...env };
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).split('#')[0].trim().replace(/^['"]|['"]$/g, '');
      if (key === 'CLOUD_NAME') next.cloudName = val;
      if (key === 'API_KEY') next.apiKey = val;
      if (key === 'API_SECRET') next.apiSecret = val;
    }
    setEnv(next);
    if (next.cloudName && !watchCloud) setWatchCloud(next.cloudName);
  }

  function clearCredentials() {
    setEnv({ cloudName: '', apiKey: '', apiSecret: '' });
    setEnvPaste('');
    sessionStorage.removeItem(ENV_STORAGE_KEY);
  }

  function onPickFile(picked: File | null) {
    setFile(picked);
    fileRef.current = picked;
    setError('');
  }

  async function loadSampleVideo() {
    setError('');
    setLoadingSample(true);
    try {
      const res = await fetch('/sample-video.mp4');
      if (!res.ok) throw new Error('Could not load sample video');
      const blob = await res.blob();
      const sampleFile = new File([blob], 'jellyfish-1080p.mp4', { type: 'video/mp4' });
      onPickFile(sampleFile);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoadingSample(false);
    }
  }

  async function uploadSingleChunk(meta: ActiveUpload, targetFile: File, n: number, signal: AbortSignal) {
    const start = n * meta.chunkSize;
    const blob = targetFile.slice(start, Math.min(start + meta.chunkSize, targetFile.size));
    const checksum = await sha256Hex(blob);

    for (let attempt = 1; attempt <= RETRIES; attempt++) {
      if (signal.aborted) return;
      setChunks((prev) => prev.map((s, idx) => (idx === n ? 'sending' : s)));
      try {
        const res = await fetch(`${API_BASE}/uploads/${meta.cloudName}/${meta.publicId}/chunks/${n}`, {
          method: 'PUT',
          body: blob,
          headers: { 'X-Upload-Token': meta.uploadToken, 'X-Checksum-SHA256': checksum },
          signal,
        });
        if (res.ok) {
          setChunks((prev) => prev.map((s, idx) => (idx === n ? 'done' : s)));
          return;
        }
        const errBody = await res.json().catch(() => ({}));
        appendLog(`Chunk ${n}: ${res.status} ${errBody.error || 'failed'}`);
      } catch {
        if (signal.aborted) {
          setChunks((prev) => prev.map((s, idx) => (idx === n ? 'idle' : s)));
          return;
        }
        appendLog(`Chunk ${n}: network error (attempt ${attempt}/${RETRIES})`);
      }
    }
    setChunks((prev) => prev.map((s, idx) => (idx === n ? 'failed' : s)));
  }

  async function waitUntilReady(meta: ActiveUpload) {
    setPhase('processing');
    let last = '';
    let failures = 0;
    while (!cancelledRef.current) {
      try {
        const res = await fetch(`${API_BASE}/uploads/${meta.cloudName}/${meta.publicId}`, {
          headers: { 'X-Upload-Token': meta.uploadToken },
        });
        if (!res.ok) throw new Error(`Status check failed (${res.status})`);
        const status = (await res.json()) as UploadStatusResponse;
        failures = 0;
        setVideoStatus(status.status);
        if (status.status !== last) {
          appendLog(
            status.status === 'PROCESSING'
              ? 'Status: PROCESSING (transcoding HLS qualities — may take ~30s on free hosting)…'
              : `Status: ${status.status}`,
          );
          last = status.status;
        }
        if (status.status === 'READY') {
          setRenditions(status.renditions || []);
          setPhase('ready');
          setWatchCloud(meta.cloudName);
          setWatchId(meta.publicId);
          appendLog(`Ready! Qualities: ${(status.renditions || []).join(', ')}. Click "Play Video" below to watch.`);
          return;
        }
        if (status.status === 'FAILED') {
          setPhase('failed');
          setError(status.error || 'Transcoding failed');
          appendLog(`Processing failed: ${status.error || 'unknown error'}`);
          return;
        }
      } catch (err) {
        failures++;
        if (failures === 1 || failures % 5 === 0) {
          appendLog(`Waiting for server (${(err as Error).message}) — retrying…`);
        }
      }
      await new Promise((r) => setTimeout(r, 2500));
    }
  }

  async function runChunkQueue(meta: ActiveUpload, targetFile: File, list: number[]) {
    const controller = new AbortController();
    controllerRef.current = controller;
    setPhase('uploading');

    const queue = [...list];
    const worker = async () => {
      while (queue.length > 0 && !controller.signal.aborted) {
        const next = queue.shift();
        if (next !== undefined) await uploadSingleChunk(meta, targetFile, next, controller.signal);
      }
    };

    await Promise.all(Array.from({ length: PARALLEL }, worker));
    if (controller.signal.aborted || cancelledRef.current) return;

    const res = await fetch(`${API_BASE}/uploads/${meta.cloudName}/${meta.publicId}/complete`, {
      method: 'POST',
      headers: { 'X-Upload-Token': meta.uploadToken },
    });
    const body = await res.json().catch(() => ({}));

    if (res.ok) {
      appendLog(`All chunks received (${meta.publicId}) → sent to processing worker`);
      sessionStorage.removeItem(UPLOAD_STORAGE_KEY);
      setVideoStatus(body.status || 'UPLOADED');
      await waitUntilReady(meta);
    } else {
      setPhase('paused');
      appendLog(`Missing chunks: ${(body.missing || []).join(', ')} (click Resume)`);
    }
  }

  async function startUpload() {
    const targetFile = fileRef.current;
    if (!credentialsReady) return setError('Paste your CLOUD_NAME, API_KEY, and API_SECRET first');
    if (!targetFile) return setError('Choose a video file first');

    setError('');
    setRenditions([]);
    setVideoStatus('UPLOADING');

    const publicId = newPublicId();
    setLogs([`1. Your App Server signs upload URL for ${publicId} (${formatBytes(targetFile.size)}) using HMAC-SHA256…`]);

    try {
      const signedUrl = await createSignedUploadUrl({
        ...env,
        publicId,
        maxBytes: targetFile.size,
      });

      appendLog(`2. Calling Gateway POST /uploads/start (Gateway verifies API key + HMAC signature)…`);
      const startRes = await fetch(signedUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ totalSize: targetFile.size }),
      });
      const started = await startRes.json();
      if (!startRes.ok) throw new Error(started.error || `Gateway rejected START (${startRes.status})`);

      const meta: ActiveUpload = {
        ...(started as UploadStartResponse),
        fileName: targetFile.name,
        fileSize: targetFile.size,
      };
      setUpload(meta);
      sessionStorage.setItem(UPLOAD_STORAGE_KEY, JSON.stringify(meta));
      setChunks(Array.from({ length: meta.totalChunks }, () => 'idle'));

      appendLog(`3. Signature verified! Streaming ${meta.totalChunks} chunks (${formatBytes(meta.chunkSize)} each)…`);
      await runChunkQueue(meta, targetFile, [...Array(meta.totalChunks).keys()]);
    } catch (err) {
      setPhase('failed');
      setVideoStatus('FAILED');
      setError((err as Error).message);
    }
  }

  function pauseUpload() {
    controllerRef.current?.abort();
    setPhase('paused');
    appendLog('Paused: in-flight chunks cancelled.');
  }

  async function resumeUpload() {
    setError('');
    let active = upload;
    const targetFile = fileRef.current;

    if (!active) {
      if (!savedUpload) return setError('Nothing to resume');
      if (!targetFile || targetFile.size !== savedUpload.fileSize) {
        return setError(`Select the same file to resume: ${savedUpload.fileName}`);
      }
      active = savedUpload;
      setUpload(active);
    }
    if (!targetFile) return setError('Select the video file first');

    try {
      const res = await fetch(`${API_BASE}/uploads/${active.cloudName}/${active.publicId}`, {
        headers: { 'X-Upload-Token': active.uploadToken },
      });
      const status = (await res.json()) as UploadStatusResponse & { error?: string };
      if (!res.ok) throw new Error(status.error || 'Cannot resume upload');

      const receivedSet = new Set(status.received);
      setChunks(Array.from({ length: active.totalChunks }, (_, i) => (receivedSet.has(i) ? 'done' : 'idle')));
      appendLog(`Resuming: ${status.received.length} chunks on server, sending ${status.missing.length} missing`);
      await runChunkQueue(active, targetFile, status.missing);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const doneCount = chunks.filter((c) => c === 'done').length;
  const pct = chunks.length > 0 ? Math.round((doneCount / chunks.length) * 100) : 0;
  const canResume = phase === 'paused' || (!upload && Boolean(savedUpload));

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-12">
      <PageHeader
        title="Your App Server"
        description="Upload a video from your own server to StreamVault Cloud using your API credentials, then play it below."
        action={
          <Link to="/platform/keys">
            <Button variant="outline">Get API Key in StreamVault Cloud →</Button>
          </Link>
        }
      />

      {/* Step-by-step instructions */}
      <div className="mb-8 grid gap-4 border border-neutral-800 bg-neutral-950 p-5 text-sm md:grid-cols-3">
        <div>
          <span className="font-mono text-xs text-neutral-500">STEP 1</span>
          <p className="mt-1 text-neutral-300">
            Go to{' '}
            <Link to="/platform/keys" className="text-white underline underline-offset-4">
              StreamVault Cloud → API Keys
            </Link>
            , log in, and generate an <code className="font-mono text-white">upload</code> key.
          </p>
        </div>
        <div>
          <span className="font-mono text-xs text-neutral-500">STEP 2</span>
          <p className="mt-1 text-neutral-300">
            Copy the <code className="font-mono text-white">.env</code> block and paste it into{' '}
            <strong className="text-white">Your Server Credentials</strong> below.
          </p>
        </div>
        <div>
          <span className="font-mono text-xs text-neutral-500">STEP 3</span>
          <p className="mt-1 text-neutral-300">
            Upload your video, wait for it to become ready, and play it here or in{' '}
            <Link to="/platform/videos" className="text-white underline underline-offset-4">
              StreamVault Cloud → Videos
            </Link>
            .
          </p>
        </div>
      </div>

      <ErrorText message={error} />

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        {/* Left: Your Server Credentials */}
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-widest text-neutral-500">Your Server Credentials (.env)</p>
            {credentialsReady && (
              <button
                type="button"
                onClick={clearCredentials}
                className="font-mono text-xs text-neutral-500 hover:text-white"
              >
                Clear
              </button>
            )}
          </div>
          <p className="mt-2 break-all text-xs text-neutral-500">
            StreamVault Cloud URL: <code className="font-mono text-neutral-300">{gatewayBase()}</code>
          </p>

          <label className="mt-5 block">
            <span className="text-xs uppercase tracking-widest text-neutral-500">Paste .env from StreamVault Cloud</span>
            <textarea
              rows={3}
              value={envPaste}
              onChange={(e) => parseEnvBlock(e.target.value)}
              placeholder={'CLOUD_NAME=...\nAPI_KEY=ak_...\nAPI_SECRET=sk_...'}
              className="mt-2 w-full border border-neutral-800 bg-black p-2.5 font-mono text-xs text-white outline-none placeholder:text-neutral-700 focus:border-white"
            />
          </label>

          <div className="mt-5 space-y-4">
            <Input
              label="CLOUD_NAME"
              name="sv_cloud_name"
              autoComplete="off"
              placeholder="your-cloud"
              value={env.cloudName}
              onChange={(e) => setEnv({ ...env, cloudName: e.target.value })}
            />
            <Input
              label="API_KEY"
              name="sv_api_key"
              autoComplete="off"
              placeholder="ak_..."
              value={env.apiKey}
              onChange={(e) => setEnv({ ...env, apiKey: e.target.value })}
            />
            <Input
              label="API_SECRET"
              name="sv_api_secret"
              type="password"
              autoComplete="new-password"
              placeholder="sk_..."
              value={env.apiSecret}
              onChange={(e) => setEnv({ ...env, apiSecret: e.target.value })}
              hint="Used by your server to sign the upload request before sending the file to StreamVault Cloud."
            />
          </div>
        </Card>

        {/* Right: Browser Uploader */}
        <Card className="lg:col-span-3">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase tracking-widest text-neutral-500">Upload a Video</p>
            {videoStatus && <StatusBadge status={videoStatus} />}
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const dropped = e.dataTransfer.files?.[0] ?? null;
              if (dropped) onPickFile(dropped);
            }}
            className="mt-4 border border-dashed border-neutral-700 p-8 text-center transition hover:border-white"
          >
            <input
              id="client-video-input"
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
            />
            <label htmlFor="client-video-input" className="block cursor-pointer">
              <p className="text-base font-medium">
                {file ? file.name : 'Drop a video file here or click to browse'}
              </p>
              <p className="mt-2 font-mono text-xs text-neutral-500">
                {file
                  ? `${formatBytes(file.size)} · chunked upload with SHA-256`
                  : 'MP4, MOV, WebM, MKV · recommended 5–30 MB for fast transcoding'}
              </p>
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-neutral-500">No video handy?</span>
            <Button type="button" variant="ghost" disabled={loadingSample || phase === 'uploading'} onClick={loadSampleVideo} className="px-2 py-1 text-xs underline underline-offset-4">
              {loadingSample ? 'Loading sample…' : 'Use built-in 1080p Jellyfish sample (6.8 MB)'}
            </Button>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button
              disabled={!credentialsReady || !file || phase === 'uploading' || phase === 'processing'}
              onClick={startUpload}
            >
              {phase === 'uploading' ? 'Uploading…' : phase === 'processing' ? 'Processing…' : 'Upload Video'}
            </Button>
            <Button variant="outline" disabled={phase !== 'uploading'} onClick={pauseUpload}>
              Pause
            </Button>
            <Button variant="outline" disabled={!canResume || phase === 'uploading'} onClick={resumeUpload}>
              Resume
            </Button>
            {!credentialsReady && (
              <span className="font-mono text-xs text-neutral-500">← Paste API credentials first</span>
            )}
          </div>

          {chunks.length > 0 && (
            <div className="mt-6 border-t border-neutral-800 pt-5">
              <div className="mb-2 flex items-center justify-between font-mono text-xs text-neutral-400">
                <span>
                  {upload?.publicId} · Chunks ({doneCount}/{chunks.length})
                </span>
                <span>{pct}%</span>
              </div>
              <div className="h-2 w-full bg-neutral-900">
                <div className="h-full bg-white transition-all" style={{ width: `${pct}%` }} />
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {chunks.map((state, i) => {
                  const style = {
                    idle: 'border-neutral-800 text-neutral-600',
                    sending: 'border-white text-white animate-pulse',
                    done: 'border-white bg-white text-black',
                    failed: 'border-dashed border-white text-white',
                  }[state];
                  return (
                    <div
                      key={i}
                      title={`Chunk ${i}: ${state}`}
                      className={`flex h-7 w-7 items-center justify-center border font-mono text-[11px] ${style}`}
                    >
                      {i}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pipeline Log */}
          <div className="mt-6 border border-neutral-800 bg-neutral-950 p-4">
            <p className="mb-2 text-xs uppercase tracking-widest text-neutral-500">Live Request &amp; Pipeline Log</p>
            <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-neutral-300">
              {logs.join('\n')}
            </pre>
          </div>
        </Card>
      </div>

      {/* Watch Player (user chooses when to play) */}
      <Card className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-neutral-500">Play Video</p>
            <p className="mt-1 text-sm text-neutral-400">
              {phase === 'ready' && watchId
                ? `Video ${watchId} is ready. Click Play Video below to watch it.`
                : 'Enter a Cloud name and Public ID (or upload a video above) and click Play Video.'}
            </p>
          </div>
          {(activeWatch || (phase === 'ready' && watchId)) && (
            <div className="flex items-center gap-3">
              {renditions.map((r) => (
                <span key={r} className="border border-neutral-800 px-2 py-0.5 font-mono text-xs text-neutral-300">
                  {r}
                </span>
              ))}
              <CopyButton
                text={publicPlayUrl(
                  activeWatch ? activeWatch.cloud : watchCloud,
                  activeWatch ? activeWatch.id : watchId,
                  'master.m3u8',
                )}
              />
              <Link to="/platform/videos">
                <Button variant="outline">See in StreamVault Cloud →</Button>
              </Link>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (watchCloud.trim() && watchId.trim()) {
              setActiveWatch({ cloud: watchCloud.trim(), id: watchId.trim() });
            }
          }}
          className="mt-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
        >
          <Input
            label="Cloud name"
            placeholder="your-cloud"
            value={watchCloud}
            onChange={(e) => setWatchCloud(e.target.value)}
          />
          <Input
            label="Public ID"
            placeholder="vid_..."
            value={watchId}
            onChange={(e) => setWatchId(e.target.value)}
          />
          <div className="flex items-end">
            <Button type="submit" disabled={!watchCloud.trim() || !watchId.trim()} className="w-full py-2.5">
              Play Video
            </Button>
          </div>
        </form>

        {activeWatch && (
          <div className="mt-6 border border-neutral-800">
            <Player src={playUrl(activeWatch.cloud, activeWatch.id, 'master.m3u8')} autoPlay={false} />
          </div>
        )}
      </Card>
    </div>
  );
}
