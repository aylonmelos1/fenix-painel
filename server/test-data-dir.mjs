import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (!process.env.DATA_DIR) {
  const dir = mkdtempSync(join(tmpdir(), 'fenix-painel-test-'));
  process.env.DATA_DIR = dir;
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
}
