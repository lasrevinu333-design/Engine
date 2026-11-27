import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import test from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import {fileURLToPath} from 'node:url';
import {
  acquireCustodialCallbackReference, verifyCustodialCallbackReferenceInputs
} from '../mobile/scripts/custodial-callback-reference-admission.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const policyDir = join(root, 'mobile/release-policies');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const git = (repo, ...args) => execFileSync('git', ['--no-replace-objects', '-C', repo, ...args]);
function source(repo) {
  const [commit, tree] = git(repo, 'rev-parse', 'HEAD', 'HEAD^{tree}').toString().trim().split('\n');
  return {commit, tree};
}

test('the successor preserves the historical policy and binds five reviewed blobs to the same 202 frozen sources', () => {
  const {policy, boundary, policySha256, boundarySha256} = verifyCustodialCallbackReferenceInputs(source(root));
  const oldBytes = readFileSync(join(policyDir, 'custodial-callback-reference-v1.json'));
  const old = JSON.parse(oldBytes);
  assert.equal(hash(oldBytes), 'a3ecf7e0828942c75460586de5156e72980c24cc5c23bd4597a05f52edeeedc2');
  assert.equal(policy.input_qualification.predecessor_policy_sha256, hash(oldBytes));
  assert.equal(hash(readFileSync(join(policyDir,'custodial-callback-reference.json'))), policySha256);
  assert.equal(old.source_boundary_sha256, boundarySha256);
  assert.equal(policy.source_boundary_sha256, boundarySha256);
  assert.equal(policy.evidence_only, true);
  assert.equal(policy.installable, false);
  assert.equal(policy.release_admission, false);
  const names = policy.locked_inputs.map(row => row.path);
  assert.deepEqual(names, old.locked_inputs.map(row => row.path));
  assert.equal(new Set(names).size, 5);
  const anchor = policy.input_qualification.source_commit;
  for (const row of policy.locked_inputs) {
    const blob = git(root, 'cat-file', 'blob', anchor + ':' + row.path);
    assert.equal(blob.length, row.bytes, row.path);
    assert.equal(hash(blob), row.sha256, row.path);
  }
  const changed = policy.locked_inputs.filter((row,i) => row.sha256 !== old.locked_inputs[i].sha256);
  assert.deepEqual(changed.map(row => row.path), ['package.json','package-lock.json','mobile/plugins/custodial-native-vault/android/build.gradle']);
  const frozenRoot = 'mobile/callback-reference-source/';
  const canonical = new Map(git(root,'ls-tree','-r',anchor,'--',frozenRoot).toString().trim().split('\n').map(line => {
    const [entry,path] = line.split('\t');
    const [mode,type,objectId] = entry.split(' ');
    assert.equal(mode,'100644');
    assert.equal(type,'blob');
    return [path,objectId];
  }));
  const counts = {};
  assert.equal(canonical.size, 202);
  for (const row of boundary.source_files) {
    const name = frozenRoot + row.family + '/' + row.name;
    const bytes = readFileSync(join(root,name));
    const objectId = createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    assert.equal(canonical.get(name),objectId,name);
    assert.ok(canonical.delete(name),name);
    assert.equal(bytes.length, row.bytes);
    assert.equal(hash(bytes), row.sha256);
    assert.equal(row.original_source.sha256, row.sha256);
    assert.equal(row.frozen.sha256, row.sha256);
    assert.equal(row.original_source.bytes, row.bytes);
    assert.equal(row.frozen.bytes, row.bytes);
    counts[row.family] = (counts[row.family] ?? 0) + 1;
  }
  assert.equal(canonical.size, 0);
  assert.deepEqual(counts, {vault:185, local:12, firebase:5});
  const pkg = JSON.parse(readFileSync(join(root,'package.json')));
  const {packages} = JSON.parse(readFileSync(join(root,'package-lock.json')));
  assert.equal(pkg.engines.node, policy.toolchain.node);
  assert.equal(packages[''].engines.node, pkg.engines.node);
  assert.equal(packages['node_modules/@capacitor/local-notifications'].version, '8.2.1');
  assert.equal(packages['node_modules/@capacitor-firebase/messaging'].version, '8.3.0');
});

