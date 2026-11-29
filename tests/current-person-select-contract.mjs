import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const personSelectPlugin = '@ibiz-template-plm/person-select@0.0.3-alpha.434';
const safeId = /^[A-Za-z0-9_-]{1,100}$/;
const nonce = /^PS-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const personSelectDigest = value => createHash('sha256').update(value).digest('hex');
export const personSelectCanonical = value => Array.isArray(value) ? value.map(personSelectCanonical)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, personSelectCanonical(value[key])])) : value;
export const personSelectSnapshot = value => personSelectDigest(JSON.stringify(personSelectCanonical(value)));
const strictRuntimePaths = Object.freeze([
  'static/js/model/entities/idea-legacy.js',
  'extras/js/@ibiz-template/vue3-util/index.system.min.js',
  'extras/js/@ibiz-template/runtime/lifecycle-529c247dced450f2/index.system.min.js',
]);
const strictRuntimeSources = Object.freeze([
  'plm/model/PSSYSAPPS/plmweb/PSAPPDATAENTITIES/idea.json',
  'plm-web/src/publish/model/entities/idea.ts',
  'plm-web/tools/sync-idea-create-logic.mjs',
  'scripts/prepare-plm-idea-create-runtime-release.mjs',
]);
const hashPattern = /^[a-f0-9]{64}$/;
const excludedSourceNames = new Set(['node_modules', 'dist', 'out', 'es', 'lib', '.git', '.artifacts', 'target']);
const debugRuntimeSha256 = '2aa8572353c0536fd7d5759ce9be96726f91cf07b5a22f340dbcfb22959b5390';

export function validatePersonSelectStrictRuntimeManifest(manifest) {
  assert.equal(manifest.contract, 'plm-idea-create-root-fix-three-asset-v1');
  assert.equal(manifest.status, 'PREPARED-NOT-PUBLISHED');
  assert.deepEqual(manifest.files.map(row => row.path), strictRuntimePaths);
  for (const row of manifest.files) {
    assert.match(row.sha256 ?? '', hashPattern);
    assert.ok(Number.isSafeInteger(row.bytes) && row.bytes > 0);
    assert.notEqual(row.sha256, debugRuntimeSha256, 'The suppressed-debug runtime cannot prove lifecycle acceptance');
  }
  assert.deepEqual(manifest.sources.map(row => row.path), strictRuntimeSources);
  assert.equal(manifest.modelProof.status, 'PASS-ENTIRE-MODEL-ONLY-UNUSED-FORM-REMOVED');
  assert.equal(manifest.modelProof.changedLogic, 'create_and_relation_customer');
  assert.equal(manifest.modelProof.otherModelContentUnchanged, true);
  for (const key of ['nullRecordLifecycle', 'missingAndInheritedRejected', 'invalidValuesRejected',
    'initializerDoesNotInventMissingState']) assert.equal(manifest.compiledBinding[key], true);
  assert.equal(manifest.restoration.status, 'PASS-EXACT-HISTORICAL-STRICT-ERROR-RESTORATION');
  assert.equal(manifest.restoration.originalSha256, manifest.files[2].sha256);
  assert.equal(manifest.historicalRuntime.originalSha256, manifest.files[2].sha256);
  assert.equal(manifest.strictNullProducer.candidateSha256, manifest.files[1].sha256);
  for (const key of ['planSha256', 'reportSha256']) assert.match(manifest.strictNullProducer[key] ?? '', hashPattern);
  for (const row of manifest.sources) {
    assert.match(row.sha256 ?? '', hashPattern);
    assert.ok(Number.isSafeInteger(row.bytes) && row.bytes > 0);
  }
  return manifest;
}

