package org.memphiszoo.custodial.vault;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

final class MemoryPersistence implements VaultPersistence {
    private VaultSnapshot state;
    final AtomicInteger commitAttempts = new AtomicInteger();
    final Set<Integer> failBeforeCommits = ConcurrentHashMap.newKeySet();
    final Set<Integer> writeThenFailCommits = ConcurrentHashMap.newKeySet();
    volatile int failLoads;
    private volatile long pausedExpectedRevision = -1;
    private volatile VaultPhase pausedNextPhase;
    private volatile CountDownLatch pausedCommitArrivals;
    private volatile CountDownLatch releasePausedCommits;
    private final AtomicInteger pausedCommitPermits = new AtomicInteger();
    private volatile VaultPhase observedLoadPhase;
    private volatile CountDownLatch observedLoads;

    MemoryPersistence() throws VaultFailure {
        state = VaultSnapshot.empty();
    }

    @Override
    public synchronized VaultSnapshot load() throws VaultFailure {
        if (failLoads > 0) {
            failLoads -= 1;
            throw new VaultFailure("test_load_failure");
        }
        CountDownLatch observed = observedLoads;
        if (observed != null && state.phase == observedLoadPhase) observed.countDown();
        return state;
    }

    @Override
    public void commit(long expectedRevision, VaultSnapshot next) throws VaultFailure {
        CountDownLatch arrivals = pausedCommitArrivals;
        CountDownLatch release = releasePausedCommits;
        if (
            arrivals != null
            && release != null
            && expectedRevision == pausedExpectedRevision
            && next.phase == pausedNextPhase
            && pausedCommitPermits.getAndUpdate(value -> Math.max(0, value - 1)) > 0
        ) {
            arrivals.countDown();
            try {
                if (!release.await(10, TimeUnit.SECONDS)) throw new VaultFailure("test_commit_barrier_timeout");
            } catch (InterruptedException error) {
                Thread.currentThread().interrupt();
                throw new VaultFailure("test_commit_barrier_interrupted", error);
            }
        }
        synchronized (this) {
            int attempt = commitAttempts.incrementAndGet();
            if (failBeforeCommits.remove(attempt)) throw new VaultFailure("test_commit_failure");
            if (state.revision != expectedRevision || next.revision != expectedRevision + 1) {
                throw new VaultFailure("custodial_native_vault_concurrent_change");
            }
            state = next;
            if (writeThenFailCommits.remove(attempt)) throw new VaultFailure("test_readback_failure");
        }
    }

    synchronized VaultSnapshot current() {
        return state;
    }

    void pauseCommits(long expectedRevision, VaultPhase nextPhase, int participants) {
        pausedExpectedRevision = expectedRevision;
        pausedNextPhase = nextPhase;
        pausedCommitArrivals = new CountDownLatch(participants);
        releasePausedCommits = new CountDownLatch(1);
        pausedCommitPermits.set(participants);
    }

    boolean awaitPausedCommits(long timeout, TimeUnit unit) throws InterruptedException {
        CountDownLatch arrivals = pausedCommitArrivals;
        return arrivals != null && arrivals.await(timeout, unit);
    }

    void releasePausedCommits() {
        CountDownLatch release = releasePausedCommits;
        if (release != null) release.countDown();
    }

    void observeLoads(VaultPhase phase, int count) {
        observedLoadPhase = phase;
        observedLoads = new CountDownLatch(count);
    }

    boolean awaitObservedLoads(long timeout, TimeUnit unit) throws InterruptedException {
        CountDownLatch observed = observedLoads;
        return observed != null && observed.await(timeout, unit);
    }
}

final class TestCipher implements CredentialCipher {
    private final int maximumCiphertextCharacters;
    TestCipher(){this(16_384);}
    /** Same synthetic base64/IV recipe as the existing receipt-store capacity
     * fixture; only explicitly purpose-sized WORK fixtures opt in. */
    TestCipher(int maximumCiphertextCharacters){
        if(maximumCiphertextCharacters<16_384||maximumCiphertextCharacters>32*1024*1024)
            throw new IllegalArgumentException("bounded_synthetic_cipher_required");
        this.maximumCiphertextCharacters=maximumCiphertextCharacters;
    }
    int destroyCalls;
    int failEncrypts;
    int failDecrypts;
    int existingKeyEncryptCalls;
    boolean existingKeyUnavailable;
    final java.util.Set<String> unreadableCiphertexts = java.util.concurrent.ConcurrentHashMap.newKeySet();

