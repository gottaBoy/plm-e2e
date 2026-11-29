import { expect, test } from '@playwright/test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertProductRuntimeUnchanged, classifyProductConsole, createProductEvidence, digest,
  loadProductCredentials, loginProductSession, openProductManagement, productApi, productEntry,
  productJournal, runtimeWitness, type ProductSession,
} from './current-owned-product-helper';
import {
  documentationNotificationSnapshot, pageDocumentationNotifications,
} from './current-api-documentation-notifications.mjs';
import {
  pagePersonSelectRows, readPersonSelectPrivateJson,
} from './current-person-select-contract.mjs';
import {
  assertDocumentationInputsUnchanged, loadDocumentationReleaseSet,
} from './current-api-documentation-release-contract.mjs';
import {
  openDtoApiFacts, validateOpenDtoOwnedIdea, validateOpenDtoOwnedTheme,
} from './current-open-dto-api-contract.mjs';

const workspace = path.resolve(__dirname, '../..');
const sourcePaths = [
  'plm-e2e/tests/current-open-dto-api.spec.ts',
  'plm-e2e/tests/current-open-dto-api-contract.mjs',
  'plm-e2e/config-tests/current-open-dto-api.test.mjs',
  'plm-e2e/playwright.current-open-dto-api.config.ts',
  'plm-e2e/tests/current-owned-product-helper.ts',
  'plm-e2e/tests/current-person-select-contract.mjs',
  'plm-e2e/tests/current-api-documentation-notifications.mjs',
  'plm-e2e/tests/current-api-documentation-release-contract.mjs',
  'plm/model/PSSYSSERVICEAPIS/ServiceAPI.json',
  'plm/model/PSMODULES/ProdMgmt/PSDATAENTITIES/idea.json',
  'plm/model/PSMODULES/ProdMgmt/PSDATAENTITIES/idea/PSDEACTIONS/get_customer_score.json',
  'plm/model/PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json',
  'plm/model/PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDEACTIONS/Get.json',
  'plm/model/PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDEACTIONS/Create.json',
  'plm/model/PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDELOGICS/fill_search_conds.json',
  'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/base/viewthemesetting/logic/FillSearchConds.groovy',
  'plm/backend/plm-core/src/main/groovy/cn/ibizlab/plm/prodmgmt/idea/logic/GetCustomerScore.groovy',
];
const model = (relative: string) => JSON.parse(fs.readFileSync(path.join(workspace, 'plm/model', relative), 'utf8'));

