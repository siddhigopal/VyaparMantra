import fs from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';

const outFile = path.resolve(process.cwd(), 'api', '[...slug].mjs');
await fs.mkdir(path.dirname(outFile), { recursive: true });

await build({
  entryPoints: [path.resolve(process.cwd(), 'server', 'vercel-handler.ts')],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  packages: 'external',
  sourcemap: false,
  logLevel: 'info',
});
