// Zero-dependency in-process Redis-compatible store & queue for single-container deployments.
// Used automatically when REDIS_URL is not configured.
class MemoryRedis {
  constructor() {
    this.strings = new Map(); // key -> { value, expiresAt }
    this.sets = new Map();    // key -> Set<string>
    this.lists = new Map();   // key -> string[]
    this.waiters = new Map(); // key -> Array<(val: string) => void>
    this.connected = false;
  }

  on() {
    return this;
  }

  async connect() {
    this.connected = true;
    return this;
  }

  _getEntry(key) {
    const entry = this.strings.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
      this.strings.delete(key);
      return null;
    }
    return entry;
  }

  async get(key) {
    return this._getEntry(key)?.value ?? null;
  }

  async mGet(keys) {
    return keys.map((k) => this._getEntry(k)?.value ?? null);
  }

  async set(key, value, options = {}) {
    if (options.NX && this._getEntry(key) !== null) return null;
    const expiresAt = typeof options.EX === 'number' ? Date.now() + options.EX * 1000 : null;
    this.strings.set(key, { value: String(value), expiresAt });
    return 'OK';
  }

  async del(key) {
    const existed = this.strings.delete(key) || this.sets.delete(key) || this.lists.delete(key);
    return existed ? 1 : 0;
  }

  async sMembers(key) {
    return [...(this.sets.get(key) ?? [])];
  }

  async sAdd(key, member) {
    let set = this.sets.get(key);
    if (!set) {
      set = new Set();
      this.sets.set(key, set);
    }
    const items = Array.isArray(member) ? member : [member];
    let added = 0;
    for (const item of items) {
      if (!set.has(item)) {
        set.add(item);
        added++;
      }
    }
    return added;
  }

  async sRem(key, member) {
    const set = this.sets.get(key);
    if (!set) return 0;
    const items = Array.isArray(member) ? member : [member];
    let removed = 0;
    for (const item of items) {
      if (set.delete(item)) removed++;
    }
    return removed;
  }

  async rPush(key, value) {
    const str = String(value);
    const queueWaiters = this.waiters.get(key);
    if (queueWaiters && queueWaiters.length > 0) {
      const resolve = queueWaiters.shift();
      resolve(str);
      return 1;
    }
    let list = this.lists.get(key);
    if (!list) {
      list = [];
      this.lists.set(key, list);
    }
    list.push(str);
    return list.length;
  }

  async lPop(key) {
    const list = this.lists.get(key);
    if (!list || list.length === 0) return null;
    return list.shift();
  }

  async lPush(key, value) {
    let list = this.lists.get(key);
    if (!list) {
      list = [];
      this.lists.set(key, list);
    }
    list.unshift(String(value));
    return list.length;
  }

  async lTrim(key, start, stop) {
    const list = this.lists.get(key);
    if (!list) return 'OK';
    const end = stop < 0 ? list.length + stop + 1 : stop + 1;
    this.lists.set(key, list.slice(start, end));
    return 'OK';
  }

  async lRange(key, start, stop) {
    const list = this.lists.get(key) ?? [];
    const end = stop < 0 ? list.length + stop + 1 : stop + 1;
    return list.slice(start, end);
  }

  // Instant wakeup when waiting for queued jobs in single-process mode
  waitPop(key) {
    const existing = this.lists.get(key);
    if (existing && existing.length > 0) {
      return Promise.resolve(existing.shift());
    }
    return new Promise((resolve) => {
      let queueWaiters = this.waiters.get(key);
      if (!queueWaiters) {
        queueWaiters = [];
        this.waiters.set(key, queueWaiters);
      }
      queueWaiters.push(resolve);
    });
  }
}

export function getMemoryRedis() {
  if (!globalThis.__OURCLOUD_MEMORY_REDIS__) {
    globalThis.__OURCLOUD_MEMORY_REDIS__ = new MemoryRedis();
  }
  return globalThis.__OURCLOUD_MEMORY_REDIS__;
}
