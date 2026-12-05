import { execFileSync } from 'node:child_process';
import { copyFile, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../apps/browser-extension/dist/', import.meta.url));
const manifestName = 'manifest.json';

async function copyBrowser(input) {
  const destination = /^[a-z]:[\\/]/i.test(input)
    ? execFileSync('wslpath', ['-u', input.replaceAll('/', '\\')], { encoding: 'utf8' }).trimEnd()
    : resolve(input);
  const manifest = await readFile(join(source, manifestName), 'utf8').catch((error) => {
    if (error.code === 'ENOENT') throw new Error('先に pnpm build を実行してください。');
    throw error;
  }).then(JSON.parse);
  const entries = await readdir(source, { withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
  if (!files.includes(manifest.action.default_popup) || !files.includes(manifest.background.service_worker)) {
    throw new Error('ビルドの出力が揃っていません。pnpm build を実行してください。');
  }

  await mkdir(destination, { recursive: true });
  const existingManifest = await readFile(join(destination, manifestName), 'utf8')
    .then(JSON.parse).catch(() => undefined);
  const previousCopy = existingManifest?.name === manifest.name &&
    existingManifest?.manifest_version === manifest.manifest_version &&
    existingManifest?.action?.default_popup === manifest.action.default_popup;
  for (const file of files) {
    const existing = await lstat(join(destination, file)).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (existing && (!previousCopy || !existing.isFile())) {
      throw new Error(`コピー先の既存ファイルと競合しています。別のフォルダーを指定してください。 (${file})`);
    }
  }

  const staging = await mkdtemp(join(destination, '.atcoder-copy-'));
  try {
    for (const file of files) await copyFile(join(source, file), join(staging, file));
    for (const file of files) await rename(join(staging, file), join(destination, file));
  } finally {
    await rm(staging, { recursive: true });
  }
  process.stdout.write(`ブラウザ拡張をコピーしました。\n${destination}\n`);
}

try {
  if (process.argv.length !== 3 || !process.argv[2]) {
    throw new Error("使い方: pnpm browser:copy '/mnt/c/Users/<名前>/AtCoder Extension'");
  }
  await copyBrowser(process.argv[2]);
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
