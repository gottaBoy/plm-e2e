import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const workspace = [process.cwd(), path.resolve(process.cwd(), '..')].find(directory =>
  fs.existsSync(path.join(directory, 'plm-e2e/package.json')) &&
  fs.existsSync(path.join(directory, 'plm/model/PSSYSTEM.json')));
assert.ok(workspace, 'Run the documentation release contract within the workspace or plm-e2e');
const artifacts = path.join(workspace, '.artifacts');
const sha = value => createHash('sha256').update(value).digest('hex');
const json = value => `${JSON.stringify(value, null, 2)}\n`;
const assetPaths = [
  'static/js/model/entities/idea-legacy.js',
  'extras/js/@ibiz-template/vue3-util/index.system.min.js',
  'extras/js/@ibiz-template/runtime/lifecycle-529c247dced450f2/index.system.min.js',
];
const hashPattern = /^[a-f0-9]{64}$/;
const safe = value => {
  assert.ok(typeof value === 'string' && value && !path.isAbsolute(value) &&
    !/[\\%\0]/.test(value) && value.split('/').every(part => part && part !== '.' && part !== '..'));
  return value;
};
function read(file, privateFile = false) {
  assert.equal(fs.realpathSync(file), path.resolve(file), 'Release inputs cannot traverse symlinks');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(fd);
    assert.ok(before.isFile() && before.nlink === 1 && before.size < 64 * 1024 * 1024);
    if (privateFile) assert.ok(before.uid === process.geteuid() && (before.mode & 0o077) === 0);
    const bytes = fs.readFileSync(fd);
    for (const after of [fs.fstatSync(fd), fs.lstatSync(file)]) {
      for (const key of ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs']) assert.equal(after[key], before[key]);
    }
    return bytes;
  } finally { fs.closeSync(fd); }
}
function exactKeys(value, keys) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  assert.deepEqual(Object.keys(value).sort(), [...keys].sort(), 'Unknown or missing release input');
}
function validateRows(rows) {
  assert.ok(Array.isArray(rows) && rows.length > 0);
  assert.equal(new Set(rows.map(row => safe(row.path))).size, rows.length, 'Duplicate file path');
  for (const row of rows) {
    assert.match(row.sha256, hashPattern);
    assert.ok(Number.isSafeInteger(row.bytes) && row.bytes >= 0);
  }
}
function validateEngine(plan, apply, planSha256) {
  assert.equal(plan.contract, 'api-documentation-exact-install-v1');
  assert.equal(plan.status, 'PREPARED-NOT-APPLIED');
  assert.equal(apply.contract, 'api-documentation-exact-apply-v1');
  assert.equal(apply.status, 'APPLIED-STATIC-DOCUMENTATION-NATIVE-ACCEPTANCE-PENDING');
  assert.equal(apply.planSha256, planSha256);
  assert.equal(apply.epoch, plan.epoch);
  assert.equal(apply.releaseSha256, plan.releaseSha256);
  assert.equal(apply.error, undefined);
  assert.equal(apply.parentAcceptance, false);
  assert.deepEqual(apply.transportErrors, []);
  assert.deepEqual(apply.recovery, []);
  const targets = ['host', 'container'].flatMap(scope => plan.targets[scope].map(row => ({ ...row, scope })));
  assert.equal(apply.ledger.length, targets.length);
  assert.equal(new Set(targets.map(row => `${row.scope}/${safe(row.path)}`)).size, targets.length);
  for (const target of targets) {
    const rows = apply.ledger.filter(row => row.scope === target.scope && row.path === target.path);
    assert.equal(rows.length, 1, 'Each exact target needs one install record');
    assert.equal(rows[0].installed, true);
    assert.equal(rows[0].restoring, false);
    assert.equal(rows[0].staged.sha256, target.candidate.sha256);
    assert.equal(rows[0].staged.bytes, target.candidate.bytes);
  }
}

