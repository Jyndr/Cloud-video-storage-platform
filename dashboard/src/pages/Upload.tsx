import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { API_BASE, api, playUrl, publicPlayUrl } from '../api';
import type { UploadStartResponse, UploadStatusResponse, UploadUrlResponse, VideoStatus } from '../api';
import { formatBytes } from '../format';
import { Button, Card, CopyButton, ErrorText, PageHeader, StatusBadge } from '../components/ui';
import { Player } from '../components/Player';

const PARALLEL = 3;
const RETRIES = 3;
const STORAGE_KEY = 'ourcloud.upload';

type ChunkState = 'idle' | 'sending' | 'done' | 'failed';
type ActiveUpload = UploadStartResponse & { fileName: string; fileSize: number };

async function sha256Hex(blob: Blob): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function Upload() {
  const [file, setFile] = useState<File | null>(null);
  const [upload, setUpload] = useState<ActiveUpload | null>(null);
  const [chunks, setChunks] = useState<ChunkState[]>([]);
  const [logs, setLogs] = useState<string[]>(['Choose a video file, then click Upload.']);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<'idle' | 'uploading' | 'paused' | 'processing' | 'ready' | 'failed'>('idle');
  const [videoStatus, setVideoStatus] = useState<VideoStatus | null>(null);
  const [renditions, setRenditions] = useState<string[]>([]);

  const fileRef = useRef<File | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const cancelledRef = useRef(false);

  const appendLog = (line: string) => setLogs((prev) => [...prev.slice(-80), line]);

  useEffect(() => {
    cancelledRef.current = false;
    return () => {
      cancelledRef.current = true;
      controllerRef.current?.abort();
    };
  }, []);

  // Check if there's an interrupted upload saved in sessionStorage
  const savedUpload = (() => {
    try {
      return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null') as ActiveUpload | null;
    } catch {
      return null;
    }
  })();

  function onPickFile(picked: File | null) {
    setFile(picked);
    fileRef.current = picked;
    setError('');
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
    while (!cancelledRef.current) {
      const res = await fetch(`${API_BASE}/uploads/${meta.cloudName}/${meta.publicId}`, {
        headers: { 'X-Upload-Token': meta.uploadToken },
      });
      const status = (await res.json()) as UploadStatusResponse;
      setVideoStatus(status.status);
      if (status.status !== last) {
        appendLog(`Status: ${status.status}`);
        last = status.status;
      }
      if (status.status === 'READY') {
        setRenditions(status.renditions || []);
        setPhase('ready');
        appendLog(`Ready! Qualities: ${(status.renditions || []).join(', ')}`);
        return;
      }
      if (status.status === 'FAILED') {
        setPhase('failed');
        setError(status.error || 'Transcoding failed');
        appendLog(`Processing failed: ${status.error || 'unknown error'}`);
        return;
      }
      await new Promise((r) => setTimeout(r, 2000));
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
      appendLog(`All chunks uploaded (${meta.publicId}) → sent for HLS transcoding`);
      sessionStorage.removeItem(STORAGE_KEY);
      setVideoStatus(body.status || 'UPLOADED');
      await waitUntilReady(meta);
    } else {
      setPhase('paused');
      appendLog(`Missing chunks: ${(body.missing || []).join(', ')} (click Resume)`);
    }
  }

  async function startUpload() {
    const targetFile = fileRef.current;
    if (!targetFile) return setError('Choose a video file first');

    setError('');
    setRenditions([]);
    setVideoStatus('UPLOADING');
    setLogs([`1. Requesting signed upload URL (${formatBytes(targetFile.size)})…`]);

    try {
      const permission = await api<UploadUrlResponse>('/videos/upload-url', {
        method: 'POST',
        body: { fileSize: targetFile.size },
      });

      appendLog(`2. Starting upload session (${permission.publicId})…`);
      const startRes = await fetch(permission.uploadUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ totalSize: targetFile.size }),
      });
      const started = await startRes.json();
      if (!startRes.ok) throw new Error(started.error || 'Failed to start upload');

      const meta: ActiveUpload = {
        ...(started as UploadStartResponse),
        fileName: targetFile.name,
        fileSize: targetFile.size,
      };
      setUpload(meta);
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(meta));
      setChunks(Array.from({ length: meta.totalChunks }, () => 'idle'));

      appendLog(`3. Uploading ${meta.totalChunks} chunks (${formatBytes(meta.chunkSize)} each, ${PARALLEL} parallel)…`);
      await runChunkQueue(meta, targetFile, [...Array(meta.totalChunks).keys()]);
    } catch (err) {
      setPhase('failed');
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
      appendLog(`Resuming: ${status.received.length} chunks received, ${status.missing.length} remaining`);
      await runChunkQueue(active, targetFile, status.missing);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const doneCount = chunks.filter((c) => c === 'done').length;
  const pct = chunks.length > 0 ? Math.round((doneCount / chunks.length) * 100) : 0;
  const canResume = phase === 'paused' || (!upload && Boolean(savedUpload));

  return (
    <>
      <PageHeader
        title="Upload Video"
        description="Chunked upload with SHA-256 verification, pause/resume, 3-zone replication, and 5+4 erasure-coded HLS."
        action={
          <Link to="/videos">
            <Button variant="outline">All Videos</Button>
          </Link>
        }
      />

      <ErrorText message={error} />

      <Card className="mt-4">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const dropped = e.dataTransfer.files?.[0] ?? null;
            if (dropped) onPickFile(dropped);
          }}
          className="border border-dashed border-neutral-700 p-8 text-center transition hover:border-white"
        >
          <input
            id="video-file-input"
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => onPickFile(e.target.files?.[0] ?? null)}
          />
          <label htmlFor="video-file-input" className="cursor-pointer block">
            <p className="text-base font-medium">
              {file ? file.name : 'Drop a video file here or click to browse'}
            </p>
            <p className="mt-2 font-mono text-xs text-neutral-500">
              {file ? `${formatBytes(file.size)} · ready to chunk & upload` : 'MP4, MOV, WebM, MKV · up to 2 GB'}
            </p>
          </label>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button disabled={!file || phase === 'uploading' || phase === 'processing'} onClick={startUpload}>
            {phase === 'uploading' ? 'Uploading…' : phase === 'processing' ? 'Transcoding…' : 'Upload'}
          </Button>
          <Button variant="outline" disabled={phase !== 'uploading'} onClick={pauseUpload}>
            Pause
          </Button>
          <Button variant="outline" disabled={!canResume || phase === 'uploading'} onClick={resumeUpload}>
            Resume
          </Button>

          {videoStatus && (
            <div className="ml-auto flex items-center gap-3">
              {upload && <code className="font-mono text-xs text-neutral-400">{upload.publicId}</code>}
              <StatusBadge status={videoStatus} />
            </div>
          )}
        </div>

        {/* Progress & Chunks */}
        {chunks.length > 0 && (
          <div className="mt-8 border-t border-neutral-800 pt-6">
            <div className="mb-2 flex items-center justify-between font-mono text-xs text-neutral-400">
              <span>Chunks ({doneCount}/{chunks.length})</span>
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
      </Card>

      {/* Embedded HLS Player when READY */}
      {phase === 'ready' && upload && (
        <Card className="mt-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-widest text-neutral-500">Adaptive HLS Stream Ready</p>
              <p className="mt-1 font-mono text-sm">{upload.publicId}</p>
            </div>
            <div className="flex items-center gap-4">
              {renditions.map((r) => (
                <span key={r} className="border border-neutral-800 px-2 py-0.5 font-mono text-xs text-neutral-300">
                  {r}
                </span>
              ))}
              <CopyButton text={publicPlayUrl(upload.cloudName, upload.publicId, 'master.m3u8')} />
            </div>
          </div>
          <div className="border border-neutral-800">
            <Player src={playUrl(upload.cloudName, upload.publicId, 'master.m3u8')} />
          </div>
        </Card>
      )}

      {/* Live pipeline log */}
      <div className="mt-6 border border-neutral-800 bg-neutral-950 p-4">
        <p className="mb-2 text-xs uppercase tracking-widest text-neutral-500">Pipeline log</p>
        <pre className="max-h-56 overflow-y-auto font-mono text-xs leading-relaxed text-neutral-300">
          {logs.join('\n')}
        </pre>
      </div>
    </>
  );
}
