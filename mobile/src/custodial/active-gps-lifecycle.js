const ACTIVE_STATUSES = new Set(['active', 'server-active', 'offline-provisional']);
// Match the existing GPS evaluator/path-model and backend default clock lead.
// This local guard supplements, and cannot replace, the server's clock policy.
const FUTURE_TOLERANCE_MS = 30000;
const LAST_QUEUED_FIX = 'memphisCustodialLastQueuedGpsFixV1';
// UUIDv5 namespace for this producer only. This is an idempotency key, not
// authentication. The existing queue and server still verify the work owner.
const FIX_NAMESPACE = new Uint8Array([0x1d,0xfe,0xfc,0x72,0x42,0xc7,0x46,0xb9,0xa1,0xfd,0x34,0xa3,0x8c,0x25,0x13,0x91]);

const clean = (value) => String(value || '').trim();
const uuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clean(value));
const locationCode = (value) => /^[A-Z0-9._:-]{1,100}$/.test(clean(value).toUpperCase())
  ? clean(value).toUpperCase() : '';

function normalizedSession(row, expectedDevice) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  if (!ACTIVE_STATUSES.has(clean(row.status).toLowerCase())) return null;
  const clientSessionId = clean(row.client_session_id || row.session_uuid).toLowerCase();
  const deviceId = clean(row.device_id).toUpperCase();
  const location = locationCode(row.location_code);
  if (!uuid(clientSessionId) || !deviceId || deviceId !== expectedDevice || !location) return null;
  return Object.freeze({
    clientSessionId,
    deviceId,
    locationCode: location,
    employeeId: clean(row.offline_authority_employee_id || row.employee_id).toLowerCase() || null,
    assignmentEpoch: Number.isSafeInteger(row.offline_authority_assignment_epoch) ? row.offline_authority_assignment_epoch : null,
    snapshotId: clean(row.offline_authority_snapshot_id),
    contextId: clean(row.context_id || row.offline_actor_context_id || row.offline_actor_context?.context_id),
    occurrenceId: clean(row.offline_occurrence_id || row.occurrence_id || row.offline_actor_context?.occurrence_id),
    startedAt: clean(row.started_at) || null,
  });
}

async function fixIdentity(session, observedAt, measurement = [], legacy = false) {
  // Keep the deterministic operation ID of a measured fix across updates.
  // Only the retirement watermark needs the additional session binding.
  const authority = observedAt === null && !legacy
    ? [session.snapshotId, session.contextId, session.occurrenceId] : [];
  const name = new TextEncoder().encode(JSON.stringify([
    session.clientSessionId, session.deviceId, session.locationCode,
    session.employeeId, session.assignmentEpoch, observedAt, ...measurement,
    ...(authority.some(Boolean) ? authority : []),
  ]));
  const source = new Uint8Array(FIX_NAMESPACE.length + name.length);
  source.set(FIX_NAMESPACE);
  source.set(name, FIX_NAMESPACE.length);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', source));
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = Array.from(digest.subarray(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-');
}

export function resolveActiveGpsSession(storage, deviceId) {
  const expectedDevice = clean(deviceId).toUpperCase();
  if (!storage || !expectedDevice) return Object.freeze({ state: 'none', session: null });
  const matches = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key?.startsWith('session:')) continue;
    let row = null;
    try { row = JSON.parse(storage.getItem(key) || 'null'); } catch { return Object.freeze({ state: 'corrupted', session: null }); }
    const session = normalizedSession(row, expectedDevice);
    if (session) matches.push(session);
  }
  const byId=new Map();
  for(const item of matches){const prior=byId.get(item.clientSessionId);if(prior&&JSON.stringify(prior)!==JSON.stringify(item))return Object.freeze({state:'ambiguous',session:null});byId.set(item.clientSessionId,item);}
  const unique = [...byId.values()];
  if (unique.length === 0) return Object.freeze({ state: 'none', session: null });
  if (unique.length !== 1) return Object.freeze({ state: 'ambiguous', session: null });
  return Object.freeze({ state: 'active', session: unique[0] });
}