function readStrictRuntimeInput(filename, privateFile = false) {
  assert.equal(fs.realpathSync(filename), filename, 'Strict runtime inputs cannot traverse symlinks');
  const descriptor = fs.openSync(filename, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(descriptor);
    assert.ok(before.isFile() && before.nlink === 1 && before.size < 64 * 1024 * 1024);
    if (privateFile) assert.ok(before.uid === process.geteuid() && (before.mode & 0o077) === 0);
    const bytes = fs.readFileSync(descriptor);
    const after = fs.lstatSync(filename);
    for (const key of ['dev', 'ino', 'size', 'mtimeMs', 'ctimeMs']) assert.equal(after[key], before[key]);
    return bytes;
  } finally { fs.closeSync(descriptor); }
}

function strictSourceInventory(root) {
  const entries = [];
  const visit = (directory, prefix = '') => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (excludedSourceNames.has(entry.name) || entry.name.endsWith('.tsbuildinfo')) continue;
      assert.equal(entry.isSymbolicLink(), false);
      const relative = path.posix.join(prefix, entry.name);
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(filename, relative);
      else {
        assert.equal(entry.isFile(), true);
        const bytes = readStrictRuntimeInput(filename);
        entries.push({ path: relative, bytes: bytes.length, sha256: personSelectDigest(bytes) });
      }
    }
  };
  visit(root);
  return { files: entries.length, bytes: entries.reduce((sum, row) => sum + row.bytes, 0),
    fingerprint: personSelectDigest(`${JSON.stringify(entries, null, 2)}\n`), entries };
}

export function loadPersonSelectStrictRuntimeCandidate({ workspace, manifestPath, manifestSha256 }) {
  assert.ok(path.isAbsolute(manifestPath), 'An absolute private strict runtime manifest is required');
  assert.match(manifestSha256 ?? '', hashPattern);
  const artifacts = path.join(workspace, '.artifacts');
  assert.equal(path.dirname(path.dirname(manifestPath)), artifacts);
  assert.equal(path.basename(manifestPath), 'candidate.private.json');
  const directory = path.dirname(manifestPath);
  const manifestBytes = readStrictRuntimeInput(manifestPath, true);
  assert.equal(personSelectDigest(manifestBytes), manifestSha256, 'Strict runtime manifest hash mismatch');
  const manifest = validatePersonSelectStrictRuntimeManifest(JSON.parse(manifestBytes));
  for (const row of manifest.files) {
    const payload = readStrictRuntimeInput(path.join(directory, 'payload', row.path), true);
    assert.equal(personSelectDigest(payload), row.sha256);
    assert.equal(payload.length, row.bytes);
    if (row.path === strictRuntimePaths[2]) {
      const text = payload.toString('utf8');
      const strict = 'ibiz.log.error(ibiz.i18n.t("runtime.uiLogic.viewLogicInitializationParameter",';
      assert.equal(text.split(strict).length - 1, 1, 'The actual payload must retain strict missing-control errors');
      assert.equal(text.includes('ibiz.log.debug(ibiz.i18n.t("runtime.uiLogic.viewLogicInitializationParameter",'), false);
    }
  }
  const producerDirectory = manifest.strictNullProducer.directory;
  assert.ok(path.isAbsolute(producerDirectory) && path.dirname(producerDirectory) === artifacts);
  const producerInputs = {};
  for (const kind of ['plan', 'report']) {
    const bytes = readStrictRuntimeInput(path.join(producerDirectory, `${kind}.private.json`), true);
    assert.equal(personSelectDigest(bytes), manifest.strictNullProducer[`${kind}Sha256`]);
    producerInputs[kind] = JSON.parse(bytes);
  }
  const plan = producerInputs.plan, producer = producerInputs.report;
  assert.equal(producer.contract, 'plm-vue3-util-strict-null-candidate-v1');
  assert.equal(producer.status, 'PREPARED-DOUBLE-BUILD-STRICT-NULL-NOT-PUBLISHED');
  assert.equal(producer.comparison.bytewise, true);
  assert.equal(producer.candidate.sha256, manifest.files[1].sha256);
  const sources = manifest.sources.map(row => ({ ...row }));
  for (const row of sources) {
    const snapshot = readStrictRuntimeInput(path.join(directory, 'sources', row.path), true);
    assert.equal(personSelectDigest(snapshot), row.sha256);
    assert.equal(snapshot.length, row.bytes);
  }
  const packageRelative = 'ibiz-app-hub/packages/vue3-util';
  assert.ok(plan.source.files > 0);
  assert.deepEqual(strictSourceInventory(path.join(workspace, packageRelative)), plan.source);
  for (const row of plan.source.entries) sources.push({ ...row, path: `${packageRelative}/${row.path}` });
  assert.equal(new Set(sources.map(row => row.path)).size, sources.length);
  const verifySources = () => {
    assert.equal(personSelectDigest(readStrictRuntimeInput(manifestPath, true)), manifestSha256);
    for (const kind of ['plan', 'report']) {
      assert.equal(personSelectDigest(readStrictRuntimeInput(
        path.join(producerDirectory, `${kind}.private.json`), true)),
      manifest.strictNullProducer[`${kind}Sha256`]);
    }
    for (const row of sources) {
      const bytes = readStrictRuntimeInput(path.join(workspace, row.path));
      assert.equal(bytes.length, row.bytes);
      assert.equal(personSelectDigest(bytes), row.sha256, `Strict runtime source drift: ${row.path}`);
    }
    assert.deepEqual(strictSourceInventory(path.join(workspace, packageRelative)), plan.source);
  };
  verifySources();
  return { manifestPath, manifestSha256, files: manifest.files, sources, sourcesVerified: true,
    sourceFingerprint: personSelectSnapshot(sources), verifySources };
}

