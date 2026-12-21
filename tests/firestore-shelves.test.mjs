import assert from 'node:assert/strict';
import test from 'node:test';
import { createFirestoreShelfReader, createPublicFirestoreShelfReader } from '../js/firestore-shelves.js';

const start = { version: 1, capturedAt: '2026-12-21T05:45:10.915Z', generation: 'v1-' + 'a'.repeat(64) };
const fresh = { ...start, generation: 'v1-' + 'b'.repeat(64) };
const shelfPath = (pointer, shelf) => `migrationGenerations/${pointer.generation}/shelves/${shelf}`;
const drink = (id) => ({ id, kind: 'drink', name: id, flavor: '', category: '茶飲', unit: '瓶', active: true });

test('reads a paginated warehouse display and keeps zero and unknown distinct', async () => {
  const first = { ...drink('已盤成零'), stock: 0 };
  const second = { ...drink('未盤點'), stock: null };
  const path = shelfPath(start, 'warehouse-overview');
  const documents = new Map([
    ['migrationPublic/current', start],
    [path, { version: 1, pageCount: 2, total: 2, rows: [first] }],
    [`${path}/pages/2`, { rows: [second] }],
  ]);
  const read = createFirestoreShelfReader(async (name) => documents.get(name));
  assert.deepEqual(await read('warehouse'), { ...start, rows: [first, second] });
});

test('discard the old first page when a generation becomes unavailable before its second page', async () => {
  let pointerReads = 0;
  const oldPath = shelfPath(start, 'fridge');
  const newPath = shelfPath(fresh, 'fridge');
  const newestDrink = drink('新一代');
  const read = createFirestoreShelfReader(async (name) => {
    if (name === 'migrationPublic/current') return ++pointerReads === 1 ? start : fresh;
    if (name === oldPath) return { version: 1, pageCount: 2, total: 2, rows: [drink('舊品項')] };
    if (name === `${oldPath}/pages/2`) throw Object.assign(new Error('Version changed'), { code: 'permission-denied' });
    assert.equal(name, newPath);
    return { version: 1, pageCount: 1, total: 1, rows: [newestDrink] };
  });
  assert.deepEqual(await read('fridge'), { ...fresh, rows: [newestDrink] });
  assert.equal(pointerReads, 2);
});

test('validate the display fields and the total across pages', async () => {
  const path = shelfPath(start, 'fridge');
  for (const { document, error } of [
    { document: { version: 1, pageCount: 1, total: 1, rows: [{ ...drink('a'), lastCountAt: start.capturedAt }] }, error: /品項欄位/ },
    { document: { version: 1, pageCount: 1, total: 2, rows: [drink('a')] }, error: /筆數不完整/ },
    { document: { version: 1, pageCount: 1, total: 2, rows: [drink('a'), drink('a')] }, error: /重複品項/ },
  ]) {
    const read = createFirestoreShelfReader(async (name) => name === path ? document : start);
    await assert.rejects(read('fridge'), error);
  }
});

test('share a pointer request across concurrent views', async () => {
  let pointerReads = 0;
  const read = createFirestoreShelfReader(async (name) => {
    if (name === 'migrationPublic/current') {
      pointerReads++;
      return start;
    }
    return { version: 1, pageCount: 1, total: 0, rows: [] };
  });
  await Promise.all([read('fridge'), read('snack-drawer')]);
  assert.equal(pointerReads, 1);
});

test('public browser transport reads only Firestore documents with no credentials', async () => {
  const paths = [];
  const path = shelfPath(start, 'fridge');
  const rowFields = {
    id: { stringValue: '即時清單' }, kind: { stringValue: 'drink' }, name: { stringValue: '即時清單' },
    flavor: { stringValue: '' }, category: { stringValue: '茶飲' }, unit: { stringValue: '瓶' }, active: { booleanValue: true },
  };
  const stored = new Map([
    ['migrationPublic/current', {
      version: { integerValue: '1' }, capturedAt: { stringValue: start.capturedAt }, generation: { stringValue: start.generation },
    }],
    [path, {
      version: { integerValue: '1' }, pageCount: { integerValue: '1' }, total: { integerValue: '1' },
      rows: { arrayValue: { values: [{ mapValue: { fields: rowFields } }] } },
    }],
  ]);
  const read = createPublicFirestoreShelfReader('pantry-production-be4c9', async (url, options) => {
    const prefix = 'https://firestore.googleapis.com/v1/projects/pantry-production-be4c9/databases/(default)/documents/';
    assert(url.startsWith(prefix));
    assert.equal(options.credentials, 'omit');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers, undefined);
    const key = url.slice(prefix.length);
    paths.push(key);
    return stored.has(key) ? Response.json({ fields: stored.get(key) }) : new Response('', { status: 404 });
  });
  assert.deepEqual(await read('fridge'), { ...start, rows: [drink('即時清單')] });
  assert.deepEqual(paths, ['migrationPublic/current', path]);
  await assert.rejects(read('warehouse'), { code: 'not-found' });
});
