import assert from 'node:assert/strict';
import { loadEnvFile } from 'node:process';
import { setTimeout } from 'node:timers/promises';

try {
  loadEnvFile();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const base =
  process.env.SMOKE_BASE_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3000}`;

async function get(path, retries = 1) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(new URL(path, base), {
        signal: AbortSignal.timeout(7000),
      });
      assert.equal(response.status, 200, `${path} returned ${response.status}`);
      return await response.json();
    } catch (error) {
      if (attempt >= retries) throw error;
      await setTimeout(500);
    }
  }
}

assert.deepEqual(await get('/api/health/live', 20), { status: 'ok' });
assert.deepEqual(await get('/api/health/ready'), { status: 'ok' });
const document = await get('/docs-json');
assert.equal(document.info.title, 'ISKAN Backend');
assert.ok(document.paths['/api/health/ready'].get);
