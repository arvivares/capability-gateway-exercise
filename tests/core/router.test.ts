import { registry } from '../../src/core/registry';
import { runCapability, createExecutionContext } from '../../src/core/router';
import { CapabilityResult } from '../../src/core/types';

describe('createExecutionContext', () => {
  it('creates context with caller type and defaults', () => {
    const ctx = createExecutionContext('rest');
    expect(ctx.caller_type).toBe('rest');
    expect(ctx.request_id).toBeDefined();
    expect(ctx.timestamp).toBeInstanceOf(Date);
  });

  it('includes optional fields when provided', () => {
    const ctx = createExecutionContext('mcp', {
      caller_id: 'user-1',
      caller_name: 'Test User',
      permissions: ['admin'],
      request_id: 'custom-id',
    });
    expect(ctx.caller_id).toBe('user-1');
    expect(ctx.caller_name).toBe('Test User');
    expect(ctx.permissions).toEqual(['admin']);
    expect(ctx.request_id).toBe('custom-id');
  });
});

describe('runCapability', () => {
  beforeEach(() => {
    registry.clear();
  });

  it('returns error for unknown capability', async () => {
    const ctx = createExecutionContext('rest');
    const result = await runCapability('nonexistent', {}, ctx);
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('CAPABILITY_NOT_FOUND');
  });

  it('returns error when visibility does not match', async () => {
    registry.register({
      name: 'rest_only',
      description: 'REST only',
      inputSchema: { type: 'object', properties: {} },
      handler: async (): Promise<CapabilityResult> => ({ success: true }),
      visibility: 'rest',
    });

    const ctx = createExecutionContext('mcp');
    const result = await runCapability('rest_only', {}, ctx);
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('VISIBILITY_DENIED');
  });

  it('allows "all" visibility for any caller type', async () => {
    registry.register({
      name: 'universal',
      description: 'Universal',
      inputSchema: { type: 'object', properties: {} },
      handler: async (): Promise<CapabilityResult> => ({ success: true, data: { ok: true } }),
      visibility: 'all',
    });

    const restResult = await runCapability('universal', {}, createExecutionContext('rest'));
    expect(restResult.success).toBe(true);

    const mcpResult = await runCapability('universal', {}, createExecutionContext('mcp'));
    expect(mcpResult.success).toBe(true);
  });

  it('validates input against schema', async () => {
    registry.register({
      name: 'validated',
      description: 'Needs name',
      inputSchema: {
        type: 'object',
        properties: { name: { type: 'string' } },
        required: ['name'],
      },
      handler: async (): Promise<CapabilityResult> => ({ success: true }),
      visibility: 'all',
    });

    const ctx = createExecutionContext('rest');
    const result = await runCapability('validated', {}, ctx);
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('VALIDATION_ERROR');
  });

  it('executes handler with valid input', async () => {
    registry.register({
      name: 'echo',
      description: 'Echoes input',
      inputSchema: {
        type: 'object',
        properties: { message: { type: 'string' } },
        required: ['message'],
      },
      handler: async (payload): Promise<CapabilityResult> => ({
        success: true,
        data: { echo: payload.message },
      }),
      visibility: 'all',
    });

    const ctx = createExecutionContext('rest');
    const result = await runCapability('echo', { message: 'hello' }, ctx);
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ echo: 'hello' });
  });

  it('catches handler errors gracefully', async () => {
    registry.register({
      name: 'failing',
      description: 'Always fails',
      inputSchema: { type: 'object', properties: {} },
      handler: async (): Promise<CapabilityResult> => {
        throw new Error('Something broke');
      },
      visibility: 'all',
    });

    const ctx = createExecutionContext('rest');
    const result = await runCapability('failing', {}, ctx);
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('EXECUTION_ERROR');
    expect(result.error?.message).toBe('Something broke');
  });

  it('rejects additional properties when schema forbids them', async () => {
    registry.register({
      name: 'strict',
      description: 'Strict schema',
      inputSchema: {
        type: 'object',
        properties: { name: { type: 'string' } },
        additionalProperties: false,
      },
      handler: async (): Promise<CapabilityResult> => ({ success: true }),
      visibility: 'all',
    });

    const ctx = createExecutionContext('rest');
    const result = await runCapability('strict', { name: 'ok', extra: 'nope' }, ctx);
    expect(result.success).toBe(false);
    expect(result.error?.code).toBe('VALIDATION_ERROR');
  });
});
