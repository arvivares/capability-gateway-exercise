import Ajv from 'ajv';
import { v4 as uuidv4 } from 'uuid';
import { registry } from './registry';
import { CallerType, CapabilityResult, ExecutionContext } from './types';

const ajv = new Ajv({ allErrors: true });

export interface CreateContextOptions {
  caller_id?: string;
  caller_name?: string;
  permissions?: string[];
  request_id?: string;
}

export function createExecutionContext(
  callerType: CallerType,
  options: CreateContextOptions = {},
): ExecutionContext {
  return {
    caller_type: callerType,
    caller_id: options.caller_id,
    caller_name: options.caller_name,
    permissions: options.permissions,
    request_id: options.request_id || uuidv4(),
    timestamp: new Date(),
  };
}

export async function runCapability(
  capabilityName: string,
  payload: Record<string, unknown>,
  context: ExecutionContext,
): Promise<CapabilityResult> {
  const capability = registry.get(capabilityName);

  if (!capability) {
    return {
      success: false,
      error: { code: 'CAPABILITY_NOT_FOUND', message: `Capability "${capabilityName}" not found` },
    };
  }

  const visibilityMatch =
    capability.visibility === 'all' || capability.visibility === context.caller_type;
  if (!visibilityMatch) {
    return {
      success: false,
      error: {
        code: 'VISIBILITY_DENIED',
        message: `Capability "${capabilityName}" is not available for ${context.caller_type} callers`,
      },
    };
  }

  const validate = ajv.compile(capability.inputSchema);
  const valid = validate(payload);
  if (!valid) {
    const errors = validate.errors?.map((e) => `${e.instancePath || '/'} ${e.message}`).join('; ');
    return {
      success: false,
      error: { code: 'VALIDATION_ERROR', message: `Invalid input: ${errors}` },
    };
  }

  try {
    const startTime = Date.now();
    const result = await capability.handler(payload, context);
    const duration = Date.now() - startTime;

    console.log(
      JSON.stringify({
        level: 'info',
        event: 'capability_executed',
        capability: capabilityName,
        caller_type: context.caller_type,
        caller_id: context.caller_id,
        request_id: context.request_id,
        success: result.success,
        duration_ms: duration,
        timestamp: context.timestamp.toISOString(),
      }),
    );

    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'capability_error',
        capability: capabilityName,
        request_id: context.request_id,
        error: message,
      }),
    );
    return {
      success: false,
      error: { code: 'EXECUTION_ERROR', message },
    };
  }
}
