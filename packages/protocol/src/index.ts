export const BRIDGE_HOST = '127.0.0.1';
export const BRIDGE_PATH = '/atcoder';
export const MESSAGE_LIMIT = 4096;
export const SOURCE_LIMIT = 128 * 1024;
export const REQUEST_TIMEOUT_MS = 4000;
export const VERSION = 2;
export const PYTHON_PROBE = '# AtCoder extension connection check\nprint("Hello, AtCoder!")\n';

export type Problem = { contestId: string; taskId: string };
export type Language = 'python' | 'cpp';
export const LANGUAGE_LABEL: Record<Language, string> = {
  python: 'Python (CPython)',
  cpp: 'C++23 (GCC)',
};

export function isLanguage(value: unknown): value is Language {
  return value === 'python' || value === 'cpp';
}
export type ProbeRequest = {
  type: 'probe';
  version: typeof VERSION;
  token: string;
  problem: Problem;
};
export type ProbeResponse = {
  type: 'probeResult';
  version: typeof VERSION;
  problem: Problem;
  source: string;
};
export type SyncRequest = Omit<ProbeRequest, 'type'> & { type: 'open' | 'read'; language: Language };
export type BridgeRequest = ProbeRequest | SyncRequest;
export type SyncError = 'not-open' | 'file-error' | 'source-too-large';
export type SyncSource = { source: string } | { error: SyncError };
export type SyncResponse = {
  type: 'source';
  version: typeof VERSION;
  problem: Problem;
  language: Language;
} & SyncSource;

export function parseProblemUrl(url: string): Problem | undefined {
  let page: URL;
  try {
    page = new URL(url);
  } catch {
    return;
  }
  if (page.origin !== 'https://atcoder.jp') return;
  const match = /^\/contests\/([a-zA-Z0-9_-]{1,128})\/tasks\/([a-zA-Z0-9_-]{1,128})\/?$/.exec(page.pathname);
  if (match) return { contestId: match[1], taskId: match[2] };
}

export function isToken(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

export function parsePairingCode(value: string): { port: number; token: string } | undefined {
  const [portText, token, extra] = value.trim().split(':');
  const port = Number(portText);
  if (extra !== undefined || !/^\d{1,5}$/.test(portText) || port < 1 || port > 65535 || !isToken(token)) return;
  return { port, token };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isProblem(value: unknown): value is Problem {
  return isRecord(value) && [value.contestId, value.taskId].every(
    (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id),
  );
}

function parseJson(message: string, limit = MESSAGE_LIMIT): unknown {
  if (message.length > limit) return;
  try {
    return JSON.parse(message);
  } catch {
    return undefined;
  }
}

export function parseBridgeRequest(message: string): BridgeRequest | undefined {
  const data = parseJson(message);
  if (!isRecord(data) || (data.type !== 'probe' && data.type !== 'open' && data.type !== 'read') ||
      data.version !== VERSION ||
      !isToken(data.token) || !isProblem(data.problem)) return;
  const request = { version: VERSION, token: data.token, problem: data.problem } as const;
  if (data.type === 'probe') return { ...request, type: data.type };
  if (isLanguage(data.language)) return { ...request, type: data.type, language: data.language };
}

export function parseProbeResponse(message: string, problem: Problem): ProbeResponse | undefined {
  const data = parseJson(message);
  if (!isRecord(data) || data.type !== 'probeResult' || data.version !== VERSION ||
      !isProblem(data.problem) || data.problem.contestId !== problem.contestId ||
      data.problem.taskId !== problem.taskId || data.source !== PYTHON_PROBE) return;
  return { type: 'probeResult', version: VERSION, problem, source: data.source };
}

export function parseSyncResponse(message: string, problem: Problem, language: Language): SyncResponse | undefined {
  const data = parseJson(message, MESSAGE_LIMIT + SOURCE_LIMIT * 6);
  if (!isRecord(data) || data.type !== 'source' || data.version !== VERSION ||
      !isProblem(data.problem) || data.problem.contestId !== problem.contestId ||
      data.problem.taskId !== problem.taskId || data.language !== language) return;
  const response = { type: 'source', version: VERSION, problem, language } as const;
  if (typeof data.source === 'string' && data.source.length <= SOURCE_LIMIT && data.error === undefined) {
    return { ...response, source: data.source };
  }
  if (data.source === undefined &&
      (data.error === 'not-open' || data.error === 'file-error' || data.error === 'source-too-large')) {
    return { ...response, error: data.error };
  }
}
