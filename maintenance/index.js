import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Kafka } from 'kafkajs';
import { connectDb } from './db.js';
import { redis } from './cluster.js';
import { checkBlob } from './repair.js';
import { startMonitor } from './monitor.js';
import { startScrubber } from './scrubber.js';
import { ensureConnected } from '../shared/redisClient.js';
import { createQueue } from '../shared/queue.js';

export async function startMaintenance() {
  const log = (msg) => console.log(`[maintenance] ${msg}`);
  const PAUSE_MS = Number(process.env.REPAIR_PAUSE_MS || 300); // rate limit: repairs never hog the disks

  await connectDb();
  await ensureConnected(redis);

  const queue = createQueue({ clientId: 'maintenance', redis, Kafka });
  await queue.connectProducer();

  async function requestCheck(key) {
    const first = await redis.set(`check:${key}`, '1', { NX: true, EX: 60 }).catch(() => null);
    if (first) await queue.publish('blob.check', key, { key }).catch(() => {});
  }

  startMonitor({ requestCheck, log });
  startScrubber({ requestCheck, log });

  log(`monitor, scrubber and repair worker running (queue: ${queue.mode})`);
  await queue.consume({
    topic: 'blob.check',
    groupId: 'repair-workers',
    onMessage: async ({ key }) => {
      try {
        await checkBlob(key, log);
      } catch (error) {
        log(`check of ${key} failed: ${error.message}`);
      } finally {
        await redis.del(`check:${key}`).catch(() => {});
        await new Promise((r) => setTimeout(r, PAUSE_MS));
      }
    },
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await startMaintenance();
}
