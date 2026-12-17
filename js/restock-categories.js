import { CATEGORIES_ORDER } from './catalog.js';
import { SNACK_CATEGORIES } from './supplies.js';

export const RESTOCK_CATEGORY_OPTIONS = [
  ...CATEGORIES_ORDER.filter(category => category !== '咖啡').map(category => ({
    id: `drink:${category}`, kind: 'drink', label: category === '其他' ? '其他飲料' : category,
  })),
  ...['鋁箔包', '窄瓶鋁箔包', '寶特瓶', '迷你鋁箔包'].map(label => ({
    id: `drink-pack:${label}`, kind: 'drink', group: 'drink-pack', label,
  })),
  ...SNACK_CATEGORIES.map(category => ({
    id: `snack:${category}`, kind: 'snack', label: category === '太空包' ? '太空包零食' : category,
  })),
  { id: 'noodle:杯', kind: 'noodle', label: '杯裝泡麵' },
  { id: 'noodle:碗', kind: 'noodle', label: '碗裝泡麵' },
  { id: 'frozen:all', kind: 'frozen', label: '冰品' },
];

export function validRestockCategoryChange({ id, marked, expectedRevision }) {
  return RESTOCK_CATEGORY_OPTIONS.some(option => option.id === id) && typeof marked === 'boolean' &&
    Number.isSafeInteger(expectedRevision) && expectedRevision >= 0;
}

export function normalizeRestockCategories(value) {
  if (value?.version !== 1) return null;
  if (!Array.isArray(value.items) || value.items.length > RESTOCK_CATEGORY_OPTIONS.length) throw new Error('類別補貨清單格式不正確。');
  const seen = new Set();
  const items = value.items.map(item => {
    if (!item || !validRestockCategoryChange({ ...item, expectedRevision: item.revision }) || item.revision < 1 || seen.has(item.id)) {
      throw new Error('類別補貨設定格式不正確。');
    }
    seen.add(item.id);
    return { id: item.id, marked: item.marked, revision: item.revision };
  });
  return { version: 1, items };
}
