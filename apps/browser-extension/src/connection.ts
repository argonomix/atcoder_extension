import {
  BRIDGE_HOST, BRIDGE_PATH, REQUEST_TIMEOUT_MS, parseProbeResponse, parseSyncResponse,
  type BridgeRequest, type ProbeResponse, type SyncResponse,
} from '@atcoder-extension/protocol';

export type Pairing = { id: string; code: string };

export function requestBridge(request: BridgeRequest & { type: 'probe' }, port: number): Promise<ProbeResponse>;
export function requestBridge(request: BridgeRequest & { type: 'open' | 'read' }, port: number): Promise<SyncResponse>;
export function requestBridge(request: BridgeRequest, port: number): Promise<ProbeResponse | SyncResponse> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://${BRIDGE_HOST}:${port}${BRIDGE_PATH}`);
    const timeout = setTimeout(() => fail('VS Code への接続がタイムアウトしました。'), REQUEST_TIMEOUT_MS);
    const cleanup = () => {
      clearTimeout(timeout);
      socket.onclose = socket.onerror = null;
      socket.close();
    };
    function fail(message: string) {
      cleanup();
      reject(new Error(message));
    }
    socket.onopen = () => socket.send(JSON.stringify(request));
    socket.onerror = () => fail('VS Code に接続できません。ブリッジと拡張機能 ID を確認してください。');
    socket.onclose = (event) => fail(event.code === 1008
      ? 'ペアリングが拒否されました。両方の拡張機能を更新し、ペアリングコードを確認してください。'
      : 'VS Code との接続が切断されました。');
    socket.onmessage = ({ data }) => {
      const response = typeof data !== 'string' ? undefined : request.type === 'probe'
        ? parseProbeResponse(data, request.problem) : parseSyncResponse(data, request.problem, request.language);
      if (!response) {
        fail('VS Code から想定外の応答を受け取りました。');
        return;
      }
      cleanup();
      resolve(response);
    };
  });
}
