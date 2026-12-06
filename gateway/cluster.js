import { createClient } from 'redis';
import { createCluster } from '../shared/cluster.js';
import { createStateClient, ensureConnected } from '../shared/redisClient.js';

export const { client: redis, isMemory } = createStateClient(createClient);

export const cluster = createCluster({ redis, internalToken: process.env.INTERNAL_TOKEN });

export async function connectRedis() {
  await ensureConnected(redis);
  console.log(`[gateway] State store ready (${isMemory ? 'in-memory' : 'redis'})`);
}
