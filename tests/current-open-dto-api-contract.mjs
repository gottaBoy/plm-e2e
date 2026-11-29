import assert from 'node:assert/strict';

const safeId = /^[A-Za-z0-9_-]{1,100}$/;
const nonce = /^DQ-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const one = (rows, predicate) => {
  const found = rows.filter(predicate);
  assert.equal(found.length, 1, 'One exact authoritative API declaration is required');
  return found[0];
};

export function openDtoApiFacts({ service, idea, setting, scoreAction, settingGet, settingCreate, fillLogic }) {
  const entity = code => one(service.getPSDEServiceAPIs, row => row.codeName === code);
  const method = (entity, code) => one(entity.getPSDEServiceAPIMethods, row => row.name === code);
  const ideaService = entity('idea'), themeService = entity('view_theme_setting');
  assert.equal(ideaService.codeName2, 'ideas');
  assert.equal(themeService.codeName2, 'view_theme_settings');
  const score = method(ideaService, 'get_customer_score');
  assert.equal(score.requestMethod, 'POST');
  assert.equal(score.requestPath, '/get_customer_score');
  assert.equal(score.needResourceKey, true);
  assert.equal(score.dataAccessAction, 'READ');
  assert.equal(score.getPSDEServiceAPIMethodReturn.type, 'DTO');
  assert.equal(score.getPSDEServiceAPIMethodReturn.getPSDEMethodDTO.id, 'idea_def_group_common_dto');
  assert.equal(scoreAction.getPSDEActionReturn.getPSDEMethodDTO.id, 'idea_def_group_common_dto');
  const draft = method(themeService, 'GetDraft');
  assert.equal(draft.requestMethod, 'GET');
  assert.equal(draft.requestParamType, 'NONE');
  const create = method(themeService, 'Create');
  const get = method(themeService, 'Get');
  const remove = method(themeService, 'Remove');
  const fetch = method(themeService, 'fetch_cur_user_all');
  assert.equal(create.requestMethod, 'POST');
  assert.equal(get.requestMethod, 'GET');
  assert.equal(remove.requestMethod, 'DELETE');
  assert.equal(fetch.requestMethod, 'POST');
  assert.equal(fetch.requestPath, '/fetch_cur_user_all');
  assert.equal(create.getPSDEServiceAPIMethodInput.getPSDEMethodDTO.id, 'view_theme_setting_dto');
  assert.equal(get.getPSDEServiceAPIMethodReturn.getPSDEMethodDTO.id, 'view_theme_setting_dto');
  assert.equal(settingCreate.getPSDEActionInput.output, true);
  assert.equal(settingGet.getAfterPSDEActionLogics.length, 1);
  assert.equal(settingGet.getAfterPSDEActionLogics[0].getPSDELogic.path,
    'PSMODULES/Base/PSDATAENTITIES/view_theme_setting/PSDELOGICS/fill_search_conds.json');
  const nested = one(one(setting.getAllPSDEMethodDTOs, row => row.name === 'view_theme_setting_dto')
    .getPSDEMethodDTOFields, row => row.name === 'search_conds');
  assert.equal(nested.type, 'DTOS');
  assert.equal(nested.getRefPSDEMethodDTO.id, 'view_theme_setting_usr1014979662dto');
  const field = one(setting.getAllPSDEFields, row => row.name === 'SEARCH_CONDS');
  assert.equal(field.phisicalDEField, false);
  assert.equal(one(setting.getAllPSDEFields, row => row.name === 'OWNER_TYPE').defaultValue, 'PERSONAL');
  const map = one(setting.getAllPSDEMaps, row => row.codeName === 'DEMap');
  assert.equal(map.getDstPSDE.path, 'PSSYSMODELGROUPS/ebsx/PSMODULES/ebsx/PSDATAENTITIES/app_view_theme.json');
  for (const action of ['Create', 'Get', 'Remove']) {
    assert.ok(map.getPSDEMapActions.some(row => row.getSrcPSDEAction.path.endsWith(`/PSDEACTIONS/${action}.json`)));
  }
  const script = one(fillLogic.getPSDELogicNodes, row => row.codeName === 'RAWSFCODE1').code;
  assert.ok(script.includes('_default.set("search_conds",themeModel.get("searchconds"))'));
  assert.equal(one(idea.getAllPSDEMethodDTOs, row => row.name === 'idea_def_group_common_dto')
    .getPSDEMethodDTOFields, undefined);
  return {
    contract: 'open-dto-native-api-source-v1',
    scoreSuffix: score.requestPath, themeCollection: `/${themeService.codeName2}`,
    themeFetchSuffix: fetch.requestPath,
    nestedField: nested.name, nestedDto: nested.getRefPSDEMethodDTO.id,
    draftDoesNotAcceptPostedDto: true, openDtoFieldDeclarationsClaimed: false,
  };
}

export function validateOpenDtoOwnedIdea(row, scope) {
  assert.match(scope.marker, nonce);
  assert.match(scope.productId, safeId);
  assert.ok(scope.title.startsWith(`${scope.marker} `));
  assert.ok(row && typeof row === 'object' && !Array.isArray(row));
  assert.match(row.id ?? '', safeId);
  if (scope.ideaId) assert.equal(row.id, scope.ideaId);
  assert.equal(row.product_id, scope.productId);
  assert.equal(row.title, scope.title);
  assert.ok(scope.actorIds.includes(row.create_man), 'The creator must be the normally authenticated actor');
  return row;
}

export function validateOpenDtoOwnedTheme(row, scope) {
  assert.match(scope.marker, nonce);
  assert.equal(scope.themeName, `idea_all_grid_view___${scope.marker}`);
  assert.ok(row && typeof row === 'object' && !Array.isArray(row));
  assert.match(row.id ?? '', safeId);
  if (scope.themeId) assert.equal(row.id, scope.themeId);
  assert.equal(row.name, scope.themeName);
  assert.equal(row.caption, scope.caption);
  assert.equal(row.owner_type, 'PERSONAL');
  assert.equal(row.app_tag, 'plmweb');
  assert.equal(row.app_view_tag, 'idea_all_grid_view');
  assert.ok(scope.actorIds.includes(row.create_man), 'The personal theme must have this authenticated creator');
  return row;
}

export function openDtoReconcileRequest(method, suffix, themeId) {
  assert.match(themeId, safeId);
  return method === 'GET' && [
    `/view_theme_settings/${themeId}`, `/extension/app_view_themes/${themeId}`,
  ].includes(suffix) || method === 'POST' && suffix === '/view_theme_settings/fetch_cur_user_all';
}
