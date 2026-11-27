package org.memphiszoo.custodial.vault;

import static org.junit.Assert.*;
import java.util.*;
import org.junit.Test;

/** Actual native handoff/store path; controlled preferences/cipher/URI, no hardware proof. */
public final class NfcHandoffPersistenceTest {
    static final String URL="memphiszoo://scan?code=NOCX", ID="nfc-a.v1:04010203040506";
    static final String KEY="native_nfc_handoffs";
    static final String GENERATION="native_nfc_original_write_generation.v1";
    @Test public void delayedClaimKeepsNewerScanAndTheOriginalPhysicalExpiries() throws Exception {
        var preferences = new PhysicalTagOccurrenceTest.Preferences();
        var initial = store(preferences);
        String older = NativeNfcScanHandoff.record(initial, URL, 1000, 7);
        String newer = NativeNfcScanHandoff.record(initial, URL, 2000, 7);
        long originWall = 1_800_000_000_000L;
        String newerId = null, olderId = null;
        for (String id : List.of(newer, older)) {
            var reopened = store(preferences);
            var handoff = NativeNfcScanHandoff.require(reopened, id, 4000, 7);
            var entries = reopened.loadScanEntries();
            var incoming = new LinkedHashMap<String,Object>();
            for (String field : List.of("entry_id", "url", "created_elapsed_ms", "boot_count")) {
                incoming.put(field, handoff.get(field));
            }
            incoming.put("schema_version", "scan-entry-attestation.v1");
            incoming.put("created_sequence", (long)entries.size() + 1);
            incoming.put("client_session_id", null);
            incoming.put("action", null);
            incoming.put("entry_source", "native-nfc");
            incoming.put("location_code", "NOCX");
            incoming.put("device_id", "KIOSK_08");
            var accepted = CustodialNativeVaultPlugin.stageScanEntry(entries, incoming, true, 4000, 7, originWall + 4000);
            String entryId = (String)accepted.get("entry_id");
            reopened.saveScanEntries(entries);
            NativeNfcScanHandoff.markClaimed(reopened, id, entryId, 4000, 7);
            if (id.equals(newer)) newerId = entryId; else olderId = entryId;
        }
        var afterRestart = store(preferences).loadScanEntries();
        assertEquals(Set.of(olderId, newerId), afterRestart.keySet());
        long ttl = 15L * 60 * 1000;
        var first = afterRestart.get(olderId);
        var second = afterRestart.get(newerId);
        assertEquals(1000 + ttl, ((Number)first.get("expires_elapsed_ms")).longValue());
        assertEquals(2000 + ttl, ((Number)second.get("expires_elapsed_ms")).longValue());
        assertEquals(VaultTimestamps.fromEpochMillisExact(originWall + 1000 + ttl), first.get("expires_at"));
        for (long now : new long[]{999, 1000 + ttl}) {
            PhysicalTagOccurrenceTest.refused("custodial_native_scan_intent_refused", () ->
                CustodialNativeVaultPlugin.stageScanEntry(afterRestart, new HashMap<>(first), true, now, 7, originWall + now));
        }
        PhysicalTagOccurrenceTest.refused("custodial_native_scan_intent_refused", () ->
            CustodialNativeVaultPlugin.stageScanEntry(afterRestart, new HashMap<>(second), false, 5000, 8, originWall + 5000));
        assertEquals(Set.of(olderId, newerId), afterRestart.keySet());
        var replay = CustodialNativeVaultPlugin.stageScanEntry(afterRestart, new HashMap<>(second), false,
            1000 + ttl, 7, originWall + 1000 + ttl);
        assertEquals(Set.of(newerId), afterRestart.keySet());
        assertEquals(second.get("expires_at"), replay.get("expires_at"));
        store(preferences).saveScanEntries(afterRestart);
        assertEquals(Set.of(newerId), store(preferences).loadScanEntries().keySet());
        assertTrue(CustodialNativeVaultPlugin.structurallyValidScanEntry(olderId, first));
        assertTrue(CustodialNativeVaultPlugin.structurallyValidScanEntry(newerId, replay));
        var finished = new HashMap<String,Object>(first);
        finished.put("client_session_id", UUID.randomUUID().toString());
        finished.put("action", "finish");
        afterRestart.put(olderId, finished);
        CustodialNativeVaultPlugin.stageScanEntry(afterRestart, new HashMap<>(second), false,
            1000 + ttl, 7, originWall + 1000 + ttl);
        assertSame(finished, afterRestart.get(olderId));
    }

