package org.memphiszoo.custodial.vault;

import android.net.Uri;
import android.app.Activity;
import android.content.Intent;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;

/**
 * Deliberately thin WebView facade. It exposes exact operations, never raw
 * credential reads/writes or arbitrary vault mutation.
 */
@CapacitorPlugin(name = "CustodialNativeVault")
public final class CustodialNativeVaultPlugin extends Plugin {
    private volatile boolean originalBrowserOwnerRetired;
    private static final String LOG_TAG = "CustodialVault";
    private static final long SCAN_ENTRY_TTL_MS = 15L * 60L * 1000L;
    private static final int MAX_SCAN_ENTRIES = 4;
    private static final int AUTHORIZED_REQUEST_THREADS = 6;
    private static final int AUTHORIZED_REQUEST_QUEUE = 24;
    private static final String UNCLASSIFIED_RECOVERY_DIAGNOSTIC = "unclassified_recovery_state";
    private static final Set<String> RECOVERY_DIAGNOSTIC_REASONS = VaultCollections.setOf(
        "startup_verification",
        "completed_work_recovery",
        "startup_reconciliation",
        "credential_required",
        "device_auth_failed",
        "device_credential_required",
        "device_enrollment_confirmation_required",
        "device_id_required",
        "device_identity_binding_incomplete",
        "device_not_eligible",
        "device_not_registered",
        "enrollment_commit_rollback_failed",
        "enrollment_confirmation_rejected",
        "enrollment_operation_local_commit_mismatch",
        "enrollment_removal_rollback_failed",
        "installation_binding_changed_during_removal",
        "installation_binding_mismatch",
        "interrupted_start_recovery",
        "invalid_active_quarantine_record",
        "invalid_enrollment_operation_record",
        "invalid_protected_installation_record",
        "invalid_removal_operation_record",
        "legacy_credential_identity_ambiguous",
        "legacy_installation_binding_mismatch",
        "native_attestation_credential_mismatch",
        "native_completion_attestation_invalid",
        "native_completion_attestation_required",
        "native_custodial_app_required",
        "native_request_attestation_expired",
        "native_request_attestation_invalid",
        "native_request_attestation_required",
        "native_start_attestation_invalid",
        "native_start_attestation_required",
        "preserved_identity_mismatch",
        "preserved_state_without_protected_enrollment",
        "removal_operation_identity_mismatch",
        "server_credential_rejected",
        "server_revalidation_resolution_rollback_failed"
    );
    private static final Set<String> RECOVERY_DIAGNOSTIC_OUTCOMES = VaultCollections.setOf(
        "active_quarantine_required",
        "not_attempted",
        "protected_enrollment_missing",
        "quarantine_provenance_not_revalidatable",
        "quarantine_reason_not_revalidatable",
        "reconciled",
        "preserved",
        "not_applicable",
        "retired_preserved",
        "server_revalidation_refused",
        "server_revalidation_unavailable"
    );
    private static final Set<String> RECOVERY_DIAGNOSTIC_DETAILS = VaultCollections.setOf(
        "custodial_storage_unavailable",
        "custodial_security_generation_changed",
        "custodial_security_state_unavailable",
        "custodial_native_server_receipt_required",
        "active_reason_missing",
        "browser_completion_draft_present",
        "durable_completion_draft_present",
        "durable_draft_check_failed",
        "durable_draft_reader_unavailable",
        "http_200_not_authenticated",
        "http_401_device_credential_required",
        "http_401_device_id_required",
        "http_401_device_not_registered",
        "http_401_unclassified",
        "http_403_device_not_eligible",
        "http_403_unclassified",
        "http_409_enrollment_confirmation_required",
        "http_409_unclassified",
        "http_503_device_auth_unavailable",
        "http_503_unclassified",
        "http_other_response",
        "no_additional_detail",
        "local_session_missing",
        "local_session_changed",
        "local_session_corrupted",
        "local_shape_not_eligible",
        "location_code_invalid",
        "native_started_server_unaccepted",
        "never_started",
        "protected_enrollment_runtime",
        "queue_archive_failed",
        "queue_chain_attestation",
        "queue_chain_attestation_version",
        "queue_chain_binding_employee",
        "queue_chain_binding_epoch",
        "queue_chain_binding_session",
        "queue_chain_binding_snapshot",
        "queue_chain_client_id",
        "queue_chain_credential",
        "queue_chain_device",
        "queue_chain_employee",
        "queue_chain_entry",
        "queue_chain_epoch",
        "queue_chain_forward_type",
        "queue_chain_id",
        "queue_chain_live_lease",
        "queue_chain_location",
        "queue_chain_logical_identity",
        "queue_chain_logical_key",
        "queue_chain_operation_id",
        "queue_chain_payload_session",
        "queue_chain_recoverable",
        "queue_chain_replay_contract",
        "queue_chain_schema",
        "queue_chain_snapshot",
        "queue_chain_started_at",
        "queue_chain_type",
        "queue_not_ready",
        "queue_reader_unavailable",
        "queue_references_session",
        "queue_retirement_failed",
        "queue_retirement_unavailable",
        "queue_retirement_unverified",
        "queue_result_invalid",
        "queue_session_chain_ambiguous",
        "queue_session_chain_changed",
        "queue_session_chain_invalid",
        "reason_not_revalidatable",
        "reconstructed_active_quarantine",
        "recovery_created_at_mismatch",
        "recovery_details_shape_unrecognized",
        "recovery_id_mismatch",
        "recovery_reason_mismatch",
        "recovery_status_mismatch",
        "server_authority_mismatch",
        "server_does_not_allow_retirement"
    );
    private static final AtomicLong AUTHORIZED_THREAD_SEQUENCE = new AtomicLong();
    private VaultEngine engine;
    private CancellationCoordinator cancellation;
    private RemovalCoordinator removal;
    private volatile CustodialNativeRuntime applicationRuntime;
    private final AtomicReference<Object> providerForegroundEpoch=new AtomicReference<>();
    private final PhonePresentation phoneClock = new PhonePresentation();
    private final AtomicBoolean providerRecoveryQueued=new AtomicBoolean();
    // Only a bounded non-sensitive native causal code survives startup refusal.
    // No failed constructor becomes an EMPTY/active state or a fallback engine.
    private volatile VaultFailure startupRefusal;
    private NativeProviderRemovalCoordinator providerRemoval;
    private OfflineAuthorityTime offlineAuthorityTime;
    private OfflineAuthorityTime.OfflineAuthorityTimeStore offlineAuthorityStore;
    private NativeCompletionJournal nativeCompletionJournal;
    private final Map<String, Map<String, Object>> scanEntries = new ConcurrentHashMap<>();
    private final AtomicLong scanEntrySequence = new AtomicLong();
    private final AtomicBoolean recoveryDiagnosticReported = new AtomicBoolean();
    private final ExecutorService authorizedRequests = new ThreadPoolExecutor(
        AUTHORIZED_REQUEST_THREADS,
        AUTHORIZED_REQUEST_THREADS,
        0L,
        TimeUnit.MILLISECONDS,
        new ArrayBlockingQueue<>(AUTHORIZED_REQUEST_QUEUE),
        runnable -> {
            Thread thread = new Thread(
                runnable,
                "CustodialNativeHttp-" + AUTHORIZED_THREAD_SEQUENCE.incrementAndGet()
            );
            thread.setDaemon(true);
            return thread;
        },
        new ThreadPoolExecutor.AbortPolicy()
    );
    /** Fixed native-only work item. This is not a PluginMethod and accepts
     * neither a Runnable nor a ready/eligibility verdict from JavaScript. */
    final boolean enqueueOrdinaryRecurringCoordinator(CustodialNativeRuntime runtime,
        CustodialNativeRuntime.OrdinaryCoordinatorTask task){
        if(runtime==null||task==null||applicationRuntime!=runtime)return false;
        try{authorizedRequests.execute(()->runtime.runOrdinaryRecurringCoordinator(this,task));return true;}
        catch(java.util.concurrent.RejectedExecutionException fullOrClosed){return false;}
    }
    private boolean scanJournalReady = true;
    private Map<String, Object> scanJournalQuarantine = new LinkedHashMap<>();
    private Map<String, Object> scanJournalDisposition = new LinkedHashMap<>();

    public CustodialNativeVaultPlugin() {}

    /** Package-private managed-emulator seam; never callable from JavaScript. */
    CustodialNativeVaultPlugin(
        VaultEngine engine,
        CancellationCoordinator cancellation,
        RemovalCoordinator removal
    ) {
        this(engine, cancellation, removal, null);
    }

    /** Package-private managed-emulator seam; never callable from JavaScript. */
    CustodialNativeVaultPlugin(
        VaultEngine engine,
        CancellationCoordinator cancellation,
        RemovalCoordinator removal,
        OfflineAuthorityTime offlineAuthorityTime
    ) {
        this(engine, cancellation, removal, offlineAuthorityTime, null);
    }

    /** Package-private durable scan-journal seam for process-recreation tests. */
    CustodialNativeVaultPlugin(
        VaultEngine engine,
        CancellationCoordinator cancellation,
        RemovalCoordinator removal,
        OfflineAuthorityTime offlineAuthorityTime,
        OfflineAuthorityTime.OfflineAuthorityTimeStore offlineAuthorityStore
    ) {
        this.engine = engine;
        this.cancellation = cancellation;
        this.removal = removal;
        this.offlineAuthorityTime = offlineAuthorityTime;
        this.offlineAuthorityStore = offlineAuthorityStore;
        // Explicit managed-emulator injected-engine seam has no production
        // application/provider namespace. Tests of retained provider state inject
        // NativeProviderRemovalCoordinator directly; production load below always
        // supplies the real application-context fence.
        this.providerRemoval = new NativeProviderRemovalCoordinator(engine, removal, () -> {});
        initializeScanJournal();
        resolveScanJournalAfterManagerRecoveryIfEligible();
    }

    // This is Capacitor's native navigation hook, not a JS click-only filter.
    // Non-null consumes the decision before Bridge.launchIntent can ACTION_VIEW
    // an external browser/dialer/settings app. NFC intents keep their own path.
    @Override
    public Boolean shouldOverrideLoad(Uri url) {
        return CustodialNavigationPolicy.shouldBlock(url == null ? null : url.toString());
    }

