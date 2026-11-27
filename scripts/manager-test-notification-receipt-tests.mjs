import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = (await readFile(new URL('../mobile/src/manager/notifications.js', import.meta.url), 'utf8'))
  .replace(/^import\s*\{[^}]+\}\s*from\s*'[^']+';/, '');
const elements = new Map();
const listeners = new Map();
const timers = [];
function element(id) {
  if (!elements.has(id)) elements.set(id, {
    elements: [], disabled: false, textContent: '', addEventListener() {},
  });
  return elements.get(id);
}
let resolveReceipt;
const fixture = vm.createContext({
  document: { getElementById: element, addEventListener() {}, querySelectorAll: () => [] },
  window: {
    addEventListener: (name, listener) => listeners.set(name, listener),
    setTimeout: (fn) => timers.push(fn),
  },
  refreshManagerSession: async () => {},
  installNotificationRouting: async () => {},
  notificationPermission: async () => ({ receive: 'granted' }),
  ensurePushRegistration: async () => ({ receive: 'granted' }),
  managerNotificationRequest(path) {
    if (path.endsWith('/preferences')) return Promise.resolve({ provider_configured: true });
    assert.ok(path.endsWith('/test'));
    return new Promise((resolve) => { resolveReceipt = resolve; });
  },
});
vm.runInContext(source, fixture);
const first = '10000000-0000-4000-8000-000000000001';
const other = '20000000-0000-4000-8000-000000000002';
const status = () => element('test-status').textContent;
const receive = (kind, queue_id) => listeners.get('memphis:notification-received')({
  detail: { notification: { data: { kind, queue_id } } },
});
async function start() {
  resolveReceipt = null;
  const completion = vm.runInContext('sendTest()', fixture);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof resolveReceipt, 'function');
  return { completion };
}
const response = (id, status) => ({ queue: { queue_id: id }, delivery: { queue_id: id, status } });
receive('test', first);
assert.equal(status(), '');
let attempt = await start();
receive('message', first);
receive('test', other);
resolveReceipt(response(first, 'pending'));
await attempt.completion;
assert.match(status(), /queued/);
receive('test', other);
assert.match(status(), /queued/);
receive('test', first);
assert.equal(status(), 'Test received on this phone.');
timers.shift()();
assert.equal(status(), 'Test received on this phone.');

attempt = await start();
receive('test', other);
resolveReceipt(response(other, 'pending'));
await attempt.completion;
assert.equal(status(), 'Test received on this phone.');

attempt = await start();
resolveReceipt({ queue: { queue_id: first }, delivery: { sent: 4 } });
await attempt.completion;
assert.match(status(), /unconfirmed/);
attempt = await start();
resolveReceipt({ queue: { queue_id: first }, delivery: { queue_id: other, status: 'sent' } });
await attempt.completion;
assert.match(status(), /unconfirmed/);
attempt = await start();
resolveReceipt(response(first, 'sent'));
await attempt.completion;
assert.match(status(), /Sent through Firebase/);
const previousTimer = timers.shift();
attempt = await start();
resolveReceipt(response(other, 'failed'));
await attempt.completion;
previousTimer();
receive('test', first);
assert.match(status(), /could not be delivered/);
attempt = await start();
resolveReceipt(response(other, 'sent'));
await attempt.completion;
timers.shift()();
assert.match(status(), /Receipt on this phone is not confirmed/);
receive('test', other);
assert.equal(status(), 'Test received on this phone.');
console.log('PASS original queue identity, provider status, early and late foreground delivery, stale timers, and unrelated jobs');
