import {
  CapabilityDefinition,
  CapabilityInfo,
  CapabilityVisibility,
  McpToolDefinition,
} from './types';

class CapabilityRegistry {
  private capabilities = new Map<string, CapabilityDefinition>();

  register(definition: CapabilityDefinition): void {
    if (this.capabilities.has(definition.name)) {
      throw new Error(`Capability "${definition.name}" is already registered`);
    }
    this.capabilities.set(definition.name, definition);
  }

  get(name: string): CapabilityDefinition | undefined {
    return this.capabilities.get(name);
  }

  list(visibility?: CapabilityVisibility): CapabilityDefinition[] {
    const all = Array.from(this.capabilities.values());
    if (!visibility) return all;
    return all.filter((c) => c.visibility === visibility || c.visibility === 'all');
  }

  getRestCapabilities(): CapabilityInfo[] {
    return this.list()
      .filter((c) => c.visibility === 'rest' || c.visibility === 'all')
      .map(({ name, description, inputSchema, visibility }) => ({
        name,
        description,
        inputSchema,
        visibility,
      }));
  }

  getMcpTools(): McpToolDefinition[] {
    return this.list()
      .filter((c) => c.visibility === 'mcp' || c.visibility === 'all')
      .map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema,
      }));
  }

  clear(): void {
    this.capabilities.clear();
  }
}

export const registry = new CapabilityRegistry();
