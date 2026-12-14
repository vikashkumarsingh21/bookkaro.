import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const portProbe = createServer();
portProbe.listen(0, '127.0.0.1');
await once(portProbe, 'listening');
const { port } = portProbe.address();
await new Promise((resolve) => portProbe.close(resolve));
const origin = 'http://127.0.0.1:' + port;
const web = spawn(
  process.execPath,
  ['../../node_modules/next/dist/bin/next', 'start', '-p', String(port)],
  {
    cwd: 'apps/web',
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, CRON_SECRET: 'local-test-only-'.repeat(3) },
  },
);
try {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    if (web.exitCode !== null) throw Error('Web server exited');
    try {
      if ((await fetch(origin + '/v1/health')).ok) {
        ready = true;
        break;
      }
    } catch {}
    await delay(250);
  }
  assert.ok(ready, 'Same-origin Nest API responds on the Next.js port');
  const res = await fetch(origin + '/v1/health');
  assert.equal((await res.json()).service, '@bookkaro/api');
  assert.ok(res.headers.get('x-correlation-id'));
  const login = await (await fetch(origin + '/login')).text();
  assert.match(login, /Continue with Google/);
  assert.match(login, /Continue with email/);
  const guard = await fetch(origin + '/v1/bookings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(guard.status, 401, await guard.text());
  const malformed = await fetch(origin + '/v1/bookings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{',
  });
  assert.equal(malformed.status, 400, await malformed.text());
  assert.equal((await fetch(origin + '/api/jobs/tick', { method: 'POST' })).status, 401);
  const auth = await fetch(origin + '/auth/callback', {
    redirect: 'manual',
    headers: { cookie: 'bk_auth_next=' + encodeURIComponent('https://invalid.example/') },
  });
  const target = new URL(auth.headers.get('location'), origin);
  assert.equal(target.pathname, '/login');
  assert.equal(target.searchParams.get('next'), '/');
  assert.match(auth.headers.get('cache-control'), /no-store/);
  console.log(
    'Unified web, same-origin guarded JSON API, login options, callback and private scheduler passed.',
  );
} finally {
  web.kill();
}
