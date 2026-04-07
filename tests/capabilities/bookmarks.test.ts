import { registry } from '../../src/core/registry';
import { runCapability, createExecutionContext } from '../../src/core/router';
import { registerBookmarkCapabilities } from '../../src/capabilities/bookmarks';
import { setupTestDb, teardownTestDb, clearCollections, getTestDb } from '../helpers/setup';

describe('Bookmark Capabilities', () => {
  beforeAll(async () => {
    await setupTestDb();
    registry.clear();
    registerBookmarkCapabilities();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearCollections();
    // Re-create text index after clearing
    const db = getTestDb();
    await db
      .collection('bookmarks')
      .createIndex({ title: 'text', url: 'text', tags: 'text' })
      .catch(() => {});
  });

  const ctx = () => createExecutionContext('rest', { caller_id: 'test-user', caller_name: 'Test' });

  describe('bookmarks_create', () => {
    it('creates a bookmark with required fields', async () => {
      const result = await runCapability(
        'bookmarks_create',
        { url: 'https://example.com', title: 'Example' },
        ctx(),
      );
      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        url: 'https://example.com',
        title: 'Example',
        createdBy: 'test-user',
      });
    });

    it('creates a bookmark with all fields', async () => {
      const result = await runCapability(
        'bookmarks_create',
        {
          url: 'https://example.com',
          title: 'Example',
          description: 'A site',
          tags: ['test', 'demo'],
          folder: 'Testing',
        },
        ctx(),
      );
      expect(result.success).toBe(true);
      const data = result.data as Record<string, unknown>;
      expect(data.tags).toEqual(['test', 'demo']);
      expect(data.folder).toBe('Testing');
    });

    it('rejects missing required fields', async () => {
      const result = await runCapability('bookmarks_create', { url: 'https://example.com' }, ctx());
      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('bookmarks_list', () => {
    beforeEach(async () => {
      const c = ctx();
      await runCapability(
        'bookmarks_create',
        { url: 'https://a.com', title: 'A', folder: 'Dev', tags: ['js'] },
        c,
      );
      await runCapability(
        'bookmarks_create',
        { url: 'https://b.com', title: 'B', folder: 'Dev', tags: ['ts'] },
        c,
      );
      await runCapability(
        'bookmarks_create',
        { url: 'https://c.com', title: 'C', folder: 'Design', tags: ['css'] },
        c,
      );
    });

    it('lists all bookmarks for user', async () => {
      const result = await runCapability('bookmarks_list', {}, ctx());
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3);
    });

    it('filters by folder', async () => {
      const result = await runCapability('bookmarks_list', { folder: 'Dev' }, ctx());
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
    });

    it('filters by tag', async () => {
      const result = await runCapability('bookmarks_list', { tag: 'js' }, ctx());
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });
  });

  describe('bookmarks_get', () => {
    it('retrieves a bookmark by ID', async () => {
      const created = await runCapability(
        'bookmarks_create',
        { url: 'https://get-me.com', title: 'Get Me' },
        ctx(),
      );
      const id = (created.data as Record<string, unknown>)._id as string;

      const result = await runCapability('bookmarks_get', { id }, ctx());
      expect(result.success).toBe(true);
      expect((result.data as Record<string, unknown>).title).toBe('Get Me');
    });

    it('returns error for nonexistent ID', async () => {
      const result = await runCapability(
        'bookmarks_get',
        { id: '000000000000000000000000' },
        ctx(),
      );
      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('NOT_FOUND');
    });

    it('returns error for invalid ID format', async () => {
      const result = await runCapability('bookmarks_get', { id: 'not-valid' }, ctx());
      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('NOT_FOUND');
    });
  });

  describe('bookmarks_delete', () => {
    it('deletes an existing bookmark', async () => {
      const created = await runCapability(
        'bookmarks_create',
        { url: 'https://delete-me.com', title: 'Delete Me' },
        ctx(),
      );
      const id = (created.data as Record<string, unknown>)._id as string;

      const result = await runCapability('bookmarks_delete', { id }, ctx());
      expect(result.success).toBe(true);

      const check = await runCapability('bookmarks_get', { id }, ctx());
      expect(check.success).toBe(false);
    });

    it('returns error when deleting nonexistent bookmark', async () => {
      const result = await runCapability(
        'bookmarks_delete',
        { id: '000000000000000000000000' },
        ctx(),
      );
      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('NOT_FOUND');
    });
  });

  describe('bookmarks_search', () => {
    beforeEach(async () => {
      const c = ctx();
      await runCapability(
        'bookmarks_create',
        { url: 'https://react.dev', title: 'React Documentation', tags: ['react', 'frontend'] },
        c,
      );
      await runCapability(
        'bookmarks_create',
        { url: 'https://angular.io', title: 'Angular Framework', tags: ['angular', 'frontend'] },
        c,
      );
      await runCapability(
        'bookmarks_create',
        { url: 'https://mongodb.com', title: 'MongoDB Database', tags: ['database'] },
        c,
      );
    });

    it('finds bookmarks by title text', async () => {
      const result = await runCapability('bookmarks_search', { query: 'React' }, ctx());
      expect(result.success).toBe(true);
      expect((result.data as unknown[]).length).toBeGreaterThanOrEqual(1);
    });

    it('finds bookmarks by tag text', async () => {
      const result = await runCapability('bookmarks_search', { query: 'frontend' }, ctx());
      expect(result.success).toBe(true);
      expect((result.data as unknown[]).length).toBeGreaterThanOrEqual(1);
    });

    it('returns empty array for no matches', async () => {
      const result = await runCapability('bookmarks_search', { query: 'nonexistentxyz' }, ctx());
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
    });
  });
});
