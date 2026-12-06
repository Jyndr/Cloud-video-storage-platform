// Connects Mongoose while isolating this project into its own database on shared clusters (e.g. Atlas).
export function getMongoOptions() {
  const url = process.env.MONGO_URL;
  if (!url) throw new Error('MONGO_URL environment variable is required');

  const explicitDb = process.env.MONGO_DB_NAME;
  if (explicitDb) return { url, options: { dbName: explicitDb } };

  // If the URI has no path database (e.g. mongodb+srv://.../ or mongodb://localhost:27017),
  // default to "cloud-video-storage" so it never collides with other projects on the same cluster.
  try {
    const parsed = new URL(url);
    const hasDb = parsed.pathname && parsed.pathname !== '/';
    return { url, options: hasDb ? {} : { dbName: 'cloud-video-storage' } };
  } catch {
    return { url, options: { dbName: 'cloud-video-storage' } };
  }
}

export async function connectMongo(mongoose, label = 'service') {
  const { url, options } = getMongoOptions();
  await mongoose.connect(url, options);
  console.log(`[${label}] Connected to MongoDB (${mongoose.connection.name})`);
}