export function validateDocumentationReleaseSet(value) {
  const { input, documents, rootFix, layout } = value;
  assert.equal(input.contract, 'current-native-api-documentation-inputs-v1');
  assert.equal(input.parentAcceptance, false);
  exactKeys(input, ['contract', 'documents', 'rootFix', 'layout', 'parentAcceptance']);
  for (const key of ['documents', 'rootFix']) exactKeys(input[key], ['plan', 'apply', 'candidate']);
  exactKeys(input.layout, ['plan', 'apply']);
  const { plan: docPlan, apply: docApply, candidate: docCandidate } = documents;
  validateEngine(docPlan, docApply, input.documents.plan.sha256);
  assert.equal(docPlan.prefix, '/ibizplm-plmweb/doc/');
  assert.equal(docCandidate.contract, 'existing-api-documentation-release-v1');
  assert.equal(docCandidate.status, 'PREPARED-NOT-PUBLISHED');
  for (const key of ['B03', 'L03', 'actualHostUI', 'apiExecution']) {
    assert.equal(docCandidate.parentAcceptance[key], false);
  }
  assert.ok(Array.isArray(docCandidate.parentAcceptance.pending) && docCandidate.parentAcceptance.pending.length > 0);
  assert.equal(docCandidate.prefix, docPlan.prefix);
  assert.match(docCandidate.runtime.id, /^[a-f0-9]{64}$/);
  assert.match(docCandidate.runtime.image, /^sha256:[a-f0-9]{64}$/);
  assert.equal(docCandidate.runtime.status, 'running');
  assert.ok(Number.isFinite(Date.parse(docCandidate.runtime.startedAt)));
  assert.ok(Number.isSafeInteger(docCandidate.runtime.restartCount) && docCandidate.runtime.restartCount >= 0);
  assert.equal(docPlan.releaseSha256, input.documents.candidate.sha256);
  assert.deepEqual(docPlan.runtime, docCandidate.runtime);
  validateRows(docCandidate.candidate.files);
  const docFiles = new Map(docCandidate.candidate.files.map(row => [row.path, row]));
  for (const scope of ['host', 'container']) for (const row of docPlan.targets[scope]) {
    const candidate = docFiles.get(row.path);
    assert.ok(candidate);
    assert.equal(row.candidate.sha256, candidate.sha256);
    assert.equal(row.candidate.bytes, candidate.bytes);
  }
  assert.equal(docCandidate.candidate.generated.manifest.dtoCoverage.openObjectSchemas, 2);
  assert.equal(docCandidate.candidate.generated.manifest.runtimeAcceptance, false);

  const { plan, apply, candidate } = rootFix;
  assert.equal(plan.contract, 'plm-idea-create-three-asset-deployment-v1');
  assert.equal(plan.status, 'PREPARED-NOT-APPLIED');
  assert.equal(apply.contract, 'plm-idea-create-three-asset-apply-v1');
  assert.equal(apply.status, 'APPLIED-THREE-ASSET-ROOT-FIX-NATIVE-ACCEPTANCE-PENDING');
  assert.equal(apply.error, undefined);
  assert.equal(apply.planSha256, input.rootFix.plan.sha256);
  assert.equal(apply.epoch, plan.epoch);
  assert.equal(apply.candidateSha256, input.rootFix.candidate.sha256);
  assert.equal(plan.candidateSha256, input.rootFix.candidate.sha256);
  assert.equal(sha(json(plan.enginePlan)), plan.enginePlanSha256);
  assert.equal(plan.enginePlan.epoch, plan.epoch);
  assert.equal(plan.enginePlan.releaseDirectory, plan.candidate);
  validateEngine(plan.enginePlan, apply.engine, plan.enginePlanSha256);
  assert.equal(plan.enginePlan.releaseSha256, input.rootFix.candidate.sha256);
  assert.equal(candidate.contract, 'plm-idea-create-root-fix-three-asset-v1');
  assert.equal(candidate.status, 'PREPARED-NOT-PUBLISHED');
  for (const object of [plan, apply, candidate]) {
    assert.equal(object.functionalAcceptance, false);
    assert.equal(object.rootIndexChanged ?? false, false);
    assert.equal(object.importMapChanged ?? false, false);
  }
  assert.equal(apply.wholeReleaseAccepted, false);
  assert.equal(apply.startupInputEquivalence, false);
  assert.equal(apply.filesystemCompareAndSwapClaimed, false);
  validateRows(candidate.files);
  assert.deepEqual(candidate.files.map(row => row.path).sort(), [...assetPaths].sort());
  for (const scope of ['host', 'container']) {
    assert.deepEqual(plan.enginePlan.targets[scope].map(row => row.path).sort(), [...assetPaths].sort());
    for (const file of candidate.files) {
      const target = plan.enginePlan.targets[scope].find(row => row.path === file.path);
      assert.equal(target.candidate.sha256, file.sha256);
      assert.equal(target.candidate.bytes, file.bytes);
    }
  }
  assert.deepEqual(plan.enginePlan.runtime, candidate.runtime);
  assert.deepEqual(candidate.runtime, docCandidate.runtime);

  const { plan: layoutPlan, apply: layoutApply } = layout;
  assert.equal(layoutPlan.contract, 'plm-language-runtime-deployment-v1');
  assert.equal(layoutPlan.status, 'PREPARED-NOT-APPLIED');
  assert.equal(layoutPlan.developmentLayoutApproval.contract, 'plm-development-layout-candidate-v1');
  assert.equal(layoutApply.contract, 'plm-language-runtime-apply-v1');
  assert.equal(layoutApply.status, 'APPLIED-STATIC-BUSINESS-ACCEPTANCE-PENDING');
  assert.equal(layoutApply.planSha256, input.layout.plan.sha256);
  assert.equal(layoutApply.epoch, layoutPlan.epoch);
  assert.equal(layoutApply.manifestSha256, layoutPlan.manifestSha256);
  assert.equal(layoutApply.manifestSha256, layoutPlan.developmentLayoutApproval.manifestSha256);
  assert.equal(layoutApply.error, undefined);
  assert.equal(layoutApply.functionalAcceptance, false);
  assert.deepEqual(layoutApply.recovery, []);
  assert.deepEqual(layoutApply.transportErrors, []);
  validateRows(layoutPlan.files);
  assert.equal(layoutPlan.files.length, 2);
  const css = layoutPlan.files.find(row => /^static\/css\/plm-development-layout-[a-f0-9]{16}\.css$/.test(row.path));
  assert.ok(css);
  assert.equal(css.path, `static/css/plm-development-layout-${css.sha256.slice(0, 16)}.css`);
  assert.ok(layoutPlan.files.some(row => row.path === 'index.html'));
  assert.equal(layoutApply.mutations.length, 4);
  for (const scope of ['host', 'container']) for (const file of layoutPlan.files) {
    const rows = layoutApply.mutations.filter(row => row.scope === scope && row.path === file.path);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].exists, true);
    assert.equal(rows[0].sha256, file.sha256);
    assert.equal(rows[0].bytes, file.bytes);
  }
  return { css, assetPaths, runtime: candidate.runtime };
}

