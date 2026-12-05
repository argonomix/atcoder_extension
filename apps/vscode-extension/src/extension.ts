import * as vscode from 'vscode';
import { startBridge, type Bridge } from './bridge';
import { problemSources } from './problems';

export function activate(context: vscode.ExtensionContext) {
  let bridge: Bridge | undefined;
  let starting = false;

  function stop() {
    bridge?.dispose();
    bridge = undefined;
  }

  context.subscriptions.push(
    { dispose: stop },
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
          bridge = await startBridge(extensionId.trim(), problemSources(context.globalStorageUri));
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
