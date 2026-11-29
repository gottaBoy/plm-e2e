import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  assertDocumentationInputsUnchanged, loadDocumentationReleaseSet, validateDocumentationReleaseSet,
} from '../tests/current-api-documentation-release-contract.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const digest = 'a'.repeat(64);
const reference = name => ({ path: `.artifacts/owned-release/${name}.private.json`, sha256: digest });
const runtime = { id: '1'.repeat(64), image: `sha256:${'2'.repeat(64)}`,
  status: 'running', startedAt: '2026-11-29T00:00:00.000Z', restartCount: 0 };
function engine(files, releaseSha256 = digest) {
  const targets = Object.fromEntries(['host', 'container'].map(scope => [scope,
    files.map(file => ({ path: file.path, candidate: { sha256: file.sha256, bytes: file.bytes } }))]));
  const plan = { contract: 'api-documentation-exact-install-v1', status: 'PREPARED-NOT-APPLIED',
    epoch: 'owned-epoch', releaseSha256, targets, runtime };
  const apply = { contract: 'api-documentation-exact-apply-v1',
    status: 'APPLIED-STATIC-DOCUMENTATION-NATIVE-ACCEPTANCE-PENDING', planSha256: digest,
    epoch: plan.epoch, releaseSha256, parentAcceptance: false, transportErrors: [], recovery: [],
    ledger: ['host', 'container'].flatMap(scope => files.map(file => ({
      scope, path: file.path, installed: true, restoring: false, staged: { sha256: file.sha256, bytes: file.bytes },
    }))) };
  return { plan, apply };
}
function fixture() {
  const input = { contract: 'current-native-api-documentation-inputs-v1', parentAcceptance: false,
    documents: { plan: reference('doc-plan'), apply: reference('doc-apply'), candidate: reference('doc-release') },
    rootFix: { plan: reference('root-plan'), apply: reference('root-apply'), candidate: reference('root-candidate') },
    layout: { plan: reference('layout-plan'), apply: reference('layout-apply') } };
  const files = [
    'static/js/model/entities/idea-legacy.js',
    'extras/js/@ibiz-template/vue3-util/index.system.min.js',
    'extras/js/@ibiz-template/runtime/lifecycle-529c247dced450f2/index.system.min.js',
  ].map(path => ({ path, sha256: digest, bytes: 7 }));
  const docFiles = [{ path: 'index.html', sha256: digest, bytes: 7 }];
  const docEngine = engine(docFiles);
  docEngine.plan.prefix = '/ibizplm-plmweb/doc/';
  const rootEngine = engine(files);
  rootEngine.plan.releaseDirectory = '/owned/candidate';
  const enginePlanSha256 = hash(json(rootEngine.plan));
  rootEngine.apply.planSha256 = enginePlanSha256;
  const layoutFiles = [
    { path: `static/css/plm-development-layout-${digest.slice(0, 16)}.css`, sha256: digest, bytes: 7 },
    { path: 'index.html', sha256: digest, bytes: 7 },
  ];
  return { input,
    documents: { ...docEngine, candidate: { contract: 'existing-api-documentation-release-v1',
      status: 'PREPARED-NOT-PUBLISHED',
      parentAcceptance: { B03: false, L03: false, actualHostUI: false, apiExecution: false, pending: ['native acceptance'] },
      prefix: docEngine.plan.prefix, runtime,
      candidate: { files: docFiles, generated: { manifest: { dtoCoverage: { openObjectSchemas: 2 }, runtimeAcceptance: false } } } } },
    rootFix: { plan: { contract: 'plm-idea-create-three-asset-deployment-v1',
      status: 'PREPARED-NOT-APPLIED', epoch: rootEngine.plan.epoch, candidate: '/owned/candidate', candidateSha256: digest,
      enginePlan: rootEngine.plan, enginePlanSha256, functionalAcceptance: false },
    apply: { contract: 'plm-idea-create-three-asset-apply-v1',
      status: 'APPLIED-THREE-ASSET-ROOT-FIX-NATIVE-ACCEPTANCE-PENDING', planSha256: digest,
      epoch: rootEngine.plan.epoch, candidateSha256: digest, functionalAcceptance: false,
      filesystemCompareAndSwapClaimed: false, startupInputEquivalence: false, wholeReleaseAccepted: false,
      engine: rootEngine.apply },
    candidate: { contract: 'plm-idea-create-root-fix-three-asset-v1',
      status: 'PREPARED-NOT-PUBLISHED', functionalAcceptance: false, files, runtime } },
    layout: { plan: { contract: 'plm-language-runtime-deployment-v1', status: 'PREPARED-NOT-APPLIED',
      epoch: 'layout-epoch', manifestSha256: digest, files: layoutFiles,
      developmentLayoutApproval: { contract: 'plm-development-layout-candidate-v1', manifestSha256: digest } },
    apply: { contract: 'plm-language-runtime-apply-v1', status: 'APPLIED-STATIC-BUSINESS-ACCEPTANCE-PENDING',
      planSha256: digest, epoch: 'layout-epoch', manifestSha256: digest, functionalAcceptance: false,
      transportErrors: [], recovery: [], mutations: ['host', 'container'].flatMap(scope => layoutFiles.map(file =>
        ({ ...file, scope, exists: true }))) } } };
}