test('every reviewed lock rejects drift on disk and in the selected commit independently', t => {
  const {policy} = verifyCustodialCallbackReferenceInputs(source(root));
  const fixture = mkdtempSync(join(tmpdir(),'custodial-reference-inputs-'));
  t.after(() => rmSync(fixture,{recursive:true, force:true}));
  git(fixture,'init','--quiet');
  const commit = () => git(fixture,'-c','user.name=Fixture','-c','user.email=fixture@invalid',
                            '-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null','commit','--quiet','-m','fixture');
  for (const {path} of policy.locked_inputs) {
    mkdirSync(dirname(join(fixture,path)),{recursive:true});
    writeFileSync(join(fixture,path), readFileSync(join(root,path)));
  }
  git(fixture,'add','--','.');
  commit();
  const original = source(fixture);
  verifyCustodialCallbackReferenceInputs(original,fixture);
  assert.throws(() => verifyCustodialCallbackReferenceInputs({...original,tree:'0'.repeat(40)},fixture), /selected Git commit\/tree/);
  assert.throws(() => verifyCustodialCallbackReferenceInputs({...original,commit:'HEAD'},fixture), /invalid selected Git source/);
  for (const {path} of policy.locked_inputs) {
    const file = join(fixture,path);
    const bytes = readFileSync(file);
    const changed = Buffer.from(bytes);
    changed[0] ^= 1;
    writeFileSync(file,changed);
    assert.throws(() => verifyCustodialCallbackReferenceInputs(original,fixture), /Source hash/);
    writeFileSync(file,bytes.subarray(1));
    assert.throws(() => verifyCustodialCallbackReferenceInputs(original,fixture), /Source hash/);
    git(fixture,'add','--',path);
    commit();
    writeFileSync(file,bytes);
    assert.throws(() => verifyCustodialCallbackReferenceInputs(source(fixture),fixture), /locked compilation input/);
    assert.throws(() => verifyCustodialCallbackReferenceInputs(original,fixture), /selected Git commit\/tree/);
    git(fixture,'reset','--quiet','--hard',original.commit);
  }
});

test('source results are not forward review tickets and the prior policy cannot admit new evidence', async () => {
  const result = verifyCustodialCallbackReferenceInputs(source(root));
  const input = {buildId:'a'.repeat(24),token:'x'.repeat(16),forwardBuild:result,
                 profile:'full-system',policySha256:'b'.repeat(64)};
  await assert.rejects(acquireCustodialCallbackReference(input), /not loaded from independently pinned reviewed bytes/);
  await assert.rejects(acquireCustodialCallbackReference({...input,
    referencePolicySha256:result.policy.input_qualification.predecessor_policy_sha256}), /acquisition input/);
});

test('release acceptance recognizes only the original and reviewed policy with their corresponding ordered five locks', () => {
  const {policy,policySha256,boundarySha256} = verifyCustodialCallbackReferenceInputs(source(root));
  const oldBytes = readFileSync(join(policyDir,'custodial-callback-reference-v1.json'));
  const schema = JSON.parse(readFileSync(join(root,'mobile/scripts/custodial-android-release-acceptance.schema.json')));
  const compiler = new Ajv2020({strict:true});
  addFormats(compiler,['date-time']);
  compiler.addSchema(schema);
  const validate = compiler.getSchema(schema.$id+'#/$defs/callbackReferenceEvidence');
  const fakeHash = 'a'.repeat(64);
  const date = '2026-11-27T00:00:00Z';
  const fields = schema.$defs.callbackReferenceEvidence.properties;
  const sigFields = fields.signature.properties;
  const evidence = {
    schema_version:1,kind:fields.kind.const,evidence_only:true,installable:false,release_admission:false,
    source:{...source(root),ref:'refs/heads/fixture'},version_code:57,profile:fields.profile.const,
    policy_sha256:fakeHash,reference_policy_sha256:policySha256,source_boundary_sha256:boundarySha256,
    provider_build:{
      build_id:'a'.repeat(24),app_id:policy.app_id,commit:source(root).commit,branch:'fixture',index:1,
      workflow:policy.workflow,instance_type:policy.instance_type,created_at:date,started_at:date,finished_at:date,
      artifacts:[{name:'fixture.apk',type:'apk',size:1},{name:'fixture.zip',type:'bundle',size:1}]
    },
    apk_sha256:fakeHash,apk_bytes:1,manifest_sha256:fakeHash,
    toolchain:{schema_version:1,codemagic_xcode_image:'26.2',android_build_tools_version:'35.0.1',
      toolchain_policy_sha256:fakeHash,files_sha256:{fixture:fakeHash}},
    locked_inputs:policy.locked_inputs,
    signature:{verified:true,certificate_sha256:sigFields.certificate_sha256.const,
      public_key_sha256:sigFields.public_key_sha256.const,stdout_sha256:fakeHash},
    provider_configuration_source_sha256:fields.provider_configuration_source_sha256.const,
    metadata_before_sha256:fakeHash,metadata_after_sha256:fakeHash
  };
  assert.ok(validate(evidence),JSON.stringify(validate.errors));
  const prior = {...evidence,reference_policy_sha256:hash(oldBytes),locked_inputs:JSON.parse(oldBytes).locked_inputs};
  assert.ok(validate(prior),JSON.stringify(validate.errors));
  assert.equal(validate({...evidence,locked_inputs:prior.locked_inputs}),false);
  assert.equal(validate({...prior,locked_inputs:evidence.locked_inputs}),false);
  assert.equal(validate({...evidence,reference_policy_sha256:fakeHash}),false);
  assert.equal(validate({...evidence,locked_inputs:[...policy.locked_inputs].reverse()}),false);
});
