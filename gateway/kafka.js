import { Kafka } from 'kafkajs';
import { redis } from './cluster.js';
import { createQueue } from '../shared/queue.js';

const queue = createQueue({ clientId: 'gateway', redis, Kafka });

export async function connectKafka() {
  await queue.ensureTopics(['video.uploaded', 'blob.check']);
  await queue.connectProducer();
  console.log(`[gateway] Queue ready (${queue.mode})`);
}

export async function publish(topic, key, value) {
  await queue.publish(topic, key, value);
}

// "Please check and repair this blob". At most once a minute per blob,
// so a popular video on a dead node doesn't flood the queue.
export async function requestCheck(key) {
  const first = await redis.set(`check:${key}`, '1', { NX: true, EX: 60 }).catch(() => null);
  if (first) await publish('blob.check', key, { key }).catch(() => {});
}