    @Override
    public void load() {
        if(originalBrowserOwnerRetired)return;
        if (startupRefusal != null) return; // no automatic recovery retry/adoption
        if (engine != null && cancellation != null && removal != null) return;
        final CustodialNativeRuntime runtime;
        try { runtime = CustodialNativeRuntime.get(getContext()); }
        catch (RuntimeException unavailable) {
            startupRefusal = boundedStartupRefusal(unavailable);
            Log.w(LOG_TAG, "startup_refused code=" + startupRefusal.code);
            return; // registered calls can reject; no owner/effect is initialized
        }
        // Document-start source is optional until its exact packaged asset is
        // built. Missing features/bytes refuse this maintenance join only;
        // never install a legacy JavascriptInterface or fail ordinary cleaning.
        // Consume the EXISTING first-runtime binding before posting UI work.
        // Even partial initialization or a failed attachment must not let a
        // later load repair settings or adopt a replacement Activity/view.
        final android.app.Activity firstBrowserActivity;
        final com.getcapacitor.Bridge firstBrowserBridge;
        final android.webkit.WebView firstBrowserView;
        synchronized(this){
            if(applicationRuntime==null){
                applicationRuntime=runtime;
                firstBrowserActivity=getActivity();
                firstBrowserBridge=getBridge();
                firstBrowserView=firstBrowserBridge==null?null:firstBrowserBridge.getWebView();
            }else{
                firstBrowserActivity=null;firstBrowserBridge=null;firstBrowserView=null;
            }
        }
        if(firstBrowserActivity!=null&&firstBrowserBridge!=null&&firstBrowserView!=null)
            firstBrowserActivity.runOnUiThread(()->{
            try{
                if(originalBrowserOwnerRetired||startupRefusal!=null||applicationRuntime!=runtime
                    ||getActivity()!=firstBrowserActivity||getBridge()!=firstBrowserBridge
                    ||firstBrowserBridge.getWebView()!=firstBrowserView
                    ||firstBrowserActivity.isFinishing()||firstBrowserActivity.isDestroyed())
                    throw new VaultFailure("custodial_original_browser_preparation_unavailable");
                // Capacitor enables automatic JavaScript windows by default.
                // Tighten ONLY this initial native-owned view, before attach.
                // Source callbacks/currentness checks never reconfigure it.
                var settings=firstBrowserView.getSettings();
                if(settings==null)throw new VaultFailure("custodial_original_browser_preparation_unavailable");
                settings.setSupportMultipleWindows(false);
                settings.setJavaScriptCanOpenWindowsAutomatically(false);
                runtime.attachOriginalBrowser(this,firstBrowserBridge);
                try {if(newProducerAdmissionsEnabled())runtime.attachRecurringApplication(this,firstBrowserBridge);}
                catch(VaultFailure|RuntimeException unavailable){Log.w(LOG_TAG,"recurring_application_source_pending");}
            }
            catch(VaultFailure|RuntimeException unavailable){Log.w(LOG_TAG,"original_browser_preparation_unavailable");}
        });
        engine = runtime.engine;
        offlineAuthorityStore = runtime.offlineStore;
        offlineAuthorityTime = runtime.offlineTime;
        initializeScanJournal();
        resolveScanJournalAfterManagerRecoveryIfEligible();
        cancellation = new CancellationCoordinator(
            engine,
            new AndroidCancellationAuthorizationGate(this::getActivity)
        );
        removal = new RemovalCoordinator(engine, new AndroidRemovalAuthorizationGate(this::getActivity));
        providerRemoval = runtime.providerRemoval(removal);
        try { runtime.attachProviderLocal(this); }
        catch (VaultFailure | RuntimeException unavailable) {
            // Retained local provider work stays suspended/preserved. Never fail
            // cleaning initialization or manufacture provider readiness here.
            android.util.Log.w("CustodialNativeVault", "provider_local_recovery_pending");
        }
    }

    // Provider-only finite mirror bridge. Input never contains content, identity,
    // time, generation, a received event or server receipt. Hint is wake-up only.

    private boolean newProducerAdmissionsEnabled() throws VaultFailure {
        return CustodialNewProducerScope.enabled();
    }

    private final Object providerHintLock=new Object();
    private JSObject pendingProviderHint;
    private boolean providerHintPosted;
    private CustodialNativeRuntime mirrorRuntime() throws VaultFailure {
        if(applicationRuntime==null)throw new VaultFailure("custodial_provider_suspended");return applicationRuntime;
    }
    private static void providerKeys(PluginCall call,String... fields)throws VaultFailure{
        java.util.Set<String> actual=new java.util.HashSet<>();call.getData().keys().forEachRemaining(actual::add);
        if(!actual.equals(new java.util.HashSet<>(java.util.Arrays.asList(fields))))throw new VaultFailure("custodial_provider_mirror_request_invalid");
        for(String field:fields)if(!(call.getData().opt(field) instanceof String)||call.getString(field).isEmpty()||call.getString(field).length()>128)throw new VaultFailure("custodial_provider_mirror_request_invalid");
    }
    private void providerHint(String incarnation,String revision){
        // Always enqueue, never run JS/notifyListeners inside provider monitors.
        synchronized(providerHintLock){
            pendingProviderHint=new JSObject();pendingProviderHint.put("runtime_incarnation",incarnation);pendingProviderHint.put("revision",revision);
            if(providerHintPosted)return;providerHintPosted=true;
        }
        if(!new android.os.Handler(android.os.Looper.getMainLooper()).post(()->{
            JSObject hint;synchronized(providerHintLock){hint=pendingProviderHint;pendingProviderHint=null;providerHintPosted=false;}
            if(hint!=null)notifyListeners("providerPresentationAvailable",hint,true);
        }))synchronized(providerHintLock){providerHintPosted=false;pendingProviderHint=null;}
    }
    @PluginMethod public void providerMirrorAttach(PluginCall call){execute(call,()->{
        providerKeys(call);resolve(call,mirrorRuntime().providerMirrorAttach(this,this::providerHint));
    });}
    @PluginMethod public void providerMirrorStopped(PluginCall call){execute(call,()->{
        providerKeys(call,"attachment_id");mirrorRuntime().providerMirrorStopped(this,call.getString("attachment_id"));resolve(call,Map.of("stopped",true));
    });}
    @PluginMethod public void providerClaimNext(PluginCall call){execute(call,()->{
        providerKeys(call,"attachment_id");JSONObject claim=mirrorRuntime().providerMirrorClaimNext(this,call.getString("attachment_id"));
        JSObject result=new JSObject();result.put("claim",claim==null?JSONObject.NULL:claim);call.resolve(result);
    });}
    @PluginMethod public void providerClaimState(PluginCall call){execute(call,()->{
        providerKeys(call,"attachment_id","claim_id");call.resolve(JSObject.fromJSONObject(mirrorRuntime().providerMirrorClaimState(this,call.getString("attachment_id"),call.getString("claim_id"))));
    });}
    @PluginMethod public void providerApplyAction(PluginCall call){execute(call,()->{
        providerKeys(call,"attachment_id","claim_id","action");mirrorRuntime().providerMirrorApply(this,call.getString("attachment_id"),call.getString("claim_id"),call.getString("action"));resolve(call,Map.of("applied",true));
    });}
    @PluginMethod public void providerRetireClaim(PluginCall call){execute(call,()->{
        providerKeys(call,"attachment_id","claim_id");mirrorRuntime().providerMirrorRetire(this,call.getString("attachment_id"),call.getString("claim_id"));resolve(call,Map.of("retired",true));
    });}
    @PluginMethod public void providerMirrorDetach(PluginCall call){execute(call,()->{
        providerKeys(call,"attachment_id");mirrorRuntime().providerMirrorDetach(this,call.getString("attachment_id"));resolve(call,Map.of("detached",true));
    });}

    @PluginMethod
    public void getState(PluginCall call) {
        execute(call, () -> {
            Map<String, Object> state = new LinkedHashMap<>(engine.getState());
            if(NativeLegacyLineageJournal.applies(state)){
                if(!(offlineAuthorityStore instanceof NativeLegacyLineageJournal.Store))throw NativeLegacyLineageJournal.invalid();
                NativeLegacyLineageJournal legacyJournal=new NativeLegacyLineageJournal((NativeLegacyLineageJournal.Store)offlineAuthorityStore);
                JSONObject principal=engine.readLegacyPrincipal(legacyJournal);
                if(principal!=null)state.put("principal",principal);
                JSONObject activation=engine.readLegacyActivation(legacyJournal);
                if(activation!=null)state.put("assigned_activation",activation);
            }else{
            if(offlineAuthorityStore instanceof NativeAssignedActivationJournal.Store){
                JSONObject activation=new NativeAssignedActivationJournal((NativeAssignedActivationJournal.Store)offlineAuthorityStore).readFor(state);
                if(activation!=null)state.put("assigned_activation",activation);
            }
            if(offlineAuthorityStore instanceof NativePrincipalJournal.Store){
                JSONObject principal=new NativePrincipalJournal((NativePrincipalJournal.Store)offlineAuthorityStore).readFor(state);
                if(principal!=null)state.put("principal",principal);
            }
            }
            state.put("scan_journal_state", scanJournalReady ? "READY" : "CORRUPTED_PRESERVED");
            state.put("scan_journal_recovery_required", !scanJournalReady);
            if (!scanJournalQuarantine.isEmpty()) {
                state.put("scan_journal_recovery", new LinkedHashMap<>(scanJournalQuarantine));
            }
            if (!scanJournalDisposition.isEmpty()) {
                state.put("scan_journal_disposition", new LinkedHashMap<>(scanJournalDisposition));
            }
            if (!scanJournalReady) {
                state.put("recovery_required", true);
                state.put("recovery_reason", "custodial_native_scan_journal_corrupted_preserved");
            }
            if (Boolean.TRUE.equals(state.get("recovery_required"))) {
                Log.w(LOG_TAG, "credential_recovery_required code=" + state.get("recovery_reason"));
            }
            resolve(call, state);
        });
    }

