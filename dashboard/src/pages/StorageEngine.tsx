import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api, playUrl } from '../api';
import type { ClusterEvent, ClusterNode, ClusterStatusResponse, VideoLayoutResponse, VideoRow } from '../api';
import { useAuth } from '../auth';
import { formatBytes } from '../format';
import { Button, Card, ErrorText, PageHeader } from '../components/ui';
import { Player } from '../components/Player';

const ZONES = ['A', 'B', 'C'];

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

  const loadCluster = useCallback(async () => {
    try {
      const data = await api<ClusterStatusResponse>('/cluster/status');
      setNodes(data.nodes);
      setEvents(data.events);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  const loadVideos = useCallback(async () => {
    try {
      const list = await api<VideoRow[]>('/videos');
      const ready = list.filter((v) => v.status === 'READY');
      setVideos(ready);
      setSelectedVideo((prev) => (prev && ready.some((v) => v.publicId === prev) ? prev : ready[0]?.publicId ?? ''));
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  const loadLayout = useCallback(async () => {
    if (!selectedVideo) {
      setLayout(null);
      return;
    }
    try {
      setLayout(await api<VideoLayoutResponse>(`/cluster/videos/${selectedVideo}/layout`));
    } catch (err) {
      setError((err as Error).message);
    }
  }, [selectedVideo]);

  useEffect(() => {
    loadCluster();
    loadVideos();
  }, [loadCluster, loadVideos]);

  useEffect(() => {
    loadLayout();
  }, [loadLayout]);

  // Poll live cluster heartbeats, repair events, and piece placement every 2 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      loadCluster();
      if (selectedVideo) loadLayout();
    }, 2000);
    return () => clearInterval(timer);
  }, [loadCluster, loadLayout, selectedVideo]);

  async function toggleNode(node: ClusterNode) {
    setError('');
    setBusyNode(node.id);
    try {
      const action = node.offline ? 'revive' : 'kill';
      await api(`/cluster/nodes/${node.id}/${action}`, { method: 'POST' });
      await loadCluster();
      if (selectedVideo) await loadLayout();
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
      await loadCluster();
      if (selectedVideo) await loadLayout();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyNode(null);
    }
  }

  const aliveCount = nodes.filter((n) => n.alive).length;
  const offlineMap = new Map(nodes.map((n) => [n.id, !n.alive]));
  const canPlayEc = aliveCount >= 5;
  const remainingTolerance = Math.max(0, aliveCount - 5);

  return (
    <>
      <PageHeader
        title="Storage Engine"
        description="Simulate node failures across 3 zones and test 5+4 Reed-Solomon degraded reads and self-healing repair."
        action={
          <Button variant="outline" disabled={busyNode !== null} onClick={reviveAll}>
            Revive All Nodes
          </Button>
        }
      />

      <ErrorText message={error} />

      {/* Fault Tolerance Summary */}
      <div className="grid grid-cols-1 border border-neutral-800 md:grid-cols-3">
        <div className="border-b border-neutral-800 p-5 md:border-b-0 md:border-r">
          <p className="text-xs uppercase tracking-widest text-neutral-500">Cluster Quorum</p>
          <p className="mt-2 font-mono text-3xl">
            {aliveCount} / {nodes.length || 9}
          </p>
          <p className="mt-1 text-xs text-neutral-500">nodes alive</p>
        </div>
        <div className="border-b border-neutral-800 p-5 md:border-b-0 md:border-r">
          <p className="text-xs uppercase tracking-widest text-neutral-500">Erasure Coding</p>
          <p className="mt-2 font-mono text-3xl">5 + 4</p>
          <p className="mt-1 text-xs text-neutral-500">any 5 of 9 pieces rebuild missing segments</p>
        </div>
        <div className="p-5">
          <p className="text-xs uppercase tracking-widest text-neutral-500">Playback Status</p>
          <p className="mt-2 font-mono text-lg">
            {aliveCount === 9
              ? 'HEALTHY (No degraded reads)'
              : canPlayEc
                ? `DEGRADED (${remainingTolerance} more failure${remainingTolerance === 1 ? '' : 's'} tolerated)`
                : 'QUORUM LOST (<5 nodes alive)'}
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            Kill 1–4 nodes below, then play a video to trigger live Reed-Solomon decoding.
          </p>
        </div>
      </div>

      {/* 3 Zones x 3 Nodes */}
      <div className="mt-8 grid gap-6 md:grid-cols-3">
        {ZONES.map((zone) => {
          const zoneNodes = nodes.filter((n) => n.zone === zone);
          return (
            <Card key={zone}>
              <p className="mb-4 font-mono text-xs uppercase tracking-widest text-neutral-500">Zone {zone}</p>
              <div className="space-y-3">
                {zoneNodes.map((node) => {
                  const statusLabel = node.alive ? 'ALIVE' : node.dead ? 'DEAD' : 'OFFLINE';
                  return (
                    <div
                      key={node.id}
                      className={`flex items-center justify-between border p-3 ${
                        node.alive ? 'border-neutral-800 bg-black' : 'border-dashed border-neutral-600 bg-neutral-950'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2 font-mono text-sm">
                          <span className={`h-2 w-2 rounded-full ${node.alive ? 'bg-white' : 'bg-neutral-700'}`} />
                          <span>{node.id}</span>
                          <span className="text-xs text-neutral-500">{statusLabel}</span>
                        </div>
                        <p className="mt-1 font-mono text-xs text-neutral-500">{formatBytes(node.usedBytes)}</p>
                      </div>

                      {node.controllable && (
                        <Button
                          variant={node.alive ? 'outline' : 'solid'}
                          disabled={busyNode !== null}
                          onClick={() => toggleNode(node)}
                          className="px-3 py-1.5 text-xs"
                        >
                          {busyNode === node.id ? '…' : node.alive ? 'Kill Node' : 'Revive'}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Video Piece Distribution & Degraded Playback */}
      <Card className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-neutral-500">Piece Placement &amp; Degraded Read Test</p>
            <p className="mt-1 text-sm text-neutral-400">
              See which nodes store each piece of your video, then load the player while nodes are offline.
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
                className="border border-neutral-800 bg-black px-3 py-2 font-mono text-xs text-white outline-none focus:border-white"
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
            No ready videos in this cloud yet. Upload one via{' '}
            <Link to="/client" className="text-white underline underline-offset-4">
              Your App Server
            </Link>{' '}
            to inspect its 9-node piece placement.
          </div>
        )}

        {showPlayer && selectedVideo && (
          <div className="mt-6 border border-neutral-800">
            <Player src={playUrl(cloud, selectedVideo, 'master.m3u8')} autoPlay={false} />
          </div>
        )}

        {layout && layout.parts.length > 0 && (
          <div className="mt-6 space-y-3">
            {layout.parts.slice(0, 6).map((part) => (
              <div key={part.name} className="border border-neutral-800 bg-neutral-950 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                  <span className="text-white">{part.name}</span>
                  <span className="text-neutral-500">
                    {part.scheme.toUpperCase()} · {part.segments.join(', ')}
                  </span>
                </div>
                {part.scheme === 'ec' && (
                  <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-9">
                    {part.pieces.map((p) => {
                      const missing = !p.node || offlineMap.get(p.node);
                      const role = p.index < 5 ? 'DATA' : 'PARITY';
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
                            <span>p{p.index}</span>
                            <span className="text-[9px] text-neutral-500">{role}</span>
                          </div>
                          <div className="mt-1 font-semibold">{p.node ? `${p.node}${missing ? ' ✕' : ''}` : 'MISSING'}</div>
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

      {/* Live Cluster Event Log */}
      <div className="mt-8 border border-neutral-800 bg-neutral-950 p-4">
        <p className="mb-2 text-xs uppercase tracking-widest text-neutral-500">
          Live Cluster Events (Degraded Reads, Dead Nodes, Self-Healing Repairs)
        </p>
        <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-neutral-300">
          {events.length === 0
            ? 'All 9 nodes healthy. Kill a node above and play a video to see Reed-Solomon reconstruction & repair events.'
            : events
                .map((e) => `[${new Date(e.at).toLocaleTimeString()}] [${e.kind.toUpperCase()}] ${e.message}`)
                .join('\n')}
        </pre>
      </div>
    </>
  );
}
