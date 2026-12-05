import { copyFile } from 'node:fs/promises';
import { build } from 'esbuild';

const browser = 'apps/browser-extension';
const vscode = 'apps/vscode-extension';

await Promise.all([
  build({
    entryPoints: ['popup', 'background', 'sync'].map((name) => `${browser}/src/${name}.ts`),
    outdir: `${browser}/dist`,
    bundle: true,
    target: 'chrome106',
  }),
  build({
    entryPoints: [`${vscode}/src/extension.ts`],
    outfile: `${vscode}/dist/extension.cjs`,
    bundle: true,
    platform: 'node',
    target: 'node20',
    external: ['vscode', 'bufferutil', 'utf-8-validate'],
    sourcemap: true,
  }),
]);

await Promise.all(['manifest.json', 'popup.html'].map((file) =>
  copyFile(`${browser}/${file}`, `${browser}/dist/${file}`),
));