    /**
     * Emits one bounded support breadcrumb for a protected recovery screen.
     * The native allowlists prevent arbitrary WebView text, employee data, or
     * credentials from crossing into production logs.
     */
    @PluginMethod
    public void reportRecoveryDiagnostic(PluginCall call) {
        execute(call, () -> {
            String reason = boundedRecoveryReason(call.getString("reason"));
            String outcome = boundedRecoveryOutcome(call.getString("outcome"));
            String detail = boundedRecoveryDetail(call.getString("detail"));
            if (recoveryDiagnosticReported.compareAndSet(false, true)) {
                Log.w(
                    LOG_TAG,
                    "protected_recovery_state reason=" + reason + " outcome=" + outcome + " detail=" + detail
                );
            }
            resolve(call, VaultCollections.mapOf("reported", true));
        });
    }

    static String boundedRecoveryReason(String value) {
        return boundedRecoveryDiagnostic(value, RECOVERY_DIAGNOSTIC_REASONS);
    }

    static String boundedRecoveryOutcome(String value) {
        return boundedRecoveryDiagnostic(value, RECOVERY_DIAGNOSTIC_OUTCOMES);
    }

    static String boundedRecoveryDetail(String value) {
        return boundedRecoveryDiagnostic(value, RECOVERY_DIAGNOSTIC_DETAILS);
    }

    private static String boundedRecoveryDiagnostic(String value, Set<String> allowed) {
        String normalized = value == null ? "" : value.trim().toLowerCase(java.util.Locale.ROOT);
        return allowed.contains(normalized) ? normalized : UNCLASSIFIED_RECOVERY_DIAGNOSTIC;
    }

    @PluginMethod
    public void attestScanIntent(PluginCall call) {
        execute(call, () -> resolve(call, attestDurableScanIntent(call.getString("url"))));
    }

    /**
     * Recovers a ReaderCallback handoff when a startup-shell navigation replaced
     * the WebView before appUrlOpen could consume it. The Activity intent supplies
     * only the opaque locator; the encrypted native journal remains the authority.
     */
    @PluginMethod
    public void recoverPendingScanIntent(PluginCall call) {
        execute(call, () -> {
            Activity activity = getActivity();
            Intent intent = activity == null ? null : activity.getIntent();
            String requestedUrl = intent == null ? "" : String.valueOf(intent.getDataString());
            if (requestedUrl.isEmpty()
                || !Uri.parse(requestedUrl).getQueryParameterNames().contains(NativeNfcScanHandoff.QUERY_PARAMETER)) {
                Map<String, Object> none = new LinkedHashMap<>();
                none.put("recovered", false);
                resolve(call, none);
                return;
            }
            Map<String, Object> recovered = new LinkedHashMap<>(attestDurableScanIntent(requestedUrl));
            recovered.put("recovered", true);
            resolve(call, recovered);
        });
    }

    private Map<String, Object> attestDurableScanIntent(String requestedUrl) throws VaultFailure {
        Map<String, Object> handoff = NativeNfcScanHandoff.claim(getContext(), requestedUrl);
        String handoffId = String.valueOf(handoff.get("handoff_id"));
        String entryId = String.valueOf(handoff.get("entry_id"));
        boolean allowCreate = "pending".equals(handoff.get("state"));
        Map<String, Object> entry = createScanEntry(
            String.valueOf(handoff.get("url")), "native-nfc", entryId, allowCreate, PhysicalNfcTagIdentity.fromRecord(handoff),
            number(handoff.get("created_elapsed_ms")), (int)number(handoff.get("boot_count"))
        );
        NativeNfcScanHandoff.markClaimed(getContext(), handoffId, entryId);
        return entry;
    }

    @PluginMethod
    public void verifyScanEntry(PluginCall call) {
        execute(call, () -> {
            String entryId = canonicalUuid(call.getString("entry_id"));
            if (!entryId.isEmpty()) {
                resolve(call, publicScanEntry(requireScanEntry(entryId)));
                return;
            }
            throw new VaultFailure("custodial_native_scan_entry_missing");
        });
    }

    @PluginMethod
    public void bindScanEntry(PluginCall call) {
        execute(call, () -> {
            bindScanEntryRecord(
                call.getString("entry_id"),
                call.getString("client_session_id"),
                call.getString("location_code"),
                call.getString("device_id"),
                call.getString("action")
            );
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("bound", true);
            resolve(call, result);
        });
    }

    @PluginMethod
    public void consumeScanEntry(PluginCall call) {
        execute(call, () -> {
            String sessionId = canonicalUuid(call.getString("client_session_id"));
            String locationCode = canonicalLocationCode(call.getString("location_code"));
            String deviceId = canonicalDeviceId(call.getString("device_id"));
            String action = canonicalScanAction(call.getString("action"));
            synchronized (scanEntries) {
                Map<String, Object> record = requireScanEntry(call.getString("entry_id"));
                Map<String, Map<String, Object>> previous = copyScanEntriesLocked();
                if (sessionId.isEmpty() || locationCode.isEmpty() || deviceId.isEmpty() || action.isEmpty()
                    || !sessionId.equals(String.valueOf(record.get("client_session_id")))
                    || !locationCode.equals(record.get("location_code"))
                    || !deviceId.equals(record.get("device_id"))
                    || !action.equals(record.get("action"))) {
                    throw new VaultFailure("custodial_native_scan_consumption_refused");
                }
                if (!scanEntries.remove(String.valueOf(record.get("entry_id")), record)) {
                    throw new VaultFailure("custodial_native_scan_entry_missing");
                }
                persistScanEntriesLocked(previous);
            }
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("consumed", true);
            resolve(call, result);
        });
    }

    @PluginMethod
    public void attestOfflineStart(PluginCall call) {
        execute(call, () -> {
            String deviceId = engine.requireActiveDevice(call.getString("device_id"));
            String locationCode = call.getString("location_code");
            String sessionId = call.getString("client_session_id");
            String entryId = canonicalUuid(call.getString("entry_id"));
            synchronized (scanEntries) {
                Map<String, Object> record = null;
                try {
                    bindScanEntryRecord(entryId, sessionId, locationCode, deviceId, "start");
                    record = requireScanEntry(entryId);
                } catch (VaultFailure error) {
                    if (!"custodial_native_scan_entry_missing".equals(error.code)) throw error;
                }
                String startedAt = requireOfflineAuthorityTime().beginOccurrence(
                    deviceId,
                    locationCode,
                    sessionId,
                    call.getString("snapshot_id"),
                    entryId,
                    record != null,
                    PhysicalNfcTagIdentity.fromRecord(record)
                );
                Map<String, Object> attestation = engine.attestOfflineStart(
                    deviceId,
                    locationCode,
                    sessionId,
                    call.getString("snapshot_id"),
                    call.getString("snapshot_employee_id"),
                    exactPositiveInteger(
                        call.getData().opt("snapshot_assignment_epoch"),
                        "custodial_native_start_attestation_refused"
                    ),
                    call.getString("snapshot_credential_id"),
                    entryId,
                    startedAt,
                    call.getString("original_native_start_attestation_version", ""),
                    call.getString("original_native_start_attestation", "")
                );
                Map<String, Map<String, Object>> previous = copyScanEntriesLocked();
                if (record != null && !scanEntries.remove(entryId, record)) {
                    throw new VaultFailure("custodial_native_scan_consumption_refused");
                }
                if (record != null) persistScanEntriesLocked(previous);
                resolve(call, attestation);
            }
        });
    }

    private synchronized NativeCompletionJournal completionJournal() throws VaultFailure {
        if (offlineAuthorityStore == null) throw new VaultFailure(NativeCompletionJournal.FAILURE);
        if (nativeCompletionJournal == null) nativeCompletionJournal = new NativeCompletionJournal(offlineAuthorityStore);
        return nativeCompletionJournal;
    }

    private NativeProviderPrincipal completionPrincipal(Map<String,Object> state)throws VaultFailure {
        if(offlineAuthorityStore==null||!Boolean.TRUE.equals(state.get("active")))return null;
        JSONObject value;
        if(NativeLegacyLineageJournal.applies(state)) {
            if(!(offlineAuthorityStore instanceof NativeLegacyLineageJournal.Store))return null;
            value=engine.readLegacyPrincipal(new NativeLegacyLineageJournal(
                (NativeLegacyLineageJournal.Store)offlineAuthorityStore));
        } else {
            if(!(offlineAuthorityStore instanceof NativePrincipalJournal.Store))return null;
            value=new NativePrincipalJournal((NativePrincipalJournal.Store)offlineAuthorityStore).readFor(state);
        }
        return value==null?null:NativeProviderPrincipal.fromNativeJournal(value);
    }

    /** Only this actual private native owner supplies the context. Returned
     * server PK is server-owned; no browser/native identifier conversion. */
    private NativeCompletionJournal.FixedReadOwner completionReadOwner(
        Map<String,Object> before,NativeProviderPrincipal principal,
        AuthorizedRequest actualRequest,AuthorizedResponse actualResponse) {
        if(principal==null)return null;
        final Object revision=before.get("revision");
        final byte[] requestBody=actualRequest==null?null:actualRequest.body.clone();
        final byte[] responseBody=actualResponse==null?null:actualResponse.body.clone();
        return new NativeCompletionJournal.FixedReadOwner() {
            @Override public NativeProviderPrincipal requireCurrent()throws VaultFailure {
                synchronized(engine) {
                    Map<String,Object> current=engine.getState();
                    NativeProviderPrincipal observed=completionPrincipal(current);
                    if(revision==null||!revision.equals(current.get("revision"))
                        ||observed==null||!principal.same(observed))
                        throw new VaultFailure(NativeCompletionJournal.FAILURE);
                    return observed;
                }
            }
            @Override public void requireAuthenticatedRead(AuthorizedRequest request,AuthorizedResponse response)throws VaultFailure {
                requireCurrent();
                if(actualRequest==null||actualResponse==null||request!=actualRequest||response!=actualResponse
                    ||!java.util.Arrays.equals(requestBody,request.body)
                    ||!java.util.Arrays.equals(responseBody,response.body))
                    throw new VaultFailure(NativeCompletionJournal.FAILURE);
            }
        };
    }

