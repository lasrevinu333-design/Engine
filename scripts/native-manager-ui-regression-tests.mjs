import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const [eventsAdmin, messages, chatCss, mobileOverrides, nativeLayout, notifications, notificationsHtml, feedback, phoneAssignments, phoneAssignmentsJs, managerHtml, custodialHtml] = await Promise.all([
  readFile('events-admin.html', 'utf8'),
  readFile('messages.html', 'utf8'),
  readFile('chatscope-messenger.css', 'utf8'),
  readFile('chatscope-mobile-overrides.css', 'utf8'),
  readFile('mobile/src/shared/native-layout.js', 'utf8'),
  readFile('mobile/src/manager/notifications.js', 'utf8'),
  readFile('mobile/src/manager/notifications.html', 'utf8'),
  readFile('system-feedback.html', 'utf8'),
  readFile('phone-assignments.html', 'utf8'),
  readFile('phone-assignments.js', 'utf8'),
  readFile('mobile/src/manager/index.html', 'utf8'),
  readFile('mobile/src/custodial/index.html', 'utf8'),
]);
const retiredEmployeeEvents = await readFile('employee-events.html', 'utf8');
assert.match(retiredEmployeeEvents, /window\.location\.replace/);
assert.doesNotMatch(retiredEmployeeEvents, /<form|<input|<button|admin-api|fetch\(/);
assert.match(eventsAdmin, /href="\.\/events\.html"/);
assert.match(eventsAdmin, /async function init\(\)[\s\S]*?await requireManagerHubSession\(\);\s*restorePendingSave\(session\);\s*await loadReferenceData\(\);\s*await loadEvents\(\);/);
assert.match(eventsAdmin, /requireOpsManagerSession\(\{interactive:false,redirect:true\}\)/);
assert.match(messages, /chatscope-messenger\.css/);
assert.doesNotMatch(messages, /messenger-runtime-patch\.js/);
assert.match(messages, /chatscope-messenger\.js/);
assert.doesNotMatch(messages, /messenger-app\.css|messages-app\.js/);
assert.match(chatCss, /@media\(max-width:480px\)/);
assert.match(mobileOverrides, /#chatscope-root\{height:100%!important\}/);
assert.doesNotMatch(mobileOverrides, /mz-chat-system-guard|#chatscope-root\{height:calc\(/,
  'native body padding must be the sole system-bar guard');
assert.match(mobileOverrides, /cs-message-input__content-editor-wrapper:focus-within/);
assert.match(nativeLayout, /--mz-native-bottom-guard/);
assert.match(nativeLayout, /--mz-back-width:116px/);
assert.match(nativeLayout, /status-not_cleaned/);
assert.match(nativeLayout, /#advanced-link/);
assert.match(notifications, /Refresh Phone Registration/);
assert.match(notifications, /memphis:notification-received/);
assert.match(notificationsHtml, /id="delivery-attention"[^>]*aria-live="polite"[^>]*hidden/);
assert.match(notifications, /delivery_attention/);
assert.match(notifications, /manager notification.*could not be delivered/i);
assert.match(notifications, /messages and events are still available in the app/i);
assert.match(notifications, /Refresh this phone's notification connection.*send a test notification/i);
assert.match(notifications, /Phone permission is on, but alerts are not connected\. Choose Enable on This Phone\./);
assert.match(notifications, /state\.receive === 'granted' && registered/,
  'OS permission alone must not be presented as a registered manager push connection');
assert.doesNotMatch(notifications, /attention\.last_error|delivery_attention\.last_error/,
  'manager UI must use plain delivery guidance instead of raw provider errors');
assert.doesNotMatch(feedback, /context-pill|Resolving context/);
assert.match(phoneAssignments, /Phone Assignments/);
assert.match(phoneAssignments, /schedule-weekly\.html/);
assert.doesNotMatch(phoneAssignments, /Add a new employee|new-employee-form/);
assert.doesNotMatch(phoneAssignmentsJs, /new_employee_name|deactivate_previous/);
assert.match(phoneAssignmentsJs, /Activate \/ recover phone/);
assert.match(phoneAssignmentsJs, /assigned-activation-operations/);
assert.match(phoneAssignmentsJs, /trusted maintenance computer/);
assert.doesNotMatch(phoneAssignmentsJs, /Generate App Code|enrollment-code/);
assert.doesNotMatch(managerHtml, /dashboard\.html#locations/);
for (const id of ['today-overdue', 'today-due-soon', 'today-in-progress', 'today-open-problems', 'today-guest-count', 'today-guest-meta', 'today-source']) {
  assert.match(managerHtml, new RegExp(`id="${id}"`));
}
for (const href of ['./dashboard.html#overdue', './dashboard.html#due-soon', './dashboard.html#being-cleaned', './dashboard.html#tickets-section']) {
  assert.match(managerHtml, new RegExp(`href="${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
}
assert.match(managerHtml, /id="today-guest-attendance"[^>]*aria-live="polite"/);
for (const label of ['Home','Messages','Schedule','Status','More']) assert.match(managerHtml, new RegExp(`navLabel">${label}<`));
assert.match(custodialHtml, /Memphis Zoo Custodial/);
for (const label of ['My Schedule', 'Memphis Messenger', 'Upcoming Events', 'Program Feedback']) assert.match(custodialHtml, new RegExp(`>${label}<`));
assert.doesNotMatch(custodialHtml, /id="home-memphis"|>Ask Memphis</);
const messenger = await readFile('mobile/src/chatscope/app.jsx', 'utf8');
assert.match(messenger, /aria-label="Ask Memphis"[^>]+onClick=\{\(\)=>void openAssistant\(\)\}/);
assert.doesNotMatch(custodialHtml, /Assigned Areas|bottomNav|navLabel/);
assert.doesNotMatch(custodialHtml, /scan-location-qr|NFC Tag Unavailable|QR fallback/i);
assert.doesNotMatch(custodialHtml, /id="scan-status"/);
assert.doesNotMatch(custodialHtml, /NFC is always ready/);
assert.doesNotMatch(custodialHtml, />Scanner</);

const notificationRoutes = [];
globalThis.window = {
  location: {
    href: 'https://lasrevinu333-design.github.io/index.html',
    origin: 'https://lasrevinu333-design.github.io',
    assign(route) { notificationRoutes.push(route); },
  },
};
const { routeNotificationAction } = await import('../mobile/src/manager/notifications-client.js');
assert.equal(routeNotificationAction({ notification: { data: { route: './messages-chatscope.html?thread_id=thread-42' } } }), true);
assert.equal(notificationRoutes[0], 'https://lasrevinu333-design.github.io/messages-chatscope.html?thread_id=thread-42');
assert.equal(routeNotificationAction({ notification: { data: { route: 'https://example.invalid/messages-chatscope.html?thread_id=thread-42' } } }), false);
assert.equal(notificationRoutes.length, 1, 'notification actions must reject off-origin routes');

async function exercisePhoneAssignment({ initialAssignment, actualAssignment, includeAssignmentField = true, canWrite = true }) {
  const calls = [];
  const listeners = new Map();
  const nextEmployee = '00000000-0000-4000-8000-000000000202';
  const employees = [
    { id: '00000000-0000-4000-8000-000000000201', display_name: 'Current Employee', employee_code: 'EMP201', assigned_device_id: initialAssignment ? 'KIOSK_02' : null },
    { id: nextEmployee, display_name: 'Next Employee', employee_code: 'EMP202', assigned_device_id: null },
  ];
  const device = {
    device_id: 'KIOSK_02', device_name: 'Employee Phone', active: true, assignment_epoch: 7, employee_name: initialAssignment ? 'Current Employee' : null,
  };
  if (includeAssignmentField) device.assigned_employee_id = initialAssignment;
  const data = { employees, devices: [device], assignment_contract: 'assignment.epoch.v1' };
  const makeElement = (id) => ({
    id, value: '', textContent: '', innerHTML: '', className: '', disabled: false, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(type, listener) { listeners.set(`${id}:${type}`, listener); },
  });
  const list = makeElement('phone-list');
  const status = makeElement('assignment-status');
  const search = makeElement('phone-search');
  const refresh = makeElement('refresh-assignments');
  const toast = makeElement('assignment-toast');
  const employeeSelect = { value: nextEmployee };
  const rowStatus = makeElement('row-status');
  const row = {
    dataset: { device: 'KIOSK_02', current: initialAssignment || '' },
    querySelector(selector) {
      return selector === '[data-employee]' ? employeeSelect
        : selector === '[data-row-status]' ? rowStatus
          : null;
    },
    closest(selector) { return selector === '[data-device]' ? row : null; },
  };
  const saveButton = {
    disabled: false,
    closest(selector) { return selector === '[data-device]' ? row : null; },
  };
  row.querySelector = (selector) => selector === '[data-employee]' ? employeeSelect
    : selector === '[data-save]' ? saveButton
      : selector === '[data-row-status]' ? rowStatus
        : null;
  const session = { token: 'synthetic', expires_at: new Date(Date.now() + 60000).toISOString(),
    credential_id: 'test-credential', manager_id: 'test-manager', device_id: 'test-browser' };
  const sandbox = {
    console,
    Date,
    URL,
    setTimeout,
    clearTimeout,
    confirm: () => true,
    crypto: { randomUUID: () => '90000000-0000-4000-8000-000000000001' },
    document: {
      getElementById(id) {
        return { 'phone-list': list, 'assignment-status': status, 'phone-search': search, 'refresh-assignments': refresh, 'assignment-toast': toast }[id];
      },
    },
    window: {
      addEventListener() {},
      MemphisAuth: { readSession: () => session, isOpsManager: s => s === session,
        isCustodialManagementAdmin: s => s === session && canWrite },
      MemphisMobile: {
        authHeaders: async () => ({ Authorization: 'Bearer synthetic' }),
        requestEnvelope: async (path, options = {}) => {
          if (options.method === 'GET') return { data };
          calls.push({ path, options });
          const body = options.body || {};
          assert.equal(body.expected_assignment_epoch, 7);
          if (!Object.prototype.hasOwnProperty.call(body, 'expected_current_employee_id')) throw new Error('expected assignment is required');
          if (body.expected_current_employee_id !== actualAssignment) throw new Error('This phone assignment changed. Refresh and try again.');
          return { data: { employee: employees.find((employee) => employee.id === body.employee_id) || null } };
        },
      },
    },
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(phoneAssignmentsJs, sandbox, { filename: 'phone-assignments.js' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  const click = listeners.get('phone-list:click');
  click({ target: { closest(selector) { return selector === '[data-save]' ? saveButton : null; } } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { post: calls.find((call) => call.options.method === 'POST'), rowStatus, toast };
}

const staleUnassigned = await exercisePhoneAssignment({ initialAssignment: null, actualAssignment: '00000000-0000-4000-8000-000000000203' });
assert.equal(Object.prototype.hasOwnProperty.call(staleUnassigned.post.options.body, 'expected_current_employee_id'), true, 'known unassigned state must send an explicit expected field');
assert.equal(staleUnassigned.post.options.body.expected_current_employee_id, null, 'known unassigned state must send expected null');
assert.match(staleUnassigned.rowStatus.textContent, /assignment changed/i);

const staleAssigned = await exercisePhoneAssignment({ initialAssignment: '00000000-0000-4000-8000-000000000201', actualAssignment: '00000000-0000-4000-8000-000000000203' });
assert.equal(staleAssigned.post.options.body.expected_current_employee_id, '00000000-0000-4000-8000-000000000201', 'assigned state must send the observed employee ID');
assert.match(staleAssigned.rowStatus.textContent, /assignment changed/i);

const unknownAssignment = await exercisePhoneAssignment({ initialAssignment: null, actualAssignment: null, includeAssignmentField: false });
assert.equal(unknownAssignment.post, undefined, 'omitted assignment state must not be converted into expected null');
assert.match(unknownAssignment.toast.textContent, /unavailable.*refresh/i);
const delegate = await exercisePhoneAssignment({ initialAssignment: null, actualAssignment: null, canWrite: false });
assert.equal(delegate.post, undefined, 'a read-only delegate must never send the owner-only assignment write');
console.log('NATIVE_MANAGER_UI_REGRESSION_PASS');
