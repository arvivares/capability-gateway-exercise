import express from 'express';
import { config } from './config';
import { connectToDatabase } from './db/connection';
import { createIndexes } from './db/indexes';
import { registerBookmarkCapabilities } from './capabilities/bookmarks';
import { restAdapter } from './adapters/rest-adapter';
import { mcpAdapter } from './adapters/mcp-adapter';

async function main() {
  const app = express();
  app.use(express.json());

  const db = await connectToDatabase();
  await createIndexes(db);
  console.log('Connected to MongoDB');

  registerBookmarkCapabilities();
  console.log('Capabilities registered');

  app.use('/api', restAdapter);
  app.use('/mcp', mcpAdapter);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.listen(config.port, () => {
    console.log(`Capability Gateway listening on port ${config.port}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