export function assertPersonSelectStrictRuntimeLoaded(candidate, bindings, assetBaseUrl) {
  assert.ok(candidate?.sourcesVerified === true, 'A verified current-source strict runtime candidate is required');
  candidate.verifySources();
  const eligible = ['observed-browser-response', 'conditional-readback-of-observed-resource'];
  const matched = candidate.files.map(file => {
    assert.notEqual(file.sha256, debugRuntimeSha256);
    const expectedPath = new URL(file.path, assetBaseUrl).pathname;
    const observed = bindings.filter(row => eligible.includes(row.source)
      && decodeURIComponent(row.path ?? '') === expectedPath);
    assert.ok(observed.length > 0, `The browser did not load the strict runtime asset: ${file.path}`);
    assert.ok(observed.every(row => row.sha256 === file.sha256 && row.bytes === file.bytes),
      `A browser loaded stale or suppressed-debug bytes for ${file.path}`);
    return { path: file.path, sha256: file.sha256, bytes: file.bytes, browserObservations: observed.length };
  });
  return { status: 'PASS-LOADED-STRICT-ERROR-RUNTIME', manifestPath: candidate.manifestPath,
    manifestSha256: candidate.manifestSha256, completeCurrentSourceBound: true,
    sourceFingerprint: candidate.sourceFingerprint, files: matched };
}

export function readPersonSelectPrivateJson(filename) {
  const stat = fs.lstatSync(filename);
  assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.uid === process.geteuid() && (stat.mode & 0o077) === 0,
    'An owned, private, regular fixture or credential file is required');
  return JSON.parse(fs.readFileSync(filename, 'utf8'));
}

export function validatePersonSelectScope(scope) {
  assert.match(scope.marker ?? '', nonce);
  assert.match(scope.productId ?? '', safeId);
  assert.equal(scope.title, `${scope.marker} 需求🙂 e\u0301 ' " \\`);
  assert.ok(Array.isArray(scope.actorIds) && scope.actorIds.length > 0);
  scope.actorIds.forEach(id => assert.match(id, safeId));
  assert.ok(Number.isFinite(Date.parse(scope.startedAt)));
  if (scope.ideaId !== undefined) assert.match(scope.ideaId, safeId);
  return scope;
}

export function validatePersonSelectIdea(row, scope) {
  validatePersonSelectScope(scope);
  assert.ok(row && typeof row === 'object' && !Array.isArray(row));
  assert.match(row.id ?? '', safeId);
  if (scope.ideaId) assert.equal(row.id, scope.ideaId, 'The exact created idea ID is required');
  assert.equal(row.product_id, scope.productId);
  assert.equal(row.title, scope.title, 'A prefix or partial nonce cannot authorize deletion');
  assert.ok(scope.actorIds.includes(row.create_man), 'The idea must have the normal creating actor');
  return row;
}

