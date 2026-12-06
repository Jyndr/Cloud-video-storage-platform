const EVENTS_KEY = 'cluster:events';
const MAX_EVENTS = 40;

export async function pushClusterEvent(redis, kind, message) {
  if (!redis || typeof redis.lPush !== 'function') return;
  const entry = JSON.stringify({ at: new Date().toISOString(), kind, message });
  await redis.lPush(EVENTS_KEY, entry).catch(() => {});
  await redis.lTrim(EVENTS_KEY, 0, MAX_EVENTS - 1).catch(() => {});
}

export async function getClusterEvents(redis) {
  if (!redis || typeof redis.lRange !== 'function') return [];
  const raw = await redis.lRange(EVENTS_KEY, 0, MAX_EVENTS - 1).catch(() => []);
  return raw
    .map((item) => {
      try {
        return JSON.parse(item);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}