function readCheckpoint(storage) {
  const raw = storage.getItem(LAST_QUEUED_FIX);
  try { return JSON.parse(raw); } catch { return null; }
}

// A predecessor watermark is only a timestamp floor. It cannot identify a
// delivered queue row or establish the newer snapshot, context or occurrence.
function checkpointCovers(saved, scopeId, legacyScope, timestamp, nowMs) {
  return (saved?.scopeId === scopeId || saved?.scopeId === legacyScope)
    && Number.isSafeInteger(saved.timestamp) && saved.timestamp >= timestamp
    && saved.timestamp <= nowMs + FUTURE_TOLERANCE_MS;
}

// Use the same protected watermark for producer admission and acknowledged outbox
// retirement. Only the active session may advance it. An unrelated queued session
// must never replace the current observation.
export async function activeQueueCheckpoint(storage, action, { admission = false } = {}) {
  const p = action.payload, binding = action.replay_binding;
  const timestamp = Date.parse(p.p_observed_at);
  const session = resolveActiveGpsSession(storage, p.p_device_identifier).session;
  if (!session || !Number.isFinite(timestamp) || session.clientSessionId !== p.p_session_uuid
      || session.locationCode !== p.p_location_code || binding.client_session_id !== session.clientSessionId
      || clean(binding.snapshot_id) !== session.snapshotId || clean(binding.context_id) !== session.contextId
      || clean(binding.occurrence_id) !== session.occurrenceId || binding.assignment_epoch !== session.assignmentEpoch
      || ((admission || binding.employee_id || !action.gps_capture_scope) && (binding.employee_id || null) !== session.employeeId)) return null;
  const scopeId = await fixIdentity(session, null);
  // Older queued rows used the original scope hash. Their saved replay binding
  // above still has to match the active owner before retirement.
  const legacyScope = await fixIdentity(session, null, [], true);
  if (action.gps_capture_scope && action.gps_capture_scope !== scopeId
      && (admission || action.gps_capture_scope !== legacyScope)) return null;
  const current = () => JSON.stringify(resolveActiveGpsSession(storage, session.deviceId).session) === JSON.stringify(session);
  return {
    isCurrent: current,
    retiredByPredecessor() {
      const saved = readCheckpoint(storage);
      return legacyScope !== scopeId && saved?.scopeId === legacyScope && checkpointCovers(saved, scopeId, legacyScope, timestamp, Date.now());
    },
    deliveredRow() {
      if (!current()) return null;
      const saved = readCheckpoint(storage);
      return saved?.scopeId === scopeId && Number.isSafeInteger(saved.timestamp) && saved.timestamp >= timestamp
        && saved.timestamp <= Date.now() + FUTURE_TOLERANCE_MS && Number.isSafeInteger(saved.queueId)
        ? saved.queueId : null;
    },
    acknowledge(queueId) {
      if (!current() || timestamp > Date.now() + FUTURE_TOLERANCE_MS) return;
      const saved = readCheckpoint(storage);
      // This row's matching binding and server ACK establish its queue ID.
      // Preserve any later observation, including one from the predecessor.
      if (checkpointCovers(saved, scopeId, legacyScope, timestamp, Date.now()) && saved.timestamp > timestamp) return;
      storage.setItem(LAST_QUEUED_FIX, JSON.stringify({scopeId, timestamp, queueId}));
    },
  };
}

function normalizedPosition(position) {
  const coords = position?.coords || position || {};
  // Missing/boolean/string coordinates are not a measured zero.
  if(typeof coords.latitude!=='number'||typeof coords.longitude!=='number')return null;
  const latitude = coords.latitude;
  const longitude = coords.longitude;
  const accuracyRaw = coords.accuracy ?? position?.accuracy_m;
  const accuracy = accuracyRaw == null || String(accuracyRaw).trim() === '' ? null : Number(accuracyRaw);
  const timestamp = Math.trunc(Number(position?.timestamp));
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) return null;
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) return null;
  if (accuracy != null && (!Number.isFinite(accuracy) || accuracy < 0)) return null;
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;
  return Object.freeze({ latitude, longitude, accuracy, timestamp });
}