    static void originalRowsUnchangedExceptNativeAttemptGeneration(Map<String,Object> before,Map<String,Object> after)throws Exception {
        var first=new HashMap<String,Object>(before);var second=new HashMap<String,Object>(after);
        first.remove(GENERATION);Object generation=second.remove(GENERATION);
        assertTrue(generation instanceof String);assertEquals(generation,UUID.fromString((String)generation).toString());
        // The same source-owned NFC attempt closes its durable mutation epoch
        // at predecessor+2. No unrelated WORK row may change with that receipt.
        assertEquals(AndroidProtectedWorkPreferences.attemptEpoch(AndroidProtectedWorkPreferences.durableEpoch(before),2),
            AndroidProtectedWorkPreferences.durableEpoch(after));
        first.remove(AndroidProtectedWorkPreferences.MUTATION_KEY);
        second.remove(AndroidProtectedWorkPreferences.MUTATION_KEY);
        assertTrue(NativeProtectedWorkSnapshot.exactRawEquals(first,second));
    }
    static AndroidOfflineAuthorityTimeStore store(PhysicalTagOccurrenceTest.Preferences p) {
        return new AndroidOfflineAuthorityTimeStore(p.object(),new TestCipher());
    }
    static void uncertain(PhysicalTagOccurrenceTest.Attempt attempt) throws Exception {
        PhysicalTagOccurrenceTest.refused("custodial_native_nfc_handoff_persistence_uncertain",attempt);
    }
    @Test public void memoryOnlyFailedWriteDoesNotCreateUnlocatedPendingCapacity() throws Exception {
        var prefs=new PhysicalTagOccurrenceTest.Preferences();
        var store=new AndroidOfflineAuthorityTimeStore(prefs.object(),new TestCipher());
        prefs.beforeCommit=()->prefs.persistThenFail=prefs.commits==1;
        boolean failed=false;
        try { NativeNfcScanHandoff.record(store,URL,1000,7,ID); }
        catch(VaultFailure expected) { failed=true; }
        // A definite refusal must leave no pending entry. A durable successful
        // retry may retain one entry only if its exact ID was returned.
        if(failed)assertTrue("failed commit must not silently retain an unlocated pending entry",store.loadNfcHandoffs().isEmpty());
        else assertEquals(prefs.disk,prefs.durableDisk);
    }
    @Test public void exactCiphertextRetryReturnsOnlyDurableOriginalLocator() throws Exception {
        var p=new PhysicalTagOccurrenceTest.Preferences();var s=store(p);
        List<Object> observed=new ArrayList<>();
        p.beforeCommit=()->p.persistThenFail=p.commits==2; // journal first, candidate second
        p.afterCommit=()->{if(p.disk.containsKey(KEY))observed.add(p.disk.get(KEY));};
        var result=NativeNfcScanHandoff.recordResult(s,URL,1000,7,ID);
        assertTrue(result.durable);assertFalse(result.handoffId.isEmpty());
        assertEquals(3,p.commits);assertEquals(2,observed.size());assertEquals(observed.get(0),observed.get(1));
        assertEquals(p.disk,p.durableDisk);
        assertEquals(ID,NativeNfcScanHandoff.require(store(p),result.handoffId,1001,7).get("native_tag_identity"));
    }
    @Test public void repeatedAmbiguousFailuresHoldOneLocatorThenHealthyFifthReadSucceeds() throws Exception {
        var p=new PhysicalTagOccurrenceTest.Preferences();var s=store(p);
        p.disk.put("unrelated_pending_draft","exact-original-bytes");p.durableDisk=new HashMap<>(p.disk);
        p.persistThenFail=true;
        var first=NativeNfcScanHandoff.recordResult(s,URL,1000,7,ID);
        assertFalse(first.durable);assertFalse(first.handoffId.isEmpty());
        for(int i=0;i<3;i++) {
            long time=1001+i;
            uncertain(()->NativeNfcScanHandoff.recordResult(store(p),URL,time,7,ID));
            uncertain(()->NativeNfcScanHandoff.require(store(p),first.handoffId,time,7));
        }
        p.persistThenFail=false;
        var fifth=NativeNfcScanHandoff.recordResult(store(p),URL,1005,7,ID);
        assertTrue(fifth.durable);assertFalse(first.handoffId.equals(fifth.handoffId));
        assertEquals(Set.of(fifth.handoffId),store(p).loadNfcHandoffs().keySet());
        assertEquals(p.disk,p.durableDisk);assertEquals("exact-original-bytes",p.disk.get("unrelated_pending_draft"));
        assertEquals(0,p.applies);assertEquals(0,p.clears);
    }
    @Test public void verifiedRollbackRestoresExistingCiphertextAndProtectedWorkExactly() throws Exception {
        var f=new PhysicalTagOccurrenceTest.Fixture();f.start();
        f.prefs.disk.put("unrelated_pending_draft","draft-bytes");
        String legacy=NativeNfcScanHandoff.record(f.store,URL,61000,7);
        Map<String,Object> before=new HashMap<>(f.prefs.disk);
        int next=f.prefs.commits+1;
        f.prefs.beforeCommit=()->f.prefs.persistThenFail=f.prefs.commits>=next+1&&f.prefs.commits<next+3;
        var failed=NativeNfcScanHandoff.recordResult(f.store,URL,61001,7,ID);
        assertFalse(failed.durable);assertEquals("",failed.handoffId);
        originalRowsUnchangedExceptNativeAttemptGeneration(before,f.prefs.disk);assertEquals(f.prefs.disk,f.prefs.durableDisk);
        assertEquals(Set.of(legacy),f.store.loadNfcHandoffs().keySet());
        assertEquals(ID,f.store.loadOccurrence(f.session).nativeTagIdentity);
        assertEquals(0,f.prefs.applies);assertEquals(0,f.prefs.clears);
    }
    @Test public void verifiedRollbackRemovesOnlyNewKeyWhenOriginalWasAbsent() throws Exception {
        var p=new PhysicalTagOccurrenceTest.Preferences();var s=store(p);
        p.disk.put("protected_queue","original-queue");p.durableDisk=new HashMap<>(p.disk);
        Map<String,Object> before=new HashMap<>(p.disk);
        p.beforeCommit=()->p.persistThenFail=p.commits>=2&&p.commits<4;
        var result=NativeNfcScanHandoff.recordResult(s,URL,1000,7,ID);
        assertFalse(result.durable);assertEquals("",result.handoffId);
        originalRowsUnchangedExceptNativeAttemptGeneration(before,p.disk);assertEquals(p.disk,p.durableDisk);assertFalse(p.disk.containsKey(KEY));
    }
    @Test public void uncertainRollbackSurvivesNewStoreAndBlocksClaimUntilVerified() throws Exception {
        var p=new PhysicalTagOccurrenceTest.Preferences();var s=store(p);
        String original=NativeNfcScanHandoff.record(s,URL,1000,7,ID);
        Map<String,Object> before=new HashMap<>(p.disk);
        p.persistThenFail=true;
        var result=NativeNfcScanHandoff.recordResult(s,URL,1001,7,ID);
        assertFalse(result.durable);assertFalse(result.handoffId.isEmpty());
        uncertain(()->NativeNfcScanHandoff.require(store(p),result.handoffId,1002,7));
        uncertain(()->store(p).loadNfcHandoffsForPhysicalRead());
        p.persistThenFail=false;
        assertEquals(Set.of(original),store(p).loadNfcHandoffs().keySet());
        originalRowsUnchangedExceptNativeAttemptGeneration(before,p.disk);assertEquals(p.disk,p.durableDisk);
    }
    @Test public void unexplainedReadbackCannotBeOverwrittenOrAccepted() throws Exception {
        var p=new PhysicalTagOccurrenceTest.Preferences();var s=store(p);
        p.afterCommit=()->p.disk.put(KEY,"unexplained-third-ciphertext");
        var result=NativeNfcScanHandoff.recordResult(s,URL,1000,7,ID);
        assertFalse(result.durable);assertFalse(result.handoffId.isEmpty());
        assertEquals("unexplained-third-ciphertext",p.disk.get(KEY));
        int commits=p.commits;
        uncertain(()->store(p).loadNfcHandoffsForPhysicalRead());
        assertEquals(commits,p.commits);assertEquals("unexplained-third-ciphertext",p.disk.get(KEY));
    }
    @Test public void definitiveNoWriteFailureRollsBackWithoutNavigationAuthority() throws Exception {
        var p=new PhysicalTagOccurrenceTest.Preferences();var s=store(p);
        p.beforeCommit=()->p.fail=p.commits==1;
        var result=NativeNfcScanHandoff.recordResult(s,URL,1000,7,ID);
        assertFalse(result.durable);assertEquals("",result.handoffId);assertEquals(2,p.commits);
        assertTrue(s.loadNfcHandoffs().isEmpty());assertFalse(p.disk.containsKey(KEY));
    }
    @Test public void fourLegitimatePendingEntriesAreNeverEvictedByTheFix() throws Exception {
        var p=new PhysicalTagOccurrenceTest.Preferences();var s=store(p);
        Set<String> original=new HashSet<>();
        for(int i=0;i<4;i++)original.add(NativeNfcScanHandoff.record(s,URL,1000+i,7,ID));
        Map<String,Object> before=new HashMap<>(p.disk);
        PhysicalTagOccurrenceTest.refused("custodial_native_nfc_handoff_capacity_reached",()->NativeNfcScanHandoff.recordResult(s,URL,1005,7,ID));
        assertEquals(before,p.disk);assertEquals(original,s.loadNfcHandoffs().keySet());
    }
    @Test public void rejectedIdentityLeavesOriginalProtectedBytesUntouched() throws Exception {
        var p=new PhysicalTagOccurrenceTest.Preferences();var s=store(p);
        p.disk.put("pending_legacy_work","retained");Map<String,Object> before=new HashMap<>(p.disk);
        PhysicalTagOccurrenceTest.refused("custodial_native_tag_identity_unavailable",()->NativeNfcScanHandoff.recordResult(s,URL,1000,7,"nfc-a.v1:08010203"));
        assertEquals(before,p.disk);assertEquals(0,p.commits);
    }
}
