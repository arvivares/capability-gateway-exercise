import { registry } from '../../src/core/registry';
import { CapabilityDefinition, CapabilityResult } from '../../src/core/types';

const mockHandler = async (): Promise<CapabilityResult> => ({ success: true, data: {} });

function makeDef(overrides: Partial<CapabilityDefinition> = {}): CapabilityDefinition {
  return {
    name: 'test_cap',
    description: 'A test capability',
    inputSchema: { type: 'object', properties: {} },
    handler: mockHandler,
    visibility: 'all',
    ...overrides,
  };
}

describe('CapabilityRegistry', () => {
  beforeEach(() => {
    registry.clear();
  });

  it('registers and retrieves a capability', () => {
    registry.register(makeDef());
    const cap = registry.get('test_cap');
    expect(cap).toBeDefined();
    expect(cap!.name).toBe('test_cap');
  });

  it('throws when registering a duplicate name', () => {
    registry.register(makeDef());
    expect(() => registry.register(makeDef())).toThrow('already registered');
  });

  it('returns undefined for unknown capability', () => {
    expect(registry.get('nonexistent')).toBeUndefined();
  });

  it('lists all capabilities when no visibility filter', () => {
    registry.register(makeDef({ name: 'a', visibility: 'rest' }));
    registry.register(makeDef({ name: 'b', visibility: 'mcp' }));
    registry.register(makeDef({ name: 'c', visibility: 'all' }));
    expect(registry.list()).toHaveLength(3);
  });

  it('filters by visibility', () => {
    registry.register(makeDef({ name: 'a', visibility: 'rest' }));
    registry.register(makeDef({ name: 'b', visibility: 'mcp' }));
    registry.register(makeDef({ name: 'c', visibility: 'all' }));

    expect(registry.list('rest')).toHaveLength(2);
    expect(registry.list('mcp')).toHaveLength(2);
  });

  it('getRestCapabilities returns only rest and all', () => {
    registry.register(makeDef({ name: 'rest_only', visibility: 'rest' }));
    registry.register(makeDef({ name: 'mcp_only', visibility: 'mcp' }));
    registry.register(makeDef({ name: 'both', visibility: 'all' }));

    const restCaps = registry.getRestCapabilities();
    expect(restCaps).toHaveLength(2);
    expect(restCaps.map((c) => c.name)).toContain('rest_only');
    expect(restCaps.map((c) => c.name)).toContain('both');
  });

  it('getMcpTools returns only mcp and all', () => {
    registry.register(makeDef({ name: 'rest_only', visibility: 'rest' }));
    registry.register(makeDef({ name: 'mcp_only', visibility: 'mcp' }));
    registry.register(makeDef({ name: 'both', visibility: 'all' }));

    const mcpTools = registry.getMcpTools();
    expect(mcpTools).toHaveLength(2);
    expect(mcpTools.map((t) => t.name)).toContain('mcp_only');
    expect(mcpTools.map((t) => t.name)).toContain('both');
  });

  it('getRestCapabilities omits the handler', () => {
    registry.register(makeDef());
    const caps = registry.getRestCapabilities();
    expect(caps[0]).not.toHaveProperty('handler');
  });

  it('getMcpTools omits visibility and handler', () => {
    registry.register(makeDef());
    const tools = registry.getMcpTools();
    expect(tools[0]).not.toHaveProperty('handler');
    expect(tools[0]).not.toHaveProperty('visibility');
  });

  it('clear removes all capabilities', () => {
    registry.register(makeDef({ name: 'a' }));
    registry.register(makeDef({ name: 'b' }));
    registry.clear();
    expect(registry.list()).toHaveLength(0);
  });
});
