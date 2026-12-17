// 產生可部署的靜態檔案到 dist/（純複製，無需打包工具）。
import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const ITEMS = ['index.html', 'css', 'src'];

await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });
for (const item of ITEMS) {
  await cp(path.join(ROOT, item), path.join(DIST, item), { recursive: true });
}
console.log('✓ 已產生 dist/（index.html、css/、src/），可直接部署到 GitHub Pages / Netlify / Vercel。');