export function loadDocumentationReleaseSet(filename, expectedSha256) {
  assert.ok(path.isAbsolute(filename ?? ''));
  assert.ok(filename.startsWith(`${artifacts}/`));
  assert.match(expectedSha256 ?? '', hashPattern);
  const bindings = [];
  const load = (reference, privateFile = true) => {
    exactKeys(reference, ['path', 'sha256']);
    assert.match(reference.sha256, hashPattern);
    const absolute = path.resolve(workspace, reference.path);
    assert.ok(absolute.startsWith(`${artifacts}/`), 'Receipt must remain in the private artifact tree');
    const bytes = read(absolute, privateFile);
    assert.equal(sha(bytes), reference.sha256, 'Exact release input hash mismatch');
    bindings.push({ path: absolute, sha256: reference.sha256 });
    return JSON.parse(bytes);
  };
  const input = load({ path: filename, sha256: expectedSha256 });
  const loaded = { input, ...Object.fromEntries(['documents', 'rootFix', 'layout'].map(kind =>
    [kind, Object.fromEntries(Object.entries(input[kind]).map(([name, reference]) => [name, load(reference)]))])) };
  const validated = validateDocumentationReleaseSet(loaded);
  assert.equal(path.dirname(path.resolve(workspace, input.documents.candidate.path)), loaded.documents.plan.releaseDirectory);
  assert.equal(path.dirname(path.resolve(workspace, input.rootFix.candidate.path)), loaded.rootFix.plan.candidate);
  assert.equal(loaded.documents.candidate.candidate.sourceDirectory,
    path.join(loaded.documents.plan.releaseDirectory, 'source-workspace'));
  assert.equal(loaded.documents.candidate.candidate.payloadDirectory,
    path.join(loaded.documents.plan.releaseDirectory, 'payload/doc'));
  const sourceBindings = new Map();
  const seal = (relative, expected, current = path.join(workspace, safe(relative))) => {
    const bytes = read(current);
    assert.equal(sha(bytes), expected, `Release source drift: ${relative}`);
    sourceBindings.set(current, { path: current, sha256: expected });
    return bytes;
  };
  for (const rows of [loaded.documents.plan.sourceSeal, loaded.rootFix.plan.toolSeal,
    loaded.rootFix.candidate.sources, loaded.layout.plan.sourceSeal]) {
    assert.ok(Array.isArray(rows) && rows.length > 0);
    for (const row of rows) seal(row.path, row.sha256);
  }
  const committedInputsDifferFromWorkingTree = [];
  for (const row of loaded.documents.candidate.candidate.inputs) {
    assert.ok(['plm', 'plm-web', 'plm/backend', 'ibiz-service-hub'].includes(row.repository));
    assert.match(row.revision, /^[a-f0-9]{40}$/);
    const relative = `${row.repository}/${safe(row.path)}`;
    const snapshot = path.join(loaded.documents.candidate.candidate.sourceDirectory, relative);
    const bytes = seal(relative, row.sha256, snapshot);
    assert.equal(bytes.length, row.bytes);
    const committed = execFileSync('git', ['show', `${row.revision}:${row.path}`], {
      cwd: path.join(workspace, row.repository), maxBuffer: 32 * 1024 * 1024, timeout: 15_000,
    });
    assert.equal(sha(committed), row.sha256, 'Committed documentation input drift');
    if (sha(read(path.join(workspace, relative))) !== row.sha256) {
      committedInputsDifferFromWorkingTree.push({ path: relative, committedSha256: row.sha256 });
    }
  }
  for (const file of loaded.rootFix.candidate.files) {
    const payload = path.join(loaded.rootFix.plan.candidate, 'payload', safe(file.path));
    read(payload, true);
    const bytes = seal(file.path, file.sha256, payload);
    assert.equal(bytes.length, file.bytes);
  }
  const servedFiles = new Map();
  const add = (relative, row) => {
    safe(relative);
    const previous = servedFiles.get(relative);
    if (previous) assert.equal(previous.sha256, row.sha256);
    servedFiles.set(relative, { path: relative, sha256: row.sha256, bytes: row.bytes });
  };
  for (const relative of ['index.html', 'script/docsify.js', 'script/aibiz-api-reference.js', 'css/local-theme.css',
    'api-reference/manifest.json', 'api-reference/en/search.json', 'api-reference/zh-CN/search.json',
    ...loaded.documents.plan.targets.container.map(row => row.path)]) {
    const row = loaded.documents.candidate.candidate.files.find(item => item.path === relative);
    assert.ok(row);
    add(`doc/${relative}`, row);
  }
  for (const row of loaded.rootFix.candidate.files) add(row.path, row);
  add(validated.css.path, validated.css);
  const preserved = loaded.rootFix.candidate.preservedEntries.container;
  add('index.html', preserved.index);
  add(preserved.entries.importMap, preserved.importMap);
  return { ...loaded, ...validated, bindings, sourceBindings: [...sourceBindings.values()],
    committedInputsDifferFromWorkingTree, servedFiles: [...servedFiles.values()] };
}

export function assertDocumentationInputsUnchanged(loaded) {
  for (const binding of [...loaded.bindings, ...loaded.sourceBindings]) {
    assert.equal(sha(read(binding.path)), binding.sha256, 'Documentation acceptance input changed during run');
  }
}
