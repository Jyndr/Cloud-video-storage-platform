import fs from 'node:fs/promises';
import path from 'node:path';
import { createClient } from 'redis';
import { createStateClient, ensureConnected } from '../shared/redisClient.js';

// Module 9: every 3 seconds this node says "I'm alive" in Redis (or shared memory store).
// The key expires after 10 seconds, so if the node dies, the key disappears by itself.
export async function startHeartbeat({ nodeId, zone, filesFolder, isOffline = () => false }) {
  const { client: redis } = createStateClient(createClient);
  await ensureConnected(redis);

  // How full is this node? (used to choose the emptier node when placing data)
  let usedBytes = 0;
  async function folderSize(dir) {
    let total = 0;
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      total += entry.isDirectory() ? await folderSize(full) : (await fs.stat(full)).size;
    }
    return total;
  }
  const measure = async () => {
    usedBytes = isOffline() ? 0 : await folderSize(filesFolder);
  };
  await measure();
  setInterval(measure, 5 * 1000);

  const beat = async () => {
    if (isOffline()) return;
    await redis
      .set(`node:${nodeId}`, JSON.stringify({ zone, usedBytes, at: Date.now() }), { EX: 10 })
      .catch(() => {});
  };
  await beat();
  setInterval(beat, 3000);

  return {
    redis,
    beatNow: beat,
    measureNow: measure,
    dropBeat: () => redis.del(`node:${nodeId}`).catch(() => {}),
  };
}
