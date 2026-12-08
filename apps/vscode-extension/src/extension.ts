import * as vscode from 'vscode';
import type { BrowserAction, BrowserResult } from '@atcoder-extension/protocol';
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
  let actionRunning = false;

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

  function browserCommand(name: string, createAction: () => BrowserAction | Promise<BrowserAction>) {
    return vscode.commands.registerCommand(name, async () => {
      if (actionRunning) return;
      actionRunning = true;
      try {
        const action = await createAction();
        const result = await bridge?.dispatch(action) ?? 'no-page';
        if (result === 'applied') {
          if (action.action !== 'switch') void vscode.window.showInformationMessage('AtCoder submission form is ready.');
        } else if (result === 'manual-submit') {
          void vscode.window.showInformationMessage('AtCoder form is ready. Use the official Submit button in your browser.');
        } else {
          const messages: Record<Exclude<BrowserResult, 'applied' | 'manual-submit'>, string> = {
            'no-page': 'Reconnect the bridge if needed, then use “VS Code で開く” on the AtCoder problem page.',
            'no-form': 'Sign in to AtCoder and reopen the problem page.',
            'no-language': 'The requested language is unavailable on the AtCoder form.',
            'language-changed': 'The form language changed. Open the problem from AtCoder again.',
            conflict: 'The browser draft was kept. Review the conflict on the AtCoder problem page.',
            busy: 'Another AtCoder operation is in progress.',
            failed: 'Could not confirm the form was updated. Check the AtCoder problem page.',
          };
          const prefix = action.action === 'switch' ? 'Language switched in VS Code. ' : '';
          void vscode.window.showWarningMessage(prefix + messages[result]);
        }
      } catch (error) {
        void vscode.window.showErrorMessage(error instanceof Error ? error.message : 'Could not complete the AtCoder command.');
      } finally {
        actionRunning = false;
      }
    });
  }

  context.subscriptions.push(
    { dispose: stop },
    drafts,
    sampleCommand(sources.activeSampleTarget),
    browserCommand('atcoder.switchLanguage', sources.switchLanguage),
    browserCommand('atcoder.prepareSubmission', () => sources.submission('prepare')),
    browserCommand('atcoder.submit', () => sources.submission('submit')),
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
