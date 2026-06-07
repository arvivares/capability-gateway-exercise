export interface ToolCallCostEstimate {
  toolName: string;
  baseCost: number;
  payloadBytes: number;
  payloadCost: number;
  totalCost: number;
}

const BYTES_PER_PAYLOAD_UNIT = 1024;
const DEFAULT_TOOL_BASE_COST = 2;

const TOOL_BASE_COSTS: Readonly<Record<string, number>> = {
  bookmarks_get: 1,
  bookmarks_list: 2,
  bookmarks_create: 3,
  bookmarks_delete: 3,
  bookmarks_search: 5,
};

function getPayloadBytes(payload: Record<string, unknown>): number {
  return Buffer.byteLength(JSON.stringify(payload), 'utf8');
}

function getPayloadCost(payloadBytes: number): number {
  return Math.max(1, Math.ceil(payloadBytes / BYTES_PER_PAYLOAD_UNIT));
}

export function estimateToolCallCost(
  toolName: string,
  payload: Record<string, unknown>,
): ToolCallCostEstimate {
  const baseCost = TOOL_BASE_COSTS[toolName] ?? DEFAULT_TOOL_BASE_COST;
  const payloadBytes = getPayloadBytes(payload);
  const payloadCost = getPayloadCost(payloadBytes);

  return {
    toolName,
    baseCost,
    payloadBytes,
    payloadCost,
    totalCost: baseCost + payloadCost,
  };
}
