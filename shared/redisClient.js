import { getMemoryRedis } from './memoryRedis.js';

export function createStateClient(createRealClient) {
  if (process.env.REDIS_URL) {
    const client = createRealClient({ url: process.env.REDIS_URL });
    client.on('error', (error) => console.log(`Redis error: ${error.message}`));
    return { client, isMemory: false };
  }
  return { client: getMemoryRedis(), isMemory: true };
}

export async function ensureConnected(client) {
  if (client.isOpen || client.connected) return;
  await client.connect();
}
