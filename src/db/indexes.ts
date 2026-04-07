import { Db } from 'mongodb';

export async function createIndexes(db: Db): Promise<void> {
  const bookmarks = db.collection('bookmarks');

  await bookmarks.createIndex({ title: 'text', url: 'text', tags: 'text' });
  await bookmarks.createIndex({ createdBy: 1 });
  await bookmarks.createIndex({ folder: 1 });
  await bookmarks.createIndex({ tags: 1 });
  await bookmarks.createIndex({ createdAt: -1 });
}