    @Override
    public synchronized EncryptedSecret encrypt(char[] cleartext) throws VaultFailure {
        if (failEncrypts > 0) {
            failEncrypts -= 1;
            throw new VaultFailure("test_encrypt_failure");
        }
        String encoded = java.util.Base64.getEncoder().encodeToString(new String(cleartext).getBytes(StandardCharsets.UTF_8));
return new EncryptedSecret(encoded, "dGVzdC1pdi12Mg==",maximumCiphertextCharacters);
    }

    @Override
    public synchronized EncryptedSecret encryptWithExistingKey(char[] cleartext) throws VaultFailure {
        existingKeyEncryptCalls += 1;
        if (existingKeyUnavailable) throw new VaultFailure("test_existing_key_unavailable");
        return encrypt(cleartext);
    }

    @Override
    public synchronized char[] decrypt(EncryptedSecret secret) throws VaultFailure {
        if (failDecrypts > 0 || secret == null || unreadableCiphertexts.contains(secret.ciphertext)) {
            if (failDecrypts > 0) failDecrypts -= 1;
            throw new VaultFailure("test_decrypt_failure");
        }
        try {
            return new String(java.util.Base64.getDecoder().decode(secret.ciphertext), StandardCharsets.UTF_8).toCharArray();
        } catch (Exception error) {
            throw new VaultFailure("test_decrypt_failure", error);
        }
    }

    @Override
    public synchronized void destroyKey() {
        destroyCalls += 1;
    }

    synchronized void makeUnreadable(EncryptedSecret secret) {
        unreadableCiphertexts.add(secret.ciphertext);
    }
}

final class MutableClock implements VaultClock {
    long now;

    MutableClock(long now) {
        this.now = now;
    }

    @Override
    public long nowMillis() {
        return now;
    }
}

final class TestSealGenerator implements InstallationSealGenerator {
    final AtomicInteger calls = new AtomicInteger();
    int failures;

    @Override
    public String newSeal() throws VaultFailure {
        if (failures > 0) {
            failures -= 1;
            throw new VaultFailure("test_seal_failure");
        }
        return String.format(java.util.Locale.ROOT, "native-installation-seal-%04d", calls.incrementAndGet());
    }
}

final class FakeLegacySource implements LegacyVaultSource {
    private char[] credential;
    private InstallationBinding binding;
    private String seal;
    private boolean keysPresent;
    int failCleanupBefore;
    int failCleanupAfterValues;
    int cleanupCalls;

    FakeLegacySource() {}

    FakeLegacySource(char[] credential, InstallationBinding binding, String seal) {
        this.credential = credential.clone();
        this.binding = binding;
        this.seal = seal;
        this.keysPresent = true;
    }

    @Override
    public synchronized LegacyMaterial read() throws VaultFailure {
        return credential == null ? null : new LegacyMaterial(credential, binding, seal);
    }

    @Override
    public synchronized void cleanupAfterRead(LegacyMaterial original) throws VaultFailure {
        cleanup(); // synthetic fixture only; actual adapter binds exact read identity
    }

    @Override
    public synchronized void cleanup() throws VaultFailure {
        cleanupCalls += 1;
        if (failCleanupBefore > 0) {
            failCleanupBefore -= 1;
            throw new VaultFailure("custodial_native_legacy_cleanup_failed");
        }
        if (credential != null) Arrays.fill(credential, '\0');
        credential = null;
        binding = null;
        seal = "";
        if (failCleanupAfterValues > 0) {
            failCleanupAfterValues -= 1;
            throw new VaultFailure("custodial_native_legacy_cleanup_failed");
        }
        keysPresent = false;
    }

    @Override
    public synchronized boolean isClean() {
        return credential == null && !keysPresent;
    }

