import { MongoClient, Db } from 'mongodb';
import { config } from '../config';

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connectToDatabase(uri?: string): Promise<Db> {
  if (db) return db;

  const connectionUri = uri || config.mongodbUri;
  client = new MongoClient(connectionUri);
  await client.connect();
  db = client.db();
  return db;
}

export function getDb(): Db {
  if (!db) {
    throw new Error('Database not connected. Call connectToDatabase() first.');
  }
  return db;
}

export async function closeDatabase(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    db = null;
  }
}

export function setDb(database: Db): void {
  db = database;
}
