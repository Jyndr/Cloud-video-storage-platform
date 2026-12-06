import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDb } from './db.js';
import { connectRedis, cluster } from './cluster.js';
import { connectKafka } from './kafka.js';
import { accountsRouter } from './routes/accounts.js';
import { clusterRouter } from './routes/cluster.js';
import { uploadsRouter } from './routes/uploads.js';
import { playRouter } from './routes/play.js';
import { startCleanupJob } from './cleanup.js';
import { NODES } from '../shared/cluster.js';

export async function startGateway() {
  await connectDb();
  await connectRedis();
  await connectKafka();

  const app = express();
  app.set('trust proxy', 1);

  // Global CORS so the Vercel dashboard (and external players/uploaders) can call Gateway directly
  const allowedOrigin = process.env.CORS_ORIGIN || '*';
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Api-Key, X-Api-Secret, X-Upload-Token, X-Checksum-SHA256',
    );
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });

  // Health endpoint for Render & UptimeRobot keep-alive pings
  app.get('/health', async (_req, res) => {
    const alive = await cluster.aliveNodes().catch(() => []);
    res.json({
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      dbConnected: mongoose.connection.readyState === 1,
      aliveNodes: alive.length,
      totalNodes: NODES.length,
    });
  });

  // Upload routes FIRST: chunks must arrive as a raw stream, before any JSON parser.
  app.use(uploadsRouter);
  app.use(playRouter);
  app.use(accountsRouter);
  app.use(clusterRouter);

  startCleanupJob();

  const port = Number(process.env.PORT || 3000);
  await new Promise((resolve) => {
    app.listen(port, () => {
      console.log(`Gateway running on http://localhost:${port}`);
      resolve();
    });
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await startGateway();
}