    synchronized void replaceCredential(char[] replacement) {
        if (credential != null) Arrays.fill(credential, '\0');
        credential = replacement.clone();
    }
}

final class FakeTransport implements EnrollmentTransport {
    Map<String,Object> assignedReceipt;
    int assignedReceiptCalls;
    boolean loseAssignedReceipt;
    @Override public String reportAssignedActivation(String operation,String device,char[] credential,Map<String,Object> receipt) throws VaultFailure {
        Operation existing=requireByCredential(device,credential);
        if(!existing.confirmed)throw new VaultFailure("fake_credential_not_active");
        assignedReceiptCalls++;
        if(assignedReceipt!=null&&!assignedReceipt.equals(receipt))throw new VaultFailure("fake_receipt_conflict");
        assignedReceipt=Map.copyOf(receipt);
        if(loseAssignedReceipt){loseAssignedReceipt=false;throw new VaultFailure("custodial_native_network_unavailable");}
        return Boolean.TRUE.equals(receipt.get("changed"))?"native_active":"not_required";
    }
    private final MutableClock clock;
    private final Map<String, Operation> operations = new ConcurrentHashMap<>();
    private final Map<String, String> activeOperationByDevice = new ConcurrentHashMap<>();
    final AtomicInteger enrollCalls = new AtomicInteger();
    final AtomicInteger issuanceCount = new AtomicInteger();
    final AtomicInteger confirmCalls = new AtomicInteger();
    final AtomicInteger cancelCalls = new AtomicInteger();
    final AtomicInteger removeCalls = new AtomicInteger();
    final AtomicInteger activeCredentialVerificationCalls = new AtomicInteger();
    volatile char[] lastEnrollmentArgument;
    volatile int loseEnrollAfterSuccess;
    volatile int loseConfirmAfterSuccess;
    volatile int loseCancelAfterSuccess;
    volatile int loseRemoveAfterSuccess;
    volatile int confirmHttpFailure;
    volatile int enrollHttpFailure;
    volatile String enrollRemoteReason = "";
    volatile ActiveCredentialStatus activeCredentialStatus = ActiveCredentialStatus.ACCEPTED;
    volatile int activeCredentialVerificationHttpFailure;
    volatile int failEnrollBeforeIssueNetwork;
    String scanQuarantineId="",recoveryIssuedAt="";
    volatile long resumeTtlMillis = 20L * 60L * 1000L;
    String legacyCredential = "legacy-device-credential";
    String legacyDeviceId = "KIOSK_02";
    volatile CountDownLatch authorizedStarted;
    volatile CountDownLatch releaseAuthorized;
    volatile CountDownLatch enrollStarted;
    volatile CountDownLatch releaseEnroll;
    final AtomicInteger authorizedInFlight = new AtomicInteger();
    final AtomicInteger maximumAuthorizedInFlight = new AtomicInteger();

    FakeTransport(MutableClock clock) {
        this.clock = clock;
    }

    @Override
    public EnrollmentResult enroll(EnrollmentRequest request, char[] enrollmentCode) throws VaultFailure {
        lastEnrollmentArgument = enrollmentCode;
        enrollCalls.incrementAndGet();
        CountDownLatch started = enrollStarted;
        CountDownLatch release = releaseEnroll;
        if (started != null && release != null) {
            started.countDown();
            try {
                if (!release.await(10, TimeUnit.SECONDS)) throw new VaultFailure("fake_enroll_timeout");
            } catch (InterruptedException error) {
                Thread.currentThread().interrupt();
                throw new VaultFailure("fake_enroll_interrupted", error);
            }
        }
        if (failEnrollBeforeIssueNetwork > 0) {
            failEnrollBeforeIssueNetwork -= 1;
            throw new VaultFailure("custodial_native_network_unavailable");
        }
        if (enrollHttpFailure != 0) {
            throw new VaultFailure("custodial_native_enrollment_failed", enrollHttpFailure, enrollRemoteReason);
        }
        String code = new String(enrollmentCode);
        Operation operation;
        synchronized (this) {
            operation = operations.get(request.operationId);
            if (operation == null) {
                operation = new Operation(
                    request.operationId,
                    request.deviceId,
                    request.flow,
                    code,
                    request.operationId + "." + (Boolean.getBoolean("custodial.fixture.backend-admissible-credential")
                        ? "SYNTHETIC_LONG_DEVICE_SECRET_SOURCE_OWNER_" + request.deviceId
                        : "test-device-secret-" + request.deviceId)
                );
                operations.put(request.operationId, operation);
                activeOperationByDevice.put(request.deviceId, request.operationId);
                issuanceCount.incrementAndGet();
            } else if (
                !operation.deviceId.equals(request.deviceId)
                || !operation.flow.equals(request.flow)
                || !operation.code.equals(code)
            ) {
                throw new VaultFailure("fake_idempotency_conflict", 409);
            }
            if (operation.cancelled) throw new VaultFailure("fake_operation_cancelled", 409);
            if (loseEnrollAfterSuccess > 0) {
                loseEnrollAfterSuccess -= 1;
                throw new VaultFailure("custodial_native_network_unavailable");
            }
        }
        return result(operation, enrollCalls.get() > 1);
    }

