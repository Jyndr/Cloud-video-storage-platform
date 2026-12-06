# StreamVault — Distributed Cloud Video Storage & Streaming Platform

StreamVault is a Cloudinary-style cloud video storage and adaptive HLS streaming platform built from scratch in Node.js and React. It combines multi-tenant API authentication, resumable SHA-256 chunked uploads, `ffmpeg` adaptive bitrate transcoding (`360p` / `720p` / `1080p`), 3-zone replication, **5+4 Reed-Solomon erasure coding** across 9 storage nodes, and automated self-healing against node crashes and bit rot.

It also includes an interactive dual-dashboard web interface so anyone can test both sides of the platform from a single URL:
1. **StreamVault Cloud** — The cloud storage console (accounts, scoped API keys, video library, and an interactive **Storage Engine (Try)** failure simulator).
2. **Your App Server** — A client backend & uploader simulator where you paste API credentials, sign uploads via HMAC-SHA256, upload videos (including a built-in 1080p sample clip), and stream the resulting HLS video.

---

## Architecture

```
┌────────────────────────────────────────────────────────────────────────┐
│                       Vercel — Unified Frontend                        │
│                                                                        │
│  Guide  │  StreamVault Cloud (Platform)  │  Your App Server (Client)   │
│         │  • Overview, Videos, API Keys  │  • Paste .env credentials   │
│         │  • HLS Player (360p/720p/1080p)│  • HMAC-SHA256 URL signing  │
│         │  • Storage Engine (Try)        │  • Chunked Upload + Resume  │
└────────────────────────────────────┬───────────────────────────────────┘
                                     │ HTTPS (Direct 1 MB SHA-256 chunks & HLS)
                                     ▼
┌────────────────────────────────────────────────────────────────────────┐
│              Render — Single Docker Container (start-all.js)           │
│                                                                        │
│  • Gateway (Express on $PORT)                                          │
│    Auth, API keys, signed uploads, write-quorum ingestion, HLS /play   │
│                                                                        │
│  • 9 Storage Nodes across 3 Zones (127.0.0.1:7001–7009)                │
│    Zone A: A1, A2, A3  │  Zone B: B1, B2, B3  │  Zone C: C1, C2, C3    │
│                                                                        │
│  • Processing Worker (ffmpeg + ffprobe)                                │
│    Transcodes 360p/720p/1080p HLS + 5+4 Reed-Solomon piece encoding    │
│                                                                        │
│  • Maintenance Service                                                 │
│    3s heartbeat monitor, bit-rot scrubber, automatic piece repair      │
│                                                                        │
│  • Queue & State Store (Kafka + Redis locally, or in-memory fallback)  │
└────────────────────────────────────┬───────────────────────────────────┘
                                     │
                                     ▼
                       MongoDB Atlas (cloud-video-storage)
                 Accounts, API keys, video status, blob/piece maps
```

---

## Key Features

### 1. Multi-Tenant Auth & Scoped API Keys
- JWT user sessions (`gateway/session.js`) with `logout-all` token versioning.
- Scoped API keys (`upload`, `read`, `admin`) with secrets encrypted at rest using **AES-256-GCM** (`gateway/crypto.js`).
- Server-side **HMAC-SHA256** signed upload URLs (`sdk/index.js` & `gateway/signature.js`) with byte-size caps (`max_bytes`) and expiration timestamps so `API_SECRET` never needs to live in a production browser.

### 2. Resumable Chunked Uploads with Integrity Verification
- Files are split into `512 KB` chunks (`CHUNK_SIZE_MB=0.5`) in the browser, hashed with `SHA-256` (`crypto.subtle.digest`), and uploaded 3 chunks in parallel with automatic retries.
- **Pause & Resume** persists active upload metadata in `sessionStorage` and queries `GET /uploads/:cloud/:publicId` to send only missing chunks.
- Idle incomplete uploads are automatically garbage-collected (`gateway/cleanup.js`).

### 3. 3-Zone Replication & 5+4 Reed-Solomon Erasure Coding
- **Write Quorum Replication (`shared/placement.js`, `shared/cluster.js`):** Raw upload chunks, thumbnails, and `.m3u8` playlists are streamed simultaneously to 3 nodes (1 per zone A, B, C) and acknowledged once **2 of 3** confirm.
- **5+4 Erasure Coding (`shared/erasure.js`, `shared/parts.js`):** Transcoded HLS `.ts` segments are grouped into parts and encoded into **5 data + 4 parity** pieces across all 9 nodes (`A1`–`C3`). Any **5 of the 9 pieces** can reconstruct missing data.
- **Degraded Reads (`gateway/routes/play.js`):** If a storage node holding a segment piece is down or corrupt, the Gateway fetches byte ranges from 5 surviving nodes, decodes the missing piece on the fly via Galois-field math, verifies its SHA-256 hash, and serves the video seamlessly.

### 4. Adaptive HLS Streaming (`ffmpeg` + `hls.js`)
- `processing-worker` probes the video (`ffprobe`) and encodes up to `360p`, `720p`, and `1080p` aligned on 2-second keyframes and 4-second `.ts` segments.
- The built-in player (`dashboard/src/components/Player.tsx`) supports both **Auto (ABR)** and clickable resolution locking (`360p`, `720p`, `1080p`).

### 5. Self-Healing Monitor & Bit-Rot Scrubber
- **Heartbeat Monitor (`maintenance/monitor.js`):** Tracks 3-second node heartbeats, declares dead nodes after grace timeout, and queues repair jobs.
- **Bit-Rot Scrubber (`maintenance/scrubber.js`):** Continuously verifies stored blobs against their SHA-256 fingerprints.
- **Repair Worker (`maintenance/repair.js`):** Rebuilds missing/corrupt pieces from 5 healthy peers and stores replacements onto healthy nodes in the same zone.

