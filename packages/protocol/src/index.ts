export const BRIDGE_HOST = '127.0.0.1';
export const BRIDGE_PATH = '/atcoder';
export const MESSAGE_LIMIT = 4096;
export const SAMPLE_COUNT_LIMIT = 64;
export const SAMPLE_BYTES_LIMIT = 128 * 1024;
export const OPEN_MESSAGE_LIMIT = MESSAGE_LIMIT + SAMPLE_BYTES_LIMIT * 6;
export const SOURCE_LIMIT = 128 * 1024;
export const REQUEST_TIMEOUT_MS = 4000;
export const VERSION = 3;
export const PYTHON_PROBE = '# AtCoder extension connection check\nprint("Hello, AtCoder!")\n';

export type Problem = { contestId: string; taskId: string };
export type Language = 'python' | 'cpp';
export function problemKey(problem: Problem): string {
  return `${problem.contestId}/${problem.taskId}`;
}
export type SampleCase = { number: number; input: string; output: string };
export type ProblemSamples = { cases?: SampleCase[]; timeMs?: number; memoryMiB?: number };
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
export type SyncRequest = Omit<ProbeRequest, 'type'> & { language: Language } & (
  { type: 'open'; samples?: ProblemSamples } | { type: 'read' }
);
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

export function isSampleTimeout(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 2 ** 31 - 1;
}

export function isSampleMemoryLimit(value: unknown): value is number {
  return typeof value === 'number' && value > 0 && Number.isSafeInteger(value * 1024 ** 2);
}

export function parseProblemSamples(data: unknown): ProblemSamples | undefined {
  if (!isRecord(data)) return;
  const { cases, timeMs, memoryMiB } = data;
  const result: ProblemSamples = {};
  if (isSampleTimeout(timeMs)) result.timeMs = timeMs;
  if (isSampleMemoryLimit(memoryMiB)) result.memoryMiB = memoryMiB;

  if (Array.isArray(cases) && cases.length > 0 && cases.length <= SAMPLE_COUNT_LIMIT) {
    const encoder = new TextEncoder();
    const byNumber = new Map<number, SampleCase>();
    let bytes = 0;
    for (const item of cases) {
      if (!isRecord(item) || typeof item.number !== 'number' || !Number.isSafeInteger(item.number) || item.number < 1 ||
          byNumber.has(item.number) || typeof item.input !== 'string' || typeof item.output !== 'string') return result;
      bytes += encoder.encode(item.input).length + encoder.encode(item.output).length;
      if (bytes > SAMPLE_BYTES_LIMIT) return result;
      byNumber.set(item.number, { number: item.number, input: item.input, output: item.output });
    }
    result.cases = [...byNumber.values()].sort((left, right) => left.number - right.number);
  }
  return result;
}

export function parseBridgeRequest(message: string): BridgeRequest | undefined {
  const data = parseJson(message, OPEN_MESSAGE_LIMIT);
  if (!isRecord(data) || (data.type !== 'probe' && data.type !== 'open' && data.type !== 'read') ||
      data.version !== VERSION ||
      !isToken(data.token) || !isProblem(data.problem)) return;
  if (data.type !== 'open' && new TextEncoder().encode(message).length > MESSAGE_LIMIT) return;
  const request = { version: VERSION, token: data.token, problem: data.problem } as const;
  if (data.type === 'probe') return { ...request, type: 'probe' };
  if (!isLanguage(data.language)) return;
  if (data.type === 'read') return { ...request, type: 'read', language: data.language };
  return { ...request, type: 'open', language: data.language, samples: parseProblemSamples(data.samples) };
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

export type BrowserAction = { problem: Problem; language: Language } & (
  { action: 'switch' } | { action: 'prepare' | 'submit'; source: string }
);
export type BrowserCommand = BrowserAction & { type: 'command'; id: string; expiresAt: number };
export type BrowserResult = 'applied' | 'manual-submit' | 'no-page' | 'no-form' | 'conflict' |
  'no-language' | 'language-changed' | 'busy' | 'failed';

export function parseBrowserListen(message: string): string | undefined {
  const data = parseJson(message);
  if (isRecord(data) && data.type === 'listen' && data.version === VERSION && isToken(data.token)) return data.token;
}

export function parseBrowserCommand(message: string): BrowserCommand | undefined {
  const data = parseJson(message, MESSAGE_LIMIT + SOURCE_LIMIT * 6);
  if (!isRecord(data) || data.type !== 'command' || !isToken(data.id) || !isProblem(data.problem) ||
      !isLanguage(data.language) || typeof data.expiresAt !== 'number' || !Number.isSafeInteger(data.expiresAt)) return;
  const command = { type: 'command', id: data.id, problem: data.problem, language: data.language, expiresAt: data.expiresAt } as const;
  if (data.action === 'switch') return { ...command, action: 'switch' };
  if ((data.action === 'prepare' || data.action === 'submit') && typeof data.source === 'string' &&
      data.source.length <= SOURCE_LIMIT) return { ...command, action: data.action, source: data.source };
}

export function parseBrowserResult(message: string): { id: string; result: BrowserResult } | undefined {
  const data = parseJson(message);
  if (!isRecord(data) || data.type !== 'result' || !isToken(data.id)) return;
  switch (data.result) {
    case 'applied': case 'manual-submit': case 'no-page': case 'no-form': case 'conflict':
    case 'no-language': case 'language-changed': case 'busy': case 'failed':
      return { id: data.id, result: data.result };
  }
}
