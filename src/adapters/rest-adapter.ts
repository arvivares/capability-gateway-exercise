import { Router, Request, Response } from 'express';
import { registry } from '../core/registry';
import { createExecutionContext, runCapability } from '../core/router';
import { bearerAuth } from '../auth/bearer-auth';

const router = Router();

router.use(bearerAuth);

router.get('/capabilities', (_req: Request, res: Response) => {
  const capabilities = registry.getRestCapabilities();
  res.json({ capabilities });
});

router.get('/capabilities/:name', (req: Request, res: Response) => {
  const capability = registry.get(req.params.name);

  if (!capability) {
    res.status(404).json({ error: 'Capability not found' });
    return;
  }

  if (capability.visibility !== 'rest' && capability.visibility !== 'all') {
    res.status(404).json({ error: 'Capability not found' });
    return;
  }

  const { name, description, inputSchema, visibility } = capability;
  res.json({ name, description, inputSchema, visibility });
});

router.post('/execute', async (req: Request, res: Response) => {
  const { capability, payload } = req.body;

  if (!capability || typeof capability !== 'string') {
    res.status(400).json({ error: 'Missing or invalid "capability" field' });
    return;
  }

  const context = createExecutionContext('rest', {
    caller_id: req.user?.id,
    caller_name: req.user?.name,
    permissions: req.user?.roles,
  });

  const result = await runCapability(capability, payload || {}, context);

  if (!result.success) {
    const statusCode = result.error?.code === 'CAPABILITY_NOT_FOUND' ? 404 : 400;
    res.status(statusCode).json(result);
    return;
  }

  res.json(result);
});

export { router as restAdapter };