export function personSelectIdeaProjection(row) {
  return Object.fromEntries(['id', 'product_id', 'title', 'assignee_id', 'assignee_name', 'state',
    'cur_version_id', 'create_man', 'update_man', 'update_time', 'is_archived', 'is_deleted']
    .map(key => [key, row[key] ?? null]));
}

export function choosePersonSelectAssignee(rows, members, actorIds, originalAssigneeId, configuredIds) {
  assert.ok(Array.isArray(rows) && Array.isArray(members));
  assert.ok(Array.isArray(actorIds) && actorIds.length > 0);
  actorIds.forEach(id => assert.match(id, safeId));
  const target = rows.find(member => member.user_id !== (originalAssigneeId ?? null)
    && !actorIds.includes(member.user_id) && configuredIds.includes(member.user_id)
    && typeof member.name === 'string' && member.name
    && rows.filter(item => item.name === member.name).length === 1
    && members.some(item => item.user_id === member.user_id && item.name === member.name));
  assert.ok(target?.user_id, 'A real visible configured member other than the acting user is required');
  assert.match(target.user_id, safeId);
  return target;
}

export function validatePersonSelectNotificationTemplates(system, assigneeLogic) {
  const rules = [
    ['idea_assignee', '给你分配了需求'],
    ['idea_assignee_onchange', '变更了需求的负责人'],
    ['idea_assignee_cancel', '取消分配了需求'],
  ];
  const result = {};
  for (const [code, expectedEvent] of rules) {
    const found = system.getAllPSSysMsgTempls.filter(row => row.codeName === code);
    assert.equal(found.length, 1);
    const source = found[0];
    assert.equal(source.contentType, 'HTML');
    assert.equal(source.dynaModelFilePath, `PSMODULES/ProdMgmt/PSSYSMSGTEMPLS/${code}.json`);
    for (const value of [expectedEvent, '${(data.title)?html}', '${(data.show_identifier)?html}',
      '${(data.update_mantext)?html}', '${(data.product_name)?html}']) {
      assert.ok(source.content.includes(value), 'The declared source event and object fields are required');
    }
    assert.equal(source.content.includes('${data.title}'), false);
    assert.equal((source.content.match(/\?html}/g) ?? []).length, 7);
    for (const field of ['taskUrl', 'mobTaskUrl']) {
      assert.equal(typeof source[field], 'string');
      assert.ok(source[field].includes('"idea":"${data.id}"')
        && source[field].includes('"product":"${data.product_id}"'));
    }
    result[code] = Object.freeze({ ...source, expectedEvent });
  }
  assert.equal(assigneeLogic.codeName, 'assignee_onchange');
  const notify = assigneeLogic.getPSDELogicNodes.find(row => row.codeName === 'DENOTIFY1');
  assert.equal(notify?.getDstPSDENotify?.path,
    'PSMODULES/ProdMgmt/PSDATAENTITIES/idea/PSDENOTIFIES/assignee_notify.json');
  const gate = assigneeLogic.getPSDELogicNodes.flatMap(row => row.getPSDELogicLinks ?? [])
    .find(row => row.getDstPSDELogicNode?.id === 'DENOTIFY1');
  assert.equal(gate?.getPSDELogicLinkGroupCond?.groupOP, 'AND');
  const conditions = gate.getPSDELogicLinkGroupCond.getPSDELogicLinkConds;
  assert.ok(conditions.some(row => row.condOP === 'ISNOTNULL' && row.dstFieldName === 'ASSIGNEE_ID'
    && row.getDstLogicParam?.id === 'Default'));
  assert.ok(conditions.some(row => row.condOP === 'NOTEQ' && row.dstFieldName === 'ASSIGNEE_ID'
    && row.getDstLogicParam?.id === 'Default' && row.paramType === 'SRCENTITYFIELD'
    && row.paramValue === 'update_man' && row.getSrcLogicParam?.id === 'Default'));
  return Object.freeze(result);
}

