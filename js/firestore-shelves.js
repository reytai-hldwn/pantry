import { decodeFields } from './firestore-json.js';

const SHELVES = Object.freeze({
  fridge: { document: 'fridge', kinds: ['drink', 'frozen'] },
  'snack-drawer': { document: 'snack-drawer', kinds: ['snack', 'noodle'] },
  warehouse: { document: 'warehouse-overview', kinds: ['drink', 'frozen', 'snack', 'noodle', 'toner'], stock: true },
});
const POINTER = 'migrationPublic/current';
const generationPattern = /^v1-[0-9a-f]{64}$/;
const displayFields = new Set(['id', 'kind', 'name', 'flavor', 'category', 'unit', 'active', 'packaging']);

export function validateFirestoreProjectId(value) {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(value)) {
    throw new Error('Firestore 專案 ID 格式有誤。');
  }
  return value;
}

export function createPublicFirestoreShelfReader(projectId, fetchDocument = globalThis.fetch) {
  const base = `https://firestore.googleapis.com/v1/projects/${validateFirestoreProjectId(projectId)}/databases/(default)/documents`;
  return createFirestoreShelfReader(async (path) => {
    const response = await fetchDocument(`${base}/${path}`, {
      cache: 'no-store', credentials: 'omit',
      ...(typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(8000) } : {}),
    });
    if (!response.ok) {
      const code = response.status === 404 ? 'not-found' : response.status === 403 ? 'permission-denied' : 'unavailable';
      throw Object.assign(new Error('暫時無法讀取 Firestore 清單。'), { code });
    }
    return decodeFields((await response.json()).fields);
  });
}

function validPointer(value) {
  return value?.version === 1 && typeof value.generation === 'string' && generationPattern.test(value.generation)
    && typeof value.capturedAt === 'string' && Number.isFinite(Date.parse(value.capturedAt))
    && new Date(value.capturedAt).toISOString() === value.capturedAt;
}

function validRow(row, shelf) {
  if (!row || Object.keys(row).some((field) => !displayFields.has(field) && !(shelf.stock && field === 'stock'))) return false;
  return shelf.kinds.includes(row.kind) && typeof row.id === 'string' && !!row.id
    && typeof row.name === 'string' && !!row.name && typeof row.active === 'boolean'
    && typeof row.flavor === 'string' && typeof row.category === 'string' && typeof row.unit === 'string'
    && (!Object.hasOwn(row, 'packaging') || typeof row.packaging === 'string')
    && (!shelf.stock || row.stock === null || (Number.isSafeInteger(row.stock) && row.stock >= 0));
}

/** Fetch a versioned display snapshot from the application's Firestore document reader. */
export function createFirestoreShelfReader(getDocument) {
  let pendingPointer;

  function readPointer() {
    if (!pendingPointer) {
      pendingPointer = Promise.resolve().then(() => getDocument(POINTER)).then((pointer) => {
        if (!validPointer(pointer)) throw new Error('目前無法確認 Firestore 的讀取版本。');
        return pointer;
      }).finally(() => { pendingPointer = undefined; });
    }
    return pendingPointer;
  }

  async function readShelf(pointer, shelf) {
    const path = `migrationGenerations/${pointer.generation}/shelves/${shelf.document}`;
    const first = await getDocument(path);
    if (first?.version !== 1 || !Array.isArray(first.rows) || !Number.isSafeInteger(first.total)
        || first.total < 0 || !Number.isSafeInteger(first.pageCount) || first.pageCount < 1
        || first.pageCount > Math.max(1, first.total)) {
      throw new Error('Firestore 清單的版本或資料格式有誤。');
    }

    const rows = [];
    const seen = new Set();
    function append(page) {
      if (!Array.isArray(page) || rows.length + page.length > first.total) {
        throw new Error('Firestore 清單的頁面或筆數有誤。');
      }
      for (const row of page) {
        if (!validRow(row, shelf)) throw new Error('Firestore 清單含有不支援的品項欄位。');
        const key = `${row.kind}:${row.id}`;
        if (seen.has(key)) throw new Error('Firestore 清單有重複品項。');
        seen.add(key);
        rows.push(row);
      }
    }

    append(first.rows);
    for (let page = 2; page <= first.pageCount; page++) {
      const next = await getDocument(`${path}/pages/${page}`);
      append(next?.rows);
    }
    if (rows.length !== first.total) throw new Error('Firestore 清單的資料筆數不完整。');
    return { version: 1, generation: pointer.generation, capturedAt: pointer.capturedAt, rows };
  }

  return async function read(view) {
    if (!Object.hasOwn(SHELVES, view)) throw new Error('請選擇可讀取的庫存清單。');
    const shelf = SHELVES[view];
    const pointer = await readPointer();
    try {
      return await readShelf(pointer, shelf);
    } catch (error) {
      // Rules stop serving the old pages after a cutover. Try the new version in full.
      if (!['permission-denied', 'not-found'].includes(error?.code)) throw error;
      const latest = await readPointer();
      if (latest.generation === pointer.generation) throw error;
      return readShelf(latest, shelf);
    }
  };
}
