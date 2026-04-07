export type CallerType = 'rest' | 'mcp';

export type CapabilityVisibility = 'rest' | 'mcp' | 'all';

export interface ExecutionContext {
  caller_type: CallerType;
  caller_id?: string;
  caller_name?: string;
  permissions?: string[];
  request_id: string;
  timestamp: Date;
}

export interface CapabilityResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export type CapabilityHandler = (
  payload: Record<string, unknown>,
  context: ExecutionContext,
) => Promise<CapabilityResult>;

export interface CapabilityDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: CapabilityHandler;
  visibility: CapabilityVisibility;
}

export interface CapabilityInfo {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  visibility: CapabilityVisibility;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface JwtPayload {
  id: string;
  name: string;
  roles: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}