    @Override
    public TerminalResult confirm(String operationId, String deviceId, char[] credential) throws VaultFailure {
        confirmCalls.incrementAndGet();
        if (confirmHttpFailure != 0) throw new VaultFailure("custodial_native_terminal_request_failed", confirmHttpFailure);
        Operation operation = require(operationId, deviceId, credential, true);
        boolean replayed;
        synchronized (this) {
            replayed = operation.confirmed;
            operation.confirmed = true;
            if (loseConfirmAfterSuccess > 0) {
                loseConfirmAfterSuccess -= 1;
                throw new VaultFailure("custodial_native_network_unavailable");
            }
        }
        return new TerminalResult(operationId, replayed);
    }

    @Override
    public TerminalResult cancel(String operationId, String deviceId, char[] credential) throws VaultFailure {
        cancelCalls.incrementAndGet();
        Operation operation = require(operationId, deviceId, credential, false);
        boolean replayed;
        synchronized (this) {
            replayed = operation.cancelled;
            operation.cancelled = true;
            activeOperationByDevice.remove(deviceId, operationId);
            if (loseCancelAfterSuccess > 0) {
                loseCancelAfterSuccess -= 1;
                throw new VaultFailure("custodial_native_network_unavailable");
            }
        }
        return new TerminalResult(operationId, replayed);
    }

    @Override
    public TerminalResult remove(String operationId, String deviceId, char[] credential) throws VaultFailure {
        removeCalls.incrementAndGet();
        Operation enrollment = requireByCredential(deviceId, credential);
        boolean replayed;
        synchronized (this) {
            replayed = enrollment.removed;
            enrollment.removed = true;
            activeOperationByDevice.remove(deviceId, enrollment.operationId);
            if (loseRemoveAfterSuccess > 0) {
                loseRemoveAfterSuccess -= 1;
                throw new VaultFailure("custodial_native_network_unavailable");
            }
        }
        return new TerminalResult(operationId, replayed);
    }

    @Override
    public String verifyLegacyIdentity(String candidateDeviceId, char[] credential) throws VaultFailure {
        char[] expected = legacyCredential.toCharArray();
        try {
            if (!candidateDeviceId.equals(legacyDeviceId) || !VaultValidation.sameSecret(expected, credential)) {
                throw new VaultFailure("custodial_native_legacy_identity_unverified", 401);
            }
            return legacyDeviceId;
        } finally {
            VaultValidation.wipe(expected);
        }
    }

    @Override
    public ActiveCredentialStatus verifyActiveCredential(
        String deviceId,
        String expectedCredentialId,
        char[] credential
    ) throws VaultFailure {
        activeCredentialVerificationCalls.incrementAndGet();
        if (activeCredentialVerificationHttpFailure != 0) {
            throw new VaultFailure(
                "custodial_native_credential_revalidation_failed",
                activeCredentialVerificationHttpFailure
            );
        }
        Operation operation = requireByCredential(deviceId, credential);
        if (!operation.confirmed || operation.cancelled || operation.removed) {
            throw new VaultFailure("custodial_native_credential_revalidation_refused");
        }
        if (!operation.operationId.equals(expectedCredentialId)) {
            throw new VaultFailure("custodial_native_credential_revalidation_refused");
        }
        return activeCredentialStatus;
    }

