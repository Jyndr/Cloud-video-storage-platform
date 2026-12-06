import mongoose from 'mongoose';
import { defineModels } from '../shared/models.js';
import { connectMongo } from '../shared/mongo.js';

export const { Video, Blob } = defineModels(mongoose);

export async function connectDb() {
  if (mongoose.connection.readyState === 1) return;
  await connectMongo(mongoose, 'processing-worker');
}
