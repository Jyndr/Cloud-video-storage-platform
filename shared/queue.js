// Unified job queue: uses Kafka when KAFKA_BROKER is configured,
// otherwise falls back to Redis / in-process MemoryRedis lists.
export function createQueue({ clientId, redis, Kafka }) {
  const broker = process.env.KAFKA_BROKER?.trim();

  if (broker) {
    const kafka = new Kafka({ clientId, brokers: [broker] });
    const producer = kafka.producer();
    let producerReady = false;

    async function ensureTopics(topics = []) {
      if (topics.length === 0) return;
      const admin = kafka.admin();
      await admin.connect();
      await admin.createTopics({
        topics: topics.map((topic) => ({ topic, numPartitions: 3 })),
      });
      await admin.disconnect();
    }

    async function connectProducer() {
      if (!producerReady) {
        await producer.connect();
        producerReady = true;
      }
    }

    async function publish(topic, key, value) {
      await connectProducer();
      await producer.send({ topic, messages: [{ key, value: JSON.stringify(value) }] });
    }

    async function consume({ topic, groupId, onMessage }) {
      const consumer = kafka.consumer({ groupId, sessionTimeout: 60000 });
      await consumer.connect();
      await consumer.subscribe({ topic, fromBeginning: true });
      await consumer.run({
        eachMessage: async ({ message, heartbeat }) => {
          const payload = JSON.parse(message.value.toString());
          const keepAlive = setInterval(() => heartbeat().catch(() => {}), 5000);
          try {
            await onMessage(payload);
          } finally {
            clearInterval(keepAlive);
          }
        },
      });
    }

    return { mode: 'kafka', ensureTopics, connectProducer, publish, consume };
  }

  // Redis / MemoryRedis fallback (no Kafka required)
  const queueKey = (topic) => `queue:${topic}`;

  async function ensureTopics() {}
  async function connectProducer() {}

  async function publish(topic, _key, value) {
    await redis.rPush(queueKey(topic), JSON.stringify(value));
  }

  async function consume({ topic, onMessage }) {
    const key = queueKey(topic);
    // Run the consumer loop in the background without blocking startup
    (async () => {
      while (true) {
        try {
          const raw = typeof redis.waitPop === 'function'
            ? await redis.waitPop(key)
            : await redis.lPop(key);
          if (!raw) {
            await new Promise((r) => setTimeout(r, 250));
            continue;
          }
          await onMessage(JSON.parse(raw));
        } catch (error) {
          console.log(`[${clientId}] Queue error (${topic}): ${error.message}`);
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
    })();
  }

  return { mode: typeof redis.waitPop === 'function' ? 'memory' : 'redis', ensureTopics, connectProducer, publish, consume };
}