test('native open DTO APIs use independent owned fixtures, preserve serialization and clean exact resources',
  async ({ browser }, testInfo) => {
    const release = loadDocumentationReleaseSet(process.env.PLM_CURRENT_API_DOCUMENTATION_INPUTS,
      process.env.PLM_CURRENT_API_DOCUMENTATION_INPUTS_SHA256);
    const fixturePath = process.env.PLM_CURRENT_OPEN_DTO_API_PRODUCT_FIXTURE;
    assert.ok(fixturePath && path.isAbsolute(fixturePath));
    const fixture = readPersonSelectPrivateJson(fixturePath);
    const fixtureSha256 = digest(fs.readFileSync(fixturePath));
    expect(fixtureSha256).toBe(process.env.PLM_CURRENT_OPEN_DTO_API_PRODUCT_FIXTURE_SHA256);
    assert.equal(fixture.status, 'CREATED_READ_BACK_AND_MEMBER_ASSIGNED');
    assert.equal(fixture.retainedForMatrix, true);
    assert.equal(fixture.product.createdByThisRun, true);
    const productId = fixture.product.id;
    assert.match(productId, /^[A-Za-z0-9_-]{1,100}$/);
    const facts = openDtoApiFacts({
      service: model('PSSYSSERVICEAPIS/ServiceAPI.json'),
      idea: model('PSMODULES/ProdMgmt/PSDATAENTITIES/idea.json'),
      setting: model('PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json'),
      scoreAction: model('PSMODULES/ProdMgmt/PSDATAENTITIES/idea/PSDEACTIONS/get_customer_score.json'),
      settingGet: model('PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDEACTIONS/Get.json'),
      settingCreate: model('PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDEACTIONS/Create.json'),
      fillLogic: model('PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDELOGICS/fill_search_conds.json'),
    });
    const credentials = loadProductCredentials();
    const readonlyPath = path.join(path.dirname(fixturePath), 'readonly.credentials.private.json');
    const readonlyCredentials = readPersonSelectPrivateJson(readonlyPath);
    const readonlySha256 = digest(fs.readFileSync(readonlyPath));
    assert.notEqual(credentials.username, readonlyCredentials.username);
    const readonlyActorIds = [readonlyCredentials.userId, readonlyCredentials.personId]
      .filter((value: unknown): value is string => typeof value === 'string' && value.length > 0);
    assert.ok(readonlyActorIds.length > 0, 'The existing readonly fixture must identify its real receiver');
    const marker = `DQ-${randomUUID()}`;
    const unicode = `${marker} 中文🙂 e\u0301 ' " \\\nSecond line`;
    const scope: any = {
      marker, productId, title: `${marker} DTO需求🙂`, caption: `${marker} DTO配置🙂`,
      themeName: `idea_all_grid_view___${marker}`, actorIds: [],
    };
    const evidence: any = createProductEvidence(testInfo, marker, credentials);
    const serving = evidence.runtimeBefore.find((row: any) => row.name === 'plmweb');
    assert.equal(serving?.containerId, release.runtime.id);
    assert.equal(serving?.imageId, release.runtime.image);
    assert.equal(serving?.startedAt, release.runtime.startedAt);
    assert.equal(serving?.restartCount, release.runtime.restartCount);
    evidence.contract = 'current-owned-open-dto-api-v1';
    evidence.fullL03Acceptance = false;
    evidence.fullB03Acceptance = false;
    evidence.authoritativeApiFacts = facts;
    evidence.fixture = { path: fixturePath, sha256: fixtureSha256, retainedProductModified: false };
    evidence.ownedScope = scope;
    evidence.sourceBindings = sourcePaths.map(relative => {
      const bytes = fs.readFileSync(path.join(workspace, relative));
      const snapshot = testInfo.outputPath('open-dto-sources', relative);
      fs.mkdirSync(path.dirname(snapshot), { recursive: true, mode: 0o700 });
      fs.writeFileSync(snapshot, bytes, { mode: 0o600, flag: 'wx' });
      return { path: relative, sha256: digest(bytes), snapshot };
    });
    evidence.releaseInputBindings = release.bindings;
    evidence.expectedApiRefusals = [];
    const journal = productJournal(testInfo, evidence);
    let session: ProductSession | undefined;
    let primaryFailure: unknown;
    let identity: any;
    let productBefore: any;
    let membersBefore: any;
    let messagesBefore: any[] | undefined;
    let themeIntent = false;
    let ideaIntent = false;
    const deletedOwnedKeys = new Set<string>();
    const verifyRuntimeAssets = async (stage: string) => {
      assert.ok(session);
      const observations: any[] = [];
      evidence.stages[stage] = { status: 'VERIFYING', observations };
      for (const file of release.rootFix.candidate.files) {
        const response = await session.context.request.get(`${productEntry}${file.path}`);
        const bytes = await response.body();
        observations.push({ path: file.path, status: response.status(), bytes: bytes.length, sha256: digest(bytes) });
        assert.equal(response.status(), 200);
        assert.equal(bytes.length, file.bytes);
        assert.equal(digest(bytes), file.sha256);
      }
      evidence.stages[stage].status = 'PASS';
    };
    const request = async (method: string, suffix: string, body?: unknown) => {
      assert.ok(session);
      if (method === 'DELETE') {
        assert.ok(scope.ideaId && suffix === `/products/${productId}/ideas/${scope.ideaId}` ||
          scope.themeId && suffix === `${facts.themeCollection}/${scope.themeId}`,
        'Only an exact source-validated owned key is eligible for deletion');
      }
      const response = await session.context.request.fetch(`${new URL(productEntry).origin}${productApi}${suffix}`, {
        method, headers: await session.headers(), ...(body === undefined ? {} : { data: body }),
      });
      const bytes = await response.body();
      const row = { method, path: `${productApi}${suffix}`, status: response.status(),
        bytes: bytes.length, sha256: digest(bytes), source: 'normal-ui-issued-application-headers' };
      evidence.apiResponses.push(row);
      if (response.status() >= 400) {
        if (method === 'GET' && response.status() === 404 && deletedOwnedKeys.has(suffix)) {
          evidence.expectedApiRefusals.push({ ...row, reason: 'verified-owned-key-after-native-DELETE' });
        } else evidence.httpErrors.push(row);
      }
      if (method === 'DELETE' && response.status() === 200) deletedOwnedKeys.add(suffix);
      let value: any = null;
      if (bytes.length) {
        try { value = JSON.parse(bytes.toString('utf8')); } catch { value = bytes.toString('utf8'); }
      }
      return { status: response.status(), value, headers: response.headers() };
    };
    const messages = () => pageDocumentationNotifications(request, identity);
    const themes = () => pagePersonSelectRows(request, `${facts.themeCollection}${facts.themeFetchSuffix}`, {
      searchconds: [{ condtype: 'DEFIELD', condop: 'EQ', fieldname: 'name', value: scope.themeName }],
    });
    const rawGate = async (stage: string) => {
      await session!.quiet();
      const console = classifyProductConsole(evidence);
      expect(console.unexpected, stage).toEqual([]);
      for (const key of ['pageErrors', 'failedRequests', 'httpErrors', 'captureErrors']) expect(evidence[key], stage).toEqual([]);
    };
    try {
      session = await loginProductSession(browser, credentials, evidence, 'zh-CN', testInfo);
      await verifyRuntimeAssets('three-asset-serving-before');
      identity = await session.identity();
      scope.actorIds = [identity.srfuserid, identity.srfpersonid].filter(Boolean);
      assert.ok(scope.actorIds.every((value: string) => !readonlyActorIds.includes(value)),
        'The admin API actor must be distinct from the readonly notification cleanup receiver');
      evidence.receiverIsolation = { status: 'PASS', readonlyFixture: readonlyPath,
        readonlyFixtureSha256: readonlySha256, currentActorDisjointFromReadonlyReceiver: true,
        rawActorIdentifiersIncluded: false };
      productBefore = await session.request('GET', `/products/${productId}`);
      assert.equal(productBefore.id, productId);
      membersBefore = await pagePersonSelectRows(request, `/products/${productId}/product_members/fetch_default`);
      messagesBefore = await messages();
      assert.ok(!messagesBefore.some(row => row.content?.includes(marker)));
      await rawGate('normal-ui-login');
      journal('before-independent-open-dto-fixtures');
      const conditions = [{
        condtype: 'DEFIELD', condop: 'LIKE', fieldname: 'title', value: unicode, diagnostic_null: null,
      }];
      try {
        assert.deepEqual((await themes()).filter((row: any) => row.name === scope.themeName), []);
        themeIntent = true;
        journal('before-exact-owned-personal-theme-create');
        const created = await request('POST', facts.themeCollection, {
          name: scope.themeName, caption: scope.caption, app_tag: 'plmweb', app_view_tag: 'idea_all_grid_view',
          theme_model: JSON.stringify({ searchconds: conditions }), search_conds: conditions,
        });
        assert.equal(created.status, 200);
        validateOpenDtoOwnedTheme(created.value, scope);
        scope.themeId = created.value.id;
        journal('owned-personal-theme-id-bound');
        const read = await request('GET', `${facts.themeCollection}/${scope.themeId}`);
        assert.equal(read.status, 200);
        validateOpenDtoOwnedTheme(read.value, scope);
        assert.equal(read.value.theme_model, JSON.stringify({ searchconds: conditions }));
        assert.deepEqual(read.value.search_conds, conditions);
        const repeated = await request('GET', `${facts.themeCollection}/${scope.themeId}`);
        assert.equal(repeated.status, 200);
        assert.deepEqual(repeated.value.search_conds, conditions);
        evidence.stages.openNestedDtoHttp = { status: 'PASS', nativeGetReadback: true,
          repeatedNativeGet: true, exactUnicodeAndExplicitNull: true, syntheticKeyIsDomainDeclaration: false };
      } catch (error) {
        evidence.stages.openNestedDtoHttp = { status: 'FAILED', error: String((error as Error).message) };
        primaryFailure ??= error;
      }
      try {
        await openProductManagement(session.page, 'zh-CN');
        const tree = session.page.locator('.ibiz-view--product_tree_exp_view:visible');
        await tree.getByText('全部产品', { exact: true }).first().click();
        const products = session.page.locator('.ibiz-view--product_all_grid_view:visible');
        const search = products.locator('.ibiz-control-searchbar input').first();
        await search.fill(productBefore.name);
        await search.press('Enter');
        const productRow = products.locator('.el-table__row').filter({ hasText: productBefore.name });
        await expect(productRow).toHaveCount(1);
        await productRow.getByText(productBefore.name, { exact: true }).click();
        const productView = session.page.locator('.ibiz-view--product_index_view:visible');
        const tab = productView.locator('[role="tab"][id="tab-usrdrgroup1228809432"]');
        if (await tab.getAttribute('aria-selected') !== 'true') await tab.click();
        const directory = session.page.locator('.ibiz-view--idea_all_grid_view:visible');
        await expect(directory).toBeVisible();
        await directory.locator('button').filter({ hasText: '新建需求' }).first().click();
        const form = session.page.locator('.ibiz-view--idea_quick_create_view:visible');
        await form.locator('.ibiz-form-item--title textarea').fill(scope.title);
        const createdResponse = session.page.waitForResponse(response => {
          if (response.request().method() !== 'POST' ||
              new URL(response.url()).pathname !== `${productApi}/products/${productId}/ideas`) return false;
          const body = response.request().postDataJSON();
          return body?.title === scope.title && body.product_id === productId;
        });
        ideaIntent = true;
        journal('before-normal-ui-owned-score-idea-create');
        await form.getByRole('button', { name: /^(?:确定|保存|OK|Save|Confirm)$/ }).last().click();
        const created = await createdResponse;
        assert.equal(created.status(), 200);
        const row = await created.json();
        validateOpenDtoOwnedIdea(row, scope);
        scope.ideaId = row.id;
        journal('normal-ui-owned-score-idea-id-bound');
        await expect(form).toHaveCount(0);
        const read = await request('GET', `/products/${productId}/ideas/${scope.ideaId}`);
        assert.equal(read.status, 200);
        validateOpenDtoOwnedIdea(read.value, scope);
        const scored = await request('POST', `/products/${productId}/ideas/${scope.ideaId}${facts.scoreSuffix}`);
        assert.equal(scored.status, 200);
        assert.ok(scored.value && typeof scored.value === 'object' && !Array.isArray(scored.value),
          'The real owned score action must return its declared open DTO');
        assert.equal(scored.value.customer_score, '0分');
        assert.equal(scored.value.customer_score_precent, 0);
        evidence.stages.openScoreDtoHttp = { status: 'PASS', source: 'normal-ui-created-independent-idea',
          exactEmptyCustomerFormula: true, emptyRelationBranchOnly: true,
          outputKeysAreDtoDeclarations: false, relationDataFabricated: false };
      } catch (error) {
        evidence.stages.openScoreDtoHttp = { status: 'FAILED', error: String((error as Error).message) };
        primaryFailure ??= error;
      }
      await rawGate('real-open-dto-http-branches');
    } catch (error) {
      primaryFailure ??= error;
      evidence.stages.failure = String((error as Error).message);
    } finally {
      if (session) {
        const cleanupFailures: string[] = [];
        const cleanupStage = async (stage: string, action: () => Promise<void>) => {
          try { await action(); }
          catch (error) {
            cleanupFailures.push(stage);
            evidence[stage] = { status: 'FAILED', error: String((error as Error).message) };
            primaryFailure ??= error;
          }
        };
        await cleanupStage('closeBusinessPages', async () => {
          await session.page.goto(productEntry, { waitUntil: 'domcontentloaded' });
          await session.page.waitForLoadState('networkidle');
          await session.quiet();
        });
        await cleanupStage('ideaCleanup', async () => {
          if (ideaIntent) {
            let rows: any[];
            if (scope.ideaId) {
              const preflight = await request('GET', `/products/${productId}/ideas/${scope.ideaId}`);
              assert.equal(preflight.status, 200);
              rows = [preflight.value];
            } else {
              rows = (await Promise.all(['normal', 'archived', 'deleted'].map(dataset =>
                pagePersonSelectRows(request, `/products/${productId}/ideas/fetch_${dataset}`, { n_title_like: marker }))))
                .flat().filter((row: any) => row.title === scope.title);
            }
            const own = [...new Map(rows.map((row: any) => [row.id, row])).values()];
            assert.ok(own.length <= 1);
            for (const row of own) {
              validateOpenDtoOwnedIdea(row, scope);
              scope.ideaId ??= (row as any).id;
              journal('before-exact-owned-score-idea-remove');
              assert.equal((await request('DELETE', `/products/${productId}/ideas/${scope.ideaId}`)).status, 200);
            }
            if (scope.ideaId) {
              assert.equal((await request('GET', `/products/${productId}/ideas/${scope.ideaId}`)).status, 404);
              for (const dataset of ['normal', 'archived', 'deleted']) {
                const remaining = await pagePersonSelectRows(request,
                  `/products/${productId}/ideas/fetch_${dataset}`, { n_title_like: marker });
                assert.ok(remaining.every((row: any) => row.id !== scope.ideaId && row.title !== scope.title));
              }
            } else assert.equal(own.length, 0);
            evidence.ideaCleanup = { status: 'PASS', exactCreatedKeyAbsent: Boolean(scope.ideaId),
              markerInNormalArchivedDeleted: 0, auditHistoryDeleted: false };
          } else evidence.ideaCleanup = { status: 'NO-CREATE-ATTEMPT' };
        });
        await cleanupStage('themeCleanup', async () => {
          if (themeIntent) {
            let rows: any[];
            if (scope.themeId) {
              const preflight = await request('GET', `${facts.themeCollection}/${scope.themeId}`);
              if (preflight.status === 200) rows = [preflight.value];
              else {
                rows = (await themes()).filter((row: any) => row.id === scope.themeId && row.name === scope.themeName);
                assert.equal(rows.length, 1,
                  'A failed after-Get branch still requires a fresh exact native collection ownership witness');
              }
            } else rows = (await themes()).filter((row: any) => row.name === scope.themeName);
            assert.ok(rows.length <= 1);
            for (const row of rows) {
              validateOpenDtoOwnedTheme(row, scope);
              scope.themeId ??= row.id;
              journal('before-exact-owned-personal-theme-remove');
              assert.equal((await request('DELETE', `${facts.themeCollection}/${scope.themeId}`)).status, 200);
            }
            if (scope.themeId) assert.equal((await request('GET', `${facts.themeCollection}/${scope.themeId}`)).status, 404);
            assert.ok((await themes()).every((row: any) => row.id !== scope.themeId && row.name !== scope.themeName));
            evidence.themeCleanup = { status: 'PASS', exactCreatedKeyAbsent: Boolean(scope.themeId), markerRows: 0 };
          } else evidence.themeCleanup = { status: 'NO-CREATE-ATTEMPT' };
        });
        await cleanupStage('notificationReadback', async () => {
          if (identity && messagesBefore) {
            const after = await messages();
            evidence.stages.ownedNotificationCount = after.filter(row => row.content?.includes(marker)).length;
            assert.ok(after.every(row => !row.content?.includes(marker)),
              'Unplanned owned notifications must be retained for source review');
            const ids = new Set(messagesBefore.map(row => row.id));
            assert.deepEqual(documentationNotificationSnapshot(after.filter(row => ids.has(row.id))),
              documentationNotificationSnapshot(messagesBefore));
          }
        });
        await cleanupStage('retainedFixtureReadback', async () => {
          if (productBefore) {
            const productAfter = await session.request('GET', `/products/${productId}`);
            const keys = ['id', 'name', 'identifier', 'visibility', 'is_archived', 'is_deleted'];
            assert.deepEqual(keys.map(key => productAfter[key] ?? null), keys.map(key => productBefore[key] ?? null));
            const membersAfter = await pagePersonSelectRows(request, `/products/${productId}/product_members/fetch_default`);
            const ordered = (rows: any[]) => rows.sort((a, b) => a.id.localeCompare(b.id));
            assert.deepEqual(ordered(membersAfter), ordered(membersBefore));
          }
        });
        await cleanupStage('servingAssetReadback', async () => {
          await verifyRuntimeAssets('three-asset-serving-after');
        });
        evidence.cleanup = { status: cleanupFailures.length ? 'FAILED' : 'PASS',
          failedStages: cleanupFailures, retainedProductAndMembersUnchanged: !cleanupFailures.includes('retainedFixtureReadback'),
            unrelatedReceiverMessagesUnchanged: messagesBefore ? !cleanupFailures.includes('notificationReadback') : null,
            newOwnedNotificationsObserved: evidence.stages.ownedNotificationCount ?? null,
            physicalDatabaseTotalInvarianceClaimed: false };
        await session.close();
      } else evidence.cleanup = { status: 'NO-CREATE-ATTEMPT' };
      try {
        assertDocumentationInputsUnchanged(release);
        for (const source of evidence.sourceBindings) {
          assert.equal(digest(fs.readFileSync(path.join(workspace, source.path))), source.sha256);
        }
        assert.equal(digest(fs.readFileSync(fixturePath)), fixtureSha256);
        assert.equal(digest(fs.readFileSync(readonlyPath)), readonlySha256);
        evidence.runtimeAfter = runtimeWitness();
        evidence.runtimeComparison = assertProductRuntimeUnchanged(evidence.runtimeBefore, evidence.runtimeAfter);
      } catch (error) { evidence.captureErrors.push(String(error)); primaryFailure ??= error; }
      evidence.unexpectedConsoleErrors = classifyProductConsole(evidence).unexpected;
      const rawErrors = ['unexpectedConsoleErrors', 'pageErrors', 'failedRequests', 'httpErrors', 'captureErrors'];
      if (!primaryFailure && rawErrors.every(key => evidence[key].length === 0) &&
          evidence.cleanup.status === 'PASS' && evidence.stages.openNestedDtoHttp?.status === 'PASS' &&
          evidence.stages.openScoreDtoHttp?.status === 'PASS') evidence.status = 'PASS-OWNED-OPEN-DTO-HTTP-BOUNDARIES';
      evidence.finishedAt = new Date().toISOString();
      journal('finished-independent-open-dto-http');
      fs.writeFileSync(testInfo.outputPath('open-dto-api-evidence.private.json'),
        `${JSON.stringify(evidence, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    }
    if (primaryFailure) throw primaryFailure;
    expect(evidence.status).toBe('PASS-OWNED-OPEN-DTO-HTTP-BOUNDARIES');
  });
