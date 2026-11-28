(() => {
  'use strict';

  const API = 'https://memphis-zoo-mcp.onrender.com';
  const state = {
    activeTab: 'performance',
    performance: [],
    cleanings: [],
    tickets: [],
    inspections: [],
    inspectionCoverage: null,
    performanceAvailable: false,
    ticketsAvailable: false,
    cleaningsAvailable: false,
    inspectionsAvailable: false,
    ticketWindow: 7,
  };

  const els = {
    refresh: document.getElementById('refresh-insights'),
    status: document.getElementById('global-status'),
    tabs: Array.from(document.querySelectorAll('[data-tab]')),
    panels: Array.from(document.querySelectorAll('[data-panel]')),
    summaryCleanings: document.getElementById('summary-cleanings'),
    summaryDuration: document.getElementById('summary-duration'),
    summaryScore: document.getElementById('summary-score'),
    summaryCoverage: document.getElementById('summary-coverage'),
    summaryCoverageDetail: document.getElementById('summary-coverage-detail'),
    coverageCard: document.getElementById('inspection-coverage-card'),
    summaryHotspots: document.getElementById('summary-hotspots'),
    performanceEmployee: document.getElementById('performance-employee'),
    performanceLocation: document.getElementById('performance-location'),
    performanceMinimum: document.getElementById('performance-minimum'),
    performanceList: document.getElementById('performance-list'),
    applyPerformance: document.getElementById('apply-performance'),
    cleaningsFrom: document.getElementById('cleanings-from'),
    cleaningsTo: document.getElementById('cleanings-to'),
    cleaningsEmployee: document.getElementById('cleanings-employee'),
    cleaningsLocation: document.getElementById('cleanings-location'),
    cleaningsList: document.getElementById('cleanings-list'),
    applyCleanings: document.getElementById('apply-cleanings'),
    ticketButtons: Array.from(document.querySelectorAll('[data-window]')),
    ticketsList: document.getElementById('tickets-list'),
    inspectionsList: document.getElementById('inspections-list'),
    evidencePanel: document.getElementById('completion-evidence-panel'),
    evidenceStatus: document.getElementById('completion-evidence-status'),
    evidenceContent: document.getElementById('completion-evidence-content'),
    evidenceHeading: document.getElementById('completion-evidence-heading'),
    closeEvidence: document.getElementById('close-completion-evidence'),
  };

  const evidenceView = window.MemphisCompletionEvidence && els.evidencePanel && els.evidenceStatus && els.evidenceContent
    ? window.MemphisCompletionEvidence.create({
    panel: els.evidencePanel, status: els.evidenceStatus, content: els.evidenceContent,
    focusTarget: els.evidenceHeading, readEnvelope: readCompletionEnvelope,
    }) : null;

  const archiveSelections=new Map();let archiveGeneration=0, reviewedArchive=null, archiveBusy=false, archiveExpiryTimer=null;
  let archiveAuthority=null, archiveConfirming=null;
  let correctionPanel=null,correctionModule=null;
  const correctionBinding=()=>{
    const session=window.MemphisAuth?.readSession?.();
    return session?JSON.stringify([session.role,session.manager_id,session.credential_id,session.device_id,session.token,session.expires_at,session.auth_mode]):null;
  };
  const canCorrect=()=>{
    const session=window.MemphisAuth?.readSession?.();
    return session?.role==='ops_manager'&&session.read_only===false&&Date.parse(session.expires_at)>Date.now()&&window.MemphisAuth?.canMutateOpsManagerSurface?.(session)===true;
  };
  const correctionRecoveryBinding=()=>{
    if(!canCorrect())return null;
    const session=window.MemphisAuth.readSession();
    return JSON.stringify([session.role,session.manager_id,session.claimed_manager_id,session.credential_id,session.device_id,session.auth_mode]);
  };
  async function correctionEnvelope(path,{method='GET',body,operationId,contract='cleaning-truth.v1'}={}) {
    if(!canCorrect())throw new Error('Current full manager access is required.');
    const owner=correctionBinding(),headers=await window.MemphisAuth.opsManagerAuthHeaders();
    if(owner!==correctionBinding())throw new Error('Manager access changed.');
    const session=window.MemphisAuth.readSession();
    if(headers.Authorization!==`Bearer ${session.token}`||headers['X-Device-Id']!==session.device_id)throw new Error('Manager access changed.');
    if(body)headers['Content-Type']='application/json';if(operationId)headers['Idempotency-Key']=operationId;
    const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),10000);
    try {
      const response=await fetch(`${API}${path}`,{method,headers,body:body?JSON.stringify(body):undefined,credentials:'include',cache:'no-store',redirect:'error',signal:abort.signal});
      const result=await response.json();
      if(owner!==correctionBinding()||!canCorrect())throw new Error('Manager access changed.');
      if(!response.ok)throw Object.assign(new Error(response.status===409?'The record changed since preview.':'The correction service could not confirm this request.'),{status:response.status});
      if(result?.ok!==true||result.contract_version!==contract||!result.data||typeof result.data!=='object')throw new Error('Correction readback unavailable.');
      return result.data;
    } finally {clearTimeout(timer);}
  }
  async function getCorrectionPanel() {
    const owner=correctionBinding();
    correctionModule ||= import('./manager-cleaning-correction.mjs?v=20261125-r1');
    const {createCleaningCorrectionPanel}=await correctionModule;
    if(owner!==correctionBinding()||!canCorrect())throw new Error('Manager access changed.');
    correctionPanel ||= createCleaningCorrectionPanel({document,panel:document.getElementById('cleaning-correction-panel'),status:document.getElementById('cleaning-correction-status'),content:document.getElementById('cleaning-correction-content'),binding:correctionBinding,recoveryBinding:correctionRecoveryBinding,storage:window.sessionStorage,canWrite:canCorrect,api:{
      truth:id=>correctionEnvelope(`/admin-api/custodial/cleaning-sessions/${encodeURIComponent(id)}/truth`),
      choices:()=>correctionEnvelope('/admin-api/custodial/cleaning-correction-choices',{contract:'cleaning-correction-choices.v1'}),
      save:(id,operationId,body)=>correctionEnvelope(`/admin-api/custodial/cleaning-sessions/${encodeURIComponent(id)}/corrections`,{method:'POST',operationId,body}),
      status:(id,operationId)=>correctionEnvelope(`/admin-api/custodial/cleaning-sessions/${encodeURIComponent(id)}/corrections/${encodeURIComponent(operationId)}`),
    }});
    return correctionPanel;
  }
  async function openCorrection(row) {await (await getCorrectionPanel()).open(row);}
  function recoverCorrection(){
    if(!canCorrect())return;
    try{if(!window.sessionStorage.getItem('mz_cleaning_correction:v1:'+encodeURIComponent(correctionRecoveryBinding())))return;}catch{return;}
    void getCorrectionPanel().then(panel=>panel.resume()).catch(()=>{});
  }

  function safe(error) {
    const raw = error instanceof Error ? error.message : String(error || 'Unknown error');
    if (/failed to fetch|network|load failed|internet/i.test(raw)) return 'The service could not be reached. Your selections were kept; retry when the connection returns.';
    if (/custodial manager access/i.test(raw)) return 'Custodial Manager access is required for operational insights.';
    return raw.replace(/^HTTP\s+\d+\s*[-:]?\s*/i, '') || 'The request could not be completed.';
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character]);
  }

  function setStatus(text = '', kind = '') {
    els.status.textContent = text;
    els.status.className = `uxStatus workspaceStatus${kind ? ` ${kind}` : ''}`;
  }

  async function authHeaders() {
    if (window.MemphisMobile?.authHeaders) return window.MemphisMobile.authHeaders();
    const session = await window.MemphisAuth?.requireOpsManagerSession?.({
      accessLevel: 'read_only', interactive: true, redirect: false, throwOnFailure: true,
    });
    if (!session?.token) throw new Error('Custodial Manager access is required.');
    return {
      Authorization: `Bearer ${session.token}`,
      'X-Device-Id': session.device_id || window.MemphisAuth?.getDeviceId?.() || '',
    };
  }

  async function request(path, { method = 'GET', body = null, headers: extraHeaders = {} } = {}) {
    if (window.MemphisMobile?.requestEnvelope) {
      const envelope = await window.MemphisMobile.requestEnvelope(path, { method, body, headers: extraHeaders });
      return envelope.data;
    }
    const headers = { ...(await authHeaders()), ...extraHeaders };
    requireCurrentRead(headers);
    if (body != null) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${API}${path}`, {
      method,
      cache: 'no-store',
      credentials: 'include',
      headers,
      body: body == null ? undefined : JSON.stringify(body),
    });
    const payload = await response.json().catch(() => null);
    requireCurrentRead(headers);
    if (!response.ok || !payload?.ok) {
      const error = new Error(payload?.error || `HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return payload.data;
  }

  async function readCompletionEnvelope(path, {signal} = {}) {
    const headers = await authHeaders();
    requireCurrentRead(headers);
    if (signal?.aborted) throw new Error('Completion read cancelled.');
    const response = await fetch(`${API}${path}`, {
      method: 'GET', cache: 'no-store', credentials: 'include', redirect: 'error', headers, signal,
    });
    const envelope = await response.json().catch(() => null);
    requireCurrentRead(headers);
    if (!response.ok) throw Object.assign(new Error('Exact completion read unavailable.'), {status:response.status});
    return envelope;
  }

  function requireCurrentRead(headers) {
    // Native reads retain their existing adapter; normal web reads remain bound
    // to the exact signed current session that supplied the request headers.
    if (window.MemphisMobile?.authHeaders) return;
    const current = window.MemphisAuth?.readSession?.();
    if (!window.MemphisAuth?.isOpsManager?.(current) || Date.parse(current.expires_at) <= Date.now() ||
        !Number.isFinite(Date.parse(current.expires_at)) || headers.Authorization !== `Bearer ${current.token}` ||
        headers['X-Device-Id'] !== (current.device_id || window.MemphisAuth?.getDeviceId?.() || '')) {
      throw new Error('Current Custodial Manager session changed. Refresh with the current session.');
    }
  }

  function rows(value) {
    if (!Array.isArray(value) || value.some(row => !row || typeof row !== 'object' || Array.isArray(row))) throw new Error('Operational evidence unavailable.');
    return value;
  }

  function query(path, parameters = {}) {
    const url = new URL(path, API);
    for (const [key, value] of Object.entries(parameters)) if (value !== '' && value != null) url.searchParams.set(key, String(value));
    return `${url.pathname}${url.search}`;
  }

  function numeric(value) {
    if (!(typeof value === 'number' || typeof value === 'string' && value.trim())) return null;
    const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null;
  }

  function number(value, digits = 0) {
    const parsed = numeric(value);
    return parsed !== null ? parsed.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits }) : '—';
  }

  function dateTime(value) {
    if (typeof value !== 'string' || !/(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return '—';
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleString([], { timeZone:'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
  }

  function minutes(value) {
    const parsed = numeric(value);
    if (parsed === null || parsed < 0) return '—';
    if (parsed < 60) return `${Math.round(parsed)} min`;
    const hours = Math.floor(parsed / 60);
    const remainder = Math.round(parsed % 60);
    return `${hours}h${remainder ? ` ${remainder}m` : ''}`;
  }

  function scoreClass(value) {
    const parsed = numeric(value);
    if (parsed === null || parsed < 0 || parsed > 100) return 'none';
    if (parsed >= 85) return 'good';
    if (parsed >= 70) return 'warn';
    return 'bad';
  }

  function uniqueOptions(rows, idKey, labelKey) {
    const map = new Map();
    for (const row of rows) {
      const id = String(row?.[idKey] || '').trim();
      const label = String(row?.[labelKey] || '').trim();
      if (id && label) map.set(id, label);
    }
    return [...map.entries()].sort((left, right) => left[1].localeCompare(right[1]));
  }

  function fillSelect(select, options, placeholder) {
    const current = select.value;
    if (current && !options.some(([id]) => id === current)) options.push([current, select.selectedOptions?.[0]?.textContent || 'Selected filter']);
    select.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>` + options.map(([id, label]) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`).join('');
    if (options.some(([id]) => id === current)) select.value = current;
  }

  function setTab(name) {
    state.activeTab = name;
    for (const tab of els.tabs) {
      const active = tab.dataset.tab === name;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    for (const panel of els.panels) {
      const active = panel.dataset.panel === name;
      panel.hidden = !active;
      panel.classList.toggle('active', active);
    }
  }

  function renderSummary() {
    const countsKnown = state.performanceAvailable && state.performance.every(row => Number.isSafeInteger(numeric(row.cleaning_count)) && numeric(row.cleaning_count) >= 0);
    const totalCleanings = countsKnown ? state.performance.reduce((sum, row) => sum + numeric(row.cleaning_count), 0) : null;
    const durationsKnown = countsKnown && state.performance.every(row => numeric(row.cleaning_count) === 0 || numeric(row.average_duration_minutes) !== null && numeric(row.average_duration_minutes) >= 0);
    const weightedDuration = durationsKnown ? state.performance.reduce((sum, row) => sum + (numeric(row.average_duration_minutes) ?? 0) * numeric(row.cleaning_count), 0) : null;
    const inspectionsKnown = state.performanceAvailable && state.performance.every(row => Number.isSafeInteger(numeric(row.inspection_count)) && numeric(row.inspection_count) >= 0);
    const inspectionRows = state.performance.filter(row => numeric(row.inspection_count) > 0);
    const scoresKnown = inspectionsKnown && inspectionRows.every(row => numeric(row.average_inspection_score) !== null && numeric(row.average_inspection_score) >= 0 && numeric(row.average_inspection_score) <= 100);
    const totalInspections = inspectionsKnown ? inspectionRows.reduce((sum, row) => sum + numeric(row.inspection_count), 0) : null;
    const weightedScore = scoresKnown ? inspectionRows.reduce((sum, row) => sum + numeric(row.average_inspection_score) * numeric(row.inspection_count), 0) : null;
    const hotspots = state.tickets.filter((row) => ['hotspot', 'recurring', 'repeat'].includes(String(row.recurrence_status || ''))).length;
    els.summaryCleanings.textContent = number(totalCleanings);
    els.summaryDuration.textContent = totalCleanings && durationsKnown ? minutes(weightedDuration / totalCleanings) : '—';
    els.summaryScore.textContent = totalInspections && scoresKnown ? `${number(weightedScore / totalInspections, 1)}%` : totalInspections === 0 ? 'Not yet' : '—';
    const coverage = state.inspectionCoverage;
    els.summaryCoverage.textContent = coverage ? number(coverage.inspected_session_count) : '—';
    els.summaryCoverageDetail.textContent = coverage
      ? `${number(coverage.inspected_session_count)} of ${number(coverage.completed_session_count)} sessions sampled · no quota`
      : 'Rolling 30-day sample · no quota';
    els.coverageCard.classList.remove('needsAttention');
    els.summaryHotspots.textContent = number(state.ticketsAvailable ? hotspots : null);
  }

  function renderPerformance() {
    const rows = state.performance;
    if (!state.performanceAvailable) { els.performanceList.innerHTML = '<div class="emptyState">Performance evidence unavailable.</div>'; return; }
    if (!rows.length) {
      els.performanceList.innerHTML = '<div class="emptyState">No employee/location comparisons match these filters yet. More completed cleanings will build the baseline.</div>';
      return;
    }
    els.performanceList.innerHTML = rows.map((row) => {
      const delta = numeric(row.duration_delta_from_location_minutes);
      const score = numeric(row.average_inspection_score);
      const scoreText = score !== null && scoreClass(score) !== 'none' ? `${number(score, 1)}%` : numeric(row.inspection_count) === 0 ? 'No inspections' : 'Inspection score unavailable';
      const deltaText = delta !== null ? `${delta > 0 ? '+' : ''}${number(delta, 1)} min vs location` : 'No location baseline';
      const deltaClass = delta > 0 ? 'up' : delta < 0 ? 'down' : '';
      return `<article class="dataCard">
        <div>
          <h3>${escapeHtml(row.employee_name || 'Unknown employee')} · ${escapeHtml(row.location_name || row.location_code || 'Unknown location')}</h3>
          <p>${escapeHtml(row.employee_code || '')}${row.cleanings_last_30_days != null ? ` · ${number(row.cleanings_last_30_days)} cleanings in the last 30 days` : ''}</p>
          <div class="dataMeta">
            <span class="metaChip">${number(row.cleaning_count)} total cleanings</span>
            <span class="metaChip">${number(row.inspection_count)} inspections</span>
            <span class="metaChip">${number(row.maintenance_ticket_count)} linked tickets</span>
          </div>
        </div>
        <div class="metricGrid">
          <div class="metric"><span>Average time</span><strong>${minutes(row.average_duration_minutes)}</strong></div>
          <div class="metric"><span>Median time</span><strong>${minutes(row.median_duration_minutes)}</strong></div>
          <div class="metric"><span>Location comparison</span><strong class="delta ${deltaClass}">${escapeHtml(deltaText)}</strong></div>
          <div class="metric"><span>Inspection pass rate</span><strong>${row.inspection_pass_rate_pct == null ? '—' : `${number(row.inspection_pass_rate_pct, 1)}%`}</strong></div>
        </div>
        <div class="dataAction"><span class="scorePill ${scoreClass(score)}">${escapeHtml(scoreText)}</span><small class="uxMuted">Latest ${escapeHtml(dateTime(row.latest_cleaning_at))}</small></div>
      </article>`;
    }).join('');
  }

  function renderCleanings() {
    const archiveControls=document.getElementById('test-archive-controls');if(archiveControls)archiveControls.hidden=!canCorrect();
    const rows = state.cleanings;
    if (!state.cleaningsAvailable) { els.cleaningsList.innerHTML = '<div class="emptyState">Cleaning history unavailable.</div>'; return; }
    if (!rows.length) {
      els.cleaningsList.innerHTML = '<div class="emptyState">No completed cleaning sessions match these filters.</div>';
      return;
    }
    els.cleaningsList.innerHTML = rows.map((row) => {
      const services = Array.isArray(row.services_performed) ? row.services_performed : [];
      const score = numeric(row.latest_inspection_score);
      const scoreKnown = score !== null && scoreClass(score) !== 'none';
      const scoreUnknown = numeric(row.inspection_count) === 0 ? 'Not inspected' : 'Inspection score unavailable';
      return `<article class="dataCard" data-session-id="${escapeHtml(row.session_id)}">
        <div>
          <h3>${escapeHtml(row.location_name || row.location_code || 'Unknown location')}</h3>
          <p>${escapeHtml(row.employee_name || 'Unknown employee')} · ${escapeHtml(dateTime(row.started_at))}</p>
          <div class="dataMeta">
            <span class="metaChip">${escapeHtml(minutes(row.duration_minutes))}</span>
            <span class="metaChip">${services.length ? escapeHtml(services.join(', ')) : 'No services listed'}</span>
            ${Number(row.maintenance_ticket_count || 0) ? `<span class="metaChip">${number(row.maintenance_ticket_count)} linked ticket${Number(row.maintenance_ticket_count) === 1 ? '' : 's'}</span>` : ''}
          </div>
          ${row.cleaning_note ? `<p>${escapeHtml(row.cleaning_note)}</p>` : ''}
        </div>
        <div class="metricGrid">
          <div class="metric"><span>Historical inspection count</span><strong>${number(row.inspection_count)}</strong></div>
          <div class="metric"><span>Historical score</span><strong>${scoreKnown ? `${number(score)}%` : scoreUnknown}</strong></div>
          <div class="metric"><span>Open tickets</span><strong>${number(row.open_maintenance_ticket_count)}</strong></div>
          <div class="metric"><span>Finished</span><strong>${escapeHtml(dateTime(row.ended_at || row.completion_submitted_at))}</strong></div>
        </div>
        <div class="dataAction">
          <span class="scorePill ${scoreClass(score)}">${scoreKnown ? `${number(score)}%` : scoreUnknown}</span>
          <small class="uxMuted">Historical inspection records only; new recording is retired.</small>
          ${canCorrect() && window.MemphisCompletionEvidence?.canReadRow(row) ? `<label><input type="checkbox" data-test-record-select data-session-uuid="${escapeHtml(row.session_uuid)}" ${archiveSelections.has(row.session_id)?'checked':''}>Select as a test record</label>` : ''}
          ${canCorrect() && window.MemphisCompletionEvidence?.canReadRow(row) ? `<button class="uxButton compact" type="button" data-cleaning-correction data-session-uuid="${escapeHtml(row.session_uuid)}">Review correction</button>` : ''}
          ${evidenceView && window.MemphisCompletionEvidence.canReadRow(row) ? `<button class="uxButton compact" type="button" data-completion-evidence data-session-uuid="${escapeHtml(row.session_uuid)}">View completion record</button>` : `<small class="uxMuted">${evidenceView ? 'Exact session identity unavailable.' : 'Exact completion view unavailable; existing history is preserved.'}</small>`}
        </div>
      </article>`;
    }).join('');
  }

  function renderTickets() {
    const countKey = `ticket_count_last_${state.ticketWindow}_days`;
    const rows = state.tickets;
    if (!state.ticketsAvailable) { els.ticketsList.innerHTML = '<div class="emptyState">Ticket trends unavailable.</div>'; return; }
    if (!rows.length) {
      els.ticketsList.innerHTML = `<div class="emptyState">No recurring maintenance patterns were found in the last ${state.ticketWindow} days.</div>`;
      return;
    }
    els.ticketsList.innerHTML = rows.map((row) => {
      const recurrence = String(row.recurrence_status || 'isolated').toLowerCase();
      const fixture = [row.fixture_type, row.fixture_identifier].filter(Boolean).join(' · ') || 'Unspecified fixture';
      return `<article class="dataCard">
        <div>
          <h3>${escapeHtml(row.location_name || row.location_code || 'Unknown location')}</h3>
          <p>${escapeHtml(row.issue_category || row.issue_category_key || 'Uncategorized')} · ${escapeHtml(fixture)}</p>
          <div class="dataMeta">
            <span class="metaChip">${number(row[countKey])} in ${state.ticketWindow} days</span>
            <span class="metaChip">${number(row.total_ticket_count)} total</span>
            <span class="metaChip">${number(row.open_ticket_count)} open</span>
          </div>
        </div>
        <div class="metricGrid">
          <div class="metric"><span>First reported</span><strong>${escapeHtml(dateTime(row.first_reported_at))}</strong></div>
          <div class="metric"><span>Latest reported</span><strong>${escapeHtml(dateTime(row.latest_reported_at))}</strong></div>
          <div class="metric"><span>Average resolution</span><strong>${row.average_resolution_hours == null ? '—' : `${number(row.average_resolution_hours, 1)} hr`}</strong></div>
          <div class="metric"><span>Issue signature</span><strong>${escapeHtml(String(row.issue_signature || '').slice(0, 8) || '—')}</strong></div>
        </div>
        <div class="dataAction"><span class="trendPill ${escapeHtml(recurrence)}">${escapeHtml(recurrence)}</span></div>
      </article>`;
    }).join('');
  }

  function renderInspections() {
    const rows = state.inspections;
    if (!state.inspectionsAvailable) { els.inspectionsList.innerHTML = '<div class="emptyState">Historical inspection evidence unavailable.</div>'; return; }
    if (!rows.length) {
      els.inspectionsList.innerHTML = '<div class="emptyState">No historical inspection records match this view. New inspection recording is not part of this program.</div>';
      return;
    }
    els.inspectionsList.innerHTML = rows.map((row) => `<article class="dataCard">
      <div>
        <h3>${escapeHtml(row.location_name_snapshot || 'Unknown location')}</h3>
        <p>${escapeHtml(row.employee_name_snapshot || 'Unknown employee')} · inspected by ${escapeHtml(row.inspector_name_snapshot || 'Custodial Manager')}</p>
        <div class="dataMeta">
          <span class="metaChip">${escapeHtml(String(row.inspection_type || '').replaceAll('_', ' '))}</span>
          <span class="metaChip">${escapeHtml(minutes(row.session_duration_minutes))} cleaning</span>
          ${row.follow_up_required ? '<span class="metaChip">Follow-up required</span>' : ''}
          ${row.critical_failure ? '<span class="metaChip">Critical failure</span>' : ''}
        </div>
        ${row.notes ? `<p>${escapeHtml(row.notes)}</p>` : ''}
      </div>
      <div class="metricGrid">
        <div class="metric"><span>Appearance</span><strong>${row.appearance_score == null ? '—' : `${number(row.appearance_score)}%`}</strong></div>
        <div class="metric"><span>Sanitation</span><strong>${row.sanitation_score == null ? '—' : `${number(row.sanitation_score)}%`}</strong></div>
        <div class="metric"><span>Detail</span><strong>${row.detail_score == null ? '—' : `${number(row.detail_score)}%`}</strong></div>
        <div class="metric"><span>Inspected</span><strong>${escapeHtml(dateTime(row.inspected_at))}</strong></div>
      </div>
      <div class="dataAction"><span class="scorePill ${row.passed === true ? 'good' : row.passed === false ? 'bad' : 'none'}">${number(row.overall_score)}% · ${row.passed === true ? 'Pass' : row.passed === false ? 'Needs work' : 'Outcome unavailable'}</span></div>
    </article>`).join('');
  }

  function renderAll() {
    fillSelect(els.performanceEmployee, uniqueOptions([...state.performance, ...state.cleanings], 'employee_id', 'employee_name'), 'All employees');
    fillSelect(els.cleaningsEmployee, uniqueOptions([...state.performance, ...state.cleanings], 'employee_id', 'employee_name'), 'All employees');
    fillSelect(els.performanceLocation, uniqueOptions([...state.performance, ...state.cleanings], 'location_id', 'location_name'), 'All locations');
    fillSelect(els.cleaningsLocation, uniqueOptions([...state.performance, ...state.cleanings], 'location_id', 'location_name'), 'All locations');
    renderSummary();
    renderPerformance();
    renderCleanings();
    renderTickets();
    renderInspections();
  }

  const generations = {}, filters = {
    performance: () => ({employee_id:els.performanceEmployee.value,location_id:els.performanceLocation.value,minimum_cleanings:els.performanceMinimum.value||1,limit:500}),
    cleanings: () => ({employee_id:els.cleaningsEmployee.value,location_id:els.cleaningsLocation.value,date_from:els.cleaningsFrom.value,date_to:els.cleaningsTo.value,limit:500}),
    tickets: () => ({window_days:state.ticketWindow,minimum_count:state.ticketWindow===7?2:1,limit:500}),
    inspections: () => ({limit:300}), inspectionCoverage: () => ({}),
  };
  let statusGeneration = 0, pageClosed = false;
  const custodialAuthority = () => Boolean((window.MemphisCustodialSecurity && window.MemphisCustodialSecurity.native!==false)
    || window.MemphisMobile?.edition==='custodial' || window.MemphisMobileBuildIdentity?.edition==='custodial');
  const principal = () => {
    if(custodialAuthority()){
      const security=window.MemphisCustodialSecurity, status=security?.getStatus?.();
      if(!security || status?.ready!==true || status?.available===false || status?.quarantined===true)return null;
      return JSON.stringify(['native',status.generation,status.deviceId,status.principal]);
    }
    const a=window.MemphisAuth,s=a?.readSession?.();
    if(!s || !a?.isOpsManager?.(s) || !Number.isFinite(Date.parse(s.expires_at)) || Date.parse(s.expires_at)<=Date.now())return null;
    return JSON.stringify([s.role,s.manager_id,s.credential_id,s.device_id,s.token,s.expires_at,s.auth_mode,s.read_only,s.access_level,s.roles,s.permissions]);
  };
  const settledOwners=new Map();let expiryTimer=null,withdrawing=false;
  const cancelExpiry=()=>{if(expiryTimer!==null){window.clearTimeout?.(expiryTimer);expiryTimer=null;}};
  function clearSensitiveFilters(){for(const control of [els.performanceEmployee,els.performanceLocation,els.cleaningsEmployee,els.cleaningsLocation])control.value='';}
  function withdrawAuthority(){
    if(withdrawing)return;
    withdrawing=true;
    try{cancelExpiry();clearSensitiveFilters();statusGeneration+=1;Object.keys(paths).forEach(withdraw);settledOwners.clear();
      evidenceView?.clear();correctionPanel?.revalidate();renderAll();
      setStatus('Manager access changed. Refresh with current access to load operational evidence.','error');
    }finally{withdrawing=false;}
  }
  function revalidateAuthority(){
    const current=principal();
    if(settledOwners.size && [...settledOwners.values()].some(owner=>owner.key!==current || owner.auth!==window.MemphisAuth || owner.mobile!==window.MemphisMobile || owner.security!==window.MemphisCustodialSecurity))withdrawAuthority();
    correctionPanel?.revalidate();if(!correctionPanel)recoverCorrection();
    revalidateArchive();
  }
  function armExpiry(){
    cancelExpiry();if(custodialAuthority() || !window.setTimeout)return;
    const s=window.MemphisAuth?.readSession?.();if(!s)return;
    expiryTimer=window.setTimeout(()=>{expiryTimer=null;revalidateAuthority();if(settledOwners.size)armExpiry();},Math.max(0,Math.min(2147483647,Date.parse(s.expires_at)-Date.now())));
  }
  const paths={performance:'/analytics-api/cleaning-performance',cleanings:'/analytics-api/session-facts',tickets:'/analytics-api/ticket-trends',inspections:'/analytics-api/inspections',inspectionCoverage:'/analytics-api/inspection-coverage'};
  function withdraw(kind) {
    settledOwners.delete(kind);
    generations[kind]=(generations[kind]||0)+1;
    if(kind==='inspectionCoverage')state.inspectionCoverage=null;
    else {state[kind+'Available']=false;state[kind]=[];}
    if(kind==='cleanings'){evidenceView?.clear();clearArchivePreview();}
  }
  async function load(kind) {
    withdraw(kind);
    const generation=generations[kind], parameters=filters[kind](), fingerprint=JSON.stringify(parameters);
    const current=()=>!pageClosed && generation===generations[kind] && fingerprint===JSON.stringify(filters[kind]());
    renderAll();
    try {
      // The first real page read establishes its signed browser session here.
      // Capture the original principal after that authentication has completed.
      await authHeaders();if(!current())return false;
      const owner=principal(),authority={key:owner,auth:window.MemphisAuth,mobile:window.MemphisMobile,security:window.MemphisCustodialSecurity};
      if(!owner)throw new Error('Current Custodial Manager access is required.');
      const value=await request(query(paths[kind],parameters));
      if(!current())return false;
      if(owner!==principal() || authority.auth!==window.MemphisAuth || authority.mobile!==window.MemphisMobile || authority.security!==window.MemphisCustodialSecurity)throw new Error('Current Custodial Manager session changed. Refresh with the current session.');
      state[kind]=kind==='inspectionCoverage' ? value || null : rows(value);
      if(kind!=='inspectionCoverage')state[kind+'Available']=true;
      settledOwners.set(kind,authority);armExpiry();renderAll();return true;
    } catch(error) {if(!current())return false;throw error;}
  }
  const loadPerformance=()=>load('performance'), loadCleanings=()=>load('cleanings'), loadTickets=()=>load('tickets');
  async function action(loader,loading,complete) {
    const sequence=++statusGeneration;
    setStatus(loading,'info');
    try {if(await loader() && sequence===statusGeneration)setStatus(complete,'ok');}
    catch(error){if(sequence===statusGeneration)setStatus(safe(error),'error');}
  }
  async function loadAll() {
    const sequence=++statusGeneration;
    els.refresh.disabled=true;setStatus('Loading operational evidence…','info');
    const results=await Promise.allSettled(Object.keys(paths).map(load));
    els.refresh.disabled=false;
    if(sequence!==statusGeneration || pageClosed)return;
    const failures=results.filter(result=>result.status==='rejected');
    if(failures.length)setStatus(failures.map(result=>safe(result.reason)).filter((v,i,a)=>a.indexOf(v)===i).join(' '),'error');
    else if(results.every(result=>result.value===true))setStatus('Operational evidence loaded for the displayed filters.','ok');
  }

  els.tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => setTab(tab.dataset.tab));
    tab.addEventListener('keydown', (event) => {
      const keyMoves = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
      let nextIndex = keyMoves[event.key] == null ? null : (index + keyMoves[event.key] + els.tabs.length) % els.tabs.length;
      if (event.key === 'Home') nextIndex = 0;
      if (event.key === 'End') nextIndex = els.tabs.length - 1;
      if (nextIndex == null) return;
      event.preventDefault();
      setTab(els.tabs[nextIndex].dataset.tab);
      els.tabs[nextIndex].focus();
    });
  });
  els.ticketButtons.forEach(button=>button.addEventListener('click',()=>{
    state.ticketWindow=Number(button.dataset.window);
    els.ticketButtons.forEach(candidate=>candidate.classList.toggle('active',candidate===button));
    void action(loadTickets,`Loading ${state.ticketWindow}-day ticket trends…`,'Ticket trends loaded for the selected window.');
  }));
  els.refresh.addEventListener('click',()=>void loadAll());
  els.applyPerformance.addEventListener('click',()=>void action(loadPerformance,'Applying performance filters…','Performance comparison loaded for the displayed filters.'));
  els.applyCleanings.addEventListener('click',()=>void action(loadCleanings,'Applying cleaning filters…','Cleaning facts loaded for the displayed filters.'));
  for(const [kind,controls] of [['performance',[els.performanceEmployee,els.performanceLocation,els.performanceMinimum]],['cleanings',[els.cleaningsEmployee,els.cleaningsLocation,els.cleaningsFrom,els.cleaningsTo]]]) {
    for(const control of controls)control.addEventListener('change',()=>{
      statusGeneration+=1;withdraw(kind);renderAll();setStatus('Selections changed. Apply filters to load matching evidence.','info');
    });
  }
  // Historical inspection records stay read-only. Do not create, mutate or
  // delete any legacy browser draft while removing the retired entry surface.
  els.cleaningsList.addEventListener('click', event => {
    const correctionButton=event.target.closest('[data-cleaning-correction]');
    if(correctionButton){const card=correctionButton.closest('[data-session-id]');const matches=state.cleanings.filter(row=>row.session_id===card?.dataset.sessionId&&row.session_uuid===correctionButton.dataset.sessionUuid);if(matches.length!==1){setStatus('Exact record selection changed. Refresh cleaning facts.','error');return;}void openCorrection(matches[0]).catch(error=>setStatus(safe(error),'error'));return;}
    const button = event.target.closest('[data-completion-evidence]');
    if (!button) return;
    if (!evidenceView) { setStatus('Exact completion view unavailable. No record was changed.', 'error'); return; }
    const card = button.closest('[data-session-id]');
    const rows = state.cleanings.filter(row => row.session_id === card?.dataset.sessionId && row.session_uuid === button.dataset.sessionUuid);
    if (rows.length !== 1) { evidenceView.clear(); setStatus('Exact session selection changed. Refresh cleaning facts.', 'error'); return; }
    void evidenceView.open(rows[0], button);
  });
  els.closeEvidence?.addEventListener('click', () => evidenceView?.clear({returnToSelection:true}));
  function discardReviewedArchive(){
    clearTimeout(archiveExpiryTimer);
    archiveExpiryTimer=null;
    reviewedArchive=null;
  }
  function clearArchivePreview(){
    archiveGeneration++;archiveSelections.clear();discardReviewedArchive();
    const panel=document.getElementById('test-archive-preview'),content=document.getElementById('test-archive-content'),reason=document.getElementById('test-archive-reason');
    if(panel)panel.hidden=true;if(content)content.textContent='';if(reason)reason.value='';
    showPendingArchive();
  }
  els.cleaningsList.addEventListener('change',event=>{
    const box=event.target.closest('[data-test-record-select]');if(!box)return;
    const id=box.closest('[data-session-id]')?.dataset.sessionId,identity=box.dataset.sessionUuid;
    if(!canCorrect()||state.cleanings.filter(r=>r.session_id===id&&r.session_uuid===identity).length!==1){clearArchivePreview();renderAll();return;}
    archiveGeneration++;discardReviewedArchive();if(box.checked)archiveSelections.set(id,{session_id:id,session_uuid:identity});else archiveSelections.delete(id);
    const panel=document.getElementById('test-archive-preview');if(panel)panel.hidden=true;
    showPendingArchive();
  });
  document.getElementById('test-archive-reason')?.addEventListener('input',()=>{archiveGeneration++;discardReviewedArchive();const panel=archivePanel();if(panel)panel.hidden=true;showPendingArchive();});
  const archivePanel=()=>document.getElementById('test-archive-preview');
  const archiveButton=id=>document.getElementById(id+'-test-archive');
  function archiveRecoveryBinding(){
    const owner=correctionRecoveryBinding(),session=window.MemphisAuth?.readSession?.();
    if(!owner || !session || ![session.manager_id,session.credential_id,session.device_id,session.auth_mode]
      .every(value=>typeof value==='string' && value.length))return null;
    if(session.auth_mode==='custodial_leadership_pin' &&
      (typeof session.claimed_manager_id!=='string' || !session.claimed_manager_id))return null;
    return owner;
  }
  const legacyArchiveKey=owner=>'custodial.insights.original-archive.v1.'+owner;
  const archiveStoragePrefix=owner=>'custodial.insights.original-archive.v2.'+encodeURIComponent(owner)+'.';
  const archiveStorageKey=(owner,id)=>archiveStoragePrefix(owner)+id;
  function parseArchiveReference(raw,previewId) {
    if(raw==null)return null;
    const v=JSON.parse(raw);
    if (!v || typeof v.preview_id!=='string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v.preview_id)
      || typeof v.preview_digest!=='string' || !/^[a-f0-9]{64}$/.test(v.preview_digest)
      || (previewId!==undefined && previewId!==v.preview_id)) throw Error('Saved archive reference could not be verified.');
    return {preview_id:v.preview_id,preview_digest:v.preview_digest};
  }
  function saveOriginal(owner,reference) {
    const storage=window.localStorage,key=archiveStorageKey(owner,reference.preview_id);
    const prior=parseArchiveReference(storage.getItem(key),reference.preview_id);
    if(prior && prior.preview_digest!==reference.preview_digest)throw Error('Saved archive reference changed.');
    storage.setItem(key,JSON.stringify(reference));
  }
  function pendingArchiveIds(owner) {
    const storage=window.localStorage,legacyKey=legacyArchiveKey(owner);
    // Migrate a surviving old-tab reference before releasing it. Store only
    // the original preview identity and digest.
    const legacy=parseArchiveReference(window.sessionStorage.getItem(legacyKey));
    if(legacy){saveOriginal(owner,legacy);window.sessionStorage.removeItem(legacyKey);}
    const prefix=archiveStoragePrefix(owner),ids=[];
    for(let i=0;i<storage.length;i++){
      const key=storage.key(i);
      if(key?.startsWith(prefix))ids.push(key.slice(prefix.length));
    }
    // One key per request keeps simultaneously pending tabs recoverable.
    return ids.sort();
  }
  function holdsArchiveReference(owner,reference) {
    const held=parseArchiveReference(window.localStorage.getItem(archiveStorageKey(owner,reference.preview_id)),reference.preview_id);
    return held?.preview_digest===reference.preview_digest;
  }
  function releaseOriginal(owner,reference) {
    const storage=window.localStorage,key=archiveStorageKey(owner,reference.preview_id);
    const held=parseArchiveReference(storage.getItem(key),reference.preview_id);
    if(held && held.preview_digest===reference.preview_digest)storage.removeItem(key);
  }
  const archiveRequest=(action,body)=>correctionEnvelope('/admin-api/custodial/insights/archive/'+action,
    {method:'POST',body,operationId:body.preview_id,contract:'insights.archive.v1'});
  function archiveControls(active,check) {
    for(const [id,visible] of [['confirm',active],['check',check]]){const b=archiveButton(id);if(b){b.hidden=!visible;b.disabled=!visible||archiveBusy;}}
    const choice=document.getElementById('test-archive-choice'),select=document.getElementById('test-archive-request');
    if(choice && select)choice.hidden=!check || select.options.length<2;
  }
  function showArchive(packet,expected,owner,generation) {
    if (pageClosed || owner!==archiveRecoveryBinding() || generation!==archiveGeneration) return;
    if (packet.preview_id!==expected.preview_id || !/^[a-f0-9]{64}$/.test(packet.preview_digest)
      || expected.preview_digest && packet.preview_digest!==expected.preview_digest) throw Error('Original archive receipt could not be verified.');
    const status=document.getElementById('test-archive-status'),content=document.getElementById('test-archive-content');
    archivePanel().hidden=false;content.textContent='';discardReviewedArchive();
    if (['ARCHIVED','EXPIRED','STALE'].includes(packet.state)) {
      if(!expected.preview_digest)throw Error('Original archive receipt could not be verified.');
      if(packet.state==='ARCHIVED' && (!Number.isInteger(packet.archived_count) || packet.archived_count<1 || packet.archived_count>20)) throw Error('Archive count unavailable.');
      releaseOriginal(owner,expected);
      showArchiveRecoveryControl(owner);
      status.textContent=packet.state==='ARCHIVED'?packet.archived_count+' selected test record(s) archived from Insights. Their history is preserved.':packet.state==='STALE'?'The selected records changed. Review a new selection.':'The archive preview expired. Select and review the records again.';
      if(packet.state==='ARCHIVED') {
        const message=status.textContent;
        const refreshed=loadAll(), expectedGeneration=archiveGeneration;
        void refreshed.then(()=>{
          if(!pageClosed && owner===archiveRecoveryBinding() && expectedGeneration===archiveGeneration){
            archivePanel().hidden=false;status.textContent=message;
            showArchiveRecoveryControl(owner);
          }
        });
      }
      return;
    }
    if(packet.state!=='PREVIEW' || !Array.isArray(packet.records) || !packet.records.length || packet.records.length>20
      || typeof packet.reason!=='string' || !(Date.parse(packet.expires_at)>Date.now())) throw Error('A current archive preview is required.');
    const originals=new Map(packet.records.map(record=>[record.session_id,record.session_uuid]));
    if(originals.size!==packet.records.length || [...originals].some(([id,identity])=>!id || typeof identity!=='string' || !identity)
      || expected.selections && (expected.reason!==packet.reason || originals.size!==expected.selections.length
        || expected.selections.some(s=>originals.get(s.session_id)!==s.session_uuid))) throw Error('The preview does not match the selected records.');
    const list=document.createElement('ul');
    for(const record of packet.records){const item=document.createElement('li');item.textContent=
      (record.current_employee_name||'Recorded employee')+' · '+(record.current_location_name||'Recorded location')+' · '+dateTime(record.current_started_at)+' — '+dateTime(record.current_ended_at)+' · '+record.session_uuid;list.append(item);}
    content.append(list);const reason=document.createElement('p');reason.textContent='Reason: '+packet.reason;content.append(reason);
    if(expected.preview_digest && !holdsArchiveReference(owner,expected))throw Error('This archive request is no longer pending.');
    reviewedArchive={owner,generation,expiresAt:Date.parse(packet.expires_at),recovered:Boolean(expected.preview_digest),preview_id:packet.preview_id,preview_digest:packet.preview_digest};
    const view=reviewedArchive;
    const expire=()=>{
      if(pageClosed || reviewedArchive!==view || owner!==archiveRecoveryBinding() || generation!==archiveGeneration)return;
      const remaining=view.expiresAt-Date.now();
      if(remaining>0){archiveExpiryTimer=setTimeout(expire,Math.min(remaining,2147483647));return;}
      discardReviewedArchive();
      status.textContent='The archive preview expired. Select and review the records again.';
      showArchiveRecoveryControl(owner);
    };
    archiveExpiryTimer=setTimeout(expire,Math.min(Math.max(0,view.expiresAt-Date.now()),2147483647));
    status.textContent='Review these records. Archiving excludes them from Insights and preserves their original history.';
    showArchiveRecoveryControl(owner,true);
  }
  async function archiveAction(action) {
    const owner=archiveRecoveryBinding();
    if(pageClosed || archiveBusy || !owner)return;
    const generation=++archiveGeneration;
    const view=reviewedArchive;discardReviewedArchive();archiveBusy=true;
    const status=document.getElementById('test-archive-status'),panel=archivePanel();
    if(!panel){archiveBusy=false;return;}
    panel.hidden=false;archiveControls(false,false);
    let recoverable=false;
    try{
      const ids=pendingArchiveIds(owner);
      let request;
      if(action==='check' || ids.length && action==='preview'){
        const id=document.getElementById('test-archive-request')?.value || ids[0];
        if(!ids.includes(id))throw Error('This archive request is no longer pending.');
        request=parseArchiveReference(window.localStorage.getItem(archiveStorageKey(owner,id)),id);
        if(!request)throw Error('This archive request is no longer pending.');
        action='status';recoverable=true;
      }
      else if(action==='confirm') {
        if(!view || view.owner!==owner || view.generation!==generation-1) throw Error('Review your current selection first.');
        if(Date.now()>=view.expiresAt)throw Error('The archive preview expired. Select and review the records again.');
        request={preview_id:view.preview_id,preview_digest:view.preview_digest};
        if(ids.length && !ids.includes(request.preview_id))throw Error('Check the previous archive first.');
        if(view.recovered){
          if(!holdsArchiveReference(owner,request))throw Error('This archive request is no longer pending.');
        }else saveOriginal(owner,request);
        archiveConfirming=owner;
        recoverable=true;
      } else {
        const selections=[...archiveSelections.values()],reason=document.getElementById('test-archive-reason').value.trim();
        if(!selections.length || selections.length>20 || !reason || reason.length>1000) throw Error('Select up to 20 completed test records and give a reason.');
        request={preview_id:crypto.randomUUID(),selections,reason};
      }
      const result=await archiveRequest(action,request);
      archiveBusy=false;showArchive(result,request,owner,generation);
    }catch(error){
      if(owner===archiveRecoveryBinding() && generation===archiveGeneration){
        status.textContent=recoverable?'The original archive needs verification. Check its status.':safe(error);
        archiveBusy=false;showArchiveRecoveryControl(owner);
      }
    }finally{
      archiveBusy=false;archiveConfirming=null;
      if(generation!==archiveGeneration)showPendingArchive();
    }
  }
  for(const action of ['preview','confirm','check'])archiveButton(action)?.addEventListener('click',()=>void archiveAction(action));
  document.getElementById('test-archive-request')?.addEventListener('change',()=>{
    if(archiveBusy)return;
    archiveGeneration++;discardReviewedArchive();
    document.getElementById('test-archive-content').textContent='';
    showPendingArchive();
  });
  function showPendingArchive(){
    const owner=archiveRecoveryBinding();if(pageClosed || archiveBusy || reviewedArchive || !owner || !archivePanel())return;
    const count=showArchiveRecoveryControl(owner);
    if(count){
      archivePanel().hidden=false;
      document.getElementById('test-archive-status').textContent=count===1?'A previous archive needs verification.':'Choose a pending archive request to check.';
    }
  }
  function showArchiveRecoveryControl(owner,active=false){
    try{
      const ids=pendingArchiveIds(owner),select=document.getElementById('test-archive-request');
      if(select){
        const selected=select.value;
        select.replaceChildren(...ids.map(id=>{
          const option=document.createElement('option');option.value=id;option.textContent=id;return option;
        }));
        if(ids.includes(selected))select.value=selected;
      }
      const otherPending = ids.some(id=>id!==reviewedArchive?.preview_id);
      archiveControls(active,active?otherPending:ids.length>0);
      return ids.length;
    }catch{archiveControls(false,false);setStatus('Saved archive status unavailable.','error');return 0;}
  }
  function revalidateArchive(event){
    const owner=archiveRecoveryBinding(),authority=owner?JSON.stringify([owner,correctionBinding()]):null;
    if(authority!==archiveAuthority){
      archiveAuthority=authority;
      document.getElementById('test-archive-request')?.replaceChildren();
      clearArchivePreview();return;
    }
    if(owner && archivePanel() && event?.type==='storage'
      && (event.key===null || event.key?.startsWith(archiveStoragePrefix(owner))) && !archiveBusy){
      if(reviewedArchive){
        try {
          if(!reviewedArchive.recovered || holdsArchiveReference(owner,reviewedArchive)){
            showArchiveRecoveryControl(owner,true);
            return;
          }
        }catch{/* Withdraw an unverifiable preview. */}
        archiveGeneration++;discardReviewedArchive();
        document.getElementById('test-archive-content').textContent='';
      }
      archivePanel().hidden=true;showPendingArchive();
    }
  }

  window.addEventListener('focus',revalidateAuthority);
  window.addEventListener('storage',event=>{revalidateAuthority();revalidateArchive(event);});
  window.addEventListener('memphis:manager-session-changed',revalidateAuthority);
  window.addEventListener('memphis:custodial-security-state',revalidateAuthority);
  document.addEventListener?.('visibilitychange',revalidateAuthority);
  window.addEventListener('beforeunload',event=>{
    if(correctionPanel?.hasUnresolved() || (archiveConfirming!==null && archiveConfirming===archiveRecoveryBinding())){
      event.preventDefault();event.returnValue='';
    }
  });
  window.addEventListener('pagehide', () => {cancelExpiry();clearSensitiveFilters();correctionPanel?.retire();pageClosed=true;statusGeneration+=1;Object.keys(paths).forEach(withdraw);evidenceView?.clear();renderAll();});
  window.addEventListener('pageshow', () => {correctionPanel?.resume();if(pageClosed){pageClosed=false;void loadAll().then(showPendingArchive);}});
  window.addEventListener('online', () => { revalidateAuthority();if (state.activeTab) setStatus('Connection restored. Refresh operational evidence.', 'ok'); });

  const hashTab = () => {const name=String(window.location?.hash || '').replace(/^#panel-/, '');if(els.tabs.some(tab=>tab.dataset.tab===name))setTab(name);};
  window.addEventListener('hashchange', hashTab);hashTab();
  void loadAll().then(()=>{revalidateArchive();showPendingArchive();return recoverCorrection();});
})();
