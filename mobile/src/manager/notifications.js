import {
  ensurePushRegistration,
  installNotificationRouting,
  managerNotificationRequest,
  notificationPermission,
  refreshManagerSession,
} from './notifications-client.js';

const form = document.getElementById('notification-form');
const messages = document.getElementById('messages-enabled');
const events = document.getElementById('events-enabled');
const eventOptions = document.getElementById('event-options');
const eventTime = document.getElementById('event-time');
const lookahead = document.getElementById('lookahead-days');
const dueSoon = document.getElementById('due-soon-enabled');
const overdue = document.getElementById('overdue-enabled');
const repeat = document.getElementById('repeat-minutes');
const permissionStatus = document.getElementById('permission-status');
const deliveryAttention = document.getElementById('delivery-attention');
const saveStatus = document.getElementById('save-status');
const testStatus = document.getElementById('test-status');
const enableDevice = document.getElementById('enable-device');
const testButton = document.getElementById('test-notification');
const retryLoad = document.getElementById('retry-load');
let preferencesLoaded = false, loading = false, saving = false, dirty = false;
let knownPushDevice = null;
function updateControls() {
  for (const control of form.elements) control.disabled = !preferencesLoaded || loading || saving;
  eventOptions.disabled = !preferencesLoaded || loading || saving || !events.checked;
  retryLoad.hidden = preferencesLoaded || loading;
  retryLoad.disabled = loading || saving;
}
form.addEventListener('input', () => { if (preferencesLoaded) dirty = true; });
form.addEventListener('change', () => { if (preferencesLoaded) dirty = true; });
document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href]');
  if (!link || (!dirty && !saving)) return;
  if (saving || !window.confirm('You have unsaved notification choices. Leave this page and discard them?')) {
    event.preventDefault(); event.stopImmediatePropagation();
  } else dirty = false;
}, true);
window.addEventListener('beforeunload', (event) => {
  if (!dirty && !saving) return;
  event.preventDefault(); event.returnValue = '';
});

function setStatus(element, text, kind = '') {
  element.textContent = text || '';
  element.className = element === permissionStatus
    ? `statusBox${kind ? ` ${kind}` : ''}`
    : `status${kind ? ` ${kind}` : ''}`;
}
function selectedWeekdays() {
  return [...document.querySelectorAll('input[name="weekday"]:checked')].map((input) => Number(input.value));
}
function setWeekdays(days) {
  const selected = new Set(Array.isArray(days) ? days.map(Number) : []);
  document.querySelectorAll('input[name="weekday"]').forEach((input) => { input.checked = selected.has(Number(input.value)); });
}
function updateEventOptions() { updateControls(); }

