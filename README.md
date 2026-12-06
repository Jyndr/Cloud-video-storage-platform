# StreamVault — Cloud Video Storage Platform

Distributed cloud video storage & adaptive HLS streaming platform (9 storage nodes across 3 zones, 3-copy replication for uploads/playlists, 5+4 Reed-Solomon erasure coding for HLS segments, self-healing repair & bit-rot scrubber) with a unified dual-dashboard React UI (**StreamVault Cloud** + **Your App Server**).

## Architecture

- **Backend (`start-all.js` / `Dockerfile`):** Runs **Gateway** (single public `$PORT`), **9 virtual storage nodes** (`A1`–`C3` internally on `7001`–`7009`), **Processing Worker** (`ffmpeg` HLS 360p/720p/1080p), and **Maintenance** (monitor, scrubber, repair) inside **one container**.
- **Queue & Heartbeats:** Uses Kafka + Redis when `KAFKA_BROKER` / `REDIS_URL` are set, or automatically falls back to a lightweight in-process store/queue in single-container mode.
- **Database:** MongoDB Atlas (only lightweight JSON metadata; video chunks & HLS segments live on the storage nodes).
- **Frontend (`dashboard/`):** Unified React + Vite app with 1-Click Demo Login, direct chunked browser upload (SHA-256 + Pause/Resume), live pipeline logs, adaptive HLS player, cluster node health, and API key management.

---

## Deploy Backend to Render (1 Free Docker Web Service)

1. Push this repository to GitHub.
2. In Render: **New + → Web Service** (or **Blueprint** using `render.yaml`).
   - **Language / Runtime:** `Docker`
   - **Dockerfile Path:** `./Dockerfile`
   - **Health Check Path:** `/health`
3. Set Environment Variables in Render:
   - `MONGO_URL`: your MongoDB Atlas URI (e.g. `mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/cloud-video-storage?retryWrites=true&w=majority`)
   - `MONGO_DB_NAME`: `cloud-video-storage`
   - `JWT_SECRET`: random 64-char hex/string
   - `MASTER_KEY`: random 64-char hex/string
   - `INTERNAL_TOKEN`: random 64-char hex/string
   - `CORS_ORIGIN`: `*` (or your Vercel URL, e.g. `https://your-app.vercel.app`)
4. *(Optional Keep-Alive)* In **UptimeRobot**, create an HTTP(S) monitor pinging `https://<your-render-service>.onrender.com/health` every 5 minutes.

## Deploy Frontend to Vercel (1 Project)

1. In Vercel: **Add New → Project** and import this repository.
2. Set **Root Directory** to `dashboard`.
3. Add Environment Variable:
   - `VITE_API_URL`: `https://<your-render-service>.onrender.com` *(no trailing slash)*
4. Deploy! Visitors can click **Try Live Demo (1-Click)** on the login screen and immediately upload, transcode, and stream videos from one URL.
