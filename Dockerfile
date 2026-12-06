FROM node:22-slim

# Install ffmpeg & ffprobe for video transcoding
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install production dependencies for each backend module
COPY gateway/package*.json ./gateway/
RUN npm --prefix gateway ci --omit=dev

COPY storage-node/package*.json ./storage-node/
RUN npm --prefix storage-node ci --omit=dev

COPY processing-worker/package*.json ./processing-worker/
RUN npm --prefix processing-worker ci --omit=dev

COPY maintenance/package*.json ./maintenance/
RUN npm --prefix maintenance ci --omit=dev

# Copy application source
COPY package.json start-all.js ./
COPY shared ./shared
COPY sdk ./sdk
COPY gateway ./gateway
COPY storage-node ./storage-node
COPY processing-worker ./processing-worker
COPY maintenance ./maintenance

ENV NODE_ENV=production
ENV PORT=10000
ENV STORAGE_ROOT=/tmp/streamvault-data
ENV NODE_OPTIONS="--max-old-space-size=192"
ENV FFMPEG_PRESET=ultrafast
ENV FFMPEG_THREADS=1

EXPOSE 10000

CMD ["node", "start-all.js"]
