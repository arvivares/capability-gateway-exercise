import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient, Db } from 'mongodb';
import { setDb, closeDatabase } from '../../src/db/connection';
import { createIndexes } from '../../src/db/indexes';

let mongoServer: MongoMemoryServer;
let client: MongoClient;
let db: Db;

export async function setupTestDb(): Promise<Db> {
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  client = new MongoClient(uri);
  await client.connect();
  db = client.db('test');
  setDb(db);
  await createIndexes(db);
  return db;
}

export async function teardownTestDb(): Promise<void> {
  await closeDatabase();
  if (client) await client.close();
  if (mongoServer) await mongoServer.stop();
}

export async function clearCollections(): Promise<void> {
  const collections = await db.listCollections().toArray();
  for (const col of collections) {
    await db.collection(col.name).deleteMany({});
  }
}

export function getTestDb(): Db {
  return db;
}