export function personSelectEffectSql(scope, actorId, columns) {
  validatePersonSelectScope(scope);
  assert.match(scope.ideaId ?? '', /^[a-f0-9]{32}$/);
  assert.match(scope.productId, /^[a-f0-9]{32}$/);
  assert.match(actorId, /^nat_[a-f0-9]{12}_(?:readonly|nonmember|crossorg)$/);
  const hex = value => `CONVERT(0x${Buffer.from(value).toString('hex')} USING utf8mb4)`;
  const key = hex(scope.ideaId), product = hex(scope.productId), actor = hex(actorId);
  const title = hex(scope.title), marker = hex(scope.marker);
  const tables = [
    ['plm', 'idea', `ID=${key} OR (PRODUCT_ID=${product} AND (CREATE_MAN=${actor} OR LOCATE(${marker},TITLE)>0))`],
    ['plm', 'version', `OWNER_ID=${key} OR CREATE_MAN=${actor}`],
    ['plm', 'recent', `OWNER_ID=${key} OR (CREATE_MAN=${actor} AND RECENT_PARENT=${product})`],
    ['plm', 'sequence_generator', `NAME='seq_idea_id' AND GROUP_TAG=${product}`],
    ['a_lab01_3f9ebc219', 'internal_message',
      `OWNER_ID=${key} OR CREATE_MAN=${actor} OR LOCATE(${title},TITLE)>0 OR LOCATE(${title},SHORT_CONTENT)>0 OR LOCATE(${title},CONTENT)>0`],
  ];
  const selects = tables.map(([schema, table, condition]) => {
    assert.ok(Array.isArray(columns[table]) && columns[table].length > 0);
    assert.equal(new Set(columns[table]).size, columns[table].length);
    assert.ok(columns[table].includes('ID'));
    const fields = columns[table].flatMap(column => {
      assert.match(column, /^[A-Z][A-Z0-9_]{0,63}$/);
      return [`'${column}'`, `\`${column}\``];
    });
    return `SELECT JSON_OBJECT('table','${table}','row',JSON_OBJECT(${fields.join(',')})) FROM \`${schema}\`.\`${table}\` WHERE ${condition} ORDER BY ID;`;
  });
  return `START TRANSACTION READ ONLY;\n${selects.join('\n')}\nCOMMIT;\n`;
}

export function personSelectEditorRequest({ url, method, body }, productId, apiPrefix) {
  assert.match(productId, safeId);
  const parsed = new URL(url);
  assert.ok(['127.0.0.1', 'localhost'].includes(parsed.hostname) && parsed.protocol === 'http:');
  assert.ok(!parsed.username && !parsed.password && !parsed.hash && !parsed.search);
  assert.equal(parsed.pathname, `${apiPrefix}/products/${productId}/product_members/fetch_default`);
  assert.equal(method, 'POST');
  assert.ok(body && typeof body === 'object' && !Array.isArray(body));
  assert.ok(Number.isSafeInteger(body.page) && body.page >= 0 && body.page <= 100);
  assert.ok(Number.isSafeInteger(body.size) && body.size > 0 && body.size <= 100);
  if (Object.hasOwn(body, 'query')) assert.equal(typeof body.query, 'string');
  return { url: parsed.href, path: parsed.pathname, method, body: personSelectCanonical(body) };
}

export function samePersonSelectRequest(left, right) {
  return JSON.stringify(personSelectCanonical(left)) === JSON.stringify(personSelectCanonical(right));
}

