import { ObjectId, Document } from 'mongodb';
import { getDb } from '../db/connection';

export interface Bookmark {
  url: string;
  title: string;
  description?: string;
  tags: string[];
  folder?: string;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BookmarkWithId extends Bookmark {
  _id: string;
}

const COLLECTION = 'bookmarks';

function collection() {
  return getDb().collection(COLLECTION);
}

function toBookmark(doc: Document): BookmarkWithId {
  return {
    _id: (doc._id as ObjectId).toHexString(),
    url: doc.url as string,
    title: doc.title as string,
    description: doc.description as string | undefined,
    tags: (doc.tags as string[]) || [],
    folder: doc.folder as string | undefined,
    createdBy: doc.createdBy as string,
    createdAt: doc.createdAt as Date,
    updatedAt: doc.updatedAt as Date,
  };
}

export async function createBookmark(data: {
  url: string;
  title: string;
  description?: string;
  tags?: string[];
  folder?: string;
  createdBy: string;
}): Promise<BookmarkWithId> {
  const now = new Date();
  const doc: Bookmark = {
    url: data.url,
    title: data.title,
    description: data.description,
    tags: data.tags || [],
    folder: data.folder,
    createdBy: data.createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const result = await collection().insertOne(doc);
  return { ...doc, _id: result.insertedId.toHexString() };
}

export async function listBookmarks(filters: {
  folder?: string;
  tag?: string;
  createdBy?: string;
}): Promise<BookmarkWithId[]> {
  const query: Record<string, unknown> = {};

  if (filters.folder) query.folder = filters.folder;
  if (filters.tag) query.tags = filters.tag;
  if (filters.createdBy) query.createdBy = filters.createdBy;

  const docs = await collection().find(query).sort({ createdAt: -1 }).toArray();
  return docs.map(toBookmark);
}

export async function getBookmarkById(id: string): Promise<BookmarkWithId | null> {
  if (!ObjectId.isValid(id)) return null;

  const doc = await collection().findOne({ _id: new ObjectId(id) });
  return doc ? toBookmark(doc) : null;
}

export async function deleteBookmark(id: string): Promise<boolean> {
  if (!ObjectId.isValid(id)) return false;

  const result = await collection().deleteOne({ _id: new ObjectId(id) });
  return result.deletedCount === 1;
}

export async function searchBookmarks(
  query: string,
  createdBy?: string,
): Promise<BookmarkWithId[]> {
  const filter: Record<string, unknown> = { $text: { $search: query } };
  if (createdBy) filter.createdBy = createdBy;

  const docs = await collection()
    .find(filter, { projection: { score: { $meta: 'textScore' } } })
    .sort({ score: { $meta: 'textScore' } })
    .toArray();

  return docs.map(toBookmark);
}
