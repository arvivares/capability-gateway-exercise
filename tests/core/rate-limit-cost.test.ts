import { estimateToolCallCost } from '../../src/core/rate-limit-cost';

describe('estimateToolCallCost', () => {
  it('assigns lower cost to single-record reads than multi-record or text-search operations', () => {
    const getCost = estimateToolCallCost('bookmarks_get', { id: 'bookmark-1' });
    const listCost = estimateToolCallCost('bookmarks_list', { tag: 'typescript' });
    const searchCost = estimateToolCallCost('bookmarks_search', { query: 'typescript' });

    expect(getCost.baseCost).toBe(1);
    expect(listCost.baseCost).toBe(2);
    expect(searchCost.baseCost).toBe(5);
    expect(searchCost.totalCost).toBeGreaterThan(listCost.totalCost);
    expect(listCost.totalCost).toBeGreaterThan(getCost.totalCost);
  });

  it('assigns higher base cost to write operations than a single-record read', () => {
    const getCost = estimateToolCallCost('bookmarks_get', { id: 'bookmark-1' });
    const createCost = estimateToolCallCost('bookmarks_create', {
      url: 'https://example.com',
      title: 'Example',
    });
    const deleteCost = estimateToolCallCost('bookmarks_delete', { id: 'bookmark-1' });

    expect(createCost.baseCost).toBe(3);
    expect(deleteCost.baseCost).toBe(3);
    expect(createCost.totalCost).toBeGreaterThan(getCost.totalCost);
    expect(deleteCost.totalCost).toBeGreaterThan(getCost.totalCost);
  });

  it('uses the default base cost for unknown tools', () => {
    const estimate = estimateToolCallCost('unknown_tool', { value: true });

    expect(estimate.baseCost).toBe(2);
    expect(estimate.totalCost).toBe(estimate.baseCost + estimate.payloadCost);
  });

  it('increases cost as payload size grows', () => {
    const smallPayload = { query: 'x' };
    const largePayload = { query: 'x'.repeat(2500) };

    const smallCost = estimateToolCallCost('bookmarks_search', smallPayload);
    const largeCost = estimateToolCallCost('bookmarks_search', largePayload);

    expect(largeCost.payloadBytes).toBeGreaterThan(smallCost.payloadBytes);
    expect(largeCost.payloadCost).toBeGreaterThan(smallCost.payloadCost);
    expect(largeCost.totalCost).toBeGreaterThan(smallCost.totalCost);
  });

  it('keeps a minimum payload cost for tiny payloads', () => {
    const estimate = estimateToolCallCost('bookmarks_get', {});

    expect(estimate.payloadBytes).toBeGreaterThan(0);
    expect(estimate.payloadCost).toBe(1);
    expect(estimate.totalCost).toBe(2);
  });
});
