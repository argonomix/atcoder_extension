import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import type { SampleTarget } from './problems';

const outputLimit = 256 * 1024;
const compileTimeout = 30_000;
const memoryLimiter = '/usr/bin/prlimit';

export type SampleRunOptions = {
  executable: string;
  timeoutMs: number;
  memoryMiB: number;
};

type Interrupted = 'cancelled' | 'timeout' | 'output-limit';
type ProcessResult = {
  code: number | null;
  signal: NodeJS.Signals | null;
  interrupted?: Interrupted;
  error?: NodeJS.ErrnoException;
  stdout: string;
  stderr: string;
  elapsedMs: number;
};

const interruptedMessage: Record<Interrupted, string> = {
  cancelled: 'Cancelled',
  timeout: 'Time limit exceeded',
  'output-limit': 'Output limit exceeded (256 KiB)',
};

function execute(
  command: string, args: string[], cwd: string, input: string, timeoutMs: number, cancellation: AbortSignal,
): Promise<ProcessResult> {
  const started = performance.now();
  if (cancellation.aborted) {
    return Promise.resolve({ code: null, signal: null, interrupted: 'cancelled', stdout: '', stderr: '', elapsedMs: 0 });
  }
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, detached: true, stdio: 'pipe' });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let received = 0;
    let interrupted: Interrupted | undefined;
    let error: NodeJS.ErrnoException | undefined;
    let exitedAt: number | undefined;

    function killGroup() {
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch (reason) {
        if ((reason as NodeJS.ErrnoException).code !== 'ESRCH') child.kill('SIGKILL');
      }
    }

    function interrupt(reason: Interrupted) {
      interrupted ??= reason;
      if (exitedAt === undefined) killGroup();
    }

    function capture(chunks: Buffer[], chunk: Buffer) {
      const remaining = outputLimit - received;
      if (remaining > 0) chunks.push(chunk.subarray(0, remaining));
      received += Math.min(remaining, chunk.length);
      if (chunk.length > remaining) interrupt('output-limit');
    }

    function recordError(reason: NodeJS.ErrnoException) {
      error ??= reason;
      if (exitedAt === undefined) killGroup();
    }

    const timer = setTimeout(() => interrupt('timeout'), timeoutMs);
    const cancel = () => interrupt('cancelled');
    cancellation.addEventListener('abort', cancel, { once: true });
    child.stdout.on('data', (chunk: Buffer) => capture(stdout, chunk));
    child.stderr.on('data', (chunk: Buffer) => capture(stderr, chunk));
    child.on('error', recordError);
    child.once('exit', () => {
      exitedAt = performance.now();
      clearTimeout(timer);
      // A forked child can keep the pipes open even after the solution exits.
      killGroup();
    });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      cancellation.removeEventListener('abort', cancel);
      resolve({
        code, signal, interrupted, error, stdout: Buffer.concat(stdout).toString(), stderr: Buffer.concat(stderr).toString(),
        elapsedMs: Math.round((exitedAt ?? performance.now()) - started),
      });
    });
    child.stdin.on('error', (reason: NodeJS.ErrnoException) => {
      if (reason.code !== 'EPIPE' && reason.code !== 'ERR_STREAM_DESTROYED') recordError(reason);
    });
    child.stdin.end(input);
  });
}

function processFailure(result: ProcessResult, executable: string): string | undefined {
  if (result.interrupted) return interruptedMessage[result.interrupted];
  if (result.error) return result.error.code === 'ENOENT'
    ? `Executable ${executable} was not found in WSL.` : result.error.message;
  if (result.signal) return `Terminated by ${result.signal}`;
  if (result.code !== 0) return `Exit code ${result.code}`;
}

function tokens(output: string): string {
  return output.trim().replace(/\s+/g, ' ');
}

export async function runSamples(
  target: SampleTarget, options: SampleRunOptions, cancellation: AbortSignal, log: (line: string) => void,
  progress: (message: string) => void,
): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'atcoder-samples-'));
  const { executable, timeoutMs, memoryMiB } = options;
  const cpp = target.language === 'cpp';
  const sourceFile = join(dir, cpp ? 'main.cpp' : 'main.py');
  const binary = join(dir, 'solution');
  const limit = memoryMiB * 1024 ** 2;
  try {
    await writeFile(sourceFile, target.source, { flag: 'wx' });
    if (cpp) {
      progress('Compiling C++');
      const compile = await execute(executable, [
        '-std=c++23', '-O2', '-iquote', dirname(target.file), sourceFile, '-o', binary,
      ], dir, '', compileTimeout, cancellation);
      const failure = processFailure(compile, executable);
      if (compile.stdout) log(`Compiler stdout:\n${compile.stdout}`);
      if (compile.stderr) log(`Compiler stderr:\n${compile.stderr}`);
      if (failure) return compile.interrupted === 'cancelled' ? failure : `Compilation failed. ${failure}`;
    }

    const cases = target.samples.cases;
    let passed = 0;
    for (const [index, sample] of cases.entries()) {
      if (cancellation.aborted) return 'Cancelled';
      progress(`Sample ${sample.number} (${index + 1}/${cases.length})`);
      const run = await execute(memoryLimiter, [
        `--as=${limit}:${limit}`, '--', ...(cpp ? [binary] : [executable, sourceFile]),
      ], dir, sample.input, timeoutMs, cancellation);
      const failure = processFailure(run, memoryLimiter);
      if (run.interrupted === 'cancelled') return 'Cancelled';
      // prlimit reports setup and exec failures through stderr after it starts.
      if (run.error || (failure && run.stderr.startsWith('prlimit:'))) {
        if (run.stderr) log(run.stderr);
        return `Could not start sample execution. ${failure}`;
      }
      const matches = !failure && tokens(run.stdout) === tokens(sample.output);
      if (matches) passed++;
      log(`Sample ${sample.number}: ${matches ? 'Passed' : failure ?? 'Output mismatch'} (${run.elapsedMs} ms)`);
      if (!matches) {
        log(`Expected:\n${sample.output}`);
        log(`Actual:\n${run.stdout}`);
      }
      if (run.stderr) log(`Stderr:\n${run.stderr}`);
    }
    return `Passed ${passed}/${cases.length} samples`;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