    @Override
    public AuthorizedResponse authorized(AuthorizedRequest request, String deviceId, char[] credential) throws VaultFailure {
        Operation operation = requireByCredential(deviceId, credential);
        if (!operation.confirmed || operation.cancelled || operation.removed) {
            throw new VaultFailure("fake_credential_not_active", 401);
        }
        AuthorizedResponse response = new AuthorizedResponse(
            200,
            Map.of("content-type", "application/json"),
            "{\"ok\":true}".getBytes(StandardCharsets.UTF_8)
        );
        CountDownLatch started = authorizedStarted;
        CountDownLatch release = releaseAuthorized;
        if (started != null && release != null) {
            int concurrent = authorizedInFlight.incrementAndGet();
            maximumAuthorizedInFlight.accumulateAndGet(concurrent, Math::max);
            started.countDown();
            try {
                if (!release.await(10, TimeUnit.SECONDS)) throw new VaultFailure("fake_authorized_timeout");
            } catch (InterruptedException error) {
                Thread.currentThread().interrupt();
                throw new VaultFailure("fake_authorized_interrupted", error);
            } finally {
                authorizedInFlight.decrementAndGet();
            }
        }
        return response;
    }

    synchronized int activeCredentials(String deviceId) {
        String operationId = activeOperationByDevice.get(deviceId);
        if (operationId == null) return 0;
        Operation operation = operations.get(operationId);
        return operation != null && !operation.cancelled && !operation.removed ? 1 : 0;
    }

    synchronized boolean confirmed(String operationId) {
        Operation operation = operations.get(operationId);
        return operation != null && operation.confirmed;
    }

    synchronized boolean cancelled(String operationId) {
        Operation operation = operations.get(operationId);
        return operation != null && operation.cancelled;
    }

    private EnrollmentResult result(Operation operation, boolean replayed) throws VaultFailure {
        char[] credential = operation.credential.toCharArray();
        try {
            return new EnrollmentResult(
                operation.operationId,
                operation.deviceId,
                operation.flow,
                credential,
                new EnrollmentMetadata(
                    operation.operationId,
                    Instant.ofEpochMilli(clock.now + 86_400_000L).toString(),
                    Instant.ofEpochMilli(clock.now + resumeTtlMillis).toString(),
                    operation.deviceId + " phone",
                    "employee-1",
                    "Employee One", "", scanQuarantineId, recoveryIssuedAt
                ),
                replayed
            );
        } finally {
            VaultValidation.wipe(credential);
        }
    }

    private synchronized Operation require(
        String operationId,
        String deviceId,
        char[] credential,
        boolean allowConfirmed
    ) throws VaultFailure {
        Operation operation = operations.get(operationId);
        if (operation == null || !operation.deviceId.equals(deviceId)) {
            throw new VaultFailure("fake_credential_rejected", 401);
        }
        char[] expected = operation.credential.toCharArray();
        try {
            if (!VaultValidation.sameSecret(expected, credential)) throw new VaultFailure("fake_credential_rejected", 401);
        } finally {
            VaultValidation.wipe(expected);
        }
        if (!allowConfirmed && operation.removed) return operation;
        return operation;
    }

    private synchronized Operation requireByCredential(String deviceId, char[] credential) throws VaultFailure {
        for (Operation operation : operations.values()) {
            char[] expected = operation.credential.toCharArray();
            try {
                if (operation.deviceId.equals(deviceId) && VaultValidation.sameSecret(expected, credential)) return operation;
            } finally {
                VaultValidation.wipe(expected);
            }
        }
        throw new VaultFailure("fake_credential_rejected", 401);
    }

    private static final class Operation {
        final String operationId;
        final String deviceId;
        final String flow;
        final String code;
        final String credential;
        boolean confirmed;
        boolean cancelled;
        boolean removed;

        Operation(String operationId, String deviceId, String flow, String code, String credential) {
            this.operationId = operationId;
            this.deviceId = deviceId;
            this.flow = flow;
            this.code = code;
            this.credential = credential;
        }
    }
}