    @PluginMethod
    public void getAuthenticatedCompletion(PluginCall call) {
        execute(call, () -> {
            synchronized(engine) {
                String device=engine.requireActiveDevice(call.getString("device_id"));
                Map<String,Object> state=engine.getState();
                var owner=completionReadOwner(state,completionPrincipal(state),null,null);
                JSONObject result=completionJournal().recover(device,call.getObject("completion_payload",new JSObject()),owner);
                JSObject out=new JSObject();out.put("found",result!=null);
                if(result!=null)out.put("result",result);
                String protocol=NativeCompletionJournal.fixedReadCaptureProtocol(owner);
                if(protocol!=null)out.put("fixed_read_capture_protocol",protocol);
                call.resolve(out);
            }
        });
    }

    @PluginMethod
    public void retireAuthenticatedCompletion(PluginCall call) {
        execute(call, () -> {
            String device = engine.requireActiveDevice(call.getString("device_id"));
            JSONObject payload=call.getObject("completion_payload",new JSObject());
            String sessionId=canonicalUuid(payload.optString("p_client_session_id"));
            synchronized(scanEntries) {
                if (sessionId.isEmpty() || offlineAuthorityStore.loadOccurrence(sessionId) != null)
                    throw new VaultFailure(NativeCompletionJournal.FAILURE);
                synchronized(engine) {
                    Map<String,Object> state=engine.getState();
                    completionJournal().retireAfterQueueRemoval(device,payload,
                        completionReadOwner(state,completionPrincipal(state),null,null));
                }
            }
            resolve(call,VaultCollections.mapOf("retired",true));
        });
    }

    @PluginMethod
    public void acknowledgeOfflineCompletion(PluginCall call) {
        execute(call, () -> {
            String deviceId = engine.requireActiveDevice(call.getString("device_id"));
            String locationCode = canonicalLocationCode(call.getString("location_code"));
            String sessionId = canonicalUuid(call.getString("client_session_id"));
            String entryId = canonicalUuid(call.getString("native_finish_scan_entry_id"));
            JSONObject payload=call.getObject("completion_payload",new JSObject());
            if (!deviceId.equals(payload.opt("p_device_id")) || !locationCode.equals(payload.opt("p_location_code"))
                || !sessionId.equals(payload.opt("p_client_session_id")) || !entryId.equals(payload.opt("p_native_finish_scan_entry_id"))
                || !call.getString("client_started_at", "").equals(payload.opt("p_client_started_at"))
                || !call.getString("client_ended_at", "").equals(payload.opt("p_client_ended_at")))
                throw new VaultFailure(NativeCompletionJournal.FAILURE);
            synchronized (scanEntries) {
                synchronized(engine) {
                    Map<String,Object> state=engine.getState();
                    completionJournal().requireAccepted(deviceId,payload,
                        completionReadOwner(state,completionPrincipal(state),null,null));
                }
                Map<String, Object> record = null;
                try {
                    record = requireScanEntry(entryId);
                } catch (VaultFailure error) {
                    if (!"custodial_native_scan_entry_missing".equals(error.code)) throw error;
                }
                if (record != null && (!sessionId.equals(String.valueOf(record.get("client_session_id")))
                    || !locationCode.equals(record.get("location_code"))
                    || !deviceId.equals(record.get("device_id"))
                    || !"finish".equals(record.get("action")))) {
                    throw new VaultFailure("custodial_native_scan_consumption_refused");
                }
                requireOfflineAuthorityTime().acknowledgeCompletedOccurrence(
                    deviceId,
                    locationCode,
                    sessionId,
                    call.getString("client_started_at"),
                    call.getString("client_ended_at")
                );
                if (record != null) {
                    Map<String, Map<String, Object>> previous = copyScanEntriesLocked();
                    if (!scanEntries.remove(entryId, record)) {
                        throw new VaultFailure("custodial_native_scan_entry_missing");
                    }
                    persistScanEntriesLocked(previous);
                }
            }
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("acknowledged", true);
            resolve(call, result);
        });
    }

    private boolean bindFinishScanIfPresent(String entryId, String sessionId,
        String locationCode, String deviceId) throws VaultFailure {
        try {
            requireOfflineAuthorityTime().requireFinishTagOrPreservedProof(sessionId, entryId,
                PhysicalNfcTagIdentity.fromRecord(requireScanEntry(entryId)));
            bindScanEntryRecord(entryId, sessionId, locationCode, deviceId, "finish");
            return true;
        } catch (VaultFailure error) {
            if (!"custodial_native_scan_entry_missing".equals(error.code)) throw error;
            // Only the exact durable physical finish proof may replace an expired transient entry.
            return false;
        }
    }

    private void retireCapturedFinishEntry(String entryId) throws VaultFailure {
        if (!scanEntries.containsKey(entryId)) return;
        Map<String, Map<String, Object>> previous = copyScanEntriesLocked();
        scanEntries.remove(entryId);
        persistScanEntriesLocked(previous);
    }

    private void rejectIgnoredFinishScan(String deviceId, String locationCode, String sessionId,
        String startedAt, String entryId) throws VaultFailure {
        Map<String,Object> entry;
        try { entry = requireScanEntry(entryId); }
        catch (VaultFailure error) {
            if ("custodial_native_scan_entry_missing".equals(error.code)) return; // Existing exact frozen-proof recovery owns this path.
            throw error;
        }
        if (requireOfflineAuthorityTime().ignoresFinishScan(deviceId, locationCode, sessionId, startedAt,
            number(entry.get("created_elapsed_ms")), (int)number(entry.get("boot_count")))) {
            retireCapturedFinishEntry(entryId);
            throw new VaultFailure("custodial_native_initial_scan_ignored");
        }
    }

    @PluginMethod
    public void captureOfflineCompletionTime(PluginCall call) {
        execute(call, () -> {
            String deviceId = engine.requireActiveDevice(call.getString("device_id"));
            String locationCode = call.getString("location_code");
            String sessionId = call.getString("client_session_id");
            String entryId = canonicalUuid(call.getString("native_finish_scan_entry_id"));
            String endedAt;
            synchronized (scanEntries) {
                rejectIgnoredFinishScan(deviceId, locationCode, sessionId, call.getString("client_started_at"), entryId);
                boolean verified = bindFinishScanIfPresent(entryId, sessionId, locationCode, deviceId);
                endedAt = requireOfflineAuthorityTime().completeOccurrenceFromScan(
                    deviceId, locationCode, sessionId, call.getString("client_started_at"), entryId, verified,
                    verified ? PhysicalNfcTagIdentity.fromRecord(requireScanEntry(entryId)) : ""
                );
                retireCapturedFinishEntry(entryId);
            }
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("p_client_ended_at", endedAt);
            result.put("p_native_finish_scan_entry_id", entryId);
            resolve(call, result);
        });
    }

    @PluginMethod
    public void attestOfflineCompletion(PluginCall call) {
        execute(call, () -> {
            String deviceId = engine.requireActiveDevice(call.getString("device_id"));
            String locationCode = call.getString("location_code");
            String sessionId = call.getString("client_session_id");
            String entryId = canonicalUuid(call.getString("native_finish_scan_entry_id"));
            synchronized (scanEntries) {
                rejectIgnoredFinishScan(deviceId, locationCode, sessionId, call.getString("client_started_at"), entryId);
                boolean verified = bindFinishScanIfPresent(entryId, sessionId, locationCode, deviceId);
                String endedAt = requireOfflineAuthorityTime().completeOccurrenceFromScan(
                    deviceId, locationCode, sessionId, call.getString("client_started_at"), entryId, verified,
                    verified ? PhysicalNfcTagIdentity.fromRecord(requireScanEntry(entryId)) : ""
                );
                resolve(call, engine.attestOfflineCompletion(
                    deviceId,
                    locationCode,
                    sessionId,
                    call.getString("client_completion_id"),
                    call.getString("context_id"),
                    entryId,
                    call.getString("client_started_at"),
                    endedAt,
                    call.getString("original_native_completion_attestation_version", ""),
                    call.getString("original_native_completion_attestation", "")
                ));
            }
        });
    }

    @PluginMethod
    public void anchorOfflineAuthoritySnapshot(PluginCall call) {
        execute(call, () -> {
            String deviceId = engine.requireActiveDevice(call.getString("device_id"));
            JSObject snapshot = call.getObject("snapshot", null);
            String snapshotId = call.getString("snapshot_id");
            String generatedAt = call.getString("generated_at");
            String expiresAt = call.getString("expires_at");
            String snapshotJson = canonicalOfflineSnapshotJson(
                snapshot,
                deviceId,
                snapshotId,
                generatedAt,
                expiresAt
            );
            requireOfflineAuthorityTime().acceptSnapshot(
                deviceId,
                snapshotId,
                generatedAt,
                expiresAt,
                snapshotJson
            );
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("anchored", true);
            resolve(call, result);
        });
    }

    @PluginMethod
    public void loadOfflineAuthoritySnapshot(PluginCall call) {
        execute(call, () -> {
            String deviceId = engine.requireActiveDevice(call.getString("device_id"));
            String snapshotJson = requireOfflineAuthorityTime().loadSnapshotJson(deviceId);
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("snapshot", snapshotJson.isEmpty() ? null : new JSONObject(snapshotJson));
            resolve(call, result);
        });
    }

    @PluginMethod
    public void authorizeOfflineNewWork(PluginCall call) {
        execute(call, () -> {
            String deviceId = engine.requireActiveDevice(call.getString("device_id"));
            requireOfflineAuthorityTime().authorizeNewWork(deviceId, call.getString("snapshot_id"));
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("authorized", true);
            resolve(call, result);
        });
    }

    @PluginMethod
    public void getOfflineAuthorityState(PluginCall call) {
        execute(call, () -> {
            engine.requireActiveDevice(call.getString("device_id"));
            OfflineAuthorityTime.RollbackFence fence = requireOfflineAuthorityTime().rollbackFence();
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("occurrences_awaiting_acknowledgement", requireOfflineAuthorityTime().hasOccurrencesAwaitingAcknowledgement());
            result.put("rollback_fence_active", fence != null);
            result.put("rollback_fence_id", fence == null ? null : fence.fenceId);
            resolve(call, result);
        });
    }

