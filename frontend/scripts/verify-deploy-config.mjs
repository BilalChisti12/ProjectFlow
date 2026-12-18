import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const vercelPath = path.resolve(__dirname, '../vercel.json');

try {
  const vercelCfg = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
  const apiUrl = (process.env.API_URL || '').trim().replace(/\/$/, '');
  const viteApiBaseUrl = (process.env.VITE_API_BASE_URL || '').trim().replace(/\/$/, '');

  const rewriteOrigins = new Set(
    (vercelCfg.rewrites || [])
      .map((r) => {
        try {
          return typeof r?.destination === 'string' && /^https?:\/\//i.test(r.destination)
            ? new URL(r.destination).origin
            : null;
        } catch {
          return null;
        }
      })
      .filter(Boolean)
  );

  if (apiUrl && !viteApiBaseUrl && !rewriteOrigins.has(apiUrl)) {
    console.warn(
      `[ProjectFlow deploy warning] API_URL (${apiUrl}) differs from frontend/vercel.json rewrite destination (${[...rewriteOrigins].join(', ')}). Update frontend/vercel.json before deploying or set VITE_API_BASE_URL=${apiUrl} with CROSS_ORIGIN_COOKIES=true on the backend.`
    );
  }
} catch {
  // Ignore when vercel.json is unavailable
}