export async function pagePersonSelectRows(request, suffix, filters = {}) {
  const rows = [];
  let total;
  for (let page = 0; page < 100; page += 1) {
    const result = await request('POST', suffix, { ...filters, page, size: 100 });
    assert.equal(result.status, 200);
    assert.ok(Array.isArray(result.value) && result.value.length <= 100);
    const count = result.headers['x-total'];
    assert.match(count ?? '', /^(?:0|[1-9]\d*)$/);
    const observed = Number(count);
    assert.ok(Number.isSafeInteger(observed) && observed <= 10000);
    total ??= observed;
    assert.equal(observed, total, 'The native collection changed while paging');
    rows.push(...result.value);
    assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
    assert.ok(rows.length <= total);
    if (rows.length === total) break;
    assert.equal(result.value.length, 100, 'A partial page cannot conceal more rows');
  }
  assert.equal(rows.length, total);
  return rows;
}

export function classifyPersonSelectFault(failedRequests, consoleErrors, fault) {
  const expectedFailed = [], expectedConsole = [];
  if (fault?.abortedCount === 1) {
    assert.ok(fault.observedBeforeAbort && fault.injectedRequest && fault.recoveredRequest);
    assert.equal(samePersonSelectRequest(fault.observedBeforeAbort, fault.injectedRequest), true);
    assert.equal(samePersonSelectRequest(fault.injectedRequest, fault.recoveredRequest), true);
    assert.equal(fault.failureEvents.length, 1);
    const observed = fault.failureEvents[0];
    assert.equal(observed.requestIsExactAbortedObject, true);
    const row = failedRequests[observed.rawIndex];
    assert.ok(row);
    assert.equal(row.path, fault.injectedRequest.path);
    assert.equal(row.method, fault.injectedRequest.method);
    assert.equal(row.error, 'net::ERR_FAILED');
    expectedFailed.push(row);
    assert.ok(fault.consoleEvents.length <= 1);
    for (const item of fault.consoleEvents) {
      assert.equal(item.exactAbortedUrl, fault.injectedRequest.url);
      const raw = consoleErrors[item.rawIndex];
      assert.equal(raw?.path, fault.injectedRequest.path);
      assert.equal(raw?.message, 'Failed to load resource: net::ERR_FAILED');
      expectedConsole.push(raw);
    }
  }
  return { expectedFailed, expectedConsole,
    unexpectedFailed: failedRequests.filter(row => !expectedFailed.includes(row)),
    unexpectedConsole: consoleErrors.filter(row => !expectedConsole.includes(row)) };
}

export function validatePersonSelectNotification(row, scope, identity, templates, rendered) {
  validatePersonSelectScope(scope);
  assert.match(row.id ?? '', safeId);
  assert.equal(row.receiver, identity.srfuserid);
  assert.ok([identity.srfuserid, identity.srfpersonid].includes(row.owner_id));
  assert.equal(row.system_tag, identity.srfdcsystemid);
  assert.equal(row.owner_type, 'PERSONAL');
  assert.equal(row.content_type, 'HTML');
  assert.ok(['READ', 'RECEIVED'].includes(row.status));
  assert.ok(typeof row.content === 'string' && row.content.includes(scope.marker));
  assert.ok(['idea_assignee', 'idea_assignee_onchange', 'idea_assignee_cancel'].includes(row.message_type));
  const template = templates[row.message_type];
  assert.ok(template && template.contentType === 'HTML');
  assert.equal(rendered.name, scope.title);
  if (scope.showIdentifier) assert.equal(rendered.identifier, scope.showIdentifier);
  assert.equal(typeof template.expectedEvent, 'string');
  assert.equal(rendered.event, template.expectedEvent);
  const fill = source => source.replaceAll('${data.id}', scope.ideaId).replaceAll('${data.product_id}', scope.productId);
  for (const [field, templateField] of [['url', 'taskUrl'], ['mobile_url', 'mobTaskUrl']]) {
    assert.equal(typeof template[templateField], 'string');
    assert.equal(row[field], fill(template[templateField]), 'Only this exact source-declared idea link is eligible');
  }
  assert.match(row.create_time ?? '', /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  const created = Date.parse(`${row.create_time.replace(' ', 'T')}+08:00`);
  assert.ok(created >= Date.parse(scope.startedAt) - 120000 && created <= Date.now() + 120000);
  return row;
}
