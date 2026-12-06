import express from 'express';
import { Blob, Video } from '../db.js';
import { redis } from '../cluster.js';
import { requireLogin } from '../session.js';
import { NODES } from '../../shared/cluster.js';
import { getClusterEvents } from '../../shared/events.js';
import { getNodeControllers } from '../../storage-node/index.js';

export const clusterRouter = express.Router();

clusterRouter.get('/cluster/status', requireLogin, async (_req, res) => {
  const [beats, deadMembers, events] = await Promise.all([
    redis.mGet(NODES.map((n) => `node:${n.id}`)),
    redis.sMembers('nodes:dead'),
    getClusterEvents(redis),
  ]);
  const dead = new Set(deadMembers);
  const controllers = getNodeControllers();

  const nodes = NODES.map((n, i) => {
    const beat = beats[i] ? JSON.parse(beats[i]) : null;
    const ctrl = controllers.get(n.id);
    const offline = ctrl ? ctrl.isOffline() : !beat;
    const isDead = dead.has(n.id);
    return {
      id: n.id,
      zone: n.zone,
      alive: Boolean(beat) && !isDead && !offline,
      dead: isDead,
      offline,
      controllable: Boolean(ctrl),
      usedBytes: beat?.usedBytes ?? 0,
      lastBeatAt: beat?.at ?? null,
    };
  });

  res.json({ nodes, events });
});

clusterRouter.post('/cluster/nodes/revive-all', requireLogin, async (_req, res) => {
  const controllers = getNodeControllers();
  if (controllers.size === 0) {
    return res.status(409).json({ error: 'Node simulation requires single-container mode (start-all.js)' });
  }
  await Promise.all([...controllers.values()].map((c) => c.revive({ wipe: true })));
  res.json({ ok: true });
});

clusterRouter.post('/cluster/nodes/:nodeId/kill', requireLogin, async (req, res) => {
  const ctrl = getNodeControllers().get(req.params.nodeId);
  if (!ctrl) {
    return res.status(404).json({ error: 'Node controller not found (requires single-container mode)' });
  }
  await ctrl.kill();
  res.json({ ok: true, nodeId: ctrl.id });
});

clusterRouter.post('/cluster/nodes/:nodeId/revive', requireLogin, async (req, res) => {
  const ctrl = getNodeControllers().get(req.params.nodeId);
  if (!ctrl) {
    return res.status(404).json({ error: 'Node controller not found (requires single-container mode)' });
  }
  await ctrl.revive({ wipe: true });
  res.json({ ok: true, nodeId: ctrl.id });
});

clusterRouter.get('/cluster/videos/:publicId/layout', requireLogin, async (req, res) => {
  const { publicId } = req.params;
  const video = await Video.findOne({ cloudName: req.cloudName, publicId }).lean();
  if (!video) return res.status(404).json({ error: 'Video not found' });

  const blobs = await Blob.find({ cloudName: req.cloudName, publicId }).sort({ key: 1 }).lean();

  const files = blobs
    .filter((b) => b.kind === 'file')
    .map((b) => ({
      name: b.key.replace(`${req.cloudName}/${publicId}/`, ''),
      size: b.size,
      nodes: b.nodes || [],
    }));

  const parts = blobs
    .filter((b) => b.kind === 'part')
    .map((b) => ({
      name: b.key.replace(`${req.cloudName}/${publicId}/`, ''),
      scheme: b.scheme,
      size: b.size,
      segments: (b.segments || []).map((s) => s.name),
      nodes: b.nodes || [],
      pieces: (b.pieces || []).map((p) => ({ index: p.index, node: p.node })),
    }));

  res.json({ publicId, status: video.status, files, parts });
});
