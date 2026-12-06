import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, playUrl } from '../api';
import type { ClusterEvent, ClusterNode, ClusterStatusResponse, VideoLayoutResponse, VideoRow } from '../api';
import { useAuth } from '../auth';
import { formatBytes } from '../format';
import { Button, Card, ErrorText } from '../components/ui';
import { Player } from '../components/Player';

const ZONES = ['A', 'B', 'C'];

function WikiLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-white underline decoration-neutral-500 underline-offset-4 transition hover:decoration-white"
    >
      {children}
    </a>
  );
}

export function StorageEngine() {
  const { session } = useAuth();
  const cloud = session?.cloudName ?? '';

  const [nodes, setNodes] = useState<ClusterNode[]>([]);
  const [events, setEvents] = useState<ClusterEvent[]>([]);
  const [videos, setVideos] = useState<VideoRow[]>([]);
  const [selectedVideo, setSelectedVideo] = useState('');
  const [layout, setLayout] = useState<VideoLayoutResponse | null>(null);
  const [showPlayer, setShowPlayer] = useState(false);
  const [busyNode, setBusyNode] = useState<string | null>(null);
  const [error, setError] = useState('');

  const fetchCluster = useCallback(async () => {
    const data = await api<ClusterStatusResponse>('/cluster/status');
    setNodes(data.nodes);
    setEvents(data.events);
  }, []);

  const fetchLayout = useCallback(async (publicId: string) => {
    if (!publicId) {
      setLayout(null);
      return;
    }
    const data = await api<VideoLayoutResponse>(`/cluster/videos/${publicId}/layout`);
    setLayout(data);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api<ClusterStatusResponse>('/cluster/status'), api<VideoRow[]>('/videos')])
      .then(([clusterData, videoList]) => {
        if (!active) return;
        setNodes(clusterData.nodes);
        setEvents(clusterData.events);
        const ready = videoList.filter((v) => v.status === 'READY');
        setVideos(ready);
        setSelectedVideo((prev) => (prev && ready.some((v) => v.publicId === prev) ? prev : ready[0]?.publicId ?? ''));
      })
      .catch((err) => {
        if (active) setError((err as Error).message);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!selectedVideo) return;
    api<VideoLayoutResponse>(`/cluster/videos/${selectedVideo}/layout`)
      .then((data) => {
        if (active) setLayout(data);
      })
      .catch((err) => {
        if (active) setError((err as Error).message);
      });
    return () => {
      active = false;
    };
  }, [selectedVideo]);

  // Poll live status & self-healing activity every 2 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      fetchCluster().catch(() => {});
      if (selectedVideo) fetchLayout(selectedVideo).catch(() => {});
    }, 2000);
    return () => clearInterval(timer);
  }, [fetchCluster, fetchLayout, selectedVideo]);

  async function toggleNode(node: ClusterNode) {
    setError('');
    setBusyNode(node.id);
    try {
      const action = node.offline ? 'revive' : 'kill';
      await api(`/cluster/nodes/${node.id}/${action}`, { method: 'POST' });
      await fetchCluster();
      if (selectedVideo) await fetchLayout(selectedVideo);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyNode(null);
    }
  }

  async function reviveAll() {
    setError('');
    setBusyNode('ALL');
    try {
      await api('/cluster/nodes/revive-all', { method: 'POST' });
      await fetchCluster();
      if (selectedVideo) await fetchLayout(selectedVideo);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyNode(null);
    }
  }

  const aliveCount = nodes.filter((n) => n.alive).length;
  const offlineMap = new Map(nodes.map((n) => [n.id, !n.alive]));
  const canPlay = aliveCount >= 5;
  const safeFailuresLeft = Math.max(0, aliveCount - 5);

  return (
    <>
      <div className="mb-8 flex flex-col gap-4 border-b border-neutral-800 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Storage Engine</h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-neutral-400">
            Your video is split into small{' '}
            <WikiLink href="https://en.wikipedia.org/wiki/Chunking_(computing)">chunks</WikiLink> and stored across 9
            different storage servers in 3 zones using{' '}
            <WikiLink href="https://en.wikipedia.org/wiki/Erasure_code">erasure coding</WikiLink> (
            <WikiLink href="https://en.wikipedia.org/wiki/Reed%E2%80%93Solomon_error_correction">
              Reed–Solomon
            </WikiLink>
            ),{' '}
            <WikiLink href="https://en.wikipedia.org/wiki/Replication_(computing)">replication</WikiLink>, and{' '}
            <WikiLink href="https://en.wikipedia.org/wiki/HTTP_Live_Streaming">adaptive HLS streaming</WikiLink>. Even if
            up to 4 servers go down at once, your video still plays and{' '}
            <WikiLink href="https://en.wikipedia.org/wiki/Self-healing_(software)">self-heals</WikiLink> automatically.
          </p>
        </div>
        <Button variant="outline" disabled={busyNode !== null} onClick={reviveAll} className="shrink-0">
          Turn On All Servers
        </Button>
      </div>

      <ErrorText message={error} />

      {/* Simple Summary */}
      <div className="grid grid-cols-1 border border-neutral-800 md:grid-cols-3">
        <div className="border-b border-neutral-800 p-5 md:border-b-0 md:border-r">
          <p className="text-xs uppercase tracking-widest text-neutral-500">Servers Online</p>
          <p className="mt-2 font-mono text-3xl">
            {aliveCount} / {nodes.length || 9}
          </p>
          <p className="mt-1 text-xs text-neutral-500">storage servers running across 3 zones</p>
        </div>
        <div className="border-b border-neutral-800 p-5 md:border-b-0 md:border-r">
          <p className="text-xs uppercase tracking-widest text-neutral-500">Protection Rule</p>
          <p className="mt-2 font-mono text-2xl">Any 5 of 9</p>
          <p className="mt-1 text-xs text-neutral-500">5 data pieces + 4 backup pieces per video part</p>
        </div>
        <div className="p-5">
          <p className="text-xs uppercase tracking-widest text-neutral-500">Video Playback</p>
          <p className="mt-2 font-mono text-lg">
            {aliveCount === 9
              ? 'Healthy — all servers up'
              : canPlay
                ? `Working (${safeFailuresLeft} more can fail)`
                : 'Paused — under 5 servers online'}
          </p>
          <p className="mt-1 text-xs text-neutral-500">Try turning off 1–4 servers below, then play your video.</p>
        </div>
      </div>

      {/* 9 Storage Servers */}
      <div className="mt-8 grid gap-6 md:grid-cols-3">
        {ZONES.map((zone) => {
          const zoneNodes = nodes.filter((n) => n.zone === zone);
          return (
            <Card key={zone}>
              <p className="mb-4 font-mono text-xs uppercase tracking-widest text-neutral-500">Zone {zone}</p>
              <div className="space-y-3">
                {zoneNodes.map((node) => (
                  <div
                    key={node.id}
                    className={`flex items-center justify-between border p-3 ${
                      node.alive ? 'border-neutral-800 bg-black' : 'border-dashed border-neutral-600 bg-neutral-950'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2 font-mono text-sm">
                        <span className={`h-2 w-2 rounded-full ${node.alive ? 'bg-white' : 'bg-neutral-700'}`} />
                        <span>Server {node.id}</span>
                        <span className="text-xs text-neutral-500">{node.alive ? 'Online' : 'Offline'}</span>
                      </div>
                      <p className="mt-1 font-mono text-xs text-neutral-500">{formatBytes(node.usedBytes)} stored</p>
                    </div>

                    {node.controllable && (
                      <Button
                        variant={node.alive ? 'outline' : 'solid'}
                        disabled={busyNode !== null}
                        onClick={() => toggleNode(node)}
                        className="px-3 py-1.5 text-xs"
                      >
                        {busyNode === node.id ? '…' : node.alive ? 'Turn Off' : 'Turn On'}
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Where your video lives + test player */}
      <Card className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-neutral-500">Where Your Video Is Stored</p>
            <p className="mt-1 text-sm text-neutral-400">
              Each video part is split into 9 pieces across servers. Turn off up to 4 servers above and click Open
              Player to watch it rebuild missing pieces on the fly.
            </p>
          </div>

          {videos.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={selectedVideo}
                onChange={(e) => {
                  setSelectedVideo(e.target.value);
                  setShowPlayer(false);
                }}
                className="w-full max-w-full border border-neutral-800 bg-black px-3 py-2 font-mono text-xs text-white outline-none focus:border-white sm:w-auto"
              >
                {videos.map((v) => (
                  <option key={v.publicId} value={v.publicId}>
                    {v.publicId} ({v.qualities.join(', ')})
                  </option>
                ))}
              </select>
              <Button variant="outline" onClick={() => setShowPlayer((p) => !p)}>
                {showPlayer ? 'Hide Player' : 'Open Player'}
              </Button>
            </div>
          )}
        </div>

        {videos.length === 0 && (
          <div className="mt-6 border border-dashed border-neutral-800 p-8 text-center text-sm text-neutral-500">
            No ready videos yet. Upload a video in{' '}
            <Link to="/client" className="text-white underline underline-offset-4">
              Your App Server
            </Link>{' '}
            first, then come back here to see how it is distributed across the 9 servers.
          </div>
        )}

        {showPlayer && selectedVideo && (
          <div className="mt-6 border border-neutral-800">
            <Player src={playUrl(cloud, selectedVideo, 'master.m3u8')} autoPlay={false} />
          </div>
        )}

        {layout && layout.parts.length > 0 && (
          <div className="mt-6 space-y-3">
            {layout.parts.slice(0, 4).map((part) => (
              <div key={part.name} className="border border-neutral-800 bg-neutral-950 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                  <span className="text-white">{part.name}</span>
                  <span className="text-neutral-500">Segments: {part.segments.join(', ')}</span>
                </div>
                {part.scheme === 'ec' && (
                  <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-9">
                    {part.pieces.map((p) => {
                      const missing = !p.node || offlineMap.get(p.node);
                      const role = p.index < 5 ? 'Data' : 'Backup';
                      return (
                        <div
                          key={p.index}
                          className={`border px-2 py-1.5 font-mono text-[11px] ${
                            missing
                              ? 'border-dashed border-white text-neutral-400'
                              : 'border-neutral-800 bg-black text-neutral-200'
                          }`}
                        >
                          <div className="flex justify-between">
                            <span>Piece {p.index + 1}</span>
                            <span className="text-[9px] text-neutral-500">{role}</span>
                          </div>
                          <div className="mt-1 font-semibold">
                            {p.node ? `${p.node}${missing ? ' (Off)' : ''}` : 'Missing'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Simple Live Activity Log */}
      <div className="mt-8 border border-neutral-800 bg-neutral-950 p-4">
        <p className="mb-2 text-xs uppercase tracking-widest text-neutral-500">Live Activity Log</p>
        <pre className="max-h-52 overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-neutral-300">
          {events.length === 0
            ? 'All 9 storage servers are healthy. Turn off a server above and play your video to watch recovery happen live.'
            : events
                .map((e) => `[${new Date(e.at).toLocaleTimeString()}] ${e.message}`)
                .join('\n')}
        </pre>
      </div>
    </>
  );
}
