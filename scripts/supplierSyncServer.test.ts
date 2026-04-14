import { request as httpRequest, type Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSupplierSyncServerApp } from './supplierSyncServer.mjs';

describe('supplierSyncServer', () => {
  let server: Server | null = null;

  afterEach(async () => {
    if (!server) {
      return;
    }

    await new Promise<void>((resolve) => {
      server?.close(() => resolve());
    });
    server = null;
  });

  it('does not abort a healthy sync request before sending the response', async () => {
    const syncSupplierSourcesImpl = vi.fn().mockImplementation(async ({ signal }) => {
      await Promise.resolve();
      expect(signal.aborted).toBe(false);

      return {
        data: {},
        audit: {
          sourceCount: 0,
          sourceLabels: [],
          totalFound: 0,
          pulledTotal: 0,
          pulledUniqueSku: 0,
          sources: [],
        },
      };
    });
    const app = createSupplierSyncServerApp({
      port: 0,
      syncSupplierSourcesImpl,
    });

    server = await new Promise<Server>((resolve) => {
      const nextServer = app.listen(0, () => resolve(nextServer));
    });

    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Expected the supplier sync test server to bind to a TCP port');
    }

    const response = await fetch(`http://127.0.0.1:${address.port}/api/sync-all`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sources: [] }),
    });
    const payload = await response.json() as {
      success: boolean;
    };

    expect(response.ok).toBe(true);
    expect(payload.success).toBe(true);
    expect(syncSupplierSourcesImpl).toHaveBeenCalledTimes(1);
  });

  it('surfaces upstream supplier failures as 502 even when the message contains config-like words', async () => {
    const upstreamError = new Error('upstream parse error from supplier');
    (upstreamError as Error & { statusCode: number }).statusCode = 502;
    const syncSupplierSourcesImpl = vi.fn().mockRejectedValue(upstreamError);
    const app = createSupplierSyncServerApp({
      port: 0,
      syncSupplierSourcesImpl,
    });

    server = await new Promise<Server>((resolve) => {
      const nextServer = app.listen(0, () => resolve(nextServer));
    });

    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Expected the supplier sync test server to bind to a TCP port');
    }

    const response = await fetch(`http://127.0.0.1:${address.port}/api/sync-all`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sources: [] }),
    });
    const payload = await response.json() as {
      error: string;
      success: boolean;
    };

    expect(response.status).toBe(502);
    expect(payload.success).toBe(false);
    expect(payload.error).toContain('upstream parse error from supplier');
  });

  it('aborts the sync worker when the client disconnects after sending the request body', async () => {
    let resolveAbortObserved: (() => void) | null = null;
    const abortObserved = new Promise<void>((resolve) => {
      resolveAbortObserved = resolve;
    });
    const syncSupplierSourcesImpl = vi.fn().mockImplementation(async ({ signal }) => {
      await new Promise<void>((resolve, reject) => {
        const handleAbort = () => {
          resolveAbortObserved?.();
          reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
        };

        signal.addEventListener('abort', handleAbort, { once: true });
      });

      return {
        data: {},
        audit: {
          sourceCount: 0,
          sourceLabels: [],
          totalFound: 0,
          pulledTotal: 0,
          pulledUniqueSku: 0,
          sources: [],
        },
      };
    });
    const app = createSupplierSyncServerApp({
      port: 0,
      syncSupplierSourcesImpl,
    });

    server = await new Promise<Server>((resolve) => {
      const nextServer = app.listen(0, () => resolve(nextServer));
    });

    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Expected the supplier sync test server to bind to a TCP port');
    }

    await new Promise<void>((resolve) => {
      const request = httpRequest({
        hostname: '127.0.0.1',
        port: address.port,
        path: '/api/sync-all',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      request.on('finish', () => {
        request.destroy();
        resolve();
      });
      request.on('error', () => resolve());
      request.on('response', (response) => {
        response.resume();
      });

      request.write(JSON.stringify({ sources: [] }));
      request.end();
    });

    await abortObserved;
    expect(syncSupplierSourcesImpl).toHaveBeenCalledTimes(1);
  });
});