test('exact current documentation, three-asset and layout receipts retain independent pending acceptance gates', () => {
  const value = fixture();
  const result = validateDocumentationReleaseSet(value);
  assert.equal(result.assetPaths.length, 3);
  assert.equal(result.css.path, value.layout.plan.files[0].path);
});

test('failed, partial, recovered, duplicate or fabricated apply receipts cannot authorize native acceptance', () => {
  for (const change of [
    value => { value.documents.apply.status = 'PASS'; },
    value => { value.documents.apply.transportErrors.push({ failure: 'lost response' }); },
    value => { value.documents.apply.recovery.push({ finalBytesVerified: true }); },
    value => { value.documents.apply.parentAcceptance = true; },
    value => { value.documents.apply.ledger[0].installed = 'true'; },
    value => { value.documents.apply.ledger[0].restoring = true; },
    value => { value.documents.apply.ledger[0].staged.bytes++; },
    value => { value.documents.apply.ledger[1] = structuredClone(value.documents.apply.ledger[0]); },
    value => { value.documents.apply.error = 'hidden'; },
    value => { value.rootFix.apply.engine.ledger.pop(); },
    value => { value.rootFix.apply.status = 'FAILED-TRANSPORT-WITH-VERIFIED-FINAL-STATE'; },
    value => { value.rootFix.apply.engine.transportErrors.push({ failure: 'lost response' }); },
    value => { value.rootFix.apply.candidateSha256 = 'b'.repeat(64); },
    value => { value.rootFix.candidate.files[0].sha256 = 'b'.repeat(64); },
    value => { value.rootFix.candidate.files[0].path = '../fake'; },
    value => { value.rootFix.plan.enginePlan.epoch = 'different'; },
    value => { value.layout.apply.mutations[0].sha256 = 'b'.repeat(64); },
    value => { value.layout.apply.mutations.push(structuredClone(value.layout.apply.mutations[0])); },
    value => { value.input.ignoreErrors = true; },
    value => { value.input.rootFix.fake = reference('fake'); },
  ]) {
    const value = fixture();
    change(value);
    assert.throws(() => validateDocumentationReleaseSet(value));
  }
});

test('the input loader refuses unpinned, public, symlinked and wrong-hash files before release IO', () => {
  assert.throws(() => loadDocumentationReleaseSet('/tmp/fake.private.json', digest));
  assert.throws(() => loadDocumentationReleaseSet('.artifacts/fake.private.json', digest));
  assert.throws(() => loadDocumentationReleaseSet('/tmp/fake.private.json', 'unknown'));
  const artifacts = path.resolve(import.meta.dirname, '../../.artifacts');
  const directory = fs.mkdtempSync(path.join(artifacts, 'documentation-input-negative-'));
  try {
    const file = path.join(directory, 'input.private.json');
    fs.writeFileSync(file, json(fixture().input), { mode: 0o644, flag: 'wx' });
    assert.throws(() => loadDocumentationReleaseSet(file, hash(fs.readFileSync(file))));
    fs.chmodSync(file, 0o600);
    assert.throws(() => loadDocumentationReleaseSet(file, 'b'.repeat(64)), /hash mismatch/);
    const link = path.join(directory, 'link.private.json');
    fs.symlinkSync(file, link);
    assert.throws(() => loadDocumentationReleaseSet(link, hash(fs.readFileSync(file))), /symlinks/);
  } finally { fs.rmSync(directory, { recursive: true }); }
});

test('post-run receipt and source drift is rejected even when the browser work already finished', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'documentation-input-drift-'));
  try {
    const file = path.join(directory, 'source.mjs');
    fs.writeFileSync(file, 'original');
    const loaded = { bindings: [{ path: file, sha256: hash('original') }], sourceBindings: [] };
    assertDocumentationInputsUnchanged(loaded);
    fs.writeFileSync(file, 'changed');
    assert.throws(() => assertDocumentationInputsUnchanged(loaded), /changed during run/);
  } finally { fs.rmSync(directory, { recursive: true }); }
});

test('the native spec uses normal entry, exact served bytes, both open DTOs and unchanged raw error and cleanup gates', () => {
  const source = fs.readFileSync(path.resolve(import.meta.dirname, '../tests/current-api-documentation.spec.ts'), 'utf8');
  for (const required of ['loadDocumentationReleaseSet', 'assertDocumentationInputsUnchanged',
    'served-release-before-native-flow', 'served-release-after-native-flow', 'normal-login',
    'native-menu-iframe', 'native-refresh', 'native-deep-link', 'nativeOpenDtoDocuments',
    'idea_def_group_common_dto', 'view_theme_setting_usr1014979662dto',
    'Anonymous documented resource access must be refused', 'notificationCleanup']) assert.ok(source.includes(required));
  assert.equal(/force:\s*true|page\.route|context\.route|setExtraHTTPHeaders/.test(source), false);
  assert.equal(source.includes('api-documentation-install-apply-20261126-r2'), false);
});