export function createActiveGpsLifecycle({
  storage,
  deviceId,
  enqueue,
  geolocation,
  now = () => Date.now(),
  setTimer = (fn, ms) => setInterval(fn, ms),
  clearTimer = (id) => clearInterval(id),
  intervalMs = 30000,
  setCaptureTimer = (fn,ms) => setTimeout(fn,ms),
  clearCaptureTimer = id => clearTimeout(id),
  onStatus = () => {},
  withCaptureLock = operation => globalThis.navigator?.locks?.request
    ? navigator.locks.request('memphis-active-gps-capture', operation) : operation(),
  writeCheckpoint = operation => operation(),
} = {}) {
  if (!storage || typeof deviceId !== 'function' || typeof enqueue !== 'function') {
    throw new Error('Active GPS lifecycle dependencies are incomplete.');
  }
  let timer = null;
  let flight = null;
  let finishCapture = null;
  let disposed = false;
  let lastSessionId = '';
  let lastObservedAt = 0;

  function stopTimer() {
    if (timer != null) clearTimer(timer);
    timer = null;
  }

  function current() {
    return resolveActiveGpsSession(storage, deviceId());
  }

  async function capture() {
    if (disposed) return Object.freeze({ state: 'disposed' });
    const before = current();
    if (before.state !== 'active') {
      stopTimer();
      lastSessionId = '';
      onStatus({ state: before.state });
      return Object.freeze({ state: before.state });
    }
    if (!geolocation?.getCurrentPosition) {
      onStatus({ state: 'gps_unavailable', sessionId: before.session.clientSessionId });
      return Object.freeze({ state: 'gps_unavailable' });
    }
    if (flight) return flight;
    const requested = before.session;
    flight = new Promise((resolve) => {
      let settled=false;
      const finish=value=>{if(settled)return;settled=true;clearCaptureTimer(captureTimer);finishCapture=null;resolve(value);};
      const captureTimer=setCaptureTimer(()=>finish(null),15000);
      captureTimer?.unref?.();finishCapture=finish;
      // The platform timeout option alone is not a lifecycle guarantee. Own a
      // bounded fallback and settle it on page disposal as well.
      try{geolocation.getCurrentPosition(finish,()=>finish(null),{
        enableHighAccuracy:true,timeout:15000,maximumAge:10000,
      });}catch{finish(null);}
    }).then(async (position) => {
      if (disposed) return Object.freeze({ state: 'disposed' });
      const sample = normalizedPosition(position);
      if (!sample) {
        onStatus({ state: 'gps_unavailable', sessionId: requested.clientSessionId });
        return Object.freeze({ state: 'gps_unavailable' });
      }
      const after = current();
      if (after.state !== 'active' || JSON.stringify(after.session) !== JSON.stringify(requested)) {
        return Object.freeze({ state: 'session_changed' });
      }
      const started=Date.parse(requested.startedAt||'');
      if(Number.isFinite(started)&&sample.timestamp<started){onStatus({state:'stale_capture',sessionId:requested.clientSessionId});return Object.freeze({state:'stale_capture'});}
      const nowMs = now();
      if (!Number.isFinite(nowMs) || nowMs <= 0 || sample.timestamp > nowMs + FUTURE_TOLERANCE_MS) {
        onStatus({ state: 'gps_future_clock', sessionId: requested.clientSessionId });
        return Object.freeze({ state: 'gps_future_clock' });
      }
      const observedAt = new Date(sample.timestamp).toISOString();
      const [scopeId, legacyScope, fixId] = await Promise.all([
        fixIdentity(requested, null), fixIdentity(requested, null, [], true),
        fixIdentity(requested, observedAt, [sample.latitude, sample.longitude, sample.accuracy]),
      ]);
      // Serialize selection across employee documents. The only extra retained
      // value is a scoped timestamp. It contains no coordinates or accuracy.
      return withCaptureLock(async () => {
        if (disposed) return Object.freeze({ state: 'disposed' });
        if (JSON.stringify(current().session) !== JSON.stringify(requested)) {
          return Object.freeze({ state: 'session_changed' });
        }
        const previous = readCheckpoint(storage);
        // A cached position can predate the latest one even after a page
        // restart. A clock correction still admits new work if the watermark
        // is outside the existing future tolerance.
        if (checkpointCovers(previous, scopeId, legacyScope, sample.timestamp, nowMs)) {
          return Object.freeze({ state: 'duplicate_capture' });
        }
        const eventId = `gps:${requested.clientSessionId}:${fixId}`;
        const payload = Object.freeze({
          p_location_code: requested.locationCode,
          p_device_identifier: requested.deviceId,
          p_latitude: sample.latitude,
          p_longitude: sample.longitude,
          p_accuracy_m: sample.accuracy,
          p_session_uuid: requested.clientSessionId,
          p_client_event_id: eventId,
          p_correlation_id: eventId,
          p_observed_at: observedAt,
        });
        await enqueue(Object.freeze({ type: 'evaluate_location_proximity_v2', client_id: eventId, payload,
          gps_capture_scope: scopeId, replay_binding: Object.freeze({
            client_session_id: requested.clientSessionId, employee_id: requested.employeeId,
            assignment_epoch: requested.assignmentEpoch, snapshot_id: requested.snapshotId,
            context_id: requested.contextId, occurrence_id: requested.occurrenceId,
          }) }));
        // If the document dies before this checkpoint, the protected outbox
        // still matches the first row by authority, session and observation
        // time. Distinct measurement bytes also have distinct operation IDs.
        await writeCheckpoint(() => {
          if (JSON.stringify(current().session) !== JSON.stringify(requested)) return;
          const saved = readCheckpoint(storage);
          if (checkpointCovers(saved, scopeId, legacyScope, sample.timestamp, nowMs)) return;
          storage.setItem(LAST_QUEUED_FIX, JSON.stringify({scopeId, timestamp:sample.timestamp}));
        });
        lastSessionId = requested.clientSessionId;
        lastObservedAt = sample.timestamp;
        if (!disposed) onStatus({ state: 'queued', sessionId: requested.clientSessionId, observedAt });
        return Object.freeze({ state: 'queued', payload });
      });
    }).catch((error) => {
      if (error?.code === 'gps_capture_authority_changed') return Object.freeze({ state: 'session_changed' });
      if (error?.code === 'gps_capture_already_observed') return Object.freeze({ state: 'duplicate_capture' });
      if(!disposed)onStatus({ state: 'queue_unavailable', sessionId: requested.clientSessionId });
      return Object.freeze({ state: 'queue_unavailable', error });
    }).finally(() => { flight = null; });
    return flight;
  }

  function ensureTimer() {
    if (timer != null || disposed) return;
    timer = setTimer(() => { void capture(); }, intervalMs);
  }

  async function reconcile() {
    const resolved = current();
    if (resolved.state !== 'active') {
      stopTimer();
      lastSessionId = '';
      onStatus({ state: resolved.state });
      return Object.freeze({ state: resolved.state });
    }
    ensureTimer();
    return capture();
  }
  function dispose() {
    disposed = true;
    finishCapture?.(null);
    stopTimer();
    lastSessionId = '';
  }

  return Object.freeze({
    capture,
    reconcile,
    dispose,
    state: () => Object.freeze({
      activeSessionId: lastSessionId || null,
      lastObservedAt: lastObservedAt || null,
      timerActive: timer != null,
      disposed,
    }),
  });
}
