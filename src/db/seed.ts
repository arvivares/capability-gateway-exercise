import { connectToDatabase, closeDatabase } from './connection';
import { createIndexes } from './indexes';
import { generateToken } from '../auth/bearer-auth';

const SEED_USER_ID = 'seed-user-001';

const sampleBookmarks = [
  {
    url: 'https://nodejs.org/docs/latest/api/',
    title: 'Node.js API Documentation',
    description: 'Official Node.js API reference',
    tags: ['nodejs', 'documentation', 'api'],
    folder: 'Development',
    createdBy: SEED_USER_ID,
    createdAt: new Date('2024-01-15'),
    updatedAt: new Date('2024-01-15'),
  },
  {
    url: 'https://www.typescriptlang.org/docs/',
    title: 'TypeScript Documentation',
    description: 'Official TypeScript handbook and reference',
    tags: ['typescript', 'documentation', 'language'],
    folder: 'Development',
    createdBy: SEED_USER_ID,
    createdAt: new Date('2024-01-20'),
    updatedAt: new Date('2024-01-20'),
  },
  {
    url: 'https://expressjs.com/en/guide/routing.html',
    title: 'Express Routing Guide',
    description: 'How routing works in Express.js',
    tags: ['express', 'nodejs', 'routing'],
    folder: 'Development',
    createdBy: SEED_USER_ID,
    createdAt: new Date('2024-02-01'),
    updatedAt: new Date('2024-02-01'),
  },
  {
    url: 'https://www.mongodb.com/docs/drivers/node/current/',
    title: 'MongoDB Node.js Driver Docs',
    description: 'MongoDB native driver for Node.js',
    tags: ['mongodb', 'database', 'nodejs'],
    folder: 'Development',
    createdBy: SEED_USER_ID,
    createdAt: new Date('2024-02-10'),
    updatedAt: new Date('2024-02-10'),
  },
  {
    url: 'https://spec.modelcontextprotocol.io/',
    title: 'MCP Specification',
    description: 'Model Context Protocol specification',
    tags: ['mcp', 'ai', 'protocol'],
    folder: 'AI & ML',
    createdBy: SEED_USER_ID,
    createdAt: new Date('2024-03-01'),
    updatedAt: new Date('2024-03-01'),
  },
  {
    url: 'https://platform.openai.com/docs',
    title: 'OpenAI Platform Docs',
    description: 'API documentation for OpenAI services',
    tags: ['openai', 'ai', 'api'],
    folder: 'AI & ML',
    createdBy: SEED_USER_ID,
    createdAt: new Date('2024-03-05'),
    updatedAt: new Date('2024-03-05'),
  },
  {
    url: 'https://news.ycombinator.com',
    title: 'Hacker News',
    description: 'Tech news and discussion',
    tags: ['news', 'tech', 'community'],
    folder: 'Reading',
    createdBy: SEED_USER_ID,
    createdAt: new Date('2024-03-10'),
    updatedAt: new Date('2024-03-10'),
  },
  {
    url: 'https://arxiv.org/list/cs.AI/recent',
    title: 'arXiv CS.AI Recent Papers',
    description: 'Latest AI research papers',
    tags: ['ai', 'research', 'papers'],
    folder: 'Reading',
    createdBy: SEED_USER_ID,
    createdAt: new Date('2024-03-15'),
    updatedAt: new Date('2024-03-15'),
  },
];

async function seed() {
  console.log('Connecting to database...');
  const db = await connectToDatabase();

  console.log('Creating indexes...');
  await createIndexes(db);

  console.log('Clearing existing bookmarks...');
  await db.collection('bookmarks').deleteMany({});

  console.log('Inserting sample bookmarks...');
  await db.collection('bookmarks').insertMany(sampleBookmarks);

  console.log(`Seeded ${sampleBookmarks.length} bookmarks.`);

  const token = generateToken({ id: SEED_USER_ID, name: 'Dev User', roles: ['admin'] }, '30d');
  console.log('\n--- Dev Token (valid 30 days) ---');
  console.log(token);
  console.log('\nUsage:');
  console.log(`  curl -H "Authorization: Bearer ${token}" http://localhost:3000/api/capabilities`);

  await closeDatabase();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