### 6. Interactive Storage Engine (Try)
- Inside **StreamVault Cloud → Storage Engine (Try)** (`dashboard/src/pages/StorageEngine.tsx`), you can:
  - Inspect how your uploaded video's parts (`Piece 1`–`9`) are distributed across Zones A, B, and C.
  - **Turn Off** up to 4 storage servers in real time.
  - Play the video while servers are offline to watch live **degraded Reed-Solomon reconstruction** and **self-healing repair** events in the activity log.

---

## Project Structure

```text
├── start-all.js              # Single-process launcher for Render / quick local run
├── Dockerfile                # Node 22 + ffmpeg container for Render
├── render.yaml               # Render Blueprint configuration
├── shared/                   # Dependency-free shared models, EC math, placement, queue & Redis fallback
├── gateway/                  # Express API gateway (accounts, keys, uploads, play, cluster controls)
├── storage-node/             # Storage node HTTP server + heartbeat reporter (A1–C3)
├── processing-worker/        # ffmpeg HLS transcoder & 5+4 EC encoder
├── maintenance/              # Dead-node monitor, bit-rot scrubber, and repair worker
├── sdk/                      # Node SDK for signing upload URLs (createUploadUrl, createSignature)
├── dashboard/                # React + TypeScript + Vite + Tailwind unified UI (deploy to Vercel)
└── aman-demo/                # Standalone example Express app demonstrating external SDK integration
```

---

## Try the End-to-End Flow

1. Open the deployed frontend (or `http://localhost:5173` locally).
2. Open **StreamVault Cloud**, sign up for a cloud account, go to **API Keys**, create an `upload` key, and copy the `.env` block (`CLOUD_NAME`, `API_KEY`, `API_SECRET`).
3. Switch to **Your App Server** in the top bar, paste your `.env` credentials, pick any video (or click **"Use built-in 1080p Cat sample (1.8 MB)"**), and click **Upload Video**.
4. Once status reaches `READY`, click **Play Video** and switch between `Auto`, `360p`, `720p`, and `1080p` — or visit **StreamVault Cloud → Storage Engine (Try)** to turn off servers and test fault-tolerant playback.

---

## Local Development

### Option A: Quick Single-Process Mode (Recommended)
Only requires **MongoDB** (local `mongodb://localhost:27017` or MongoDB Atlas) and **`ffmpeg`** installed on your system:

```bash
# 1. Install dependencies (first time)
npm --prefix gateway install
npm --prefix storage-node install
npm --prefix processing-worker install
npm --prefix maintenance install
npm --prefix dashboard install

# 2. Configure gateway/.env with your MONGO_URL
# 3. Start backend (Gateway :3000, 9 nodes :7001-7009, worker, maintenance)
npm start

# 4. In another terminal, start the frontend (:5173)
npm --prefix dashboard run dev
```

### Option B: Multi-Process Mode (with external Redis & Kafka)
Uncomment `KAFKA_BROKER` and `REDIS_URL` in your `.env` files, then run each service separately:

```bash
npm --prefix storage-node run nodes   # Starts 9 processes (A1–C3)
npm --prefix gateway run dev
npm --prefix processing-worker run dev
npm --prefix maintenance run dev
npm --prefix dashboard run dev
```

---

## Production Deployment (Render + Vercel + MongoDB Atlas)

### 1. MongoDB Atlas
1. Create a free M0 cluster (or reuse an existing cluster — collections stay isolated inside the `cloud-video-storage` database).
2. In **Network Access**, allow **`0.0.0.0/0`** so Render's outbound IPs can connect.

### 2. Backend on Render (1 Free Docker Web Service)
1. Create a **New Web Service** connected to this repository (or use **Blueprint** via `render.yaml`).
2. Set **Language / Runtime** to **`Docker`** (uses `./Dockerfile`, which includes `ffmpeg` and sets `NODE_OPTIONS="--max-old-space-size=192"`).
3. Add environment variables:

| Variable | Description | Default / Example |
|---|---|---|
| `MONGO_URL` | MongoDB connection string | `mongodb+srv://.../cloud-video-storage?...` |
| `MONGO_DB_NAME` | Database name override | `cloud-video-storage` |
| `JWT_SECRET` | Secret for login JWTs | 64-char random string |
| `MASTER_KEY` | Secret for AES-256-GCM API key encryption | 64-char hex string |
| `INTERNAL_TOKEN` | Shared auth token between Gateway & storage nodes | 64-char hex string |
| `CHUNK_SIZE_MB` | Upload chunk size in MB | `0.5` |
| `PART_SCHEME` | Segment storage scheme (`ec` or `replica`) | `ec` |
| `FFMPEG_PRESET` | x264 preset (`ultrafast` recommended for 512 MB RAM) | `ultrafast` |
| `FFMPEG_THREADS` | ffmpeg thread cap | `1` |
| `CORS_ORIGIN` | Allowed frontend origin | `*` (or your Vercel URL) |
| `REDIS_URL` | *(Optional)* External Redis URL | omitted → in-memory store |
| `KAFKA_BROKER` | *(Optional)* External Kafka broker | omitted → queue fallback |

4. *(Optional Keep-Alive)* Set an **UptimeRobot** HTTP monitor on `https://<your-render-service>.onrender.com/health` every 5 minutes.

### 3. Frontend on Vercel
1. Import the repository at **vercel.com/new**.
2. Set **Root Directory** to `dashboard`.
3. Add Environment Variable:
   - `VITE_API_URL` = `https://<your-render-service>.onrender.com` *(no trailing slash)*
4. Deploy (`dashboard/vercel.json` handles SPA rewrites automatically).
