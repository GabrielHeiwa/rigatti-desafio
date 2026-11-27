import mongoose from "mongoose";
import { logger } from "../shared/logger.js";

export async function connectDatabase(uri: string): Promise<void> {
  mongoose.set("strictQuery", true);
  await mongoose.connect(uri);
  logger.info("MongoDB conectado");
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
