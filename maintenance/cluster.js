import { createClient } from 'redis';
import { createCluster } from '../shared/cluster.js';
import { createStateClient } from '../shared/redisClient.js';

export const { client: redis, isMemory } = createStateClient(createClient);

export const cluster = createCluster({ redis, internalToken: process.env.INTERNAL_TOKEN });
