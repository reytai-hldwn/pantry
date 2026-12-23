import { COMPANY_CATALOG } from './catalog.js';
import { initialSupplies, supplyToday } from './supplies.js';

const DAY_MS = 86_400_000;
const demoRecorder = '示範登記人';

export function createPortfolioData(now = Date.now()) {
  const daysAgo = days => new Date(now - days * DAY_MS).toISOString();
  // Only product metadata comes from the catalog. All counts and votes are fictional.
  const drinkExamples = [
    ['光泉牛乳', 35, 17, 8], ['光泉巧克力牛乳', 28, 16, 7], ['統一豆漿', 22, 13, 9],
    ['光泉柳橙汁', 27, 12, 4], ['立頓原味奶茶', 29, 17, 10], ['日月潭紅茶', 28, 12, 4],
    ['麥萃麥茶', 26, 14, 9], ['原萃綠茶', 35, 19, 12], ['可口可樂', 24, 15, 9],
    ['Milkis水蜜桃', 20, 13, 6], ['荔枝氣泡水', 20, 5, 0], ['光泉燕麥奶', 18, 7, 0],
  ];
  const drinks = drinkExamples.map(([name]) => ({ ...COMPANY_CATALOG.find(item => item.name === name), active: true }));
  const countDays = [39, 21, 3];
  const stockEvent = (itemId, idField, type, quantity, days, extra = {}) => ({
    id: `showcase-${itemId}-${type}-${days}`, [idField]: itemId, type, quantity, createdAt: daysAgo(days),
    recorder: demoRecorder, note: '', ...extra,
  });
  const events = drinks.flatMap((drink, index) =>
    countDays.map((days, i) => stockEvent(drink.id, 'drinkId', 'count', drinkExamples[index][i + 1], days)));
  const tea = drinks.find(item => item.name === '日月潭紅茶');
  events.push(stockEvent(tea.id, 'drinkId', 'restock', 12, 11));

  const extraSupplies = [
    { id: 'demo-supply-bar', name: '科克蘭花生巧克力口味蛋白棒', kind: 'snack', unit: '條', category: '蛋白質零食', flavor: '' },
    { id: 'demo-supply-choc', name: '新貴派', kind: 'snack', unit: '包', category: '甜/鹹餅乾', flavor: '花生巧克力' },
    { id: 'demo-supply-ice', name: '百吉布丁雪糕', kind: 'frozen', unit: '支' },
  ].map(item => ({ ...item, active: true, stock: null, lastCountAt: null }));
  const supplies = [...initialSupplies(), ...extraSupplies];
  const supplyExamples = [
    ['supply-snack-01', 32, 20, 16], ['supply-snack-02', 15, 7, 0], ['supply-snack-03', 21, 10, 3],
    ['supply-snack-04', 18, 11, 8], ['demo-supply-bar', 19, 8, 0], ['demo-supply-choc', 24, 17, 11],
    ['supply-noodle-01', 13, 8, 4], ['supply-noodle-02', 9, 6, 3], ['demo-supply-ice', 13, 9, 5],
  ];
  const supplyEvents = supplyExamples.flatMap(([id, ...quantities]) =>
    countDays.map((days, i) => stockEvent(id, 'supplyId', 'count', quantities[i], days)));
  supplyEvents.push(stockEvent('demo-supply-bar', 'supplyId', 'restock', 16, 1));
  supplyEvents.push(stockEvent('supply-noodle-01', 'supplyId', 'restock', 6, 2, { expiresOn: supplyToday(now + 20 * DAY_MS) }));

  function wish(id, name, kind, days, votes, note, extra = {}) {
    const voters = Array.from({ length: votes }, (_, i) => [`demo-member-${i + 1}`, `示範成員 ${i + 1}`]);
    return { id: `demo-wish-${id}`, name, kind, note, url: '', status: 'pending', createdAt: daysAgo(days),
      votes, voterIds: voters.map(([voter]) => voter), voterNames: Object.fromEntries(voters), ...extra };
  }

  const bought = (kind, item, days) => ({
    status: 'purchased', purchaseUpdatedAt: daysAgo(days),
    purchasedProduct: { kind, id: item.id, name: item.name, flavor: item.flavor || '' },
  });
  const wishes = [
    wish('peach', '白桃烏龍', 'drink', 6, 4, '想喝不加糖的果香茶。'),
    wish('cookie', '海鹽燕麥餅乾', 'snack', 3, 2, '下午可以搭茶一起吃。'),
    wish('noodle', '味噌杯麵', 'noodle', 1, 2, '想試試口味清爽的杯麵。'),
    wish('ice', '百吉布丁雪糕', 'frozen', 13, 3, '想吃布丁口味的冰。', bought('frozen', extraSupplies[2], 2)),
    wish('tea', '日月潭紅茶', 'drink', 11, 5, '想補一些紅茶。', bought('drink', tea, 1)),
    wish('bar', '花生巧克力蛋白棒', 'snack', 8, 2, '希望多一個蛋白質點心。', bought('snack', extraSupplies[0], 3)),
  ];

  return { catalogVersion: 4, caseSizeVersion: 1, drinks, events, supplies, supplyEvents, wishes,
    lastInventoryAt: daysAgo(3), restockCategories: [{ id: 'drink-pack:鋁箔包', marked: true, revision: 1 }],
    restockPreferences: [
      { kind: 'snack', itemId: 'supply-snack-03', mode: 'consider', updatedAt: daysAgo(2) },
      { kind: 'drink', itemId: tea.id, mode: 'consider', updatedAt: daysAgo(2) },
    ],
  };
}
