import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = join(root, 'apps/browser-extension/dist');
const vscode = join(root, 'apps/vscode-extension');
const destination = join(root, 'dist/release');

const browserManifest = JSON.parse(await readFile(join(browser, 'manifest.json'), 'utf8'));
const manifest = JSON.parse(await readFile(join(vscode, 'package.json'), 'utf8'));
const { version } = manifest;
if (browserManifest.version !== version || !/^\d+\.\d+\.\d+$/.test(version)) {
  throw new Error('The browser and VS Code extensions must have the same x.y.z version.');
}

await mkdir(destination, { recursive: true });
const stage = await mkdtemp(join(destination, '.atcoder-package-'));
const browserZip = `atcoder-browser-extension-${version}.zip`;
const vscodePackage = `atcoder-vscode-extension-${version}.vsix`;

try {
  execFileSync('python3', ['-m', 'zipfile', '-c', join(stage, browserZip),
    'manifest.json', 'popup.html', 'popup.js', 'background.js', 'sync.js', 'LICENSE'], { cwd: browser, stdio: 'inherit' });

  // The compiled bundle already contains ws and the shared protocol.
  delete manifest.dependencies;
  delete manifest.devDependencies;
  const bundleFiles = ['dist/extension.cjs', 'dist/extension.cjs.map'];
  manifest.files = [...bundleFiles, 'LICENSE', 'THIRD_PARTY_NOTICES.txt'];
  const extension = join(stage, 'extension');
  await mkdir(join(extension, 'dist'), { recursive: true });
  await Promise.all([
    writeFile(join(extension, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`),
    copyFile(join(root, 'README.md'), join(extension, 'README.md')),
    copyFile(join(root, 'LICENSE'), join(extension, 'LICENSE')),
    copyFile(join(vscode, 'node_modules/ws/LICENSE'), join(extension, 'THIRD_PARTY_NOTICES.txt')),
    ...bundleFiles.map((file) => copyFile(join(vscode, file), join(extension, file))),
  ]);

  execFileSync('npm', ['exec', '--yes', '--ignore-scripts', '--package=@vscode/vsce@4.1.1', '--',
    'vsce', 'package', '--no-dependencies', '--out', join(stage, vscodePackage)],
  { cwd: extension, stdio: 'inherit' });

  for (const file of [browserZip, vscodePackage]) {
    await rename(join(stage, file), join(destination, file));
    process.stdout.write(`${join(destination, file)}\n`);
  }
} finally {
  await rm(stage, { recursive: true, force: true });
}