    @PluginMethod
    public void getCustodialReadinessObservation(PluginCall call) {
        execute(call, () -> {
            NativeReadinessObservation observer=new NativeReadinessObservation(engine, () -> {
                if (!scanJournalReady || !(offlineAuthorityStore instanceof AndroidOfflineAuthorityTimeStore))
                    throw new VaultFailure("custodial_readiness_store_unavailable");
                NativeReadinessObservation.Snapshot captured=((AndroidOfflineAuthorityTimeStore) offlineAuthorityStore).captureReadinessObservation(requireOfflineAuthorityTime());
                return new NativeReadinessObservation.Snapshot(captured.time,captured.principal,captured.legacy,captured.admissionBlocked,
                    () -> scanJournalReady && captured.stable.unchanged());
            });
            Map<String,Object> observed=observer.observe(call.getString("device_id"),call.getString("expected_principal_identity"));
            // Owner-test support only; no bridge/debug setting or protected
            // state is changed, and only finite native fields may leave here.
            try {
                boolean testOnly=(getContext().getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_TEST_ONLY)!=0;
                String diagnostic=ownerTestReadinessDiagnostic.changed(testOnly,observed);
                if(diagnostic!=null)Log.i("CustodialReadiness",diagnostic);
            } catch(RuntimeException unavailable) { /* Diagnostics cannot alter observation. */ }
            resolve(call, observed);
        });
    }

    private final OwnerTestReadinessDiagnostic ownerTestReadinessDiagnostic=new OwnerTestReadinessDiagnostic();

    @PluginMethod
    public void beginRollbackFence(PluginCall call) {
        execute(call, () -> {
            String deviceId = engine.requireActiveDevice(call.getString("device_id"));
            OfflineAuthorityTime.RollbackFence fence = requireOfflineAuthorityTime().beginRollbackFence(deviceId);
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("rollback_fence_active", true);
            result.put("rollback_fence_id", fence.fenceId);
            resolve(call, result);
        });
    }

    @PluginMethod
    public void clearRollbackFence(PluginCall call) {
        execute(call, () -> {
            String deviceId = engine.requireActiveDevice(call.getString("device_id"));
            requireOfflineAuthorityTime().clearRollbackFence(deviceId, call.getString("rollback_fence_id"));
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("cleared", true);
            resolve(call, result);
        });
    }

    @PluginMethod
    public void enroll(PluginCall call) {
        String operationId = call.getString("operation_id");
        String deviceId = call.getString("device_id");
        String flow = call.getString("flow");
        final String codeValue;
        try {
            String supplied = call.getString("activation_token");
            if (supplied == null || supplied.isEmpty()) supplied = call.getString("enrollment_code");
            codeValue = WebViewInputPolicy.activationSecret(supplied);
        } catch (VaultFailure error) {
            reject(call, error);
            return;
        }
        execute(call, () -> {
            char[] code = codeValue.toCharArray();
            try {
                resolve(call, success(engine.enroll(operationId, deviceId, flow, code).safeData()));
            } finally {
                VaultValidation.wipe(code);
            }
        });
    }

    @PluginMethod
    public void resumeEnrollment(PluginCall call) {
        execute(call, () -> resolve(
            call,
            success(engine.resumeEnrollment(call.getString("operation_id")).safeData())
        ));
    }

    @PluginMethod
    public void completeLocalBinding(PluginCall call) {
        execute(call, () -> resolve(call, engine.completeLocalBinding(call.getString("operation_id"))));
    }

    @PluginMethod
    public void completeLegacyBinding(PluginCall call) {
        execute(call, () -> resolve(call, engine.completeLegacyBinding(call.getString("device_id"))));
    }

    @PluginMethod
    public void confirmEnrollment(PluginCall call) {
        execute(call, () -> {
            engine.confirmEnrollment(call.getString("operation_id"));
            resolveScanJournalAfterManagerRecoveryIfEligible();
            Map<String, Object> state = new LinkedHashMap<>(engine.getState());
            state.put("scan_journal_state", scanJournalReady ? "READY" : "CORRUPTED_PRESERVED");
            state.put("scan_journal_recovery_required", !scanJournalReady);
            if (!scanJournalQuarantine.isEmpty()) {
                state.put("scan_journal_recovery", new LinkedHashMap<>(scanJournalQuarantine));
            }
            if (!scanJournalDisposition.isEmpty()) {
                state.put("scan_journal_disposition", new LinkedHashMap<>(scanJournalDisposition));
            }
            resolve(call, state);
        });
    }

    @PluginMethod
    public void cancelEnrollment(PluginCall call) {
        execute(call, () -> resolve(call, cancellation.cancel(call.getString("operation_id"))));
    }

    @PluginMethod
    public void authorizedRequest(PluginCall call) {
        executeAuthorizedRequest(call, () -> {
            String encoded = call.getString("body_base64");
            if (encoded == null) encoded = "";
            WebViewInputPolicy.validateBodyBase64(encoded);
            byte[] body;
            try {
                body = encoded.isEmpty() ? new byte[0] : Base64.decode(encoded, Base64.NO_WRAP);
            } catch (IllegalArgumentException error) {
                throw new VaultFailure("custodial_native_body_refused", error);
            }
            AuthorizedRequest request = new AuthorizedRequest(
                call.getString("path"),
                call.getString("method"),
                stringHeaders(call.getObject("headers", new JSObject())),
                body
            );
            RequestPolicy.webViewRequestUri(request);
            Map<String,Object> before=engine.getState();
            if(NativeCompletionJournal.isCompletionRequest(request))
                completionJournal().preflight(call.getString("device_id"),request);
            NativeProviderPrincipal readPrincipal=NativeCompletionJournal.FIXED_READ_PATH.equals(request.path)
                ? completionPrincipal(before):null;
            AuthorizedResponse response = engine.authorizedRequest(call.getString("device_id"), request);
            if(NativePrincipalJournal.isStatus(request)){
                Map<String,Object> after=engine.getState();
                if(!before.get("revision").equals(after.get("revision")))throw new VaultFailure(NativePrincipalJournal.FAILURE);
                if(!(offlineAuthorityStore instanceof NativePrincipalJournal.Store))throw new VaultFailure(NativePrincipalJournal.FAILURE);
                // Legacy principals require receiver-owned terminal proof; a
                // status response alone must never mint or replace them.
                if(NativeLegacyLineageJournal.applies(after)){
                    if(!(offlineAuthorityStore instanceof NativeLegacyLineageJournal.Store))throw NativeLegacyLineageJournal.invalid();
                    engine.observeLegacyStatus(new NativeLegacyLineageJournal((NativeLegacyLineageJournal.Store)offlineAuthorityStore),request,response);
                }else
                    new NativePrincipalJournal((NativePrincipalJournal.Store)offlineAuthorityStore).capture(after,request,response);
                CustodialNativeRuntime runtime = applicationRuntime;
                if (runtime != null) runtime.observeMessengerRecipient(request, response, after);
                queuePhoneLocationStart();
            }
            // Persist server acceptance before exposing it to any mutable WebView state.
            if (NativeCompletionJournal.isCompletionRequest(request)) {
                synchronized(engine) {
                    if(!before.get("revision").equals(engine.getState().get("revision")))
                        throw new VaultFailure(NativeCompletionJournal.FAILURE);
                    String device=engine.requireActiveDevice(call.getString("device_id"));
                    if(NativeCompletionJournal.FIXED_READ_PATH.equals(request.path))
                        completionJournal().captureAuthenticatedResponse(device,request,response,
                            completionReadOwner(before,readPrincipal,request,response));
                    else completionJournal().captureAuthenticatedResponse(device,request,response);
                }
            }
            Map<String, Object> result = new LinkedHashMap<>();
            result.put("status", response.status);
            result.put("headers", response.headers);
            result.put("body_base64", Base64.encodeToString(response.body, Base64.NO_WRAP));
            resolve(call, result);
        });
    }

    private void queuePhoneLocationStart() {
        final Activity activity=getActivity();
        final CustodialNativeRuntime runtime=applicationRuntime;
        final Object epoch=currentProviderAttachmentEpoch(runtime);
        if(activity==null||epoch==null)return;
        activity.runOnUiThread(()->{
            if(providerLifecycleCurrent(runtime,epoch)&&startupRefusal==null)
                CustodialPhoneLocationService.startFromVisible(activity);
        });
    }

    @PluginMethod
    public void phonePresentation(PluginCall call) {
        execute(call, () -> {
            final Object originalWake = phoneClock.captureWake();
            if (originalWake == null || originalBrowserOwnerRetired) {
                resolve(call, Map.of("unlocked", false));
                return;
            }
            NativeProviderPrincipal principal = applicationRuntime.readNotificationMutationPrincipal();
            resolve(call, phoneClock.observe(originalWake, principal == null ? null : principal.digest,
                call.getString("unlock_wake")));
        });
    }

    @Override
    protected void handleOnResume() {
        if(originalBrowserOwnerRetired||applicationRuntime==null)return;
        Activity activity=getActivity();
        if(android.os.Looper.myLooper()!=android.os.Looper.getMainLooper()
            ||activity==null||activity.isFinishing()||activity.isDestroyed())return;
        // The actual native lifecycle produces a fresh opaque withdrawal
        // identity. It is never a principal, clock, manager or effect grant.
        phoneClock.resume();
        providerForegroundEpoch.set(new Object());queueProviderRecovery();
        var locationView=activity.getWindow().getDecorView();
        locationView.post(this::queuePhoneLocationStart);
        if(!locationView.hasWindowFocus()){
            locationView.getViewTreeObserver().addOnWindowFocusChangeListener(new android.view.ViewTreeObserver.OnWindowFocusChangeListener(){
                @Override public void onWindowFocusChanged(boolean focused){
                    if(!focused)return;
                    if(locationView.getViewTreeObserver().isAlive())locationView.getViewTreeObserver().removeOnWindowFocusChangeListener(this);
                    queuePhoneLocationStart();
                }
            });
        }
    }

