import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { saveFile } from './saveFile.js';
import { startHeartbeat } from './heartbeat.js';
import { pushClusterEvent } from '../shared/events.js';

const SAFE_NAME = /^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9]+)?$/;

export function getNodeControllers() {
  if (!globalThis.__STREAMVAULT_NODE_CONTROLLERS__) {
    globalThis.__STREAMVAULT_NODE_CONTROLLERS__ = new Map();
  }
  return globalThis.__STREAMVAULT_NODE_CONTROLLERS__;
}

export async function startStorageNode({
  nodeId = process.env.NODE_ID,
  zone = process.env.ZONE,
  port = process.env.PORT,
  dataDir = process.env.DATA_DIR,
  internalToken = process.env.INTERNAL_TOKEN,
} = {}) {
  const resolvedDir = path.resolve(dataDir);
  const log = (msg) => console.log(`[${nodeId}] ${msg}`);

  const FILES_FOLDER = path.join(resolvedDir, 'files'); // complete files only
  const TMP_FOLDER = path.join(resolvedDir, 'tmp');     // uploads in progress

  // When the server starts, no upload can be in progress: anything in tmp/ is junk from a crash.
  fs.rmSync(TMP_FOLDER, { recursive: true, force: true });
  fs.mkdirSync(TMP_FOLDER, { recursive: true });
  fs.mkdirSync(FILES_FOLDER, { recursive: true });

  let offline = false;

  const app = express();

  // Simulate node failure cleanly when killed from Storage Engine UI
  app.use((req, res, next) => {
    if (offline) {
      return res.status(503).json({ error: `Node ${nodeId} is offline` });
    }
    next();
  });

  // Only our own services know this token.
  app.use('/pieces', (req, res, next) => {
    if (req.headers['x-internal-token'] !== internalToken) {
      return res.status(401).json({ error: 'Internal access only' });
    }
    next();
  });

  // /pieces/<cloud>/<video>/<file path>   e.g. /pieces/aman-app/vid_1/hls/720p/part_0/p3
  function getFilePath(req) {
    const { cloud, video, file } = req.params;
    const parts = [cloud, video, ...file];
    if (!parts.every((name) => SAFE_NAME.test(name))) return null;
    return path.join(FILES_FOLDER, ...parts);
  }

  app.put('/pieces/:cloud/:video/*file', async (req, res) => {
    const filePath = getFilePath(req);
    if (!filePath) return res.status(400).json({ error: 'Invalid name' });
    try {
      const result = await saveFile(req, filePath, TMP_FOLDER);
      log(`saved ${req.params.video}/${req.params.file.join('/')} (${result.size} bytes)`);
      res.status(201).json({ node: nodeId, ...result });
    } catch (error) {
      log(`rejected ${req.params.file.join('/')}: ${error.message}`);
      res.status(400).json({ error: error.message });
    }
  });

  app.get('/pieces/:cloud/:video/*file', (req, res) => {
    const filePath = getFilePath(req);
    if (!filePath) return res.status(400).json({ error: 'Invalid name' });
    res.sendFile(filePath, (error) => {
      if (error && !res.headersSent) res.status(404).json({ error: 'File not found' });
    });
  });

  app.delete('/pieces/:cloud/:video/*file', async (req, res) => {
    const filePath = getFilePath(req);
    if (!filePath) return res.status(400).json({ error: 'Invalid name' });
    try {
      await fs.promises.unlink(filePath);
      res.status(204).end();
    } catch {
      res.status(404).json({ error: 'File not found' });
    }
  });

  app.get('/health', (req, res) => res.json({ node: nodeId, zone, status: 'ok' }));

  let hb;
  await new Promise((resolve) => {
    app.listen(port, async () => {
      log(`zone ${zone}, http://localhost:${port}, data in ${resolvedDir}`);
      hb = await startHeartbeat({ nodeId, zone, filesFolder: FILES_FOLDER, isOffline: () => offline });
      resolve();
    });
  });

  const controller = {
    id: nodeId,
    zone,
    isOffline: () => offline,
    async kill() {
      if (offline) return;
      offline = true;
      await hb.dropBeat();
      log('simulated node failure (offline)');
      await pushClusterEvent(hb.redis, 'down', `Node ${nodeId} (Zone ${zone}) went offline`);
    },
    async revive({ wipe = true } = {}) {
      if (!offline) return;
      if (wipe) {
        await fs.promises.rm(FILES_FOLDER, { recursive: true, force: true });
        await fs.promises.mkdir(FILES_FOLDER, { recursive: true });
      }
      offline = false;
      await hb.measureNow();
      await hb.beatNow();
      log('rejoined cluster as empty node');
      await pushClusterEvent(hb.redis, 'up', `Node ${nodeId} (Zone ${zone}) revived as empty node`);
    },
  };

  getNodeControllers().set(nodeId, controller);
  return controller;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await startStorageNode();
}
