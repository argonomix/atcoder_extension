import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  BRIDGE_HOST, BRIDGE_PATH, OPEN_MESSAGE_LIMIT, PYTHON_PROBE, REQUEST_TIMEOUT_MS, VERSION,
  parseBridgeRequest, parseBrowserListen, parseBrowserResult, type BrowserAction, type BrowserCommand,
  type BrowserResult, type ProbeResponse, type SyncRequest, type SyncResponse, type SyncSource,
} from '@atcoder-extension/protocol';

export type Bridge = { pairingCode: string; dispatch(action: BrowserAction): Promise<BrowserResult>; dispose(): void };

export async function startBridge(
  extensionId: string,
  sync: (request: SyncRequest) => Promise<SyncSource>,
): Promise<Bridge> {
  if (!/^[a-p]{32}$/.test(extensionId)) throw new Error('Invalid Chromium extension ID');
  const token = randomBytes(32);
  const matchesToken = (value: string) => timingSafeEqual(Buffer.from(value, 'hex'), token);
  const origin = `chrome-extension://${extensionId}`;
  const server = createServer({ headersTimeout: 5000, requestTimeout: 5000 }, (_request, response) => {
    response.writeHead(404).end();
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: OPEN_MESSAGE_LIMIT });
  let listener: WebSocket | undefined;
  let pending: { id: string; finish(result: BrowserResult): void } | undefined;

  function listen(client: WebSocket) {
    listener?.close(1000);
    pending?.finish('failed');
    listener = client;
    const heartbeat = setInterval(() => {
      if (client.readyState === WebSocket.OPEN) client.send('heartbeat', (error) => {
        if (error) client.terminate();
      });
    }, 20_000);
    client.on('message', (data, binary) => {
      const response = binary ? undefined : parseBrowserResult(data.toString());
      if (!response) return client.close(1008);
      if (listener === client && pending?.id === response.id) pending.finish(response.result);
    });
    client.once('close', () => {
      clearInterval(heartbeat);
      if (listener !== client) return;
      listener = undefined;
      pending?.finish('failed');
    });
    client.send('listening', (error) => { if (error) client.terminate(); });
  }
  server.on('upgrade', (request, socket, head) => {
    if (request.url !== BRIDGE_PATH || request.headers.host !== host || request.headers.origin !== origin) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(request, socket, head, (client) => sockets.emit('connection', client));
  });
  sockets.on('connection', (client) => {
    const deadline = setTimeout(() => client.terminate(), REQUEST_TIMEOUT_MS);
    client.on('error', () => client.terminate());
    client.once('close', () => clearTimeout(deadline));
    client.once('message', async (data, binary) => {
      const message = binary ? '' : data.toString();
      const listenToken = parseBrowserListen(message);
      if (listenToken && matchesToken(listenToken)) {
        clearTimeout(deadline);
        listen(client);
        return;
      }
      const request = parseBridgeRequest(message);
      if (!request || !matchesToken(request.token)) {
        client.close(1008, 'Invalid request or pairing code');
        return;
      }

      const response: ProbeResponse | SyncResponse = request.type === 'probe' ? {
        type: 'probeResult',
        version: VERSION,
        problem: request.problem,
        source: PYTHON_PROBE,
      } : {
        type: 'source',
        version: VERSION,
        problem: request.problem,
        language: request.language,
        ...await sync(request).catch(() => ({ error: 'file-error' } as const)),
      };
      if (client.readyState !== client.OPEN) return;
      client.send(JSON.stringify(response), (error) => {
        if (error) client.terminate();
        else client.close(1000);
      });
    });
  });

  let host: string;
  let port: number;
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, BRIDGE_HOST, () => {
        server.off('error', reject);
        resolve();
      });
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No loopback address');
    port = address.port;
    host = `${BRIDGE_HOST}:${port}`;
  } catch (error) {
    sockets.close();
    server.close();
    throw error;
  }

  return {
    pairingCode: `${port}:${token.toString('hex')}`,
    async dispatch(action) {
      const client = listener;
      if (client?.readyState !== WebSocket.OPEN) return 'no-page';
      if (pending) return 'busy';
      const id = randomBytes(32).toString('hex');
      const command: BrowserCommand = { ...action, type: 'command', id, expiresAt: Date.now() + REQUEST_TIMEOUT_MS };
      return new Promise((resolve) => {
        const finish = (result: BrowserResult) => {
          if (pending?.id !== id) return;
          clearTimeout(timeout);
          pending = undefined;
          resolve(result);
        };
        const timeout = setTimeout(() => finish('failed'), REQUEST_TIMEOUT_MS);
        pending = { id, finish };
        client.send(JSON.stringify(command), (error) => { if (error) finish('failed'); });
      });
    },
    dispose() {
      pending?.finish('failed');
      for (const client of sockets.clients) client.terminate();
      sockets.close();
      server.close();
      server.closeAllConnections();
    },
  };
}