    @Override
    protected void handleOnPause() {
        phoneClock.pause();
        Object epoch=providerForegroundEpoch.getAndSet(null);
        queueProviderDetach(applicationRuntime,epoch);
    }

    /** Native-only producer for Runtime's extra refusal guard. No bridge
     * method, serializable ID or caller-provided currentness is exposed. */
    Object currentProviderAttachmentEpoch(CustodialNativeRuntime expected) {
        if(expected==null||applicationRuntime!=expected||originalBrowserOwnerRetired||startupRefusal!=null)return null;
        return providerForegroundEpoch.get();
    }
    private boolean providerLifecycleCurrent(CustodialNativeRuntime runtime,Object epoch) {
        return runtime!=null&&runtime==applicationRuntime&&epoch!=null
            &&providerForegroundEpoch.get()==epoch&&!originalBrowserOwnerRetired;
    }
    private void queueProviderRecovery() {
        final CustodialNativeRuntime runtime=applicationRuntime;
        final Object epoch=providerForegroundEpoch.get();
        if(!providerLifecycleCurrent(runtime,epoch)||!providerRecoveryQueued.compareAndSet(false,true))return;
        try {
            // Reuse Capacitor's existing task handler. Never run long native
            // crypto/journal recovery inline on Activity.onResume, and never
            // introduce another executor, timer, background loop or resend.
            super.execute(()->{
                try {
                    if(!providerLifecycleCurrent(runtime,epoch))return;
                    runtime.recoverPendingPrivateCustodyOwnerIfPresent();
                    if(providerLifecycleCurrent(runtime,epoch)&&startupRefusal==null){
                        runtime.attachProviderLocal(this,epoch);
                        if(providerLifecycleCurrent(runtime,epoch)&&startupRefusal==null)
                            runtime.requestPendingProviderWork(this,epoch);
                    }
                } catch(VaultFailure|RuntimeException unavailable) {
                    Log.w(LOG_TAG,"provider_local_recovery_pending");
                } finally {
                    providerRecoveryQueued.set(false);
                    Object next=providerForegroundEpoch.get();
                    // Only a NEW real lifecycle epoch can supply one catch-up
                    // task. Failure under this epoch is not automatic retry.
                    if(next!=epoch&&providerLifecycleCurrent(runtime,next))queueProviderRecovery();
                }
            });
        } catch(RuntimeException unavailable) {
            providerRecoveryQueued.set(false);Log.w(LOG_TAG,"provider_local_recovery_pending");
            // No synchronous fallback or busy retry on queue refusal.
        }
    }
    private void queueProviderDetach(CustodialNativeRuntime runtime,Object epoch) {
        // The AtomicReference was already revoked before any Engine/claim IO.
        // A late cleanup can detach only its own epoch, never a newer resume.
        if(runtime==null||epoch==null)return;
        try {super.execute(()->{
            try{runtime.detachProviderLocal(this,epoch);}
            catch(RuntimeException unavailable){Log.w(LOG_TAG,"provider_local_recovery_pending");}
        });}
        catch(RuntimeException unavailable){Log.w(LOG_TAG,"provider_local_recovery_pending");}
    }

    // Cleanup-only identity check. The retired bit is written only by the
    // actual lifecycle callback below; no PluginMethod/caller flag sets it.
    final boolean ownsOriginalBrowserDestruction(CustodialNativeRuntime expected,
        com.getcapacitor.Bridge expectedBridge,android.webkit.WebView expectedView){
        return android.os.Looper.myLooper()==android.os.Looper.getMainLooper()
            &&originalBrowserOwnerRetired&&expected!=null&&applicationRuntime==expected
            &&expectedBridge!=null&&expectedView!=null&&getBridge()==expectedBridge
            &&expectedBridge.getWebView()==expectedView&&getActivity()==expectedBridge.getActivity();
    }

    @Override
    protected void handleOnDestroy() {
        originalBrowserOwnerRetired=true;
        phoneClock.pause();
        Object epoch=providerForegroundEpoch.getAndSet(null);
        try{queueProviderDetach(applicationRuntime,epoch);}
        finally{
            try{if(applicationRuntime!=null)applicationRuntime.detachOriginalBrowser(this);}
            finally{authorizedRequests.shutdownNow();}
        }
    }

    @PluginMethod
    public void checkRemovalAdmission(PluginCall call) {
        // Admission is checked before the browser can stage its local removal
        // intent. No caller identities/flags, state recovery, dialog, transport
        // or inventory mutation participates in this side-effect-free check.
        // The actual removal path independently checks admission again; this
        // response is not an inventory ACK or a transferable authorization.
        execute(call, () -> {
            engine.requireOriginalRemovalAdmission();
            resolve(call, success(new LinkedHashMap<>()));
        });
    }

    @PluginMethod
    public void removeEnrollment(PluginCall call) {
        execute(call, () -> resolve(call, success(requireProviderRemoval().remove(
            call.getString("operation_id"),
            call.getString("device_id")
        ).safeData())));
    }

    @PluginMethod
    public void finalizeRemoval(PluginCall call) {
        execute(call, () -> resolve(call, requireProviderRemoval().finalizeRemoval(call.getString("operation_id"))));
    }

    private NativeProviderRemovalCoordinator requireProviderRemoval() throws VaultFailure {
        if (providerRemoval == null) throw new VaultFailure("custodial_provider_removal_owner_required");
        return providerRemoval;
    }

    Map<String, Object> requireScanEntry(String value) throws VaultFailure {
        synchronized (scanEntries) {
            requireScanJournalReady();
            String entryId = canonicalUuid(value);
            long elapsed = SystemClock.elapsedRealtime();
            int bootCount = currentBootCount();
            Map<String, Map<String, Object>> previous = copyScanEntriesLocked();
            boolean changed = purgeExpiredScanEntriesLocked(elapsed, bootCount);
            if (changed) persistScanEntriesLocked(previous);
            Map<String, Object> record = scanEntries.get(entryId);
            if (entryId.isEmpty() || record == null) {
                throw new VaultFailure("custodial_native_scan_entry_missing");
            }
            return record;
        }
    }

    void bindScanEntryRecord(
        String entryId,
        String clientSessionId,
        String requestedLocationCode,
        String requestedDeviceId,
        String requestedAction
    ) throws VaultFailure {
        String sessionId = canonicalUuid(clientSessionId);
        String locationCode = canonicalLocationCode(requestedLocationCode);
        String deviceId = canonicalDeviceId(requestedDeviceId);
        String action = canonicalScanAction(requestedAction);
        synchronized (scanEntries) {
            Map<String, Map<String, Object>> previous = copyScanEntriesLocked();
            Map<String, Object> record = requireScanEntry(entryId);
            String existing = String.valueOf(record.get("client_session_id"));
            if (sessionId.isEmpty() || locationCode.isEmpty() || deviceId.isEmpty() || action.isEmpty()
                || !locationCode.equals(record.get("location_code"))
                || !deviceId.equals(record.get("device_id"))
                || (!"null".equals(existing) && !sessionId.equals(existing))
                || (record.get("action") != null && !action.equals(record.get("action")))) {
                throw new VaultFailure("custodial_native_scan_binding_refused");
            }
            record.put("client_session_id", sessionId);
            record.put("action", action);
            persistScanEntriesLocked(previous);
        }
    }

    Map<String, Object> createScanEntry(String value, String source) throws VaultFailure {
        return createScanEntry(value, source, UUID.randomUUID().toString(), true);
    }

    Map<String, Object> createScanEntry(
        String value,
        String source,
        String requestedEntryId,
        boolean allowCreate
    ) throws VaultFailure {
        return createScanEntry(value, source, requestedEntryId, allowCreate, "");
    }

    Map<String, Object> createScanEntry(String value, String source, String requestedEntryId,
        boolean allowCreate, String identity) throws VaultFailure {
        return createScanEntry(value, source, requestedEntryId, allowCreate, identity,
            SystemClock.elapsedRealtime(), currentBootCount());
    }

    private Map<String, Object> createScanEntry(String value, String source, String requestedEntryId,
        boolean allowCreate, String identity, long observedElapsed, int observedBoot) throws VaultFailure {
        if (!identity.isEmpty()) PhysicalNfcTagIdentity.require(identity);
        Map<String, Object> state = engine.getState();
        Object installationValue = state.get("installation");
        if (!Boolean.TRUE.equals(state.get("active")) || !(installationValue instanceof Map)) {
            throw new VaultFailure("custodial_native_binding_missing");
        }
        Object deviceValue = ((Map<?, ?>) installationValue).get("device_id");
        String deviceId = deviceValue == null ? "" : deviceValue.toString();
        String locationCode = locationCodeFromScanUrl(value);
        if (locationCode.isEmpty()) throw new VaultFailure("custodial_native_scan_intent_refused");
        String entryId = canonicalUuid(requestedEntryId);
        if (entryId.isEmpty()) throw new VaultFailure("custodial_native_scan_intent_refused");
        Map<String, Object> record = new LinkedHashMap<>();
        record.put("schema_version", "scan-entry-attestation.v1");
        record.put("entry_id", entryId);
        record.put("entry_source", source);
        record.put("device_id", deviceId);
        record.put("location_code", locationCode);
        record.put("url", value);
        if (!identity.isEmpty()) record.put("native_tag_identity", identity);
        record.put("created_elapsed_ms", observedElapsed);
        record.put("created_sequence", scanEntrySequence.incrementAndGet());
        record.put("boot_count", observedBoot);
        record.put("client_session_id", null);
        record.put("action", null);
        synchronized (scanEntries) {
            requireScanJournalReady();
            Map<String, Map<String, Object>> next = new LinkedHashMap<>(scanEntries);
            Map<String, Object> retained = stageScanEntry(next, record, allowCreate,
                SystemClock.elapsedRealtime(), currentBootCount(), System.currentTimeMillis());
            if (!next.equals(scanEntries)) {
                if (offlineAuthorityStore != null) offlineAuthorityStore.saveScanEntries(next);
                scanEntries.clear();
                scanEntries.putAll(next);
            }
            return publicScanEntry(retained);
        }
    }

