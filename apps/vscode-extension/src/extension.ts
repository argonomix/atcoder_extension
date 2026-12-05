import * as vscode from 'vscode';
import { startBridge, type Bridge } from './bridge';
import { draftLifecycle } from './draftLifecycle';
import { problemSources } from './problems';
import { sampleCommand } from './sampleCommand';

export function activate(context: vscode.ExtensionContext) {
  const drafts = draftLifecycle(context);
  const sources = problemSources(context, drafts.recordOpen);
  let bridge: Bridge | undefined;
  let starting = false;
  let storageCommandRunning = false;

  function stop() {
    bridge?.dispose();
    bridge = undefined;
  }

  function storageCommand(name: string, run: () => Promise<unknown>) {
    return vscode.commands.registerCommand(name, async () => {
      if (storageCommandRunning) return;
      storageCommandRunning = true;
      try {
        await drafts.ready;
        await run();
      } catch (error) {
        void vscode.window.showErrorMessage(error instanceof Error ? error.message : 'Could not update AtCoder storage.');
      } finally {
        storageCommandRunning = false;
      }
    });
  }

  context.subscriptions.push(
    { dispose: stop },
    drafts,
    sampleCommand(sources.activeSampleTarget),
    storageCommand('atcoder.archiveProblem', sources.promote),
    storageCommand('atcoder.selectArchiveRoot', sources.selectRoot),
    storageCommand('atcoder.setStorageMode', sources.setMode),
    vscode.commands.registerCommand('atcoder.startPairing', async () => {
      if (starting) return;
      starting = true;
      try {
        if (!bridge) {
          const extensionId = await vscode.window.showInputBox({
            title: 'AtCoder browser extension ID',
            prompt: 'Copy the ID from chrome://extensions or edge://extensions.',
            validateInput: (value) => /^[a-p]{32}$/.test(value.trim()) ? undefined : 'Enter a 32-character Chromium extension ID.',
          });
          if (!extensionId) return;
          await drafts.ready;
          bridge = await startBridge(extensionId.trim(), sources.sync);
        }
        await vscode.env.clipboard.writeText(bridge.pairingCode);
        void vscode.window.showInformationMessage('AtCoder bridge is ready. Paste the pairing code into the browser extension.');
      } catch {
        void vscode.window.showErrorMessage('Could not start the AtCoder bridge or copy its pairing code.');
      } finally {
        starting = false;
      }
    }),
    vscode.commands.registerCommand('atcoder.stopBridge', () => {
      // Keep startup and shutdown ordered while the ID prompt or clipboard is active.
      if (starting) {
        void vscode.window.showInformationMessage('Finish or cancel AtCoder pairing before stopping the bridge.');
        return;
      }
      stop();
      void vscode.window.showInformationMessage('AtCoder bridge stopped.');
    }),
  );
}
