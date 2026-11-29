import { expect, test } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertProductRuntimeUnchanged, classifyProductConsole, createProductEvidence, digest,
  loadProductCredentials, loginProductSession, productApi, productEntry, productJournal,
  runtimeWitness, type ProductSession,
} from './current-owned-product-helper';
import { readPersonSelectPrivateJson, pagePersonSelectRows } from './current-person-select-contract.mjs';
import { openDtoReconcileRequest } from './current-open-dto-api-contract.mjs';

const workspace = path.resolve(__dirname, '../..');
test('reconcile only the exact deleted open DTO theme through declared read APIs',
  async ({ browser }, testInfo) => {
    const receiptPath = process.env.PLM_CURRENT_OPEN_DTO_API_RECONCILE_RECEIPT;
    assert.ok(receiptPath && path.isAbsolute(receiptPath));
    const previous = readPersonSelectPrivateJson(receiptPath);
    const receiptSha256 = digest(fs.readFileSync(receiptPath));
    expect(receiptSha256).toBe(process.env.PLM_CURRENT_OPEN_DTO_API_RECONCILE_RECEIPT_SHA256);
    assert.equal(previous.contract, 'current-owned-open-dto-api-v1');
    assert.equal(previous.status, 'FAILED');
    assert.equal(previous.ideaCleanup.status, 'PASS');
    assert.equal(previous.themeCleanup.status, 'FAILED');
    const scope = previous.ownedScope;
    assert.match(scope.marker, /^DQ-[a-f0-9-]{36}$/);
    assert.match(scope.themeId, /^[A-Za-z0-9_-]{1,100}$/);
    assert.equal(scope.themeName, `idea_all_grid_view___${scope.marker}`);
    const themePath = `/view_theme_settings/${scope.themeId}`;
    for (const [method, suffix] of [['POST', '/view_theme_settings'], ['GET', themePath], ['DELETE', themePath]]) {
      assert.ok(previous.apiResponses.some((row: any) => row.method === method &&
        row.path === `${productApi}${suffix}` && row.status === 200));
    }
    const credentials = loadProductCredentials();
    const evidence: any = createProductEvidence(testInfo, scope.marker, credentials);
    evidence.contract = 'owned-open-dto-theme-readonly-reconciliation-v1';
    evidence.sourceReceipt = { path: receiptPath, sha256: receiptSha256 };
    evidence.originalAcceptanceStatus = 'FAILED';
    evidence.fullL03Acceptance = false;
    evidence.originalRunPromotedToPass = false;
    evidence.previousReceiptRewritten = false;
    evidence.httpWriteMethodsExecuted = 0;
    const journal = productJournal(testInfo, evidence);
    const sources = ['plm-e2e/tests/current-open-dto-api-reconcile.spec.ts',
      'plm-e2e/playwright.current-open-dto-api.config.ts',
      'plm-e2e/tests/current-owned-product-helper.ts', 'plm-e2e/tests/current-person-select-contract.mjs',
      'plm-e2e/tests/current-open-dto-api-contract.mjs',
      'scripts/probe-existing-plm-app-view-themes.mjs'];
    evidence.sourceBindings = sources.map(relative => {
      const bytes = fs.readFileSync(path.join(workspace, relative));
      const snapshot = testInfo.outputPath('readonly-reconcile-sources', relative);
      fs.mkdirSync(path.dirname(snapshot), { recursive: true, mode: 0o700 });
      fs.writeFileSync(snapshot, bytes, { mode: 0o600, flag: 'wx' });
      return { path: relative, snapshot, sha256: digest(bytes) };
    });
    let session: ProductSession | undefined;
    let failure: unknown;
    try {
      session = await loginProductSession(browser, credentials, evidence, 'zh-CN', testInfo);
      const identity = await session.identity();
      assert.ok([identity.srfuserid, identity.srfpersonid].some(id => scope.actorIds.includes(id)));
      const request = async (method: string, suffix: string, data?: unknown) => {
        assert.ok(openDtoReconcileRequest(method, suffix, scope.themeId),
        'This recovery permits only exact owned GETs and the declared current-user read dataset');
        const response = await session!.context.request.fetch(`${new URL(productEntry).origin}${productApi}${suffix}`, {
          method, headers: await session!.headers(), ...(data === undefined ? {} : { data }),
        });
        const bytes = await response.body();
        let value: any = null;
        try { value = bytes.length ? JSON.parse(bytes.toString('utf8')) : null; } catch {}
        evidence.apiResponses.push({ method, path: `${productApi}${suffix}`, status: response.status(),
          bytes: bytes.length, sha256: digest(bytes), recoveryReadOnly: true });
        return { status: response.status(), value, headers: response.headers() };
      };
      const rows = await pagePersonSelectRows(request, '/view_theme_settings/fetch_cur_user_all', {
        searchconds: [{ condtype: 'DEFIELD', condop: 'EQ', fieldname: 'name', value: scope.themeName }],
      });
      assert.ok(rows.every((row: any) => row.id !== scope.themeId && row.name !== scope.themeName));
      evidence.stages.nativeCurrentUserCollection = { status: 'PASS', exactOwnedRows: 0 };
      const platform = await request('GET', `/extension/app_view_themes/${scope.themeId}`);
      evidence.stages.nativeMappedPlatformKey = { status: platform.status === 404 ? 'PASS' : 'FAILED',
        httpStatus: platform.status, declaredSourceMapping: true };
      assert.equal(platform.status, 404, 'The actual mapped platform object must be absent');
      const plm = await request('GET', themePath);
      evidence.stages.plmMissingKey = { status: plm.status === 404 ? 'PASS' : 'FAILED',
        httpStatus: plm.status, businessError: plm.value };
      evidence.plm404ContractAccepted = plm.status === 404;
      await session.quiet();
      evidence.unexpectedConsoleErrors = classifyProductConsole(evidence).unexpected;
      for (const key of ['unexpectedConsoleErrors', 'pageErrors', 'failedRequests', 'httpErrors', 'captureErrors']) {
        assert.equal(evidence[key].length, 0);
      }
      evidence.status = plm.status === 404 ? 'PASS-OWNED-THEME-ABSENT-NATIVE-AND-MAPPED-API'
        : 'PASS-OWNED-THEME-ABSENCE-PLM-MISSING-KEY-DEFECT-REMAINS';
    } catch (error) {
      failure = error;
      evidence.failure = String((error as Error).message);
    } finally {
      if (session) await session.close();
      try {
        for (const source of evidence.sourceBindings) {
          assert.equal(digest(fs.readFileSync(path.join(workspace, source.path))), source.sha256);
        }
        assert.equal(digest(fs.readFileSync(receiptPath)), receiptSha256);
        evidence.runtimeAfter = runtimeWitness();
        evidence.runtimeComparison = assertProductRuntimeUnchanged(evidence.runtimeBefore, evidence.runtimeAfter);
      } catch (error) { evidence.captureErrors.push(String(error)); failure ??= error; evidence.status = 'FAILED'; }
      evidence.finishedAt = new Date().toISOString();
      journal('finished-readonly-open-dto-reconciliation');
      fs.writeFileSync(testInfo.outputPath('open-dto-reconciliation-evidence.private.json'),
        `${JSON.stringify(evidence, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    }
    if (failure) throw failure;
    expect(evidence.status).toMatch(/^PASS-OWNED-THEME-/);
  });
