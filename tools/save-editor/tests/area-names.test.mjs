import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AREA_NAMES,
  AREA_NAME_COUNT,
  AREA_NAME_OFFSET,
  areaNameEntry,
  areaNameEnglish,
  areaNameJapanese,
  areaNameSummary,
  isAreaNameId
} from '../area-names.mjs';
import { AREA_NAME_OFFSET as SAVE_AREA_NAME_OFFSET } from '../save-format.mjs';

test('area-name table maps the 72 verified JP/EN place names to save-screen ids', () => {
  assert.equal(AREA_NAME_OFFSET, 0x9A3);
  assert.equal(SAVE_AREA_NAME_OFFSET, 0x9A3);
  assert.equal(AREA_NAME_COUNT, 256);
  assert.equal(AREA_NAMES.length, 72);
  assert.equal(areaNameEntry(0x00).en, 'Melvir');
  assert.equal(areaNameEntry(0x00).jp, 'メルビル');
  assert.equal(areaNameEnglish(0x07), "Pirates' Coast");
  assert.equal(areaNameJapanese(0x07), 'パイレーツコースト');
  assert.equal(areaNameEnglish(0x29), 'Galessa Steppes');
  assert.equal(areaNameJapanese(0x29), 'ガレサステップ');
  assert.equal(areaNameEnglish(0x2B), 'Crystal City');
  assert.equal(areaNameJapanese(0x2B), 'クリスタルシティ');
  assert.equal(areaNameEnglish(0x44), 'North Estamir');
  assert.equal(areaNameEnglish(0x4D), 'Merchant Ship');
  assert.equal(areaNameJapanese(0x4F), 'さいごのしれん');
  assert.equal(areaNameEntry(0x45), null);
  assert.equal(areaNameEntry(0x4C), null);
  assert.equal(areaNameEntry(0x50), null);
  assert.equal(isAreaNameId(0x2E), true);
  assert.equal(isAreaNameId(0x45), false);
  assert.equal(areaNameSummary(0x2E), 'Isthmus / イスマス (0x2E)');
  assert.equal(areaNameSummary(0x4E), 'Last Dungeon / ラストダンジョン (0x4E)');
  assert.equal(areaNameSummary(0x45), 'Blank area-name id 0x45');
  assert.equal(areaNameSummary(0x52), 'Non-area name id 0x52');
  for (let index = 1; index < AREA_NAMES.length; index += 1) {
    assert.ok(AREA_NAMES[index].id > AREA_NAMES[index - 1].id, 'area-name entries are sorted by id');
  }
  const labels = new Set(AREA_NAMES.map((entry) => entry.label));
  assert.equal(labels.size, AREA_NAMES.length, 'area-name labels are unique');
});
