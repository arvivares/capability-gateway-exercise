import { registry } from '../../core/registry';
import { CapabilityResult, ExecutionContext } from '../../core/types';
import * as bookmarksService from '../../services/bookmarks-service';

export function registerBookmarkCapabilities(): void {
  registry.register({
    name: 'bookmarks_create',
    description: 'Create a new bookmark with a URL, title, optional tags and folder',
    visibility: 'all',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'The URL to bookmark' },
        title: { type: 'string', description: 'Display title for the bookmark' },
        description: { type: 'string', description: 'Optional description' },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Tags for categorization',
        },
        folder: { type: 'string', description: 'Folder to organize the bookmark into' },
      },
      required: ['url', 'title'],
      additionalProperties: false,
    },
    handler: async (
      payload: Record<string, unknown>,
      context: ExecutionContext,
    ): Promise<CapabilityResult> => {
      const bookmark = await bookmarksService.createBookmark({
        url: payload.url as string,
        title: payload.title as string,
        description: payload.description as string | undefined,
        tags: (payload.tags as string[]) || [],
        folder: payload.folder as string | undefined,
        createdBy: context.caller_id || 'anonymous',
      });
      return { success: true, data: bookmark };
    },
  });

  registry.register({
    name: 'bookmarks_list',
    description: 'List bookmarks with optional filters by folder or tag',
    visibility: 'all',
    inputSchema: {
      type: 'object',
      properties: {
        folder: { type: 'string', description: 'Filter by folder name' },
        tag: { type: 'string', description: 'Filter by tag' },
      },
      additionalProperties: false,
    },
    handler: async (
      payload: Record<string, unknown>,
      context: ExecutionContext,
    ): Promise<CapabilityResult> => {
      const bookmarks = await bookmarksService.listBookmarks({
        folder: payload.folder as string | undefined,
        tag: payload.tag as string | undefined,
        createdBy: context.caller_id,
      });
      return { success: true, data: bookmarks };
    },
  });

  registry.register({
    name: 'bookmarks_get',
    description: 'Get a single bookmark by its ID',
    visibility: 'all',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The bookmark ID' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: async (payload: Record<string, unknown>): Promise<CapabilityResult> => {
      const bookmark = await bookmarksService.getBookmarkById(payload.id as string);
      if (!bookmark) {
        return {
          success: false,
          error: { code: 'NOT_FOUND', message: 'Bookmark not found' },
        };
      }
      return { success: true, data: bookmark };
    },
  });

  registry.register({
    name: 'bookmarks_delete',
    description: 'Delete a bookmark by its ID',
    visibility: 'all',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The bookmark ID to delete' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: async (payload: Record<string, unknown>): Promise<CapabilityResult> => {
      const deleted = await bookmarksService.deleteBookmark(payload.id as string);
      if (!deleted) {
        return {
          success: false,
          error: { code: 'NOT_FOUND', message: 'Bookmark not found' },
        };
      }
      return { success: true, data: { deleted: true } };
    },
  });

  registry.register({
    name: 'bookmarks_search',
    description: 'Search bookmarks by text query across title, URL, and tags',
    visibility: 'all',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query text' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    handler: async (
      payload: Record<string, unknown>,
      context: ExecutionContext,
    ): Promise<CapabilityResult> => {
      const results = await bookmarksService.searchBookmarks(
        payload.query as string,
        context.caller_id,
      );
      return { success: true, data: results };
    },
  });
}
