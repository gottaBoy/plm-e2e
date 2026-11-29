import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  openDtoApiFacts, openDtoReconcileRequest, validateOpenDtoOwnedIdea, validateOpenDtoOwnedTheme,
} from '../tests/current-open-dto-api-contract.mjs';

const workspace = path.resolve(import.meta.dirname, '../..');
const model = relative => JSON.parse(fs.readFileSync(path.join(workspace, 'plm/model', relative)));
const authorities = () => ({
  service: model('PSSYSSERVICEAPIS/ServiceAPI.json'),
  idea: model('PSMODULES/ProdMgmt/PSDATAENTITIES/idea.json'),
  setting: model('PSMODULES/Base/PSDATAENTITIES/view_theme_setting.json'),
  scoreAction: model('PSMODULES/ProdMgmt/PSDATAENTITIES/idea/PSDEACTIONS/get_customer_score.json'),
  settingGet: model('PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDEACTIONS/Get.json'),
  settingCreate: model('PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDEACTIONS/Create.json'),
  fillLogic: model('PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDELOGICS/fill_search_conds.json'),
});
const marker = 'DQ-12345678-1234-4123-8123-123456789abc';
const scope = { marker, title: `${marker} DTO需求`, caption: `${marker} DTO配置`,
  themeName: `idea_all_grid_view___${marker}`, productId: 'owned-product', actorIds: ['own-actor'],
  ideaId: 'own-idea', themeId: 'own-theme' };
const idea = { id: scope.ideaId, product_id: scope.productId, title: scope.title, create_man: 'own-actor' };
const theme = { id: scope.themeId, name: scope.themeName, caption: scope.caption, owner_type: 'PERSONAL',
  app_tag: 'plmweb', app_view_tag: 'idea_all_grid_view', create_man: 'own-actor' };

test('open DTO API facts follow exact published actions, mapping and the real after-Get nested projection', () => {
  const result = openDtoApiFacts(authorities());
  assert.equal(result.scoreSuffix, '/get_customer_score');
  assert.equal(result.themeCollection, '/view_theme_settings');
  assert.equal(result.nestedField, 'search_conds');
  assert.equal(result.draftDoesNotAcceptPostedDto, true);
  assert.equal(result.openDtoFieldDeclarationsClaimed, false);
});

test('changed routes, method types, dynamic DTO wrappers, mapping or after-Get projection refuse the scenario', () => {
  for (const change of [
    value => { value.service.getPSDEServiceAPIs.find(row => row.codeName === 'idea')
      .getPSDEServiceAPIMethods.find(row => row.name === 'get_customer_score').requestMethod = 'GET'; },
    value => { value.scoreAction.getPSDEActionReturn.getPSDEMethodDTO.id = 'idea_dto'; },
    value => { value.settingGet.getAfterPSDEActionLogics = []; },
    value => { value.setting.getAllPSDEMaps[0].getDstPSDE.path = 'unreviewed.json'; },
    value => { value.setting.getAllPSDEMethodDTOs.find(row => row.name === 'view_theme_setting_dto')
      .getPSDEMethodDTOFields.find(row => row.name === 'search_conds').type = 'SIMPLE'; },
    value => { value.service.getPSDEServiceAPIs.find(row => row.codeName === 'view_theme_setting')
      .getPSDEServiceAPIMethods.find(row => row.name === 'GetDraft').requestMethod = 'POST'; },
  ]) {
    const value = authorities(); change(value);
    assert.throws(() => openDtoApiFacts(value));
  }
});

test('exact independent creator, nonce, product, scope and IDs authorize only this run fixtures', () => {
  validateOpenDtoOwnedIdea(idea, scope);
  validateOpenDtoOwnedTheme(theme, scope);
  for (const mutate of [
    row => { row.id = 'foreign'; }, row => { row.title += '-suffix'; },
    row => { row.product_id = 'foreign'; }, row => { row.create_man = 'foreign'; },
  ]) {
    const row = { ...idea }; mutate(row);
    assert.throws(() => validateOpenDtoOwnedIdea(row, scope));
  }
  for (const mutate of [
    row => { row.id = 'foreign'; }, row => { row.name += '-suffix'; }, row => { row.caption += '-suffix'; },
    row => { row.owner_type = 'SYSTEM'; }, row => { row.app_tag = 'foreign'; },
    row => { row.app_view_tag = 'foreign'; }, row => { row.create_man = 'foreign'; },
  ]) {
    const row = { ...theme }; mutate(row);
    assert.throws(() => validateOpenDtoOwnedTheme(row, scope));
  }
  assert.throws(() => validateOpenDtoOwnedTheme(theme, { ...scope, marker: 'PS-foreign' }));
});

test('independent native DTO scenario keeps exact finally cleanup and has no runtime, SQL, controller or response injection', () => {
  const source = fs.readFileSync(path.join(workspace, 'plm-e2e/tests/current-open-dto-api.spec.ts'), 'utf8');
  for (const fragment of ['loginProductSession', 'normal-ui-owned-score-idea-create', 'theme_model',
    'search_conds: conditions', 'diagnostic_null: null', 'finally', 'validateOpenDtoOwnedTheme',
    'validateOpenDtoOwnedIdea', 'before-exact-owned-score-idea-remove', 'before-exact-owned-personal-theme-remove',
    'Unplanned owned notifications must be retained for source review', 'assertDocumentationInputsUnchanged',
    'currentActorDisjointFromReadonlyReceiver', 'readonlyActorIds.includes(value)']) {
    assert.ok(source.includes(fragment));
  }
  assert.equal(/force:\s*true|\.route\(|\.fulfill\(|\.evaluate\(|spawnSync|execFileSync|UPDATE\s+|INSERT\s+|docker\s+/.test(source), false);
  const config = fs.readFileSync(path.join(workspace, 'plm-e2e/playwright.current-open-dto-api.config.ts'), 'utf8');
  assert.ok(config.includes('workers: 1, retries: 0'));
  assert.ok(config.includes('current-open-dto-api'));
});

test('failed-run reconciliation cannot create, update, delete or read any unrelated key', () => {
  for (const suffix of ['/view_theme_settings/own-theme', '/extension/app_view_themes/own-theme']) {
    assert.equal(openDtoReconcileRequest('GET', suffix, 'own-theme'), true);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      assert.equal(openDtoReconcileRequest(method, suffix, 'own-theme'), false);
    }
  }
  assert.equal(openDtoReconcileRequest('POST', '/view_theme_settings/fetch_cur_user_all', 'own-theme'), true);
  for (const [method, suffix] of [
    ['GET', '/view_theme_settings/foreign'], ['GET', '/extension/app_view_themes/foreign'],
    ['POST', '/view_theme_settings'], ['DELETE', '/view_theme_settings/own-theme'],
    ['POST', '/view_theme_settings/save'], ['GET', '/view_theme_settings/own-theme/anything'],
  ]) assert.equal(openDtoReconcileRequest(method, suffix, 'own-theme'), false);
  assert.throws(() => openDtoReconcileRequest('GET', '/view_theme_settings/own-theme', '../foreign'));
});
