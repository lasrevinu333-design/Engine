package org.memphiszoo.custodial.vault;

import static org.junit.Assert.*;
import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** NEW delivery source census only. All original actors, keys, prefs/disk,
 * admissions, payloads, bounds and replies are synthetic model inputs. The
 * synthetic clock profile does NOT qualify either real 0/0 release profile.
 * Fixture transitions build input before inspection, never call OS/audio/SQL.
 */
public final class NativeProviderDeliveryCensusTest {
    static final String NOW="2026-09-24T17:00:00.123457Z";
    static final class Fixture {
        final NativeVaultProviderReferenceCensusTest.Fixture f=new NativeVaultProviderReferenceCensusTest.Fixture();
        final NativeProviderJournal journal=f.old.provider;
        final NativeProviderPrincipal principal=f.old.principal;
        final NativeProviderPayload payload;
        final String observationTime;
        Fixture()throws Exception{this(null);}
        Fixture(Map<String,String> wire)throws Exception{
            JSONObject p=f.old.generation.json().getJSONObject("principal");Map<String,String> data=new TreeMap<>();
            data.put("schema",NativeProviderPayload.SCHEMA);data.put("kind","employee_lunch_coverage");data.put("notification_type","lunch_coverage");
            data.put("generation_id",f.old.generation.generationId);data.put("principal_digest",f.old.generation.principalDigest);data.put("token_digest",f.old.generation.tokenDigest);
            data.put("receipt_job_id","77000000-0000-4000-8000-000000000001");
            for(String field:new String[]{"credential_id","employee_id","device_id","assignment_epoch"})data.put("receipt_"+field,String.valueOf(p.get(field)));
            data.put("notification_key","a".repeat(64));data.put("reservation_at","2026-09-24T17:00:00.123456Z");data.put("valid_until","2026-09-24T18:00:00.000000Z");
            data.put("title","Synthetic original lunch start");data.put("body","Synthetic original body, never a live message");
            data.put("channel_id","employee-lunch-coverage");data.put("route","employee-schedule.html?hub=employee");data.put("service_date","2026-09-24");
            data.put("event","start");data.put("loan_id","b".repeat(64));data.put("scheduled_time","12:00");data.put("scheduled_at","2026-09-24T17:00:00.000000Z");
            data.put("coverer_slot_id","staff-slot-2");data.put("projection_id","66000000-0000-4000-8000-000000000001");data.put("document_identity","c".repeat(64));
            if (wire != null) {
                Map<String,String> bound = new TreeMap<>(wire);
                for (String field : new String[]{"generation_id","principal_digest","token_digest",
                    "receipt_credential_id","receipt_employee_id","receipt_device_id","receipt_assignment_epoch"})
                    bound.put(field,data.get(field));
                String key=bound.get("notification_key").replace(wire.get("receipt_employee_id"),bound.get("receipt_employee_id"));
                if ("employee_event".equals(bound.get("kind"))) key="event:"+bound.get("event_id")+":"+bound.get("event_revision")+":"+
                    bound.get("service_date")+":"+bound.get("receipt_employee_id")+":"+bound.get("recipient_device_uuid")+":"+
                    bound.get("receipt_assignment_epoch")+":"+bound.get("notification_kind");
                bound.put("notification_key",key);data=bound;
            }
            data.put("content_sha256",NativeProviderPrincipal.hash(NativeProviderPayload.canonical(data,true)));
            payload=NativeProviderPayload.fromInventory(new JSONObject(data));
            observationTime=wire==null?NOW:canonical(payload.reservedAt.plusNanos(1000));
        }
        NativeProviderJournal.Observation at(String timestamp)throws Exception{
            return NativeProviderTimeTest.observation(timestamp==null?null:Instant.parse(timestamp),1000,7);
        }
        void arrive(String timestamp)throws Exception{journal.recordArrival(principal,payload,at(timestamp));}
        void admitted()throws Exception{arrive(observationTime);}
        NativeProviderJournal.Presentation presentation()throws Exception{return journal.presentation(principal,payload.recordId);}
        void action(String action)throws Exception{journal.applyPresentationAction(principal,presentation(),action,at(observationTime));}
        ProviderRecordStore.Key key(ProviderEnvelopeCrypto.Domain domain,String id){return ProviderRecordStore.key(domain,id);}
        ProviderRecordStore.Key inboxKey(){return key(ProviderEnvelopeCrypto.Domain.INBOX,payload.recordId);}
        JSONObject inbox()throws Exception{return f.record(inboxKey());}
        String eventId(String action)throws Exception{return inbox().getString(action+"_event_id");}
        JSONObject event(String action)throws Exception{return f.record(key(ProviderEnvelopeCrypto.Domain.EVENT,eventId(action)));}
        void putInbox(JSONObject value)throws Exception{f.put(inboxKey(),value);}
        void putEvent(String action,JSONObject value)throws Exception{f.put(key(ProviderEnvelopeCrypto.Domain.EVENT,eventId(action)),value);}
        void settle()throws Exception{
            var batch=journal.pendingEvents(principal,16);JSONArray receipts=new JSONArray();
            for(var event:batch.events.values()){
                var wire=event.wire();
                String serverTime=payload.validUntil.isAfter(Instant.parse("2026-09-24T19:00:00Z"))
                    ?canonical(payload.validUntil.plusSeconds(1)):"2026-09-24T19:00:00.987654Z";
                receipts.put(wire.put("schema",wire.getString("schema").replace("event.","event-receipt.")).put("admitted_state","ACCEPTED")
                    .put("server_received_at",serverTime).put("replayed",false));
            }
            var batchSchema=new JSONObject(new String(batch.body(),java.nio.charset.StandardCharsets.UTF_8)).getString("schema");
            var response=new AuthorizedResponse(200,Map.of("Content-Type","application/json"),new JSONObject().put("ok",true)
                .put("data",new JSONObject().put("schema",batchSchema.replace("events.","event-receipts.")).put("results",receipts)).toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
            journal.settleEvents(principal,batch,NativeProviderEventReceipts.validateResponse(batch,response));
        }
        NativeVaultProviderReferenceCensus.Observation inspect()throws Exception{
            var before=new NativeVaultProviderReferenceCensusTest.Stable(f);var value=f.inspect();before.check();
            NativeVaultProviderReferenceCensusTest.noAuthority(value);String text=value.json().toString();
            assertFalse(text.contains("Synthetic original body"));assertFalse(text.contains("display_state"));
            assertFalse(text.contains("original_observation"));assertFalse(text.contains("admission_bounds"));return value;
        }
        void terminal()throws Exception{
            admitted();action("displayed");action("audio_started");action("audio_completed");action("dismissed");
            journal.confirmMirrorRetired(principal,presentation());
            journal.confirmOsCanceled(journal.pendingOsCancellations().get(0));settle();
        }
    }
    static long count(NativeVaultProviderReferenceCensus.Observation value,String state)throws Exception{return NativeVaultProviderReferenceCensusTest.stateCount(value,state);}
    static void unresolvedGraph(NativeVaultProviderReferenceCensus.Observation value)throws Exception{
        assertTrue(count(value,"DELIVERY_GRAPH_REFERENCE_UNRESOLVED_RETAINED")>0);
        assertFalse(value.inventoryAcknowledged);assertFalse(value.keyRemovalAllowed);
    }
    @Test public void pendingInboxAndExactReceivedEventAreLocalFactsWithoutEffectOrSettlement()throws Exception{
        var x=new Fixture();x.admitted();var value=x.inspect();
        assertEquals(6,value.providerClassifiedRows);assertEquals(1,count(value,"ORIGINAL_INBOX_PAYLOAD_ACTION_AND_PENDING_EFFECT_FACTS_LOCAL_ONLY"));
        assertEquals(1,count(value,"ORIGINAL_PENDING_EVENT_GRAPH_LOCAL_ONLY"));assertEquals("PENDING_DISPLAY",x.inbox().get("display_state"));
    }
    @Test public void unknownOriginalArrivalTimeIsPreservedInQuarantineNotInventedFromWallClock()throws Exception{
        var x=new Fixture();x.arrive(null);var original=x.f.record(x.key(ProviderEnvelopeCrypto.Domain.QUARANTINE,x.payload.recordId));
        var value=x.inspect();assertEquals(5,value.providerClassifiedRows);
        assertEquals(1,count(value,"ORIGINAL_QUARANTINE_PAYLOAD_AND_OBSERVATION_LOCAL_ONLY"));
        assertTrue(original.getJSONObject("received_observation").isNull("earliest_at"));
    }
    @Test public void laterAdmissionKeepsOriginalUnknownReceivedObservationDistinctFromAdmissionBounds()throws Exception{
        var x=new Fixture();x.arrive(null);x.journal.drainQuarantine(x.principal,x.payload.recordId,x.at(NOW));
        var value=x.inspect();assertEquals(6,value.providerClassifiedRows);
        assertTrue(x.inbox().getJSONObject("received_observation").isNull("earliest_at"));
        assertTrue(x.event("received").getJSONObject("original_observation").isNull("earliest_at"));
    }
    @Test public void displayUncertaintyRemainsExactLocalIntentNotAConfirmedOsOrMirrorEffect()throws Exception{
        var x=new Fixture();x.admitted();x.journal.prepareOsDisplay(x.principal,x.presentation(),x.at(NOW));var before=x.inbox();
        var value=x.inspect();assertEquals(6,value.providerClassifiedRows);
        assertEquals("DISPLAY_UNCERTAIN",x.inbox().get("display_state"));assertTrue(x.inbox().isNull("displayed_event_id"));
        assertTrue(ProviderWireJson.same(before,x.inbox()));
    }
    @Test public void dismissAudioAndOfflineNavigationFactsCannotReplayEffectsOrCreateAcknowledge()throws Exception{
        var x=new Fixture();x.admitted();x.action("opened");x.action("audio_started");x.action("dismissed");var before=x.inbox();
        var value=x.inspect();assertEquals(7,value.providerClassifiedRows);assertTrue(x.inbox().getBoolean("navigation_pending"));
        assertEquals("IN_PROGRESS",x.inbox().get("audio_state"));assertTrue(x.inbox().isNull("acknowledged_event_id"));
        assertTrue(ProviderWireJson.same(before,x.inbox()));
    }
    @Test public void settledLocalReceiptIsMatchedToOriginalEventButNotFreshServerAcceptance()throws Exception{
        var x=new Fixture();x.admitted();x.action("displayed");x.settle();var value=x.inspect();
        assertEquals(2,count(value,"ORIGINAL_EVENT_AND_STORED_LOCAL_RECEIPT_JOINED_NOT_CURRENT_SERVER"));
        assertEquals(7,value.providerClassifiedRows);assertFalse(value.currentServerReadback);
    }
    @Test public void alteredStoredReceiptCannotBorrowValidInboxOrOtherEventAdmission()throws Exception{
        for(String field:new String[]{"content_sha256","generation_id","receipt_assignment_epoch","original_observation"}){
            var x=new Fixture();x.admitted();x.settle();var event=x.event("received");
            event.getJSONObject("admission").put(field,"wrong original receipt");x.putEvent("received",event);
            var value=x.inspect();unresolvedGraph(value);assertEquals(4,value.providerClassifiedRows);
        }
    }
    @Test public void missingReferencedReceivedEventKeepsInboxUnresolvedWithoutNewEventOrResend()throws Exception{
        var x=new Fixture();x.admitted();var store=x.f.old.providerStore.store();var snapshot=store.loadRetained();
        store.commit(snapshot.revision,Map.of(),Set.of(x.key(ProviderEnvelopeCrypto.Domain.EVENT,x.eventId("received"))));
        var value=x.inspect();unresolvedGraph(value);assertEquals(4,value.providerClassifiedRows);
    }
    @Test public void duplicateActionEventAndOrphanAreNeverSelectedOrSilentlyDeduplicated()throws Exception{
        var x=new Fixture();x.admitted();var duplicate=x.event("received");String id="55000000-0000-4000-8000-000000000001";
        duplicate.put("event_id",id);x.f.put(x.key(ProviderEnvelopeCrypto.Domain.EVENT,id),duplicate);
        var value=x.inspect();assertEquals(3,count(value,"DELIVERY_GRAPH_REFERENCE_UNRESOLVED_RETAINED"));assertEquals(4,value.providerClassifiedRows);
    }
    @Test public void changedPayloadOrOriginalObservationDoesNotNormalizeOrBorrowArguments()throws Exception{
        for(boolean body:new boolean[]{true,false}){
            var x=new Fixture();x.admitted();
            if(body){var inbox=x.inbox();inbox.getJSONObject("payload").put("body","changed original body");x.putInbox(inbox);}
            else{var event=x.event("received");event.getJSONObject("original_observation").put("elapsed_realtime_ms",1001);x.putEvent("received",event);}
            var value=x.inspect();assertEquals(4,value.providerClassifiedRows);assertTrue(value.unresolvedRows>0);
        }
    }
    @Test public void inboxAndQuarantineSameIdentityRemainConflictingNotAutomaticallyPromoted()throws Exception{
        var x=new Fixture();x.arrive(null);var original=x.f.record(x.key(ProviderEnvelopeCrypto.Domain.QUARANTINE,x.payload.recordId));
        x.journal.drainQuarantine(x.principal,x.payload.recordId,x.at(NOW));
        x.f.put(x.key(ProviderEnvelopeCrypto.Domain.QUARANTINE,x.payload.recordId),original);
        var value=x.inspect();assertEquals(3,count(value,"DELIVERY_GRAPH_REFERENCE_UNRESOLVED_RETAINED"));assertEquals(4,value.providerClassifiedRows);
    }
    @Test public void extraFieldsBooleanStringsDecimalOrdinalsAndUnknownStatesStayUnresolved()throws Exception{
        for(String field:new String[]{"unknown","navigation_pending","admission_ordinal","audio_state","display_state"}){
            var x=new Fixture();x.admitted();var inbox=x.inbox();inbox.put(field,field.equals("admission_ordinal")?1.5:"true");x.putInbox(inbox);
            var value=x.inspect();assertEquals(4,value.providerClassifiedRows);assertTrue(value.unresolvedRows>0);
        }
    }
    @Test public void savedHistoricalPointOrNullAdmittedBoundsNeverBecomeQualifiedInterval()throws Exception{
        for(int kind=0;kind<3;kind++){
            var x=new Fixture();x.admitted();var inbox=x.inbox();
            if(kind==0)inbox.remove("interval_version");if(kind==1)inbox.put("interval_version","2");
            if(kind==2)inbox.put("admission_bounds",new NativeProviderJournal.Observation(null,1000,7).json());
            x.putInbox(inbox);var value=x.inspect();assertEquals(4,value.providerClassifiedRows);assertTrue(value.unresolvedRows>0);
        }
    }
    @Test public void changedEffectEventEpochActionTargetAndBoundsCannotChangeOriginalGraph()throws Exception{
        for(String field:new String[]{"receipt_assignment_epoch","action","record_id","admission_bounds"}){
            var x=new Fixture();x.admitted();var event=x.event("received");
            event.put(field,field.equals("receipt_assignment_epoch")?7:field.equals("record_id")?"not/a/store/key":"wrong");
            x.putEvent("received",event);var value=x.inspect();assertEquals(4,value.providerClassifiedRows);
        }
    }
    private static String canonical(Instant time) {
        return new java.time.format.DateTimeFormatterBuilder().appendInstant(6).toFormatter().format(time);
    }
    @Test public void compactedFamilySummariesKeepTheirOriginalIdentityAndRetentionWindow()throws Exception{
        var schedule=NativeProviderSchedulePayloadTest.map(NativeProviderSchedulePayloadTest.fixture().getJSONObject("payload"));
        var departure=new TreeMap<>(schedule);
        departure.put("schema",NativeProviderPayload.DEPARTURE_SCHEMA);departure.put("boundary_local","09:46");
        departure.put("source_valid_from","2026-10-08T14:46:00.000000Z");
        departure.put("notification_key","schedule-departure:"+departure.get("service_date")+":"+departure.get("receipt_employee_id")
            +":09:46:projection:"+departure.get("projection_id")+":revision:"+departure.get("source_revision"));
        for(var wire:Arrays.asList(NativeProviderPayloadTest.requiredKind(true),NativeProviderPayloadTest.requiredKind(false),
                  NativeProviderPayloadTest.location(false,false),NativeProviderPayloadTest.location(true,true),schedule,departure)){
            var x=new Fixture(wire);x.terminal();
            String expired=canonical(x.payload.validUntil.plusSeconds(1));
            assertEquals(wire.get("kind")+" display="+x.inbox().get("display_state")+" audio="+x.inbox().get("audio_state")+
                " received="+x.event("received").get("state")+" displayed="+x.event("displayed").get("state")+" pendingNav="+x.inbox().get("navigation_pending"),
                1,x.journal.compactSettledRecords(x.principal,x.at(expired),16));
            var key=x.key(ProviderEnvelopeCrypto.Domain.TOMBSTONE,x.payload.recordId);
            var original=x.f.record(key);
            assertEquals(wire.containsKey("source_reservation_id"),original.has("source_reservation_id"));
            assertEquals(1,count(x.inspect(),"ORIGINAL_COMPACTED_DEDUPE_SUMMARY_LOCAL_ONLY_NO_RECEIPT_OR_EFFECT_AUTHORITY"));
            ProviderRecordStoreTest.failure("custodial_provider_payload_expired",()->x.journal.recordArrival(x.principal,x.payload,x.at(expired)));
            String until=canonical(x.payload.validUntil.plusSeconds(48*3600));
            assertEquals(until,original.getString("dedupe_until"));
            assertEquals(0,x.journal.compactSettledRecords(x.principal,x.at(canonical(x.payload.validUntil.plusSeconds(48*3600-1))),16));
            assertEquals(1,x.journal.compactSettledRecords(x.principal,x.at(until),16));
        }
    }
    @Test public void oldScheduleSummaryWithoutItsDistinctReservationRemainsUnresolvedAndIntact()throws Exception{
        var wire=NativeProviderSchedulePayloadTest.map(NativeProviderSchedulePayloadTest.fixture().getJSONObject("payload"));
        var x=new Fixture(wire);x.terminal();String expired=canonical(x.payload.validUntil.plusSeconds(1));
        x.journal.compactSettledRecords(x.principal,x.at(expired),16);
        var key=x.key(ProviderEnvelopeCrypto.Domain.TOMBSTONE,x.payload.recordId);
        var old=x.f.record(key);old.remove("source_reservation_id");x.f.put(key,old);
        var before=x.f.record(key).toString();
        assertEquals(0,count(x.inspect(),"ORIGINAL_COMPACTED_DEDUPE_SUMMARY_LOCAL_ONLY_NO_RECEIPT_OR_EFFECT_AUTHORITY"));
        ProviderRecordStoreTest.failure("custodial_provider_journal_corrupt_preserved",()->x.journal.recordArrival(x.principal,x.payload,x.at(expired)));
        var sibling=new JSONObject(old.toString());
        String otherId=NativeProviderPrincipal.hash(sibling.getString("generation_id")+"\n"+sibling.getString("receipt_job_id")
            +"\n"+sibling.getString("notification_key"));
        sibling.put("record_id",otherId);
        for(int i=0;i<sibling.getJSONArray("admissions").length();i++)
            sibling.getJSONArray("admissions").getJSONObject(i).put("event_id",java.util.UUID.randomUUID().toString());
        x.f.put(x.key(ProviderEnvelopeCrypto.Domain.TOMBSTONE,otherId),sibling);
        String until=canonical(x.payload.validUntil.plusSeconds(48*3600));
        assertEquals(1,x.journal.compactSettledRecords(x.principal,x.at(until),16));
        assertEquals(0,x.journal.compactSettledRecords(x.principal,x.at(until),16));
        assertEquals(before,x.f.record(key).toString());
    }
    @Test public void originalScheduleSummaryWithMatchingJobStillProvesItsIdentity()throws Exception{
        var wire=NativeProviderSchedulePayloadTest.map(NativeProviderSchedulePayloadTest.fixture().getJSONObject("payload"));
        wire.put("source_reservation_id",wire.get("receipt_job_id"));
        var x=new Fixture(wire);x.terminal();String expired=canonical(x.payload.validUntil.plusSeconds(1));
        x.journal.compactSettledRecords(x.principal,x.at(expired),16);
        var key=x.key(ProviderEnvelopeCrypto.Domain.TOMBSTONE,x.payload.recordId);
        var original=x.f.record(key);original.remove("source_reservation_id");x.f.put(key,original);
        assertEquals(1,count(x.inspect(),"ORIGINAL_COMPACTED_DEDUPE_SUMMARY_LOCAL_ONLY_NO_RECEIPT_OR_EFFECT_AUTHORITY"));
        assertEquals(1,x.journal.compactSettledRecords(x.principal,x.at(canonical(x.payload.validUntil.plusSeconds(48*3600))),16));
    }
    @Test public void unsupportedAndMalformedKeysCannotClassifyCompactedEvidence()throws Exception{
        var principal=new Fixture().principal.json();String employee=principal.getString("employee_id");
        for(String key:new String[]{"future:opaque","message:invalid","event:bad",
                "schedule-ownership:2026-11-31:"+employee+":09:45",
                "schedule-ownership:2026-10-08:"+employee+":09:46",
                "schedule-departure:2026-10-08:"+employee+":09:45:projection:"+employee+":revision:1",
                "schedule-departure:2026-10-08:"+employee+":12:00:projection:"+employee+":revision:-1",
                "location-visit:2026-09-24:"+employee+":due_soon:20260924130000123456:1:projection:"+employee}){
            assertThrows(Exception.class,()->NativeProviderPayload.requireRetainedNotificationKey(key,principal));
        }
    }
    @Test public void reducedTombstoneIsRetainedButDoesNotRecreateMissingPayloadOrCompleteReceiptBodies()throws Exception{
        var x=new Fixture();x.terminal();assertEquals(1,x.journal.compactSettledRecords(x.principal,x.at("2026-09-24T19:00:00.000000Z"),16));
        var value=x.inspect();assertEquals(1,count(value,"ORIGINAL_COMPACTED_DEDUPE_SUMMARY_LOCAL_ONLY_NO_RECEIPT_OR_EFFECT_AUTHORITY"));
        assertEquals(5,value.providerClassifiedRows);assertTrue(value.unresolvedRows>0);assertFalse(value.keyRemovalAllowed);
    }
    @Test public void malformedTombstoneDoesNotShortenDedupeOrDeleteAnyOriginalCapturedRow()throws Exception{
        var x=new Fixture();x.terminal();x.journal.compactSettledRecords(x.principal,x.at("2026-09-24T19:00:00.000000Z"),16);
        var key=x.key(ProviderEnvelopeCrypto.Domain.TOMBSTONE,x.payload.recordId);var tomb=x.f.record(key);tomb.put("dedupe_until",tomb.get("valid_until"));x.f.put(key,tomb);
        // The malformed original also makes its graph ambiguous. It stays
        // retained under the stronger graph disposition, never compacted.
        var value=x.inspect();assertEquals(1,count(value,"DELIVERY_GRAPH_REFERENCE_UNRESOLVED_RETAINED"));assertEquals(4,value.providerClassifiedRows);
    }
}
