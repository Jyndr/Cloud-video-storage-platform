import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Load local gateway/.env if running locally without env vars passed explicitly
function loadEnvIfExists(filePath) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

if (!process.env.MONGO_URL) {
  loadEnvIfExists(path.resolve('./gateway/.env'));
}

// Defaults so single-container deployment boots cleanly even with minimal env config
process.env.PORT ||= '3000';
process.env.CHUNK_SIZE_MB ||= '0.5';
process.env.UPLOAD_IDLE_MINUTES ||= '75';
process.env.PART_SCHEME ||= 'ec';
process.env.STORAGE_HOST ||= '127.0.0.1';
process.env.FFMPEG_PRESET ||= 'ultrafast';
process.env.FFMPEG_THREADS ||= '1';
process.env.INTERNAL_TOKEN ||= crypto.randomBytes(32).toString('hex');

if (!process.env.JWT_SECRET) {
  console.warn('[boot] WARNING: JWT_SECRET not set, generating ephemeral secret (sessions reset on restart)');
  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
}
if (!process.env.MASTER_KEY) {
  console.warn('[boot] WARNING: MASTER_KEY not set, generating ephemeral key (encrypted API keys reset on restart)');
  process.env.MASTER_KEY = crypto.randomBytes(32).toString('hex');
}

const STORAGE_ROOT = path.resolve(process.env.STORAGE_ROOT || './runtime-data');
process.env.WORK_DIR ||= path.join(STORAGE_ROOT, 'work');

const nodes = JSON.parse(fs.readFileSync(new URL('./shared/nodes.json', import.meta.url), 'utf8'));

// Dynamic imports AFTER env vars are initialized
const { startStorageNode } = await import('./storage-node/index.js');
const { startGateway } = await import('./gateway/index.js');
const { startProcessingWorker } = await import('./processing-worker/index.js');
const { startMaintenance } = await import('./maintenance/index.js');

// 1. Start all 9 virtual storage nodes inside this single process (ports 7001-7009 internally)
for (const node of nodes) {
  await startStorageNode({
    nodeId: node.id,
    zone: node.zone,
    port: Number(new URL(node.url).port),
    dataDir: path.join(STORAGE_ROOT, 'nodes', node.id),
    internalToken: process.env.INTERNAL_TOKEN,
  });
}

// 2. Start Gateway on process.env.PORT (the single public HTTP port)
await startGateway();

// 3. Start background processing worker & maintenance loops
await startProcessingWorker();
await startMaintenance();

console.log(`[boot] All services running in 1 container (Gateway on :${process.env.PORT}, 9 storage nodes on :7001-7009)`);
