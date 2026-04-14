import express from 'express';
import { fileURLToPath } from 'node:url';
import { syncSupplierSources } from './lib/supplierSyncIngestion.mjs';

export function createSupplierSyncServerApp({
  port = Number(process.env.SUPPLIER_SYNC_PORT || 3001),
  syncSupplierSourcesImpl = syncSupplierSources,
} = {}) {
  const app = express();

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_request, response) => {
    response.json({ ok: true, port });
  });

  app.post('/api/sync-all', async (request, response) => {
    const requestAbortController = new AbortController();
    const handleRequestAborted = () => {
      if (!response.writableEnded) {
        requestAbortController.abort();
      }
    };
    const handleResponseClosed = () => {
      if (!response.writableEnded) {
        requestAbortController.abort();
      }
    };

    request.on('aborted', handleRequestAborted);
    response.on('close', handleResponseClosed);

    try {
      const result = await syncSupplierSourcesImpl({
        sources: request.body?.sources,
        signal: requestAbortController.signal,
      });

      response.json({
        success: true,
        ...result,
      });
    } catch (error) {
      if (response.destroyed) {
        return;
      }

      const message = error instanceof Error ? error.message : 'Supplier sync failed';
      const status = error instanceof Error && typeof error.statusCode === 'number'
        ? error.statusCode
        : 502;

      response.status(status).json({
        success: false,
        error: message,
      });
    } finally {
      request.off('aborted', handleRequestAborted);
      response.off('close', handleResponseClosed);
    }
  });

  return app;
}

const isDirectRun = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isDirectRun) {
  const port = Number(process.env.SUPPLIER_SYNC_PORT || 3001);
  const app = createSupplierSyncServerApp({ port });

  app.listen(port, () => {
    console.log(`Supplier sync server listening on http://localhost:${port}`);
  });
}