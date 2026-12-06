import mongoose from 'mongoose';
import { defineModels } from '../shared/models.js';
import { connectMongo } from '../shared/mongo.js';

export const { Account, ApiKey, Video, Blob } = defineModels(mongoose);

export async function connectDb() {
  if (mongoose.connection.readyState !== 1) {
    await connectMongo(mongoose, 'gateway');
  }
  await Promise.all([Video.init(), Blob.init()]); // make sure unique indexes exist
}
