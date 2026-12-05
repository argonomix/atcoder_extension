import * as vscode from 'vscode';
import { isSampleMemoryLimit, isSampleTimeout } from '@atcoder-extension/protocol';
import type { SampleTarget } from './problems';
import { runSamples } from './sampleRunner';

function sampleLimit(
  config: vscode.WorkspaceConfiguration, key: string, official: number | undefined, fallback: number,
  valid: (value: unknown) => value is number,
): { value: number; from: string } {
  const setting = config.get<number>(key, 0);
  if (setting === 0) return official === undefined ? { value: fallback, from: 'fallback' } : { value: official, from: 'AtCoder' };
  if (!valid(setting)) throw new Error(`Invalid atcoder.${key}. Use 0 for automatic selection or a valid positive limit.`);
  return { value: setting, from: 'VS Code setting' };
}

export function sampleCommand(activeTarget: () => SampleTarget): vscode.Disposable {
  const output = vscode.window.createOutputChannel('AtCoder Samples');
  let active: AbortController | undefined;
  let disposed = false;
  const command = vscode.commands.registerCommand('atcoder.runSamples', async () => {
    if (active) {
      void vscode.window.showInformationMessage('An AtCoder sample run is already in progress.');
      return;
    }
    const controller = new AbortController();
    active = controller;
    try {
      if (process.platform !== 'linux') throw new Error('Open this workspace in VS Code with WSL to run AtCoder samples.');
      const target = activeTarget();
      const config = vscode.workspace.getConfiguration('atcoder');
      const time = sampleLimit(config, 'sampleTimeoutMs', target.samples.timeMs, 3000, isSampleTimeout);
      const memory = sampleLimit(config, 'sampleMemoryLimitMiB', target.samples.memoryMiB, 1024, isSampleMemoryLimit);
      const executable = (target.language === 'cpp' ? config.get<string>('cppCompiler', 'g++')
        : config.get<string>('pythonExecutable', 'python3')).trim();
      if (!executable) throw new Error('Set an executable name or path in the AtCoder settings.');

      const log = (line: string) => { if (!disposed) output.appendLine(line); };
      output.clear();
      output.show(true);
      log(`${target.problem.contestId} / ${target.problem.taskId} · ${target.language === 'cpp' ? 'C++' : 'Python'}`);
      log(`Time limit: ${time.value} ms (${time.from}); virtual memory limit: ${memory.value} MiB (${memory.from})`);
      await vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification, title: 'AtCoder: Run Samples', cancellable: true,
      }, async (progress, cancellation) => {
        const listener = cancellation.onCancellationRequested(() => controller.abort());
        if (cancellation.isCancellationRequested) controller.abort();
        try {
          log(await runSamples(target, { executable, timeoutMs: time.value, memoryMiB: memory.value }, controller.signal,
            log, (message) => progress.report({ message })));
        } finally {
          listener.dispose();
        }
      });
    } catch (error) {
      if (!disposed) void vscode.window.showErrorMessage(error instanceof Error ? error.message : 'Could not run AtCoder samples.');
    } finally {
      active = undefined;
    }
  });
  return {
    dispose() {
      disposed = true;
      active?.abort();
      command.dispose();
      output.dispose();
    },
  };
}
