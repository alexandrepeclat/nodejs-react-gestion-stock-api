import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const port = Number(process.env.PORT ?? 3000);
const webDir = path.join(root, 'web/dist');

const app = await createApp({
  dataDir: process.env.DATA_DIR ?? path.join(root, 'data'),
  token: process.env.API_TOKEN?.trim() || undefined,
  webDir: existsSync(webDir) ? webDir : undefined,
  apiUrl: () => process.env.API_URL ?? `http://127.0.0.1:${port}`,
});

const server = app.listen(port, (error) => {
  if (error) throw error;
  console.log(`Gestion de stock sur http://localhost:${port} (MCP : /mcp)`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