    static Map<String, Object> stageScanEntry(Map<String, Map<String, Object>> entries,
        Map<String, Object> record, boolean allowCreate, long nowElapsed, int boot, long nowWall) throws VaultFailure {
        long observed = number(record.get("created_elapsed_ms"));
        if (observed < 0 || boot < 0 || number(record.get("boot_count")) != boot
            || observed > nowElapsed || nowElapsed - observed >= SCAN_ENTRY_TTL_MS) {
            throw new VaultFailure("custodial_native_scan_intent_refused");
        }
        // A recovered tag keeps its physical read time. Other tags age against the current clock.
        long observedWall = nowWall - (nowElapsed - observed);
        record.put("created_at", VaultTimestamps.fromEpochMillisExact(observedWall));
        record.put("expires_at", VaultTimestamps.fromEpochMillisExact(observedWall + SCAN_ENTRY_TTL_MS));
        record.put("expires_elapsed_ms", observed + SCAN_ENTRY_TTL_MS);
        entries.entrySet().removeIf(item -> expiredScanEntry(item.getValue(), nowElapsed, boot));
        String entryId = (String)record.get("entry_id");
        Map<String, Object> existing = entries.get(entryId);
        if (existing != null) {
            if (!PhysicalNfcTagIdentity.fromRecord(record).equals(PhysicalNfcTagIdentity.fromRecord(existing))
                || !record.get("url").equals(existing.get("url"))
                || !record.get("entry_source").equals(existing.get("entry_source"))
                || !record.get("device_id").equals(existing.get("device_id"))
                || !record.get("location_code").equals(existing.get("location_code"))
                || existing.get("client_session_id") != null || existing.get("action") != null) {
                throw new VaultFailure("custodial_native_nfc_handoff_replayed");
            }
            return existing;
        }
        if (!allowCreate) throw new VaultFailure("custodial_native_nfc_handoff_replayed");
        if (entries.size() >= MAX_SCAN_ENTRIES) {
            Map.Entry<String, Map<String, Object>> oldest = entries.entrySet().stream()
                .filter(entry -> entry.getValue().get("client_session_id") == null)
                .min(java.util.Comparator
                    .comparingLong((Map.Entry<String, Map<String, Object>> entry) -> number(entry.getValue().get("created_sequence")))
                    .thenComparing(Map.Entry::getKey))
                .orElse(null);
            if (oldest == null || !entries.remove(oldest.getKey(), oldest.getValue())) {
                throw new VaultFailure("custodial_native_scan_capacity_reached");
            }
        }
        entries.put(entryId, record);
        return record;
    }

    private static Map<String, Object> publicScanEntry(Map<String, Object> record) {
        Map<String, Object> result = new LinkedHashMap<>(record);
        result.remove("created_elapsed_ms");
        result.remove("created_sequence");
        result.remove("expires_elapsed_ms");
        result.remove("boot_count");
        result.remove("native_tag_identity");
        return result;
    }

    private void initializeScanJournal() {
        if (offlineAuthorityStore == null) return;
        synchronized (scanEntries) {
            scanEntries.clear();
            scanEntrySequence.set(0L);
            scanJournalQuarantine = new LinkedHashMap<>();
            scanJournalDisposition = new LinkedHashMap<>();
            try {
                scanEntries.putAll(offlineAuthorityStore.loadScanEntries());
                long elapsed = SystemClock.elapsedRealtime();
                int bootCount = currentBootCount();
                for (Map.Entry<String, Map<String, Object>> entry : scanEntries.entrySet()) {
                    if (!structurallyValidScanEntry(entry.getKey(), entry.getValue())) {
                        throw new VaultFailure("custodial_native_scan_journal_corrupted");
                    }
                }
                boolean changed = purgeExpiredScanEntriesLocked(elapsed, bootCount);
                for (Map<String, Object> record : scanEntries.values()) {
                    scanEntrySequence.set(Math.max(scanEntrySequence.get(), number(record.get("created_sequence"))));
                }
                if (changed) offlineAuthorityStore.saveScanEntries(copyScanEntriesLocked());
                scanJournalDisposition = new LinkedHashMap<>(
                    offlineAuthorityStore.loadLatestScanJournalDisposition()
                );
                scanJournalReady = true;
            } catch (VaultFailure error) {
                scanEntries.clear();
                try {
                    scanJournalQuarantine = new LinkedHashMap<>(
                        offlineAuthorityStore.preserveUnreadableScanJournal(error.code)
                    );
                } catch (VaultFailure preservationFailure) {
                    Log.e(LOG_TAG, "scan_journal_preservation_failed code=" + preservationFailure.code);
                }
                scanJournalReady = false;
            }
        }
    }

    private void resolveScanJournalAfterManagerRecoveryIfEligible() {
        if (offlineAuthorityStore == null || scanJournalReady) return;
        synchronized (scanEntries) {
            if (scanJournalReady) return;
            try {
                Map<String, Object> state = engine.getState();
                Object installationValue = state.get("installation");
                if (!Boolean.TRUE.equals(state.get("active"))
                    || !"recovery".equals(state.get("active_enrollment_flow"))
                    || !(installationValue instanceof Map)) return;
                Map<?, ?> installation = (Map<?, ?>) installationValue;
                String operationId = String.valueOf(state.get("active_enrollment_operation_id"));
                String deviceId = String.valueOf(installation.get("device_id"));
                String enrolledAt = String.valueOf(installation.get("enrolled_at"));
                Map<String, Object> disposition = offlineAuthorityStore.resolvePreservedScanJournal(
                    operationId,
                    deviceId,
                    enrolledAt
                );
                Map<String, Map<String, Object>> replacement = offlineAuthorityStore.loadScanEntries();
                if (!replacement.isEmpty()) {
                    throw new VaultFailure("custodial_native_scan_journal_recovery_failed");
                }
                scanEntries.clear();
                scanEntrySequence.set(0L);
                scanJournalQuarantine = new LinkedHashMap<>();
                scanJournalDisposition = new LinkedHashMap<>(disposition);
                scanJournalReady = true;
                Log.w(LOG_TAG, "scan_journal_recovery_resolved preserved=true");
            } catch (VaultFailure recoveryFailure) {
                Log.w(LOG_TAG, "scan_journal_recovery_retained code=" + recoveryFailure.code);
            }
        }
    }

    private int currentBootCount() throws VaultFailure {
        final android.content.Context context;
        try {
            context = getContext();
        } catch (NullPointerException missingTestBridge) {
            return 0;
        }
        if (context == null) return 0;
        try {
            int value = Settings.Global.getInt(context.getContentResolver(), "boot_count", -1);
            if (value < 0) throw new VaultFailure("custodial_native_monotonic_clock_unavailable");
            return value;
        } catch (VaultFailure error) {
            throw error;
        } catch (RuntimeException error) {
            throw new VaultFailure("custodial_native_monotonic_clock_unavailable", error);
        }
    }

    private void requireScanJournalReady() throws VaultFailure {
        if (!scanJournalReady) throw new VaultFailure("custodial_native_scan_journal_refused");
    }

    private boolean purgeExpiredScanEntriesLocked(long elapsed, int bootCount) {
        return scanEntries.entrySet().removeIf(entry -> expiredScanEntry(entry.getValue(), elapsed, bootCount));
    }

    static boolean structurallyValidScanEntry(String entryId, Map<String, Object> record) {
        if (record == null || record.size() != (record.containsKey("native_tag_identity") ? 15 : 14)) return false;
        if (record.containsKey("native_tag_identity")
            && !PhysicalNfcTagIdentity.valid(PhysicalNfcTagIdentity.fromRecord(record))) return false;
        String sessionId = record.get("client_session_id") == null
            ? ""
            : canonicalUuid(String.valueOf(record.get("client_session_id")));
        String action = record.get("action") == null ? "" : canonicalScanAction(String.valueOf(record.get("action")));
        long createdElapsed = number(record.get("created_elapsed_ms"));
        long expiresElapsed = number(record.get("expires_elapsed_ms"));
        return !entryId.isEmpty()
            && entryId.equals(canonicalUuid(String.valueOf(record.get("entry_id"))))
            && "scan-entry-attestation.v1".equals(record.get("schema_version"))
            && "native-nfc".equals(record.get("entry_source"))
            && !canonicalDeviceId(String.valueOf(record.get("device_id"))).isEmpty()
            && !canonicalLocationCode(String.valueOf(record.get("location_code"))).isEmpty()
            && canonicalLocationCode(String.valueOf(record.get("location_code"))).equals(
                locationCodeFromScanUrl(String.valueOf(record.get("url")))
            )
            && String.valueOf(record.get("created_at")).matches("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z$")
            && String.valueOf(record.get("expires_at")).matches("^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z$")
            && createdElapsed >= 0L
            && expiresElapsed - createdElapsed == SCAN_ENTRY_TTL_MS
            && number(record.get("created_sequence")) > 0L
            && (record.get("client_session_id") == null || !sessionId.isEmpty())
            && (record.get("action") == null || !action.isEmpty());
    }

    private static boolean expiredScanEntry(Map<String, Object> record, long elapsed, int bootCount) {
        String sessionId = record.get("client_session_id") == null
            ? ""
            : canonicalUuid(String.valueOf(record.get("client_session_id")));
        String action = record.get("action") == null ? "" : canonicalScanAction(String.valueOf(record.get("action")));
        if (!sessionId.isEmpty() && "finish".equals(action)) return false;
        long createdElapsed = number(record.get("created_elapsed_ms"));
        long expiresElapsed = number(record.get("expires_elapsed_ms"));
        return number(record.get("boot_count")) != bootCount
            || elapsed < createdElapsed
            || elapsed >= expiresElapsed;
    }

    private Map<String, Map<String, Object>> copyScanEntriesLocked() {
        Map<String, Map<String, Object>> copy = new LinkedHashMap<>();
        for (Map.Entry<String, Map<String, Object>> entry : scanEntries.entrySet()) {
            copy.put(entry.getKey(), new LinkedHashMap<>(entry.getValue()));
        }
        return copy;
    }

    private void persistScanEntriesLocked(Map<String, Map<String, Object>> previous) throws VaultFailure {
        if (offlineAuthorityStore == null) return;
        try {
            offlineAuthorityStore.saveScanEntries(copyScanEntriesLocked());
        } catch (VaultFailure error) {
            scanEntries.clear();
            scanEntries.putAll(previous);
            throw error;
        }
    }