async function updatePermissionLabel(pushDevice = null) {
  const state = await notificationPermission();
  const registered = pushDevice?.enabled === true && !pushDevice?.revoked_at;
  const label = {
    granted: registered
      ? 'Enabled and registered on this phone.'
      : 'Phone permission is on, but alerts are not connected. Choose Enable on This Phone.',
    denied: 'Blocked in the phone’s system settings.',
    prompt: 'Not enabled yet.',
    'prompt-with-rationale': 'Permission is needed before alerts can be delivered.',
    unsupported: 'Not supported in this build.',
    unavailable: 'Firebase setup is unavailable in this build.',
  }[state.receive] || `Status: ${state.receive}`;
  setStatus(permissionStatus, label, state.receive === 'granted' && registered ? 'ok' : (state.receive === 'denied' || state.receive === 'granted' ? 'error' : ''));
  enableDevice.textContent = state.receive === 'granted' && registered ? 'Refresh Phone Registration' : 'Enable on This Phone';
  return state;
}
function applyPreferences(prefs = {}) {
  messages.checked = prefs.messages_enabled !== false;
  events.checked = prefs.event_reminders_enabled === true;
  setWeekdays(prefs.event_reminder_weekdays || [0,1,2,3,4,5,6]);
  eventTime.value = String(prefs.event_reminder_time || '08:00').slice(0, 5);
  lookahead.value = String(prefs.event_lookahead_days || 7);
  dueSoon.checked = prefs.due_soon_enabled === true;
  overdue.checked = prefs.overdue_enabled === true;
  repeat.value = String(prefs.location_repeat_minutes || 240);
  updateEventOptions();
}
function showDeliveryAttention(attention = {}) {
  const count = Number(attention.failed_count || 0);
  if (attention.attention_required !== true || count < 1) {
    deliveryAttention.hidden = true;
    deliveryAttention.textContent = '';
    return;
  }
  const message = String(attention.message || `${count} manager notification${count === 1 ? '' : 's'} could not be delivered. The related messages and events are still available in the app.`).trim();
  const action = String(attention.action || `Refresh this phone's notification connection, then send a test notification.`).trim();
  deliveryAttention.textContent = `${message} ${action}`;
  deliveryAttention.hidden = false;
}
async function load() {
  if (loading || saving) return;
  loading = true; preferencesLoaded = false; updateControls();
  setStatus(saveStatus, 'Loading choices…', 'info');
  try {
    await refreshManagerSession();
    await installNotificationRouting();
    const data = await managerNotificationRequest('/manager-notifications-api/preferences');
    applyPreferences(data.preferences || {});
    showDeliveryAttention(data.delivery_attention || {});
    knownPushDevice = data.push_device || null;
    await updatePermissionLabel(knownPushDevice);
    preferencesLoaded = true; dirty = false;
    setStatus(saveStatus, data.provider_configured ? '' : 'Choices can be saved, but Firebase delivery is not configured.', data.provider_configured ? '' : 'error');
  } catch (error) {
    setStatus(saveStatus, `Choices could not load. ${error.message} Retry before changing them.`, 'error');
  } finally { loading = false; updateControls(); }
}
async function enable() {
  enableDevice.disabled = true;
  setStatus(permissionStatus, 'Requesting permission…', 'info');
  try {
    const result = await ensurePushRegistration({ requestPermission: true });
    if (result.receive !== 'granted') throw new Error(result.receive === 'denied' ? 'Notifications are blocked in system settings.' : 'Notification permission was not granted.');
    setStatus(permissionStatus, 'Enabled and registered on this phone.', 'ok');
    setStatus(testStatus, 'Phone registration refreshed.', 'ok');
  } catch (error) { setStatus(permissionStatus, error.message, 'error'); }
  finally { enableDevice.disabled = false; }
}
async function save(event) {
  event.preventDefault();
  if (!preferencesLoaded || loading || saving) return;
  const weekdays = selectedWeekdays();
  if (events.checked && !weekdays.length) return setStatus(saveStatus, 'Choose at least one event reminder day.', 'error');
  const needsPush = messages.checked || events.checked || dueSoon.checked || overdue.checked;
  saving = true; updateControls();
  setStatus(saveStatus, 'Saving…', 'info');
  try {
    if (needsPush) {
      const registration = await ensurePushRegistration({ requestPermission: true });
      if (registration.receive !== 'granted') throw new Error('Phone notification permission is required for enabled alerts.');
      if (registration.registered === true) knownPushDevice = { enabled: true };
    }
    const data = await managerNotificationRequest('/manager-notifications-api/preferences', {
      method: 'PUT',
      body: {
        messages_enabled: messages.checked,
        event_reminders_enabled: events.checked,
        event_reminder_weekdays: weekdays.length ? weekdays : [0,1,2,3,4,5,6],
        event_reminder_time: eventTime.value || '08:00',
        event_lookahead_days: Number(lookahead.value || 7),
        due_soon_enabled: dueSoon.checked,
        overdue_enabled: overdue.checked,
        location_repeat_minutes: Number(repeat.value || 240),
      },
    });
    applyPreferences(data.preferences || {});
    await updatePermissionLabel(data.push_device || knownPushDevice);
    dirty = false;
    setStatus(saveStatus, 'Saved for this phone.', 'ok');
  } catch (error) { setStatus(saveStatus, error.message, 'error'); }
  finally { saving = false; updateControls(); }
}
let activeTest = null;
function confirmReceipt(test) {
  test.received = true;
  setStatus(testStatus, 'Test received on this phone.', 'ok');
}
async function sendTest() {
  if (testButton.disabled) return;
  testButton.disabled = true;
  const test = { id: null, earlyReceipts: new Set(), received: false };
  activeTest = test;
  setStatus(testStatus, 'Registering this phone and sending a real test…', 'info');
  try {
    const registration = await ensurePushRegistration({ requestPermission: true });
    if (registration.receive !== 'granted') throw new Error('Notification permission is required.');
    const result = await managerNotificationRequest('/manager-notifications-api/test', { method: 'POST', body: {} });
    test.id = result?.queue?.queue_id || null;
    if (test.id && test.earlyReceipts.has(test.id)) {
      confirmReceipt(test);
      return;
    }
    const status = test.id && result.delivery?.queue_id === test.id ? result.delivery.status : 'unknown';
    if (status === 'failed' || status === 'cancelled') {
      setStatus(testStatus, 'This test could not be delivered.', 'error');
      return;
    }
    if (status === 'unknown' || !['pending', 'leased', 'sent'].includes(status)) {
      setStatus(testStatus, 'Test submitted. Firebase acceptance and receipt on this phone are unconfirmed.', 'info');
      return;
    }
    const sent = status === 'sent';
    setStatus(testStatus, sent
      ? 'Sent through Firebase. Waiting for this phone to receive it…'
      : 'The test was queued. Waiting for delivery…', 'info');
    window.setTimeout(() => {
      if (activeTest === test && !test.received) setStatus(testStatus, sent
        ? 'Firebase accepted the test. Receipt on this phone is not confirmed; check the notification shade.'
        : 'The test is queued. Delivery to this phone is not confirmed.', 'info');
    }, 4500);
  } catch (error) {
    activeTest = null;
    setStatus(testStatus, error.message, 'error');
  } finally {
    test.earlyReceipts = null;
    testButton.disabled = false;
  }
}

events.addEventListener('change', updateEventOptions);
enableDevice.addEventListener('click', () => { void enable(); });
testButton.addEventListener('click', () => { void sendTest(); });
form.addEventListener('submit', (event) => { void save(event); });
window.addEventListener('memphis:notification-received', (event) => {
  const test = activeTest;
  const data = event.detail?.notification?.data;
  if (!test || data?.kind !== 'test' || typeof data.queue_id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(data.queue_id)) return;
  if (test.id === data.queue_id) confirmReceipt(test);
  else if (test.earlyReceipts) {
    if (test.earlyReceipts.size >= 32) test.earlyReceipts.delete(test.earlyReceipts.values().next().value);
    test.earlyReceipts.add(data.queue_id);
  }
});
retryLoad.addEventListener('click', () => { void load(); });
updateControls();
void load();