    private static String canonicalOfflineSnapshotJson(
        JSObject snapshot,
        String deviceId,
        String snapshotId,
        String generatedAt,
        String expiresAt
    ) throws VaultFailure {
        if (snapshot == null
            || !"offline-scan-snapshot.v2".equals(snapshot.optString("schema_version", ""))
            || !"scan.v4.snapshot-bound-authority".equals(snapshot.optString("contract_version", ""))
            || !deviceId.equals(canonicalDeviceId(snapshot.optString("canonical_device_id", "")))
            || !String.valueOf(snapshotId).equals(snapshot.optString("snapshot_id", ""))
            || !String.valueOf(generatedAt).equals(snapshot.optString("generated_at", ""))
            || !String.valueOf(expiresAt).equals(snapshot.optString("expires_at", ""))
            || canonicalUuid(snapshot.optString("employee_id", "")).isEmpty()
            || canonicalUuid(snapshot.optString("credential_id", "")).isEmpty()) {
            throw new VaultFailure("custodial_native_offline_anchor_refused");
        }
        exactPositiveInteger(snapshot.opt("assignment_epoch"), "custodial_native_offline_anchor_refused");
        String encoded = snapshot.toString();
        if (encoded.length() > 65_536) throw new VaultFailure("custodial_native_offline_anchor_refused");
        return encoded;
    }

    private static String canonicalUuid(String value) {
        try { return UUID.fromString(String.valueOf(value)).toString(); }
        catch (IllegalArgumentException error) { return ""; }
    }

    private static String canonicalDeviceId(String value) {
        String candidate = String.valueOf(value).trim().toUpperCase(java.util.Locale.ROOT).replace('-', '_');
        if (!candidate.matches("KIOSK_(0[2-9]|10)")) return "";
        return candidate;
    }

    private static String canonicalScanAction(String value) {
        String candidate = String.valueOf(value).trim().toLowerCase(java.util.Locale.ROOT);
        return "start".equals(candidate) || "finish".equals(candidate) ? candidate : "";
    }

    private static String canonicalLocationCode(String value) {
        String candidate = String.valueOf(value).trim().toUpperCase(java.util.Locale.ROOT);
        if (candidate.equals("TETON") || candidate.equals("TETON_EXHIBIT")) return "TETX";
        if (candidate.equals("TETON_RR") || candidate.equals("TETON_RESTROOMS")
            || candidate.equals("TETON_MENS") || candidate.equals("TETON_MEN")
            || candidate.equals("TETON_MENS_RESTROOM") || candidate.equals("TETON_MENS_RESTROOMS")
            || candidate.equals("TETON_MEN_RESTROOM") || candidate.equals("TETON_MEN_RESTROOMS")) return "TETM";
        return candidate.matches("[A-Z0-9._:-]{1,100}") ? candidate : "";
    }

    private static String locationCodeFromScanUrl(String value) {
        try {
            Uri uri = Uri.parse(value);
            String location = uri.getQueryParameter("code");
            if (location == null || location.isEmpty()) location = uri.getQueryParameter("location");
            if (location == null || location.isEmpty()) location = uri.getQueryParameter("loc");
            if ((location == null || location.isEmpty()) && "scan".equalsIgnoreCase(uri.getHost())) {
                location = uri.getPath();
                if (location != null) location = location.replaceFirst("^/+", "");
            }
            return canonicalLocationCode(location);
        } catch (RuntimeException error) {
            return "";
        }
    }

    private static long number(Object value) {
        return value instanceof Number ? ((Number) value).longValue() : 0L;
    }

    private static long exactPositiveInteger(Object value, String code) throws VaultFailure {
        if (!(value instanceof Number)) throw new VaultFailure(code);
        try {
            long exact = new BigDecimal(value.toString()).longValueExact();
            if (exact < 1L) throw new VaultFailure(code);
            return exact;
        } catch (ArithmeticException | NumberFormatException error) {
            throw new VaultFailure(code, error);
        }
    }

    private OfflineAuthorityTime requireOfflineAuthorityTime() throws VaultFailure {
        if (offlineAuthorityTime == null) throw new VaultFailure("custodial_native_offline_anchor_refused");
        return offlineAuthorityTime;
    }

    private void execute(PluginCall call, VaultAction action) {
        try { requireRuntimeAvailable(); }
        catch (VaultFailure unavailable) { reject(call, unavailable); return; }
        super.execute(() -> {
            try {
                requireRuntimeAvailable(); // recheck at the actual callback
                action.run();
            } catch (Exception error) {
                if (error instanceof VaultFailure && offlineAuthorityStore instanceof AndroidOfflineAuthorityTimeStore
                    && (((VaultFailure)error).code.contains("offline_") || ((VaultFailure)error).code.contains("queue_admission"))) {
                    try { Log.w(LOG_TAG, "offline_state " + new JSONObject(((AndroidOfflineAuthorityTimeStore)offlineAuthorityStore).offlineWorkDiagnostics())); }
                    catch (Exception ignored) { Log.w(LOG_TAG, "offline_state diagnostics_unavailable"); }
                }
                reject(call, error);
            }
        });
    }

    private void executeAuthorizedRequest(PluginCall call, VaultAction action) {
        try { requireRuntimeAvailable(); }
        catch (VaultFailure unavailable) { reject(call, unavailable); return; }
        try {
            authorizedRequests.execute(() -> {
                try {
                    requireRuntimeAvailable(); // before any engine/HTTP access
                    action.run();
                } catch (Exception error) {
                    reject(call, error);
                }
            });
        } catch (RejectedExecutionException error) {
            if (startupRefusal != null) reject(call, startupRefusal);
            else call.reject(
                    "Protected Custodial device security is busy. Try again.",
                    "custodial_native_request_capacity_reached"
                );
        }
    }

    private void requireRuntimeAvailable() throws VaultFailure {
        VaultFailure refused = startupRefusal;
        if (refused != null) throw refused;
        if (engine == null) throw new VaultFailure("custodial_native_security_unavailable");
    }

    private static VaultFailure boundedStartupRefusal(RuntimeException error) {
        String code = "custodial_native_security_unavailable";
        // Runtime wraps metadata failures. Prefer the actual journal refusal
        // over its broader WORK wrapper; never inspect/retain message/data.
        Throwable cause = error;
        for (int depth = 0; cause != null && depth < 8; depth++, cause = cause.getCause()) {
            if (cause instanceof VaultFailure failure) {
                if (NativePrivateMutationEpochStore.FAILURE.equals(failure.code))
                    return new VaultFailure(failure.code);
                if (AndroidProtectedWorkPreferences.FAILURE.equals(failure.code)) code = failure.code;
            }
        }
        return new VaultFailure(code); // unknown cause is unavailable, not READY
    }

    private static void resolve(PluginCall call, Map<String, ?> value) throws Exception {
        call.resolve(JSObject.fromJSONObject(new JSONObject(value)));
    }

    private static Map<String, Object> success(Map<String, ?> data) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("ok", true);
        payload.put("data", data);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("status", 200);
        result.put("payload", payload);
        return VaultCollections.copyMap(result);
    }

    private static Map<String, String> stringHeaders(JSObject source) throws VaultFailure {
        if (source.length() > 64) throw new VaultFailure("custodial_native_headers_refused");
        Map<String, String> result = new LinkedHashMap<>();
        java.util.Iterator<String> keys = source.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            Object value = source.opt(key);
            if (!(value instanceof String)) throw new VaultFailure("custodial_native_headers_refused");
            WebViewInputPolicy.validateHeader(key, (String) value);
            result.put(key, (String) value);
        }
        return VaultCollections.copyMap(result);
    }

    private void reject(PluginCall call, Exception error) {
        VaultFailure failure = startupRefusal;
        if (failure == null) failure = error instanceof VaultFailure ? (VaultFailure) error : null;
        String code = failure != null
            ? failure.code
            : "custodial_native_security_unavailable";
        String message = switch (code) {
            case "custodial_native_tag_identity_mismatch" -> "Tap the same physical tag you used to start this cleaning. Your work is saved.";
            case "custodial_native_tag_identity_unavailable" -> "This tag identity could not be verified. Tap again or ask your manager. Your work is saved.";
            case "custodial_native_tag_identity_legacy_pending" -> "This saved cleaning has no original tag identity. Your work is preserved. Ask your manager for recovery.";
            default -> "Protected Custodial device security is unavailable.";
        };
        // The WebView receives intentionally simple employee language. Keep the
        // exact, non-sensitive refusal code in logcat so a protected start can
        // be diagnosed without exposing credentials, payloads, or employee data.
        // Classify fixed routes only. Query strings, payloads and exception
        // messages can contain private data and must never enter this log.
        String rawPath = call.getString("path", "");
        String path = rawPath.split("\\?", 2)[0];
        String route = switch (path) {
            case "/device-auth/status" -> "device_status";
            case "/scan-api/original-completion" -> "original_completion";
            case "/scan-api/rpc" -> "scan_rpc";
            case "/schedule-api/my-day-summary" -> "day_summary";
            case "/messaging-api/device-location-status-reminders" -> "accepted_location_sessions";
            case "/message-api/device-location-status-reminders" -> "unmounted_location_sessions";
            default -> "other";
        };
        Throwable cause = failure == null ? null : failure.getCause();
        String transport = cause instanceof java.net.SocketTimeoutException ? "timeout"
            : cause instanceof java.net.UnknownHostException ? "dns"
            : cause instanceof javax.net.ssl.SSLException ? "tls"
            : cause instanceof java.net.ConnectException ? "connection" : "unclassified";
        Log.w(LOG_TAG, "operation_refused code=" + code + " route=" + route + " transport=" + transport);
        if (failure != null && failure.httpStatus != 0) {
            JSObject safe = new JSObject();
            safe.put("status", failure.httpStatus);
            if (!failure.remoteReason.isEmpty()) safe.put("reason", failure.remoteReason);
            call.reject(message, code, safe);
        } else {
            call.reject(message, code);
        }
    }

    @FunctionalInterface
    private interface VaultAction {
        void run() throws Exception;
    }
}
