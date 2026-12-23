import { workingDaysBetween } from './workdays.js';
import { renderCoffeeArrival, renderCoffeeWarehouse, coffeeFormFields, coffeeInventory, coffeeKey, coffeeStockEvents, coffeeWeight, coffeePounds } from './coffee.js';
import { largeDrinkArrivals } from './arrival-guard.js';
import { escapeHtml as h, safeUrl, uid, number, restockQuantity, stocktakeQuantities, getConsumption } from './domain.js';
import { InventoryStore } from './store.js';
import { CATEGORIES_ORDER, DEFAULT_CASE_SIZE } from './catalog.js';
import { drinkPack, renderFridge, renderFridgePopularity, bindPantryShelfBounce, renderPantryCategoryBar, selectPantryCategory, syncFridgeDoor, syncFridgeScene, movePantryPager } from './fridge.js';
import { GoogleInventoryStore } from './google-store.js';
import { createPublicFirestoreShelfReader } from './firestore-shelves.js';
import { archivedFoodWishId, wishSupportDetails, wishSupportPreview, wishVoterName, WISH_PRODUCT_KINDS, wishWarehouseProducts } from './wish-support.js';
import { renderDrinkInformation } from './drink-information.js';
import { findProductPhoto } from './product-photos.js';
import { initialSupplies, groupSnackItems, SUPPLY_KINDS, SNACK_CATEGORIES, SNACK_UNITS, supplyUnits, supplyNeedsExpiry, supplyBatches, supplyHasUntrackedExpiry, supplyExpiryStatus, supplyToday, validSupplyExpiry } from './supplies.js';
import { arrivalsSinceZeroStocktake, inventoryActivity, inventoryTotals, snackFlavorStatistics, recentArrivalEvents } from './inventory-activity.js';
import { groupRestockItems, snackPackHint, snackProductKey, supplyLabel, matchesSupplyInventoryFilter } from './supplies.js';
import { RESTOCK_MODES, hasRecordedStock, isLowStockItem, isOutOfStockItem, inventoryLowThreshold, matchesInventoryStockFilter, sortInventoryItems, restockPreferenceMode } from './restock-preferences.js';
import { RESTOCK_CATEGORY_OPTIONS } from './restock-categories.js';
import { groupEmptyStock } from './empty-stock.js';
import { CONSUMPTION_KINDS, STOCK_RANKING_DAYS, buildConsumptionRecords, consumptionPeriod, selectConsumption, stockPopularity } from './consumption.js';
import { renderConsumptionControls, renderConsumptionResults } from './consumption-view.js';
import { gachaDay, gachaResetDelay, drawGacha, readDailyGacha, saveDailyGacha, chooseGachaDrink, chooseGachaSnack, renderGacha, gachaFlightKeyframes, GACHA_ANIMATION_MS, GACHA_OPEN_MS, GACHA_FLIGHT_MS, GACHA_UNFOLD_MS } from './gacha.js';
import { renderSnackDrawerRoom } from './snack-room.js';
import { findFrozenProduct, renderFrozenProductDetails, renderFrozenProductPhoto, renderFrozenShelf } from './frozen-shelf.js';

const store = window.DRINKS_CONFIG?.provider === 'google' ? new GoogleInventoryStore(window.DRINKS_CONFIG) : new InventoryStore(window.DRINKS_CONFIG);
const siteTitle = store.showcase ? '茶水間補給站' : '宏穩茶水間';
const firestoreShelfReader = store.mode === 'google' && window.DRINKS_CONFIG?.firestoreProjectId
  ? createPublicFirestoreShelfReader(window.DRINKS_CONFIG.firestoreProjectId) : null;
const fetchFirestorePreview = (viewName) => firestoreShelfReader?.(viewName).catch(() => null);
const $ = (selector) => document.querySelector(selector);
const main = $('#main');
const modal = $('#modal');
const navigation = $('#navigation');
const categories = CATEGORIES_ORDER;
const categoryNames = () => [...new Set([...categories, ...store.data.drinks.map((drink) => drink.category)])];
const activeDrinks = () => store.data.drinks.filter((drink) => drink.active !== false);
const packagingTypes = ['窄瓶鋁箔包', '鋁箔包', '鐵罐', '小型鐵罐', '長鐵罐', '寶特瓶', '大瓶裝', '其他'];
const restockViews = { restock: 'drink', 'restock-snack':'snack', 'restock-frozen':'frozen', 'restock-noodle': 'noodle', 'restock-coffee':'coffee', 'restock-toner': 'toner' };
const NEW_ARRIVAL_VALUE = '__new__';
const viewNames = { overview: '飲料冰箱', wishes: '採買許願池', admin: '管理後台', products: '倉庫庫存', count: '快速盤點', restock: '到貨入庫 · 飲料', 'restock-snack':'到貨入庫 · 零食', 'restock-frozen':'到貨入庫 · 冰品', 'restock-noodle': '到貨入庫 · 泡麵', 'restock-toner': '到貨入庫 · 碳粉', 'manage-wishes': '願望管理', history: '異動紀錄' };
viewNames.consumption = '消耗排行榜';
viewNames.gacha = '今日補給扭蛋';
viewNames['snack-drawer'] = '零食抽屜';
viewNames['restock-coffee'] = '到貨入庫 · 咖啡豆';
const adminViews = new Set(['admin', 'consumption', 'products', 'count', ...Object.keys(restockViews), 'manage-wishes', 'history']);
let view = 'overview';
let wishFilter = 'all';
let wishManagementFilter = 'all';
let historyFilter = 'count';
let returnWishToShow;
const wishKind = wish => WISH_PRODUCT_KINDS.includes(wish?.kind) ? wish.kind : 'drink';
const wishKindLabel = kind => SUPPLY_KINDS[kind] || '飲料';
const wishKindOptions = (kind = '') => `<option value=""${kind ? '' : ' selected'} disabled>請選擇許願類型</option>${WISH_PRODUCT_KINDS.map(value => `<option value="${value}"${kind === value ? ' selected' : ''}>${h(wishKindLabel(value))}許願</option>`).join('')}`;
let filter = 'all';
let query = '';
let category = '';
let display = 'fridge';
let fridgeOpen = false;
let fridgeShelfPreview = null;
const frozenShelf = { items: [], status: 'idle', pending: null };
try { if (localStorage.getItem('holdwin-display') === 'list') display = 'list'; } catch { /* optional display preference */ }
let dirty = false;
let modalDirty = false;
let busy = false;
let refreshing = false;
let routeLoading = false;
let inputSequence = 0;
let ready = false;
let toastTimer;
let routeSequence = 0;
let warehouseKind = 'drink';
let warehouseArchiveShortcut = false;
let supplyQuery = '';
let supplyFilter = 'all';
let supplyCategory = '';
let supplyProduct = '';
let supplyHistorySource = null;
let supplyHistoryByItem = new Map();
let countKind = 'drink';
const countFilters=Object.fromEntries(['drink','snack','frozen','noodle','toner'].map(kind=>[kind,{category:'',product:'',query:''}]));
let popularityExpanded = false;
let fridgePopularity = null;
let fridgePopularityReadAt = -Infinity;
let popularityLoading = false;
let popularityError = false;
let adminZeroItems = [];
const adminRestockKinds = ['drink', 'snack', 'frozen', 'noodle', 'toner'];
let adminRestockKind = 'all';
let adminRestockSummary;
let adminRestockRows = [];
const rankingState = {kind:'drink',days:STOCK_RANKING_DAYS,unit:'',category:'',query:'',archived:true,combineSnackUnits:true};
let rankingCache = null;
const gachaStorageKey=`holdwin-gacha-v1:${location.pathname.replace(/index\.html$/,'')}`;
let gachaState = null;
let gachaDayTimer;

const dateOptions = { timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit' };
const dateFormatter = new Intl.DateTimeFormat('zh-TW', dateOptions);
const dateTimeFormatter = new Intl.DateTimeFormat('zh-TW', {
  ...dateOptions, year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
});
const formatDate = (value, time = false) => value ? (time ? dateTimeFormatter : dateFormatter).format(new Date(value)) : '尚未盤點';
const daysAgo = (date) => date ? Math.max(0, Math.floor((Date.now() - Date.parse(date)) / 86400000)) : null;
const total = (items, field) => items.reduce((sum, item) => sum + item[field], 0);
const stockEvents = () => [...store.data.events,...(store.supplyEvents || []),...coffeeStockEvents(store.coffeeReceipts)].filter((event) => ['count', 'restock','expiry-close','expiry-set'].includes(event.type));
const supplyItems = () => store.supportsSupplies ? store.supplies : initialSupplies();
const supplyById = id => supplyItems().find(item=>item.id===id);
const preferenceMode = (kind,id) => restockPreferenceMode(store.restockPreferences||[],kind,id);
const restockPaused = (kind,id) => preferenceMode(kind,id)!=='normal';
const sortedStock = items => sortInventoryItems(items,store.restockPreferences||[]);
const countNameCollator = new Intl.Collator('zh-Hant-TW-u-co-stroke',{numeric:true,sensitivity:'base'});
function sortedCountItems(items) {
  const byName = [...items].sort((a, b) => countNameCollator.compare(a.name, b.name) ||
    countNameCollator.compare(a.flavor || '', b.flavor || ''));
  return sortInventoryItems(byName);
}
const needsRestock = (item,kind='drink') => preferenceMode(kind,item.id)==='consider';
const eventItem = event => event.coffeeId ? coffeeInventory(store.coffeeReceipts).find(item=>item.id===event.coffeeId) : event.supplyId ? supplyById(event.supplyId) : drinkById(event.drinkId);
const eventExpiry = event => event.expiresOn || (event.batchId ? (store.supplyEvents||[]).find(batch=>batch.id===event.batchId)?.expiresOn : null);
const clone = () => structuredClone(store.data);
const iconFor = (cat) => ({ '牛乳／植物奶': '🥛', 茶飲: '🍵', 咖啡: '☕', 果汁: '🍊', 汽水: '🥤', 其他: '🧃' })[cat] || '🧃';
const drinkById = (id) => store.data.drinks.find((drink) => drink.id === id);
const visibleDrinkById = (id) => (view === 'overview' && fridgeShelfPreview?.drinks.find((drink) => drink.id === id)) || drinkById(id);
const button = (label, action, extra = '', classes = '') => `<button class="button ${classes}" data-action="${action}" ${extra}>${label}</button>`;
const drinkCell = (drink) => `<div class="drink-cell"><span class="drink-avatar cat-${h(drink.category)}" aria-hidden="true">${h(drink.icon || iconFor(drink.category))}</span><div><strong>${h(drink.name)}</strong><small>${drink.perCase ? `每箱 ${drink.perCase} ${h(drink.unit)}` : '每箱數量待設定'}${drink.lastCountAt ? '' : hasRecordedStock(drink) ? ' · 依入庫紀錄' : ' · 尚無庫存紀錄'}</small></div></div>`;
const heading = (eyebrow, title, description, actions = '') => `<div class="page-heading"><div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="page-description">${description}</p></div><div class="heading-actions">${actions}</div></div>`;
const empty = (title, description, action = '') => `<div class="empty-state"><span class="empty-icon" aria-hidden="true">🧃</span><h2>${title}</h2><div>${description}</div>${action}</div>`;
const recorderField = () => '<label class="field recorder-field">登記人<input name="recorder" required maxlength="80" autocomplete="name" placeholder="請填姓名或大家認得的稱呼"></label>';

function toast(message, error = false) {
  const element = $('#toast');
  clearTimeout(toastTimer);
  element.textContent = message;
  element.className = error ? 'error' : '';
  element.hidden = false;
  toastTimer = setTimeout(() => { element.hidden = true; }, error ? 14000 : 4500);
}

function celebrateWish() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) return;
  const decoration = document.createElement('div');
  decoration.className = 'wish-confetti';
  decoration.setAttribute('aria-hidden', 'true');
  const colors = ['#c97154', '#dab36d', '#80966b', '#b27188', '#e8cbb7'];
  const papers = Array.from({ length: 30 }, (_, index) => {
    const piece = document.createElement('i');
    piece.style.background = colors[index % colors.length];
    return piece;
  });
  decoration.append(...papers);
  document.body.append(decoration);
  for (const [index, piece] of papers.entries()) {
    const x = (index / (papers.length - 1) - .5) * Math.min(520, innerWidth * .94);
    const peak = 28 + Math.random() * 95;
    const rotation = (index % 2 ? -1 : 1) * (130 + Math.random() * 300);
    piece.animate([
      { transform: 'translate(0, 0) rotate(0)', opacity: 1 },
      { transform: `translate(${x * .65}px, ${-peak}px) rotate(${rotation * .5}deg)`, opacity: 1, offset: .36 },
      { transform: `translate(${x}px, ${95 + Math.random() * 115}px) rotate(${rotation}deg)`, opacity: 0 },
    ], { duration: 860 + index * 9, easing: 'ease-out' });
  }
  setTimeout(() => decoration.remove(), 1200);
}

function updateChrome() {
  $('#breadcrumb-current').textContent = viewNames[view];
  document.title = `${viewNames[view]} · ${siteTitle}`;
  const inAdmin = adminViews.has(view) && (store.canManage || store.canEdit);
  document.body.dataset.area = inAdmin ? 'admin' : 'front';
  document.body.dataset.view = view;
  document.querySelectorAll('[data-editor]').forEach((element) => { element.hidden = !inAdmin; });
  document.querySelectorAll('[data-front]').forEach((element) => { element.hidden = inAdmin; });
  document.querySelectorAll('nav [data-view]').forEach((element) => {
    const active = element.dataset.view === view || (element.dataset.view === 'restock' && Object.hasOwn(restockViews, view));
    element.classList.toggle('active', active);
    if (active) element.setAttribute('aria-current', 'page');
    else element.removeAttribute('aria-current');
  });
  const source = store.dataProvider === 'firebase' ? 'Firebase 共用資料' : store.mode === 'google' ? 'Google 共用資料' : store.mode === 'demo' ? '本機示範' : '共用資料';
  $('#connection-status').textContent = store.revalidateOnStart ? `上次讀取的資料${refreshing ? ' · 更新中…' : ''}` : `${source} · ${inAdmin ? '管理後台' : '前台瀏覽'}`;
  $('#connection-status').hidden = view === 'snack-drawer';
  $('#refresh-button').hidden = view === 'snack-drawer';
  $('#auth-button').textContent = inAdmin ? '返回前台' : '管理後台';
  $('#logout-button').hidden = !store.user;
  const banner = $('#mode-banner');
  banner.hidden = store.mode !== 'demo';
  if (store.showcase) banner.innerHTML = '<strong>作品集 Demo</strong>　可使用暱稱試操作，變更只儲存在此瀏覽器。 <a class="text-link" href="./demo/">作品介紹</a> · <button class="cell-action" type="button" data-action="reset-showcase">重置示範</button>';
  else if (store.mode === 'demo') banner.innerHTML = inAdmin
    ? '<strong>本機管理示範</strong>　免登入；盤點及入庫請填登記人。資料只存在此瀏覽器。'
    : '<strong>本機示範</strong>　目前是本機示範；飲料依公司清單建立，實際數量待盤點，不會跨裝置同步。';
}

function stockPill(drink) {
  if(needsRestock(drink))return '<span class="pill pill-low">需要補貨</span>';
  if(!hasRecordedStock(drink))return '<span class="pill pill-muted">尚無數量紀錄</span>';
  if(isOutOfStockItem(drink))return '<span class="pill pill-muted">無庫存</span>';
  return '<span class="pill pill-muted">'+(matchesInventoryStockFilter(drink,'low')?'庫存量少':'已有庫存')+'</span>';
}

function restockPreferenceNotice() {
  if(store.mode==='google'&&!store.supportsNamedRestock)return '<div class="info-box restock-preference-upgrade">更新原 Google 部署後，就能填姓名勾選需要補貨；入庫成功會自動取消該品項的補貨勾選。</div>';
  if(store.mode==='google'&&store.supportsManualRestock&&!store.supportsArchivedRestock)return '<div class="info-box restock-preference-upgrade">更新原 Google 部署後，即可在所有歷史品項勾選需要補貨。</div>';
  return store.mode==='google'&&!store.supportsManualRestock?'<div class="info-box restock-preference-upgrade">勾選「需要補貨」需先更新 Apps Script 部署，之後會在不同裝置共用。<a href="https://github.com/reytai-hldwn/pantry/blob/main/docs/SUPPLIES-SETUP.md" target="_blank" rel="noopener noreferrer">查看更新步驟 ↗</a></div>':'';
}

function restockControls(item,kind='drink') {
  const archivedSupported=item.active!==false||item.autoArchived||store.supportsArchivedRestock;
  const marked=needsRestock(item,kind);
  return `<div class="restock-control" data-restock-control data-restock-kind="${kind}" data-restock-id="${h(item.id)}"><label class="restock-toggle${marked?' is-marked':''}"><input type="checkbox" data-restock-toggle data-restock-kind="${kind}" data-restock-id="${h(item.id)}"${marked?' checked':''}${archivedSupported&&store.supportsNamedRestock&&store.supportsManualRestock&&(kind!=='snack'||store.supportsSnackRestockFlags)?'':' disabled'}><span>需要補貨</span></label><span class="restock-save-status" data-restock-progress role="status"></span></div>`;
}
function restockState(item,kind='drink') { return restockControls(item,kind); }

async function saveRestockPreference(control,mode) {
  const kind=control.dataset.restockKind,itemId=control.dataset.restockId;
  if(busy){if(control.matches('[data-restock-toggle]'))control.checked=preferenceMode(kind,itemId)==='consider';return;}
  if(store.requiresRestockAuth&&!store.hasRestockAuthorization){
    if(control.matches('[data-restock-toggle]'))control.checked=preferenceMode(kind,itemId)==='consider';
    openRestockAuth({kind,itemId,mode,expectedMode:preferenceMode(kind,itemId)});return;
  }
  const container=control.closest('[data-restock-control]'),controls=[...document.querySelectorAll('[data-restock-control] input,[data-restock-control] button')],disabled=controls.map(input=>input.disabled);
  const expectedMode=preferenceMode(kind,itemId);
  controls.forEach(input=>{input.disabled=true;});container.setAttribute('aria-busy','true');container.querySelector('[data-restock-progress]').textContent='儲存中…';
  try{
    await withBusy(async()=>{
      let saved;
      try{saved=await store.setRestockPreference({kind,itemId,mode,expectedMode});}
      catch(error){if(error.code==='restock_auth')openRestockAuth({kind,itemId,mode,expectedMode});throw error;}
      render();googleWriteToast(saved.mode!==mode?'設定已有較新的更新，已顯示最新狀態。':mode==='consider'?'已勾選需要補貨，紀錄數量不變。':'已取消補貨勾選，紀錄數量不變。');
    },control);
  }finally{
    if(container.isConnected){
      controls.forEach((input,index)=>{input.disabled=disabled[index];});
      container.querySelector('[data-restock-toggle]').checked=preferenceMode(kind,itemId)==='consider';
      container.removeAttribute('aria-busy');container.querySelector('[data-restock-progress]').textContent='';
    }
  }
}

function forecast(drink) {
  if(restockPaused('drink',drink.id))return `<span class="cell-note">${RESTOCK_MODES[preferenceMode('drink',drink.id)]}</span>`;
  const result = getConsumption(drink.id, store.data.events);
  if (result.anomaly) return '<span class="cell-note" title="盤點出現未登記的庫存增加，請確認補貨紀錄">紀錄待確認</span>';
  if (result.dailyRate === null || !drink.lastCountAt) return '<span class="cell-note">累積盤點中</span>';
  if (result.dailyRate === 0) return '<span class="cell-note">暫無消耗</span>';
  const elapsed = workingDaysBetween(drink.lastCountAt, Date.now());
  const remaining = Math.max(0, drink.stock - elapsed * result.dailyRate);
  const days = Math.max(0, Math.ceil((remaining - drink.threshold) / result.dailyRate));
  return `<span class="cell-note${days < 3 ? ' stale-indicator' : ''}">${days === 0 ? '建議近期確認' : `約 ${days} 個工作日後補貨`}</span><br><span class="cell-note">平均 ${result.dailyRate.toFixed(1)}／工作日</span>`;
}

function inventoryToolbar(warehouse = false) {
  const itemTypes = warehouse ? '飲料' : '飲料或冰品';
  const categories = categoryNames();
  return `<div class="toolbar">${warehouse ? `<div class="filter-tabs" role="group" aria-label="倉庫篩選">${[['low', '庫存量少'], ['all', '供應中'], ['archived', '歷史品項']].map(([value, label]) => `<button class="filter-tab ${filter === value ? 'selected' : ''}" data-filter="${value}" aria-pressed="${filter === value}">${label}</button>`).join('')}</div>` : ''}
    <div class="search-controls"><label class="search-field"><span aria-hidden="true">⌕</span><input id="search" type="search" maxlength="80" placeholder="找找${itemTypes}…" aria-label="搜尋${itemTypes}" value="${h(query)}"></label>${warehouse ? `<select id="category-filter" aria-label="篩選飲料分類"><option value="">所有分類</option>${categories.map(name => `<option value="${h(name)}"${category === name ? ' selected' : ''}>${h(name)}</option>`).join('')}</select>` : ''}</div>
    ${warehouse ? '' : renderPantryCategoryBar([...new Set([...categories.filter(name => name !== '咖啡'), '冰品'])], category, '飲料與冰品分類', true)}</div>`;
}

function renderOverview() {
  const previousPopularity = main.querySelector('.fridge-popularity');
  if (previousPopularity) popularityExpanded = previousPopularity.open;
  const rankPosition = previousPopularity?.querySelector('[data-pantry-page-track]')?.scrollLeft;
  main.innerHTML = `<div class="pantry-heading">${heading('OPEN A LITTLE HAPPINESS', '今天，喝點什麼？', '果汁、茶飲，還有冰品，隨時來冰箱補給。')}</div>` +
    `<section class="pantry-overview" aria-label="飲料冰箱"><div class="inventory-panel fridge-panel${fridgeOpen ? ' is-browsing' : ''}">${inventoryToolbar()}<div id="inventory-table"></div></div></section>`;
  $('.fridge-panel > .toolbar').hidden = !fridgeOpen;
  renderInventoryTable();
  const ranking = main.querySelector('.fridge-popularity [data-pantry-page-track]');
  if (ranking && rankPosition) ranking.scrollLeft = rankPosition;
}

const loadSnackDrawerModule = () => import('./snack-drawer.js');

function renderSnackDrawer() {
  if (main.firstElementChild?.classList.contains('snack-drawer')) return;
  const root = document.createElement('div');
  root.className = 'snack-drawer';
  const preview = store.mode === 'google' ? store.cachedSnackDrawerPreview() : null;
  const previewRead = preview ? null : fetchFirestorePreview('snack-drawer')?.then((snapshot) =>
    snapshot && { supplies: snapshot.rows, data: { wishes: [] }, capturedAt: snapshot.capturedAt });
  const readWarehouse = force => store.mode === 'google' ? store.readSnackDrawer(force) : Promise.resolve(store);
  const initialRead = readWarehouse(false);
  initialRead.catch(() => {});
  root.innerHTML = renderSnackDrawerRoom();
  const guide = root.querySelector('.snack-guide');
  let queuedOpen;
  function queueOpen(event) {
    const trigger = event.target.closest('.snack-guide, .snack-hit');
    if (trigger && !queuedOpen) {
      queuedOpen = trigger;
      guide.querySelector('text').textContent = '正在開啟…';
      guide.setAttribute('aria-busy', 'true');
    }
  }
  root.addEventListener('click', queueOpen);
  const load = async () => {
    try {
      const { mountSnackDrawer } = await loadSnackDrawerModule();
      if (root.isConnected) {
        root.removeEventListener('click', queueOpen);
        Object.assign(root, mountSnackDrawer(root, showModal, readWarehouse, renderArchivedFoodActions, { preview, initialRead, previewRead }));
        if (queuedOpen) {
          guide.querySelector('text').textContent = '拉開零食抽屜';
          guide.removeAttribute('aria-busy');
          queuedOpen.click();
        }
      }
    } catch {
      if (!root.isConnected) return;
      root.innerHTML = '<div class="panel"><h1>零食抽屜</h1><p>暫時無法開啟零食抽屜。</p><button class="button" type="button">重新載入</button></div>';
      root.querySelector('button').addEventListener('click', () => location.reload());
    }
  };
  main.replaceChildren(root);
  load();
}

function arrivalItems(kind='drink') {
  const items=kind==='drink'?store.data.drinks:supplyItems().filter(item=>item.kind===kind);
  return [...sortedStock(items.filter(item=>item.active!==false)),...sortedStock(items.filter(item=>item.active===false))];
}
function arrivalOptionHtml(item,selected='') {
  const archived=item.active===false,disabled=archived&&!store.supportsArchivedArrivals;
  return `<option value="${h(item.id)}"${selected===item.id?' selected':''}${disabled?' disabled':''}>${arrivalOptionLabel(item)}${disabled?'（請先更新 Google 部署）':''}</option>`;
}
function newDrinkCategoryField(batch = false) {
  return `<label class="field">飲料分類<select ${batch ? 'data-batch-category' : 'name="newCategory"'} required><option value="" selected disabled>請選擇分類</option>${categories.map(value => `<option value="${h(value)}">${h(value)}</option>`).join('')}</select></label>${store.supportsDrinkArrivalCategories ? '' : '<p class="subtle">請先更新原 Apps Script 部署，啟用新品飲料分類儲存。</p>'}`;
}

function batchRowMarkup(kind='snack') {
  const units=kind==='drink'?['包','瓶','罐']:supplyUnits(kind);
  const header = `<div class="batch-row-heading"><label class="field">分類<select data-batch-kind>${[['drink','飲料'],['snack','零食'],['frozen','冰品'],['noodle','泡麵'],['coffee','咖啡豆'],['toner','碳粉']].map(([value,label])=>`<option value="${value}"${kind===value?' selected':''}${(value==='frozen'&&!store.supportsFrozen)||(value==='coffee'&&!store.supportsCoffee)?' disabled':''}>${label}</option>`).join('')}</select></label>${button('移除此列','batch-remove','type="button"','button-small button-plain')}</div>`;
  if(kind==='coffee')return `${header}<label class="field">品牌<input data-batch-coffee-brand required maxlength="80"></label><div class="form-grid"><label class="field">每包重量（磅）<input data-batch-coffee-pounds required type="number" inputmode="decimal" min="0.5" max="9999" step="0.5" value="0.5"></label><label class="field">本次入庫包數<input data-batch-quantity required type="number" inputmode="numeric" min="1" max="9999" step="1"></label></div><p class="subtle">半磅約 227 公克；1 磅約 454 公克。入庫時間自動記錄。</p><input data-batch-note type="hidden">`;
  return `${header}${kind==='toner'?'':newArrivalShortcut(kind, 'batch-new-item')}<label class="field">找品名／口味<input type="search" data-batch-search maxlength="80" placeholder="輸入關鍵字縮小選單"></label><label class="field">入庫品項<select data-batch-item required></select></label><fieldset class="batch-new" disabled hidden><legend>新增品項</legend><label class="field">品名<input data-batch-name required maxlength="80"></label>${kind==='snack'?`<label class="field">口味（選填）<input data-batch-flavor maxlength="80"></label><label class="field">零食分類<select data-batch-category required><option value="" selected disabled>選擇分類</option>${SNACK_CATEGORIES.map(category=>`<option>${h(category)}</option>`).join('')}</select></label>`:kind==='drink'?newDrinkCategoryField(true):''}<label class="field">單位<select data-batch-unit>${units.map(unit=>`<option>${unit}</option>`).join('')}</select></label></fieldset><p class="subtle" data-batch-pack-hint hidden></p><div class="form-grid"><label class="field"><span data-batch-quantity-label>本次入庫數量</span><input data-batch-quantity required type="number" inputmode="numeric" min="1" max="999999" step="1"></label>${kind==='noodle'?`<label class="field">保存期限（必填）<input data-batch-expiry type="date" required min="${supplyToday()}"></label>`:''}</div><label class="field">備註（選填）<input data-batch-note maxlength="500"></label>`;
}
function updateBatchPicker(row){
  if(row.querySelector('[data-batch-kind]').value==='coffee')return;
  const kind=row.querySelector('[data-batch-kind]').value,select=row.querySelector('[data-batch-item]'),selected=select.value,query=row.querySelector('[data-batch-search]').value.trim().toLocaleLowerCase();
  const items=arrivalItems(kind);
  const matches=items.filter(item=>item.id===selected||!query||supplyLabel(item).toLocaleLowerCase().includes(query));
  select.innerHTML=`<option value="" disabled${selected?'':' selected'}>選擇入庫品項</option>${kind==='toner'?'':`<option value="${NEW_ARRIVAL_VALUE}"${selected===NEW_ARRIVAL_VALUE?' selected':''}>＋ 新增品項</option>`}${matches.map(item=>arrivalOptionHtml(item,selected)).join('')}`;
  const fields=row.querySelector('.batch-new'),isNew=select.value===NEW_ARRIVAL_VALUE;fields.disabled=!isNew;fields.hidden=!isNew;
  updateBatchQuantityLabel(row);
  const hint=row.querySelector('[data-batch-pack-hint]');hint.textContent=snackPackHint(items.find(item=>item.id===select.value));hint.hidden=!hint.textContent;
}
function updateBatchQuantityLabel(row) {
  const kind=row.querySelector('[data-batch-kind]').value,id=row.querySelector('[data-batch-item]').value;
  const item=kind==='drink'?drinkById(id):supplyById(id);
  const unit=id===NEW_ARRIVAL_VALUE?row.querySelector('[data-batch-unit]').value:item?.unit;
  row.querySelector('[data-batch-quantity-label]').textContent=`本次入庫數量${unit?`（${unit}）`:''}${kind==='drink'?'，不是箱數':''}`;
}
function appendBatchRow(form,kind){
  const list=form.querySelector('.batch-rows');if(list.children.length>=30)throw new Error('一次最多 30 列。');
  const row=document.createElement('section');row.className='batch-row';row.id='batch-'+uid();row.innerHTML=batchRowMarkup(kind);row.querySelector('[data-action=batch-remove]').dataset.id=row.id;list.append(row);updateBatchPicker(row);
}
function openBatchArrival(){
  if(!store.supportsBatchArrival)throw new Error('請先更新原 Apps Script 部署，啟用批次多品項入庫。');
  showModal('批次多品項入庫','可混合六個分類，依單位數量入庫；同品項不同效期可分列。一次最多 30 列。',`<form id="batch-arrival-form">${recorderField()}<div class="batch-rows"></div><div class="form-actions">${button('＋ 新增一列','batch-add','type="button"','button-outline')}<button type="submit" class="button">確認整批入庫</button></div><p class="subtle">先檢查整批資料，再一次儲存。零食口味選填，泡麵每列必填保存期限。</p></form>`);
  appendBatchRow($('#batch-arrival-form'),restockViews[view]||warehouseKind||'snack');
}
function openSnackDetails(id){
  const item=supplyById(id);if(!item||item.kind!=='snack'||!store.supportsSnackFlavors)throw new Error('請先更新 Google 部署，啟用口味欄位。');
  showModal('編輯零食品名與口味','相同品名可以分不同口味；這次不更動庫存與入庫紀錄。',`<form id="snack-details-form" data-id="${h(id)}" data-expected-name="${h(item.name)}" data-expected-flavor="${h(item.flavor||'')}"><label class="field">品名<input name="name" value="${h(item.name)}" required maxlength="80"></label><label class="field">口味（選填）<input name="flavor" value="${h(item.flavor||'')}" maxlength="80"></label><div class="form-actions"><button type="submit" class="button">儲存品名與口味</button>${button('取消','close-modal','type="button"','button-outline')}</div></form>`);
}
function renderSnackFlavorStats(){
  const details = document.createElement('details');
  details.className = 'panel snack-flavor-stats';
  details.innerHTML = '<summary>品名與口味統計</summary>';
  details.addEventListener('toggle', function loadStatistics() {
    if (!details.open) return;
    details.removeEventListener('toggle', loadStatistics);
    const rows = snackFlavorStatistics(supplyItems(), store.supplyEvents || []);
    details.insertAdjacentHTML('beforeend', `<p class="subtle">累計入庫是到貨量。每5個工作日消耗依兩次實際盤點與中間入庫估算，排除週末；未滿一個工作日或數量異常的區間不採用，資料不足顯示累積盤點中。</p><div class="table-scroll"><table><thead><tr><th>品名</th><th>口味</th><th>累計入庫</th><th>每5個工作日消耗</th></tr></thead><tbody>${rows.map(row=>`<tr><td>${h(row.name)}</td><td>${h(row.flavor||'未填口味')}</td><td>${row.arrivals} ${h(row.unit)}</td><td>${row.weekly===null?'累積盤點中':`${row.weekly} ${h(row.unit)}`}</td></tr>`).join('')}</tbody></table></div>`);
  });
  main.append(details);
}

function renderWarehouse() {
  const marked = store.data.drinks.filter((drink) => needsRestock(drink)).length;
  const tabs=`<div class="warehouse-kind-tabs" role="group" aria-label="庫存類型">${[['drink','飲料'],['snack','零食'],['frozen','冰品'],['noodle','泡麵'],['coffee','咖啡豆'],['toner','碳粉']].map(([kind,label])=>`<button type="button" class="filter-tab${warehouseKind===kind?' selected':''}" data-action="warehouse-kind" data-id="${kind}" aria-pressed="${warehouseKind===kind}">${label}</button>`).join('')}</div>`;
  const actions=(warehouseKind==='coffee'?'<a href="#restock-coffee" class="button">＋ 咖啡豆入庫</a>':warehouseKind==='frozen'?'<a href="#restock-frozen" class="button">＋ 新增冰品</a>':'')+button('↓ 匯出庫存','export','','button-outline')+(warehouseKind==='coffee'?'':warehouseKind==='drink'?button('＋ 快速新增飲料','quick-add-drink'):button(warehouseKind==='snack'?'快速盤點零食':'盤點這一類','supply-count-kind',`data-id="${warehouseKind}"${canSupplyArrive(warehouseKind)?'':' disabled'}`));
  main.innerHTML=heading('WAREHOUSE INVENTORY','倉庫庫存，補貨有依據',warehouseKind==='coffee'?'咖啡豆以品牌、每包磅數與包數管理，入庫後自動累加；實際盤點再校正。':'人工勾選需要補貨的品項排最前、數字標紅；其餘由少到多排列，尚無數量紀錄排最後。',actions)+tabs+(warehouseKind==='coffee'?'':restockPreferenceNotice());
  if(warehouseKind==='coffee'){main.innerHTML+=renderCoffeeWarehouse(store.coffeeReceipts,{enabled:store.supportsCoffee,formatDate});return;}
  if(warehouseKind==='drink'){
    main.innerHTML+=`<div class="admin-summary"><span>${activeDrinks().length} 種供應中</span><span class="warehouse-alert">${marked} 種已勾選需要補貨</span><span>最近完整盤點 ${formatDate(store.data.lastInventoryAt)}</span></div><div class="inventory-panel">${inventoryToolbar(true)}<div id="inventory-table"></div></div>`;
    renderInventoryTable();
  }else{
    main.innerHTML+=supplyUpgradeNotice(warehouseKind)+(supplyNeedsExpiry(warehouseKind)?supplyExpirySetNotice():'')+`<div class="supply-intro"><p>${warehouseKind==='frozen'?'冰品依支、杯、盒等實際包裝登記，補貨以人工勾選為準；庫存為 0 自動歸入歷史品項。':warehouseKind==='toner'?'固定黑、黃、紅、藍四色，單位為盒。':warehouseKind==='snack'?'依包裝單位登記，數量是最近確認與後續入庫的紀錄值。快沒了時可更新數量，想補貨時手動勾選。':'依品項使用杯或碗。入庫必填保存期限，分批保留；30 天內到期會提醒。'}直接填寫數量，不做整箱換算；未盤點不當作 0。</p></div>${renderSupplySearchControls()}${warehouseKind==='snack'?'<p class="subtle snack-stock-policy">庫存量少只列出數量 1–10 且已勾選需要補貨的零食；0 自動歸入歷史品項。各口味分開紀錄，零食不顯示效期提醒。</p>':''}<div class="supply-stock-filters filter-tabs" role="group" aria-label="庫存範圍">${[['low','庫存量少'],['all','供應中'],...(warehouseKind==='toner'?[]:[['archived','歷史品項']])].map(([value,label])=>`<button type="button" class="filter-tab${supplyFilter===value?' selected':''}" data-action="supply-stock-filter" data-id="${value}" aria-pressed="${supplyFilter===value}">${label}</button>`).join('')}</div><div class="inventory-panel" id="supply-inventory"></div>`;
    renderSupplyInventory();
    if (warehouseKind === 'snack') renderSnackFlavorStats();
  }
}

function snackProductNames() {
  return [...new Set(supplyItems().filter(item => item.kind === 'snack' && (supplyFilter==='archived'?item.active===false:item.active!==false) && (!supplyCategory || item.category === supplyCategory)).map(item => item.name))].sort((a, b) => a.localeCompare(b, 'zh-TW'));
}
function snackProductOptions() {
  return `<option value="">所有品項</option>${snackProductNames().map(name => `<option value="${h(name)}"${supplyProduct === name ? ' selected' : ''}>${h(name)}</option>`).join('')}`;
}
function renderSupplySearchControls() {
  return `<div class="supply-search-controls${warehouseKind === 'snack' ? ' has-snack-filters' : ''}"><label class="search-field">搜尋品項<input id="supply-search" type="search" maxlength="80" value="${h(supplyQuery)}" placeholder="搜尋${SUPPLY_KINDS[warehouseKind]}…"></label>${warehouseKind === 'snack' ? `<label class="field">零食分類<select id="snack-category-filter" aria-label="篩選零食分類"><option value="">所有分類</option>${SNACK_CATEGORIES.map(value => `<option value="${h(value)}"${supplyCategory === value ? ' selected' : ''}>${h(value)}</option>`).join('')}</select></label><label class="field">品項名稱<select id="snack-product-filter" aria-label="篩選零食品項">${snackProductOptions()}</select></label>` : ''}</div>`;
}
function supplyCountCell(item) {
  const icons = { '太空包':'🥔', '巧克力':'🍫', '甜/鹹餅乾':'🍪', '健康零食':'🌾', '蛋白質零食':'💪', '其他鹹食':'🥨', '其他甜食':'🍬' };
  const icon = item.kind === 'toner' ? `<span class="toner-swatch toner-${h(item.id.split('-').pop())}"></span>` : item.kind === 'noodle' ? '🍜' : item.kind === 'frozen' ? '❄️' : icons[item.category] || '🍿';
  return `<div class="supply-count-item"><span class="drink-avatar supply-count-avatar" aria-hidden="true">${icon}</span><span class="supply-count-label"><strong>${h(item.name)}</strong><small>${item.flavor ? `${h(item.flavor)} · ` : ''}${h(item.kind === 'snack' ? item.category : SUPPLY_KINDS[item.kind])}${snackPackHint(item)?` · ${h(snackPackHint(item))}`:''}</small></span></div>`;
}
function countStockDetails(item, emptyLabel, arrivals) {
  const recorded = hasRecordedStock(item);
  const stock = recorded ? `${item.stock} ${h(item.unit)}` : emptyLabel;
  let detail = recorded ? '依入庫紀錄，尚未實際盤點' : '尚未盤點';
  if (arrivals) {
    const { latest, batches } = arrivals;
    const date = `<time datetime="${h(latest.createdAt)}">${formatDate(latest.createdAt)}</time>`;
    detail = `${batches > 1 ? '最近入庫' : '入庫'} ${date} · ＋${latest.quantity} ${h(item.unit)}`;
  } else if (item.lastCountAt) {
    detail = `上次實際盤點 <time datetime="${h(item.lastCountAt)}">${formatDate(item.lastCountAt, true)}</time>`;
  }
  return `<span class="muted">${stock}</span><small class="count-last-time">${detail}</small>`;
}
function supplyCountTable(items) {
  const arrivals = arrivalsSinceZeroStocktake(items, store.supplyEvents || [], 'supplyId');
  return `<div class="panel supply-count-panel"><div class="table-scroll"><table class="count-table supply-count-table"><colgroup><col class="count-name-width"><col class="count-stock-width"><col class="count-number-width"></colgroup><thead><tr><th>品項</th><th>上次紀錄數量</th><th>這次實際盤點</th></tr></thead><tbody>${items.map(item => `<tr data-count-item="${h(item.id)}" data-count-category="${h(item.category||'')}" data-count-product="${h(item.name)}" data-count-label="${h(supplyLabel(item))}"><td class="supply-count-name">${supplyCountCell(item)}</td><td class="supply-count-stock" data-label="上次紀錄數量">${countStockDetails(item, '尚未確認', arrivals.get(item.id))}</td><td class="supply-count-number" data-label="這次實際盤點"><input class="count-input" type="number" name="${h(item.id)}" data-supply-count min="0" max="999999" step="1" inputmode="numeric" placeholder="未盤點留白" aria-label="${h(supplyLabel(item))}實際剩餘數量"><span class="count-unit">${h(item.unit)}</span></td></tr>`).join('')}</tbody></table></div></div>`;
}

const restockGroupItems = name => supplyItems().filter(item => item.kind === 'snack' && snackProductKey(item.name) === name);
const canToggleSnackGroup = (items, checked) => store.supportsNamedRestock && store.supportsManualRestock && store.supportsSnackRestockFlags &&
  (checked || items.every(item => item.active !== false || item.autoArchived || store.supportsArchivedRestock));

function renderSnackGroupRestock(key, items) {
  if (items.length < 2 || !items.some(item => item.flavor)) return '';
  const marked = items.filter(item => needsRestock(item, 'snack')).length;
  return `<label class="restock-toggle snack-group-restock" title="取消勾選會清除同品名所有口味的補貨標記"><input type="checkbox" data-restock-group="${h(key)}"
    ${marked ? ' checked' : ''}${marked && marked < items.length ? ' data-mixed="true"' : ''}
    ${canToggleSnackGroup(items, marked > 0) ? '' : ' disabled'}><span>整組需要補貨</span></label>`;
}

async function applySnackGroupRestock(intents) {
  let saved = 0;
  try {
    for (const intent of intents) {
      const result = await store.setRestockPreference(intent);
      if (result.mode === intent.mode) saved++;
    }
  } catch (error) {
    render();
    if (error.code === 'restock_auth') {
      openRestockAuth({ operation: 'restock-group', intents: intents.filter(intent => preferenceMode(intent.kind, intent.itemId) !== intent.mode) });
      return;
    }
    throw new Error(`已儲存 ${saved} 個口味。其他口味未確認，請重新勾選後再試。`);
  }
  modalDirty = false;
  if (modal.open) modal.close();
  render();
  googleWriteToast(saved === intents.length ? `已更新整組 ${saved} 個口味的補貨狀態。` : '部分口味已有較新的異動，已顯示最新狀態。');
}

function toggleSnackRestockGroup(control) {
  const items = restockGroupItems(control.dataset.restockGroup);
  if (!items.length) return;
  const marked = items.filter(item => needsRestock(item, 'snack')).length;
  const restoreControl = () => {
    control.checked = marked > 0;
    control.indeterminate = marked > 0 && marked < items.length;
  };
  if (busy || !canToggleSnackGroup(items, marked > 0)) { restoreControl(); return; }
  const mode = control.checked ? 'consider' : 'normal';
  const intents = items.flatMap(item => {
    const expectedMode = preferenceMode('snack', item.id);
    return expectedMode === mode || (mode === 'normal' && expectedMode !== 'consider')
      ? [] : [{ kind: 'snack', itemId: item.id, mode, expectedMode }];
  });
  if (store.requiresRestockAuth && !store.hasRestockAuthorization) {
    restoreControl();
    openRestockAuth({ operation: 'restock-group', intents });
  } else withBusy(() => applySnackGroupRestock(intents), control);
}

function warehouseSupplyHistory() {
  const source = store.supplyEvents;
  if (source === supplyHistorySource) return supplyHistoryByItem;
  supplyHistorySource = source;
  supplyHistoryByItem = new Map();
  for (const event of source || []) {
    let history = supplyHistoryByItem.get(event.supplyId);
    if (!history) {
      history = { events: [], arrival: null, arrivalTime: -Infinity };
      supplyHistoryByItem.set(event.supplyId, history);
    }
    history.events.push(event);
    if (event.type === 'restock') {
      const time = Date.parse(event.createdAt);
      if (time > history.arrivalTime) {
        history.arrival = event;
        history.arrivalTime = time;
      }
    }
  }
  return supplyHistoryByItem;
}

function renderSupplyInventoryRow(item,history,{rowspan=1,showName=true,grouped=false,groupControl=''}={}) {

    const arrival=history?.arrival;
    const color=item.kind==='toner'?item.id.split('-').pop():'';
    const canArrive=canSupplyArrive(item.kind)&&(item.active!==false||store.supportsArchivedArrivals);
    return `<tr class="${grouped?'snack-flavor-row':''}" data-supply-id="${h(item.id)}">${showName?`<td class="supply-col-name" rowspan="${rowspan}"><div class="supply-name">${color?`<span class="toner-swatch toner-${h(color)}" aria-hidden="true"></span>`:`<span class="noodle-mark" aria-hidden="true">${item.kind==='snack'?'▧':item.kind==='frozen'?'❄':'♨'}</span>`}<strong>${h(grouped?item.name:supplyLabel(item))}</strong></div><span class="cell-note">單位：${h(item.unit)}${item.kind==='snack'?` · ${h(item.category)}`:''}${snackPackHint(item)?` · ${h(snackPackHint(item))}`:''}</span>${groupControl}</td>`:''}<td class="supply-col-stock" data-label="${item.kind==='snack'?'紀錄數量':'庫存數量'}">${grouped&&(item.flavor||rowspan>1)?`<strong class="snack-flavor-label">${h(item.flavor||'未填口味')}</strong>`:''}<div class="stock-value ${needsRestock(item,item.kind)?'low warehouse-low':''}">${item.stock===null?(item.kind==='snack'?'尚未確認':'待盤點'):item.stock}<small>${item.stock===null?'':h(item.unit)}</small></div>${item.active===false?'<span class="pill pill-muted">歷史品項</span>':''}${restockState(item,item.kind)}</td>${supplyNeedsExpiry(item.kind)?`<td class="supply-col-expiry" data-label="保存期限／入庫批次">${renderSupplyBatches(item, history?.events)}</td>`:''}<td class="cell-note supply-col-count" data-label="${item.kind==='snack'?'最近數量更新':'最近盤點'}">${formatDate(item.kind==='snack'?[item.lastCountAt,item.lastArrivalAt].filter(Boolean).sort().at(-1):item.lastCountAt,true)}</td><td class="cell-note supply-col-arrival" data-label="最近入庫">${arrival?`${formatDate(arrival.createdAt,true)} · ＋${arrival.quantity} ${h(arrival.unit||item.unit)}`:'尚無紀錄'}</td><td class="supply-col-actions"><div class="inline-actions">${button('＋ 快速入庫','supply-arrival',`data-id="${h(item.id)}"${canArrive?'':' disabled'}`,'button-small button-outline')}${supplyNeedsExpiry(item.kind)?button('補登效期','supply-expiry-set',`data-id="${h(item.id)}"${store.supportsSupplyExpirySet&&(item.kind!=='snack'||store.supportsSnacks)&&item.lastCountAt&&item.stock>0?'':' disabled'}`,'button-small button-outline'):''}${item.kind==='snack'?button('編輯品名／口味','snack-details',`data-id="${h(item.id)}"${store.supportsSnackFlavors&&item.active!==false?'':' disabled'}`,'button-small button-plain'):''}${item.active===false?'':button(item.kind==='snack'?'更新數量':'盤點','supply-count',`data-id="${h(item.id)}"${store.supportsSupplies&&(item.kind!=='snack'||store.supportsSnacks)?'':' disabled'}`,'button-small button-plain')}</div></td></tr>`;

}

function renderSupplyInventory(){
  const target=$('#supply-inventory');if(!target)return;
  const query = supplyQuery.toLocaleLowerCase();
  const items=sortedStock(supplyItems().filter(item=>item.kind===warehouseKind&&matchesSupplyInventoryFilter(item,supplyFilter,store.restockPreferences||[])&&(!supplyCategory||item.kind!=='snack'||item.category===supplyCategory)&&(!supplyProduct||item.kind!=='snack'||item.name===supplyProduct)&&(!query||supplyLabel(item).toLocaleLowerCase().includes(query))));
  const history = warehouseSupplyHistory();
  const groups=warehouseKind==='snack'?groupSnackItems(items):null;
  const body = groups ? groups.map(group => {
    const groupControl = renderSnackGroupRestock(group.key, restockGroupItems(group.key));
    return `<tbody class="snack-product-group" data-snack-product="${h(group.name)}">${group.items.map((item, index) =>
      renderSupplyInventoryRow(item, history.get(item.id), { rowspan: group.items.length, showName: index === 0, grouped: true, groupControl })).join('')}</tbody>`;
  }).join('') : `<tbody>${items.map(item => renderSupplyInventoryRow(item, history.get(item.id))).join('')}</tbody>`;
  target.innerHTML=items.length?`<div class="table-scroll"><table><thead><tr><th>品項</th><th>${warehouseKind==='snack'?'口味與紀錄數量':'庫存數量'}</th>${supplyNeedsExpiry(warehouseKind)?'<th>保存期限／入庫批次</th>':''}<th>${warehouseKind==='snack'?'最近數量更新':'最近盤點'}</th><th>最近入庫</th><th>登記</th></tr></thead>${body}</table></div><div class="table-bottom">顯示 ${items.length} 種${SUPPLY_KINDS[warehouseKind]}${groups?` · ${groups.length} 個品名`:''} · 每次登記保留時間與登記人</div>`:empty('找不到這個品項','換個關鍵字看看。');
  target.querySelectorAll('[data-restock-group][data-mixed]').forEach(control => { control.indeterminate = true; });
}

function renderSupplyBatches(item, events = []){
  const batches=supplyBatches(item.id,events);
  if(!batches.length)return `<span class="cell-note">${item.stock>0?'既有庫存效期待補':item.stock===0?'目前無待處理批次':'首次入庫時登記'}</span>`;
  const first=batches[0],status=supplyExpiryStatus(first.expiresOn);
  return `<details class="supply-batches"><summary><span class="expiry-badge expiry-${status.kind}">${h(first.expiresOn||'未登記日期')} · ${status.label}</span><small>${batches.length} 個批次</small></summary><ul>${batches.map(batch=>{
    const state=supplyExpiryStatus(batch.expiresOn);
    const correct = store.supportsSupplyExpiryCorrection ? button('更正效期', 'supply-expiry-correction', `data-id="${h(batch.id)}"`, 'button-small button-plain') : '';
    return `<li data-batch-id="${h(batch.id)}"><span class="expiry-badge expiry-${state.kind}">${h(batch.expiresOn||'未登記日期')} · ${state.label}</span><span>${batch.type==='expiry-set'?'效期核對':'入庫'} ${batch.quantity} ${h(item.unit)} · ${formatDate(batch.createdAt,true)}</span>${correct}${button('此批已用完','supply-expiry-close',`data-id="${h(batch.id)}"${store.supportsSupplyExpiry?'':' disabled'}`,'button-small button-plain')}</li>`;
  }).join('')}</ul><p>數量為入庫或效期核對時的記錄，剩餘請實際確認。標記用完可解除提醒；盤點為 0 會結束之前批次。</p></details>${supplyHasUntrackedExpiry(item.id,events)?'<p class="cell-note">既有或調整的庫存尚未附效期，請核對現場。</p>':''}`;
}

function supplyExpirySetNotice() {
  return store.supportsSupplyExpiry&&!store.supportsSupplyExpirySet?'<div class="info-box">補登既有庫存保存期限需先更新 Apps Script 部署；原盤點與入庫可繼續使用。<a href="https://github.com/reytai-hldwn/pantry/blob/main/docs/SUPPLIES-SETUP.md" target="_blank" rel="noopener noreferrer">查看更新步驟 ↗</a></div>':'';
}

function expiryEditorRow(unit, quantity='') {
  const id=uid();
  return `<div class="expiry-edit-row" data-expiry-row="${id}"><label class="field">這批數量（${h(unit)}）<input name="batchQuantity" data-expiry-quantity type="number" min="1" max="999999" step="1" inputmode="numeric" required value="${quantity}"></label><label class="field">保存期限<input name="batchExpiresOn" data-expiry-date type="date" required></label>${button('移除','supply-expiry-remove',`type="button" data-id="${id}"`,'button-small button-plain')}</div>`;
}

function updateExpiryEditorSummary() {
  const form=$('#supply-expiry-set-form');if(!form||!modal.open)return;
  const inputs=[...form.querySelectorAll('[data-expiry-quantity]')],total=inputs.reduce((sum,input)=>sum+(Number(input.value)||0),0),expected=Number(form.dataset.expectedStock);
  inputs[0]?.setCustomValidity(total===expected?'':'各批數量合計須等於目前庫存；數量不同請先重新盤點。');
  form.querySelector('[data-expiry-total]').textContent=`各批合計 ${total} ${form.dataset.unit} ／ 目前庫存 ${expected} ${form.dataset.unit}${total===expected?'':'，請調整至一致'}`;
}

function openSupplyExpiryEditor(id) {
  const item=supplyById(id);
  if(!store.supportsSupplyExpirySet||!item||!supplyNeedsExpiry(item.kind)||(item.kind==='snack'&&!store.supportsSnacks)||item.active===false||!item.lastCountAt||!(item.stock>0))throw new Error('請先更新 Google 部署並完成實際盤點，再補登保存期限。');
  const last=(store.supplyEvents||[]).filter(event=>event.supplyId===id).at(-1);
  showModal('補登保存期限',`${h(supplyLabel(item))} · 目前庫存 ${item.stock} ${h(item.unit)}`,`<form id="supply-expiry-set-form" data-id="${h(id)}" data-unit="${h(item.unit)}" data-expected-stock="${item.stock}" data-expected-event-id="${h(last?.id||'')}"><p class="subtle">依現場各批次填寫，合計須等於目前庫存。這次只補登效期，不增減數量；會依本次核對結果更新全部效期提醒，原紀錄仍保留。若現場數量不同，請先重新盤點。</p>${recorderField()}<div class="expiry-edit-rows">${expiryEditorRow(item.unit,item.stock)}</div>${button('＋ 新增一批','supply-expiry-add','type="button"','button-small button-outline')}<p class="subtle">不同期限請分批填寫。既有庫存可如實填入已過期日期，系統會顯示到期狀態。</p><div class="order-summary" data-expiry-total aria-live="polite"></div><label class="field">備註<input name="note" maxlength="500" placeholder="選填，例如初次盤點補登"></label><div class="form-actions"><button type="submit" class="button">儲存保存期限</button>${button('取消','close-modal','type="button"','button-outline')}</div></form>`);
  updateExpiryEditorSummary();
}

function supplyUpgradeNotice(kind) {
  if (canSupplyArrive(kind)) return '';
  return `<div class="info-box supply-upgrade">Google 端尚未啟用${kind==='frozen'?'冰品庫存':kind==='snack'?'新版零食入庫與手動補貨標記':store.supportsSupplies?'保存期限':'用品庫存儲存'}功能。更新 Apps Script 原部署後即可使用，原有資料會保留。<a href="https://github.com/reytai-hldwn/pantry/blob/main/docs/SUPPLIES-SETUP.md" target="_blank" rel="noopener noreferrer">查看更新說明 ↗</a></div>`;
}

function supplyArrivalFields(item) {
  return `${recorderField()}<label class="field"><span data-supply-quantity-label>本次入庫數量（${h(item.unit)}）</span><input name="quantity" type="number" required min="1" max="999999" step="1" inputmode="numeric"></label>${supplyNeedsExpiry(item.kind)?`<label class="field">保存期限（必填）<input name="expiresOn" type="date" required min="${supplyToday()}"></label><p class="subtle">以包裝標示的有效日期為準。不同期限請分次入庫，各批次分開提醒。</p>`:''}<label class="field">備註<input name="note" maxlength="500" placeholder="選填，例如到貨批次"></label><div class="order-summary" data-supply-arrival-summary></div>`;
}

function canSupplyArrive(kind) {
  return store.supportsSupplies && (kind!=='snack'||store.supportsSnackNoExpiry) && (kind!=='frozen'||store.supportsFrozen) && (!supplyNeedsExpiry(kind)||store.supportsSupplyExpiry);
}

function canAddArrivalItem(kind) {
  return store.supportsNewArrivals && (kind === 'drink' || canSupplyArrive(kind));
}

function newArrivalShortcut(kind, action = 'arrival-new-item') {
  const label = kind === 'drink' ? '飲料' : SUPPLY_KINDS[kind];
  return `<div class="arrival-new-shortcut">${button(`＋ 新增${label}`, action, `type="button"${canAddArrivalItem(kind) ? '' : ' disabled'}`, 'button-small button-outline')}</div>`;
}

function newArrivalOption(kind='drink') {
  const enabled = canAddArrivalItem(kind);
  return `<option value="${NEW_ARRIVAL_VALUE}"${enabled?'':' disabled'}>＋ 新增品項${enabled?'':'（請先更新 Google 部署）'}</option>`;
}

function arrivalOptionLabel(item) {
  return `${item.active===false?'歷史品項｜':''}${h(supplyLabel(item))}（${hasRecordedStock(item)?`${item.stock} ${h(item.unit)}`:`${item.kind==='snack'?'尚未確認':'待盤點'} · ${h(item.unit)}`}）`;
}

function newArrivalFields(kind) {
  const units=kind==='drink'?['包','瓶','罐']:supplyUnits(kind);
  return `<fieldset class="new-arrival-fields" hidden disabled><legend>登記新品</legend><label class="field">品項名稱<input name="newName" required maxlength="80" placeholder="${kind==='snack'?'請填寫品名，口味可填在下方':'請填寫完整品名'}"></label>${kind==='snack'?`<label class="field">口味（選填）<input name="newFlavor" maxlength="80" placeholder="例如：香菜、超濃起司"${store.supportsSnackFlavors?'':' disabled'}></label><label class="field">零食分類<select name="newCategory" required><option value="" selected disabled>請選擇分類</option>${SNACK_CATEGORIES.map(category=>`<option value="${h(category)}">${h(category)}</option>`).join('')}</select></label>`:kind==='drink'?newDrinkCategoryField():''}<label class="field">單位<select name="newUnit" required><option value="" disabled${kind==='snack'?'':' selected'}>請選擇單位</option>${units.map(unit=>`<option value="${unit}"${kind==='snack'&&unit==='包'?' selected':''}>${unit}</option>`).join('')}</select></label><p class="subtle">新品與本次到貨會一起保存，之後可直接從選單選取。首次庫存直接採用本次入庫數量，之後可盤點校正${kind==='drink'?'；先使用包裝示意圖，圖片與營養資訊可之後補齊':''}。</p></fieldset>`;
}

function toggleNewArrivalFields(form, visible) {
  const fields=form.querySelector('.new-arrival-fields');
  if (fields) { fields.hidden=!visible;fields.disabled=!visible; }
}

function newArrivalUpgradeNotice() {
  return store.supportsNewArrivals?'':'<p class="subtle new-arrival-upgrade">使用「新增品項」前，請先<a href="https://github.com/reytai-hldwn/pantry/blob/main/docs/SUPPLIES-SETUP.md" target="_blank" rel="noopener noreferrer">更新 Apps Script 部署 ↗</a>。</p>';
}

function updateSupplyArrivalSummary(form = modal.open ? $('#supply-arrival-form') : $('#supply-restock-form')) {
  if (!form) return;
  const selected=form.elements.supplyId?.value||form.dataset.id,isNew=selected===NEW_ARRIVAL_VALUE;
  toggleNewArrivalFields(form,isNew);
  const item=isNew?{unit:form.elements.newUnit.value||(form.dataset.kind==='snack'?'包':form.dataset.kind==='frozen'?'支／杯／盒':'杯／碗'),stock:null}:supplyById(selected);
  if (!item) { const quantityLabel=form.querySelector('[data-supply-quantity-label]');if(quantityLabel)quantityLabel.textContent='本次入庫數量';const summary=form.querySelector('[data-supply-arrival-summary]');if(summary)summary.textContent='請先選擇品項，或新增這次到貨的商品。';return; }
  form.querySelector('[data-supply-quantity-label]').textContent = `本次入庫數量（${item.unit}）`;
  const quantity = Math.max(0, Number(form.elements.quantity.value) || 0);
  form.querySelector('[data-supply-arrival-summary]').innerHTML = `目前帳面庫存：<strong>${item.stock===null?'待盤點':`${item.stock} ${h(item.unit)}`}</strong><br>本次入庫：<strong>${quantity} ${h(item.unit)}</strong><br>入庫後帳面庫存：<strong>${item.stock===null?`${quantity} ${h(item.unit)}（首次入庫）`:`${item.stock+quantity} ${h(item.unit)}`}</strong>${item.active===false?'<p>歷史品項：送出成功後會恢復供應，沿用原品項與庫存紀錄。</p>':''}${snackPackHint(item)?`<p>${h(snackPackHint(item))}</p>`:''}`;
}

function openSupplyForm(action,id){
  if(view!=='products'||!store.canManage||!store.supportsSupplies)throw new Error('請先從管理後台更新 Google 部署，再登記零食、泡麵與碳粉庫存。');
  if(action==='supply-arrival'){
    const item=supplyById(id);if(!item||(item.active===false&&!store.supportsArchivedArrivals))throw new Error('找不到可登記的品項。');
    if(!canSupplyArrive(item.kind))throw new Error('請先更新 Google 部署，啟用泡麵保存期限。');
    showModal(`${h(supplyLabel(item))}｜快速入庫`,`單位為${item.unit}，請填寫本次實際到貨數量。`,`<form id="supply-arrival-form" data-id="${h(item.id)}">${supplyArrivalFields(item)}<div class="form-actions"><button class="button" type="submit">確認入庫</button>${button('取消','close-modal','type="button"','button-outline')}</div></form>`);
    updateSupplyArrivalSummary();
  }else if(action==='supply-expiry-close'){
    const batch=(store.supplyEvents||[]).find(event=>event.id===id&&['restock','expiry-set'].includes(event.type)),item=batch&&supplyById(batch.supplyId);
    if(!store.supportsSupplyExpiry||!item||!supplyNeedsExpiry(item.kind)||(item.kind==='snack'&&!store.supportsSnacks))throw new Error('找不到可標記的泡麵批次。');
    showModal('確認此批已用完',`${h(supplyLabel(item))} · 保存期限 ${h(batch.expiresOn||'未登記')}`,`<form id="supply-expiry-close-form" data-batch-id="${h(batch.id)}"><p class="subtle">確認這一批已全部用完或移除後，可解除該批效期提醒。總庫存仍需以實際盤點校正。</p>${recorderField()}<label class="field">備註<input name="note" maxlength="500" placeholder="選填，例如已用完或過期移除"></label><div class="form-actions"><button class="button" type="submit">確認此批已用完</button>${button('取消','close-modal','type="button"','button-outline')}</div></form>`);
  }else{
    const items=action==='supply-count'?supplyItems().filter(item=>item.id===id&&item.active!==false):supplyItems().filter(item=>item.kind===id&&item.active!==false);
    if(!items.length)throw new Error('找不到可盤點的品項。');
    showModal(items.every(item=>item.kind==='snack')?'更新剩餘數量':'登記實際盤點',items.every(item=>item.kind==='snack')?'有確認的品項再填即可；空白保留原紀錄，確定已吃完請填 0。':'至少填一個品項即可；空白保留原紀錄，實際為零請填 0。',`<form id="supply-count-form">${recorderField()}${supplyCountTable(sortedCountItems(items))}<div class="form-actions"><button class="button" type="submit">${items.every(item=>item.kind==='snack')?'儲存數量':'儲存盤點'}</button>${button('取消','close-modal','type="button"','button-outline')}</div></form>`);
  }
}

function renderInventoryTable() {
  const warehouse = view === 'products';
  const archived = filter === 'archived';
  const displayedDrinks = !warehouse && fridgeShelfPreview ? fridgeShelfPreview.drinks : store.data.drinks;
  let drinks = displayedDrinks.filter((drink) =>
    (!warehouse || (archived ? drink.active === false : drink.active !== false)) &&
    (!warehouse || filter==='archived' || matchesInventoryStockFilter(drink,filter)) &&
    (!category || drink.category === category) && (!query || drink.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())));
  const target = $('#inventory-table');
  if(warehouse)drinks=sortedStock(drinks);
  if (!drinks.length && warehouse) { target.innerHTML = empty('這一格還沒有飲料', '換個分類或關鍵字看看。'); return; }
  if (!warehouse) {
    const previousPopularity = target.querySelector('.fridge-popularity');
    if (previousPopularity) popularityExpanded = previousPopularity.open;
    const sceneDrinks = fridgeShelfPreview ? displayedDrinks.filter((drink) => drink.active) : activeDrinks();
    target.innerHTML = renderFridge(drinks, { sceneDrinks, showDrinks: category !== '冰品', loading:store.mode==='google'&&!store.googleViewLoaded&&!fridgeShelfPreview, isOpen: fridgeOpen, lastInventoryAt: store.data.lastInventoryAt, formatDate, showQuantities: false,
      popularityOpen: popularityExpanded, popularity: fridgePopularity, popularityLoading, popularityError });
    syncFridgeScene(target.querySelector('.pantry-stage'));
    bindPantryShelfBounce(target.querySelector('.fridge-interior'));
    updateFrozenShelf();
    if (fridgeOpen && popularityExpanded && category !== '冰品') loadFridgePopularity();
    return;
  }
  const copyBar = ['all','low','archived'].includes(filter) ? `<div class="refill-copy-bar"><span>只複製本頁已勾選「需要補貨」的品項。</span>${button('⧉ 複製補貨清單', 'copy-low', '', 'button-small button-outline')}</div>` : '';
  target.innerHTML = copyBar + `<div class="table-scroll"><table class="inventory-drinks-table"><thead><tr><th>飲料品項</th><th>分類／包裝</th><th>庫存餘量</th><th>補貨狀態</th><th>最近實際盤點</th><th>管理</th></tr></thead><tbody>${drinks.map((drink) => `<tr data-stock-drink-id="${h(drink.id)}"><td class="inventory-name-cell">${drinkCell(drink)}</td><td data-label="分類／包裝"><span class="category-label">${h(drink.category)}</span><p class="cell-note">${h(drink.packaging || drink.unit)}</p></td><td data-label="庫存餘量"><div class="stock-value ${needsRestock(drink) ? 'low warehouse-low' : ''}">${hasRecordedStock(drink) ? drink.stock : '—'}<small>${h(drink.unit)}</small></div></td><td class="inventory-status-cell" data-label="補貨狀態">${restockState(drink)}</td><td data-label="最近實際盤點"><span class="cell-note">${drink.lastCountAt ? formatDate(drink.lastCountAt) : drink.lastArrivalAt ? `尚未實際盤點<br>入庫 ${formatDate(drink.lastArrivalAt)}` : '尚無紀錄'}</span></td><td class="inventory-actions-cell">${store.canEdit ? `<button class="cell-action" data-action="edit-drink" data-id="${h(drink.id)}" aria-label="編輯${h(drink.name)}">編輯 ↗</button>` : '<a class="text-link" href="#restock">登記入庫 ↗</a>'}</td></tr>`).join('')}</tbody></table></div><div class="table-bottom"><span>顯示 ${drinks.length} 種飲料</span><span>歷史品項保留原本數量與紀錄</span></div>`;
}

const fridgeFrozenItems = () => fridgeShelfPreview?.frozen
  ?? (store.mode === 'google' ? frozenShelf.items : supplyItems().filter(item => item.kind === 'frozen'));

function updateFrozenShelf() {
  const target = main.querySelector('[data-fridge-frozen]');
  if (!target || !fridgeOpen || (category && category !== '冰品')) return;
  if (store.mode === 'google' && frozenShelf.status === 'idle' && !fridgeShelfPreview) {
    if (!store.googleViewLoaded) return;
    frozenShelf.items = store.cachedSnackDrawerPreview()?.supplies.filter(item => item.kind === 'frozen') || [];
    loadFrozenShelf();
    return;
  }
  target.innerHTML = renderFrozenShelf(fridgeFrozenItems(), {
    query, selected: category === '冰品', status: fridgeShelfPreview ? 'ready' : frozenShelf.status,
  });
}

function loadFrozenShelf(force = false) {
  if (store.mode !== 'google' || frozenShelf.pending) return frozenShelf.pending;
  frozenShelf.status = 'loading';
  frozenShelf.pending = (async () => {
    try {
      const { supplies } = await store.readSnackDrawer(force);
      frozenShelf.items = supplies.filter(item => item.kind === 'frozen').map(({ id, name, active }) => ({ id, name, active }));
      frozenShelf.status = 'ready';
    } catch {
      frozenShelf.status = 'error';
    } finally {
      frozenShelf.pending = null;
      updateFrozenShelf();
    }
  })();
  updateFrozenShelf();
  return frozenShelf.pending;
}

async function loadFridgePopularity(force = false) {
  if (popularityLoading || (!force && Date.now() - fridgePopularityReadAt < 30000)) return;
  popularityLoading = true; popularityError = false;
  const update = () => {
    const target = document.querySelector('.fridge-popularity [data-popularity-content]');
    if (view !== 'overview' || !target) return;
    const position = target.querySelector('[data-pantry-page-track]')?.scrollLeft;
    const focusedPage = target.contains(document.activeElement) && document.activeElement.dataset.pantryPage;
    target.innerHTML = renderFridgePopularity(fridgePopularity, { loading: popularityLoading, error: popularityError });
    const track = target.querySelector('[data-pantry-page-track]');
    if (track && position) track.scrollLeft = position;
    if (focusedPage) target.querySelector(`[data-pantry-page="${focusedPage}"]`)?.focus({ preventScroll: true });
  };
  update();
  try {
    const source = store.mode === 'google' ? await store.readSnackDrawer(force) : store;
    fridgePopularity = stockPopularity({ drinks: source.data.drinks, events: source.data.events }, 'drink');
    fridgePopularityReadAt = Date.now();
  } catch { popularityError = true; }
  finally { popularityLoading = false; update(); }
}

function renderWishSupportCount(wish, label = '喜歡') {
  const votes = wishSupportDetails(wish).votes;
  const infoId = `wish-support-${h(wish.id)}`;
  return `<span class="wish-support-trigger"><button type="button" class="wish-vote-count" data-action="view-wish-supporters" data-id="${h(wish.id)}" aria-label="${votes} 人${label}，查看名單" aria-haspopup="dialog" aria-describedby="${infoId}">${votes} 人${label}</button><span class="wish-support-tooltip" id="${infoId}" role="tooltip">${h(wishSupportPreview(wish))}</span></span>`;
}

function renderArchivedFoodActions(product, snapshotWishes) {
  const id = archivedFoodWishId(product.key);
  const saved = store.data.wishes.find(wish => wish.id === id);
  const snapshot = snapshotWishes.find(wish => wish.id === id);
  const wish = !saved || (snapshot && snapshot.votes > saved.votes) ? snapshot : saved;
  const voted = !!wish && store.hasVoted(id);
  return `<div class="archive-detail-actions"><button type="button" class="wish-vote-button${voted ? ' is-voted' : ''}" data-action="archive-food-wish" data-id="${h(product.lookupKey)}" aria-pressed="${voted}"${voted ? ' disabled' : ''}>${voted ? '♥ 已登記想吃' : '♡ 我還想要吃這個！'}</button>${wish ? renderWishSupportCount(wish, '想吃') : '<small class="subtle">0 人想吃</small>'}</div>`;
}

function archivedFoodForWish(id) {
  if (view === 'snack-drawer') return main.firstElementChild?.archivedProduct?.(id);
  if (view !== 'overview') return null;
  const item = fridgeFrozenItems().find(item => item.id === id && item.active === false);
  return item && { key: `inventory-${item.id}`, wishName: findFrozenProduct(item.name)?.name || item.name, kind: 'frozen' };
}

function archivedFoodTitle(product) {
  if (product.wishName) return product.wishName;
  return product.details.length === 1 && product.flavors && !product.name.includes(product.flavors)
    ? `${product.name}｜${product.flavors}`.slice(0, 80) : product.name;
}

function renderGoogleLink(url, label) {
  const safe = safeUrl(url);
  return safe ? `<a class="button" href="${h(safe)}" target="_blank" rel="noopener noreferrer">${label} ↗</a>` : '<p class="subtle">連結尚未設定，請由管理者完成 Google 串接。</p>';
}

function renderGoogleEntry(tabs = '') {
  const count = view === 'count';
  main.innerHTML = heading('KEEP THE PANTRY READY', count ? '幫飲料架點個名' : '到貨了，記一筆就好', '免登入，填寫登記人與實際數量，送出後就會留下時間與紀錄。') + tabs +
    `<section class="panel form-panel"><h2>${count ? '登記實際盤點' : '登記到貨入庫'}</h2><p class="page-description">${count ? '至少填一個品項即可，未盤點的品項留白，實際為零請填 0。' : '整箱或零散數量至少填一項，兩項都填會加總；每箱預設 24 包／瓶／罐。'}Google 表單內的「登記人」為必填。送出後回來重新整理，即可查看更新的庫存。</p><div class="form-actions">${renderGoogleLink(count ? store.formUrls.stocktake : store.formUrls.arrival, count ? '填寫盤點表單' : '填寫入庫表單')}<a href="#products" class="button button-outline">查看倉庫庫存</a></div></section>`;
}

function googleWriteToast(message) {
  toast(store.mode === 'google' && store.lastWriteNeedsRefresh
    ? '資料已儲存，畫面更新稍有延遲，請稍後重新整理。'
    : message);
}

function openDrinkDetails(id) {
  const drink = visibleDrinkById(id);
  if (!drink) return;
  const photoNote = findProductPhoto(drink.name)?.referenceNote;
  const details = (photoNote ? `<p class="nutrition-note">${h(photoNote)}</p>` : '') + renderDrinkInformation(drink);
  const archived = view === 'overview' && drink.active === false;
  if (archived || fridgeShelfPreview || !store.canEdit) {
    const wish = archived && store.data.wishes.find(item => item.sourceDrinkId === drink.id);
    const voted = wish && store.hasVoted(wish.id);
    const archiveAction = archived && !fridgeShelfPreview ? `<div class="archive-detail-actions">${button(voted ? '♥ 已記下你的回購願望' : '♡ 我還想喝，希望有機會可以再買', 'archive-wish',
      `type="button" data-id="${h(id)}"${voted || !store.supportsArchiveWishes ? ' disabled' : ''}`, 'button-outline')}${wish ? renderWishSupportCount(wish, '還想喝') : ''}</div>` : '';
    showModal(h(drink.name), '查看成分、過敏原與營養標示，資料來源與核對日期列於下方。', `${archiveAction}<div class="drink-detail-hero">${drinkPack(drink, { fullSize: true })}<div><span class="category-label">${h(drink.category)}</span><p class="subtle">${h(drink.packaging || drink.unit)}</p></div></div>${details}<div class="form-actions">${button('關閉', 'close-modal', 'type="button"', 'button-outline')}</div>`);
    return;
  }
  const arrival = store.data.events.filter((event) => event.type === 'restock' && event.drinkId === id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  showModal(h(drink.name), '庫存以最近一次盤點與後續入庫為準，日常取用尚未扣除。', `<div class="drink-detail-hero">${drinkPack(drink, { fullSize: true })}<div><span class="subtle">目前紀錄庫存</span><div class="stat-number">${hasRecordedStock(drink) ? drink.stock : '待盤點'}<small>${h(drink.unit)}</small></div>${stockPill(drink)}</div></div><dl class="drink-facts"><div><dt>最近實際盤點</dt><dd>${formatDate(drink.lastCountAt, true)}</dd></div><div><dt>最近到貨入庫</dt><dd>${arrival ? `${formatDate(arrival.createdAt, true)} · ＋${arrival.quantity} ${h(drink.unit)}` : '尚無紀錄'}</dd></div><div><dt>包裝換算</dt><dd>每箱 ${drink.perCase} ${h(drink.unit)}</dd></div><div><dt>補貨提醒</dt><dd>低於 ${drink.threshold} ${h(drink.unit)}</dd></div><div><dt>消耗與補貨估算</dt><dd>${forecast(drink)}</dd></div></dl>${details}<div class="form-actions">${button('關閉', 'close-modal', 'type="button"', 'button-outline')}${store.canEdit ? button('編輯品項', 'edit-drink', `data-id="${h(drink.id)}" type="button"`) : ''}</div>`);
}

async function copyLowStock() {
  const drinks = sortedStock(store.data.drinks.filter((drink) => (filter==='archived'?drink.active===false:drink.active!==false) && needsRestock(drink) && (filter==='archived'||matchesInventoryStockFilter(drink,filter)) && (!category || drink.category === category) && (!query || drink.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()))));
  if (!drinks.length) { toast('目前沒有需要列入補貨清單的品項。'); return; }
  const message = [
    `${siteTitle}｜補貨參考清單`,
    `整理日期：${formatDate(new Date().toISOString(), true)}`,
    '以下依最近盤點與後續入庫紀錄，採購前請先確認現場數量。',
    '',
    ...drinks.map((drink) => `・${drink.name}：${hasRecordedStock(drink)?`剩 ${drink.stock} ${drink.unit}`:'尚未盤點'}（盤點 ${formatDate(drink.lastCountAt, true)}）`),
  ].join('\n');
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
    await navigator.clipboard.writeText(message);
    toast('補貨清單已複製，可以貼給老闆娘了。');
  } catch {
    showModal('補貨清單整理好了', '這個瀏覽器無法直接複製，請長按或全選下方文字後複製。', `<label class="field">需要補給的飲料<textarea id="copy-list-text" readonly rows="10">${h(message)}</textarea></label><div class="form-actions">${button('關閉', 'close-modal', 'type="button"', 'button-outline')}</div>`);
    $('#copy-list-text').select();
  }
}

function countFilterControls(items) {
  const state=countFilters[countKind],options=countKind==='drink'?categories:countKind==='snack'?SNACK_CATEGORIES:[];
  const products=[...new Set(items.filter(item=>!state.category||item.category===state.category).map(item=>item.name))].sort(countNameCollator.compare);
  if(!products.includes(state.product))state.product='';
  return `<div class="supply-search-controls${countKind==='snack'?' has-snack-filters':''}"><label class="search-field">搜尋品項<input id="count-search" type="search" maxlength="80" value="${h(state.query)}" placeholder="搜尋品名或口味…"></label>${options.length?`<label class="field">${countKind==='drink'?'飲料':'零食'}分類<select id="count-category-filter"><option value="">所有分類</option>${options.map(value=>`<option value="${h(value)}"${state.category===value?' selected':''}>${h(value)}</option>`).join('')}</select></label>`:''}${countKind==='snack'?`<label class="field">品項名稱<select id="count-product-filter"><option value="">所有品項</option>${products.map(name=>`<option value="${h(name)}"${state.product===name?' selected':''}>${h(name)}</option>`).join('')}</select></label>`:''}</div><p class="subtle" id="count-filter-summary" role="status"></p><p class="subtle">切換篩選會保留已填數量；送出時會一併儲存各分類已填的品項，空白不更新。</p><p class="subtle" data-count-empty hidden>沒有符合篩選的品項，請調整分類或關鍵字。</p>`;
}
function updateCountFilters() {
  const form=main.querySelector('#count-form,#supply-count-form');if(view!=='count'||!form)return;
  const state=countFilters[countKind],rows=[...form.querySelectorAll('[data-count-item]')];
  const products=[...new Set(rows.filter(row=>!state.category||row.dataset.countCategory===state.category).map(row=>row.dataset.countProduct))].sort(countNameCollator.compare);
  const product=main.querySelector('#count-product-filter');
  if(product){if(!products.includes(state.product))state.product='';product.innerHTML=`<option value="">所有品項</option>${products.map(name=>`<option value="${h(name)}"${state.product===name?' selected':''}>${h(name)}</option>`).join('')}`;}
  const query=state.query.trim().normalize('NFKC').toLocaleLowerCase();
  for(const row of rows)row.hidden=!!((state.category&&row.dataset.countCategory!==state.category)||(state.product&&row.dataset.countProduct!==state.product)||(query&&!row.dataset.countLabel.normalize('NFKC').toLocaleLowerCase().includes(query)));
  const visible=rows.filter(row=>!row.hidden).length,filled=rows.filter(row=>row.querySelector('.count-input').value!=='').length;
  main.querySelector('#count-filter-summary').textContent=`顯示 ${visible} / ${rows.length} 個品項 · 已填 ${filled} 項（包含其他分類）`;
  main.querySelector('[data-count-empty]').hidden=visible!==0;
}

function renderCount() {
  const countTabs=`<div class="warehouse-kind-tabs" role="group" aria-label="快速盤點分類">${[['drink','飲料'],['snack','零食'],['frozen','冰品'],['noodle','泡麵'],['toner','碳粉']].map(([kind,label])=>`<button class="filter-tab${countKind===kind?' selected':''}" data-action="count-kind" data-id="${kind}" aria-pressed="${countKind===kind}">${label}</button>`).join('')}</div>`;
  if(countKind!=='drink'){
    const items=sortedCountItems(supplyItems().filter(item=>item.kind===countKind&&item.active!==false));
    main.innerHTML=heading('QUICK STOCKTAKE','快速盤點','只填有確認的品項；空白保留原紀錄，確認已用完才填 0。')+countTabs+supplyUpgradeNotice(countKind)+countFilterControls(items)+`<form id="supply-count-form">${recorderField()}${supplyCountTable(items)}<div class="sticky-actions"><span>空白不更新</span><button type="submit" class="button"${canSupplyArrive(countKind)?'':' disabled'}>儲存本次盤點</button></div></form>`;updateCountFilters();return;
  }
  const drinks = sortedCountItems(activeDrinks());
  const arrivals = arrivalsSinceZeroStocktake(drinks, store.data.events, 'drinkId');
  main.innerHTML = heading('A FRESH COUNT', '幫飲料架點個名', '每三天或一週盤點一次，就很夠用了。請填實際剩餘的單瓶／單罐數量。') +
    '<div class="info-box">至少填寫一個品項即可送出。空白代表這次未盤點，保留原紀錄；填 0 代表實際剩餘 0。已填數量即使沒變，也會留下新的盤點紀錄。</div>' +
    (drinks.length ? `${countFilterControls(drinks)}<form id="count-form">${recorderField()}<div class="panel table-scroll"><table class="count-table"><thead><tr><th>飲料品項</th><th>上次帳面庫存</th><th>這次實際盤點</th></tr></thead><tbody>${drinks.map((drink) => `<tr data-count-item="${h(drink.id)}" data-count-category="${h(drink.category)}" data-count-product="${h(drink.name)}" data-count-label="${h(drink.name)}"><td>${drinkCell(drink)}</td><td>${countStockDetails(drink, '尚無庫存紀錄', arrivals.get(drink.id))}</td><td><input class="count-input" type="number" inputmode="numeric" min="0" max="999999" step="1" name="${h(drink.id)}" placeholder="未盤點請留白" aria-label="${h(drink.name)}實際剩餘數量"><span class="count-unit">${h(drink.unit)}</span></td></tr>`).join('')}</tbody></table></div><div class="sticky-actions"><span>可選填 ${drinks.length} 種飲料，至少一項</span><button type="submit" class="button">✓ 儲存本次盤點</button></div></form>` : `<div class="panel">${empty('還沒有飲料品項', '先新增品項，下一步就可以盤點了。', button('＋ 新增品項', 'new-drink'))}</div>`);
  main.querySelector('.page-heading').insertAdjacentHTML('afterend',countTabs);
  updateCountFilters();
}

function renderRestock() {
  const kind = restockViews[view];
  const tabs = `<nav class="warehouse-kind-tabs restock-kind-tabs" aria-label="到貨入庫分類">${Object.entries(restockViews).map(([route, value])=>`<a class="filter-tab${kind===value?' selected':''}" href="#${route}"${kind===value?' aria-current="page"':''}>${value==='drink'?'飲料':value==='coffee'?'咖啡豆':SUPPLY_KINDS[value]}</a>`).join('')}</nav><div class="batch-entry">${button('＋ 批次多品項入庫','batch-arrival','type="button"','button-outline')}<span class="subtle">可混合飲料、零食、冰品、泡麵、咖啡豆與碳粉，一次送出。</span></div>`;
  if (kind === 'coffee') { main.innerHTML=heading('A LITTLE REFILL','到貨了，記一筆就好','咖啡豆只需登記品牌、每包重量（磅）與包數；系統自動記錄入庫日期。')+tabs+renderCoffeeArrival(store.coffeeReceipts,{enabled:store.supportsCoffee,formatDate});return; }
  if (kind !== 'drink') { renderSupplyRestock(kind, tabs); return; }
  if (store.mode === 'google' && !store.supportsWebsiteEntry) { renderGoogleEntry(tabs); return; }
  const drinks = arrivalItems('drink');
  const arrivals = recentArrivalEvents(store.data.events);
  const options = drinks;
  const firstExisting = options.find(item=>item.active!==false||store.supportsArchivedArrivals)?.id;
  main.innerHTML = heading('A LITTLE REFILL', '到貨了，記一筆就好', '飲料、零食、冰品、泡麵、咖啡豆與碳粉分頁登記，各自保留入庫紀錄。') + tabs +
    '<div class="info-box">只登記已實際收到的飲料。請先分清楚單位：收到 24 包，就在「單包數量」填 24；收到 1 整箱，才在「整箱數量」填 1。兩欄都填會加總；分批到貨就分次登記。</div>' +
    ((drinks.length || store.supportsNewArrivals) ? `<div class="restock-layout"><section class="panel form-panel"><h2>飲料到貨入庫</h2>${newArrivalUpgradeNotice()}<form id="restock-form">${newArrivalShortcut('drink')}${recorderField()}<label class="field">飲料品項<select name="drinkId" id="restock-drink">${newArrivalOption()}${options.map(drink=>arrivalOptionHtml(drink,firstExisting)).join('')}</select></label>${newArrivalFields('drink')}<div class="form-grid"><label class="field"><span id="loose-label">單包／瓶／罐數量</span><input name="loose" type="number" inputmode="numeric" min="0" max="999999" step="1" placeholder="例如：24"><small id="loose-hint">實際到貨數量，整箱另填</small></label><label class="field" data-arrival-cases><span id="cases-label">整箱數量（箱）</span><input name="cases" type="number" inputmode="numeric" min="0" max="9999" step="1" placeholder="例如：1"><small id="cases-hint">填箱數，不是包數</small></label></div><label class="field">備註（選填）<input name="note" maxlength="200" placeholder="例如：下午到貨、分批入庫"></label><div id="restock-summary" class="order-summary"></div><div class="form-actions"><button type="submit" class="button" id="restock-submit">確認到貨入庫</button></div><p class="subtle">儲存時會自動記錄本次入庫時間。</p></form></section><section><div class="section-heading"><h2>最近3天入庫紀錄</h2><a href="#history" class="text-link">完整紀錄 ↗</a></div><div class="panel" data-recent-arrivals><p class="subtle">最近72小時，共 ${arrivals.length} 筆</p>${arrivals.length ? arrivals.map((event) => {
      const drink = eventItem(event);
      return `<article class="order-card"><div class="order-card-top"><div><h3>${h(drink?.name || '已封存品項')}</h3><span class="cell-note">${formatDate(event.createdAt, true)} · ${h(event.recorder || '未記錄登記人')}</span></div><span class="pill pill-ok">＋${event.quantity} ${h(event.unit || drink?.unit || '個')}</span></div>${event.note ? `<p>${h(event.note)}</p>` : ''}</article>`;
    }).join('') : empty('最近3天沒有入庫紀錄', '較早的入庫可到異動紀錄查看。')}</div></section></div>` : `<div class="panel">${empty('先把飲料加入清單', '每個品項設定好每箱數量後，就可以快速登記入庫。', button('＋ 新增品項', 'new-drink'))}</div>`);
  updateRestockSummary();
}

function snackPickerFields() {
  return `<div class="snack-picker"><div class="snack-picker-filters"><label class="field">零食分類<select data-snack-category aria-label="篩選零食分類"><option value="">全部分類</option>${SNACK_CATEGORIES.map(category=>`<option value="${h(category)}">${h(category)}</option>`).join('')}</select></label><label class="field">搜尋商品<input type="search" data-snack-query maxlength="80" autocomplete="off" placeholder="輸入品牌、口味或品名" aria-label="搜尋零食品項"></label></div><p class="subtle" data-snack-results role="status"></p></div>`;
}

function snackSearchKey(value) { return value.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,''); }

function updateSnackPicker(form, initial=false) {
  if(!form||form.dataset.kind!=='snack')return;
  const category=form.querySelector('[data-snack-category]').value,query=snackSearchKey(form.querySelector('[data-snack-query]').value),select=form.elements.supplyId,previous=select.value;
  const items=arrivalItems('snack').filter(item=>(!category||item.category===category)&&(!query||snackSearchKey(supplyLabel(item)).includes(query)));
  const selected=previous===NEW_ARRIVAL_VALUE||items.some(item=>item.id===previous&&(item.active!==false||store.supportsArchivedArrivals))?previous:initial?items.find(item=>item.active!==false||store.supportsArchivedArrivals)?.id||'':'';
  select.innerHTML=`<option value="" disabled${selected?'':' selected'}>${items.length?'請選擇符合的品項':'沒有符合的品項'}</option>${newArrivalOption('snack')}${items.map(item=>arrivalOptionHtml(item)).join('')}`;
  select.value=selected;
  form.querySelector('[data-snack-results]').textContent=items.length?`找到 ${items.length} 個品項，依庫存由少到多排列；待盤點放最後。`:'沒有找到符合的商品，可以直接新增；送出前請確認完整品名與口味。';
  updateSnackSelection(form);updateSupplyArrivalSummary(form);
}

function updateSnackSelection(form) {
  const target=form?.querySelector('[data-snack-selection]');if(!target)return;
  const item=supplyById(form.elements.supplyId.value);
  target.textContent=item?`${item.category} · 單位：${item.unit}${snackPackHint(item)?` · ${snackPackHint(item)}`:''}`:form.elements.supplyId.value===NEW_ARRIVAL_VALUE?'請填寫新品名稱、分類與單位。':'請選擇商品，或按新增零食。';
}

function renderSupplyRestock(kind, tabs) {
  const label = SUPPLY_KINDS[kind];
  const items = arrivalItems(kind);
  const firstExisting = items.find(item=>item.active!==false||store.supportsArchivedArrivals)?.id;
  const enabled = canSupplyArrive(kind);
  const food=supplyNeedsExpiry(kind),canCreate=food||kind==='snack'||kind==='frozen';
  const arrivals = recentArrivalEvents((store.supplyEvents||[]).filter(event=>supplyById(event.supplyId)?.kind===kind));
  main.innerHTML = heading('A LITTLE REFILL', '到貨了，記一筆就好', '飲料、零食、冰品、泡麵、咖啡豆與碳粉分頁登記，各自保留入庫紀錄。') + tabs + supplyUpgradeNotice(kind) +
    `<div class="info-box">${kind==='frozen'?'依支、杯、盒等包裝單位登記，找不到商品可按「新增冰品」直接登記。':kind==='snack'?'先用分類和關鍵字找商品；找不到就新增。零食不必填保存期限，也不顯示效期提醒。':kind==='noodle'?'依品項以杯或碗登記，保存期限必填；不同期限請分次入庫。':'固定黑、黃、紅、藍四色，以盒登記。'}只記錄實際到貨數量，不做整箱換算。</div>` +
    `<div class="restock-layout"><section class="panel form-panel"><h2>${label}到貨入庫</h2>${canCreate?newArrivalUpgradeNotice():''}${items.length||(canCreate&&canAddArrivalItem(kind))?`<form id="supply-restock-form" data-kind="${kind}"><fieldset class="arrival-fields" aria-label="${label}入庫資料"${enabled?'':' disabled'}>${canCreate?newArrivalShortcut(kind,kind==='snack'?'snack-new':undefined):''}${kind==='snack'?snackPickerFields():''}<label class="field">${label}品項<select name="supplyId" id="restock-supply" required>${canCreate?newArrivalOption(kind):''}${items.map(item=>arrivalOptionHtml(item,firstExisting)).join('')}</select></label>${kind==='snack'?'<p class="snack-selected-info subtle" data-snack-selection></p>':''}${canCreate?newArrivalFields(kind):''}${supplyArrivalFields(items[0]||{kind,unit:supplyUnits(kind)[0]})}<div class="form-actions"><button type="submit" class="button">確認到貨入庫</button></div><p class="subtle">每次入庫保留登記人與時間${food?'，保存期限可在倉庫庫存查看':''}。</p></fieldset></form>`:empty('目前沒有可入庫的品項','請先確認庫存品項設定。')}</section><section aria-label="${label}最近入庫紀錄"><div class="section-heading"><h2>${label}最近3天入庫紀錄</h2><a href="#history" class="text-link">完整紀錄 ↗</a></div><div class="panel" data-recent-arrivals><p class="subtle">最近72小時，共 ${arrivals.length} 筆</p>${arrivals.length?arrivals.map(event=>{
      const item=supplyById(event.supplyId);
      return `<article class="order-card"><div class="order-card-top"><div><h3>${h(supplyLabel(item))}</h3><span class="cell-note">${formatDate(event.createdAt,true)} · ${h(event.recorder)}</span></div><span class="pill pill-ok">＋${event.quantity} ${h(event.unit||item.unit)}</span></div>${food?`<p>保存期限：${h(event.expiresOn||'未登記')}</p>`:''}${event.note?`<p>${h(event.note)}</p>`:''}</article>`;
    }).join(''):empty('最近3天沒有入庫紀錄','較早的入庫可到異動紀錄查看。')}</div></section></div>`;
  if(kind==='snack')updateSnackPicker($('#supply-restock-form'),true);
  updateSupplyArrivalSummary();
}

function updateRestockSummary() {
  const form = $('#restock-form');
  if (!form) return;
  const isNew=form.elements.drinkId.value===NEW_ARRIVAL_VALUE;
  toggleNewArrivalFields(form,isNew);
  form.elements.cases.disabled=isNew;
  form.querySelector('[data-arrival-cases]').hidden=isNew;
  form.elements.loose.required=isNew;
  form.elements.loose.min=isNew?'1':'0';
  if(isNew){
    const unit=form.elements.newUnit.value||'包／瓶／罐',quantity=Math.max(0,Number(form.elements.loose.value)||0);
    $('#loose-label').textContent=`本次入庫數量（${unit}）`;
    $('#loose-hint').textContent='新品依單位登記實際數量，每箱數量可之後設定。';
    $('#restock-summary').innerHTML=`本次入庫：<strong>${quantity} ${h(unit)}</strong><br>新品與到貨紀錄一起保存；首次庫存直接採用本次入庫數量，之後可盤點校正。`;
    return;
  }
  const drink = drinkById(form.elements.drinkId.value);
  if (!drink) return;
  const quantity = Math.max(0, Number(form.elements.cases.value) || 0) * drink.perCase + Math.max(0, Number(form.elements.loose.value) || 0);
  $('#loose-label').textContent = `單${drink.unit}數量（${drink.unit}）`;
  $('#loose-hint').textContent = `收到 24 ${drink.unit}，就在這裡填 24；整箱另填。`;
  $('#cases-hint').textContent = drink.perCase ? `填 1 箱＝${drink.perCase} ${drink.unit}，不是填 ${drink.perCase}。` : '每箱數量待設定，請先使用單包／瓶／罐數量。';
  const warning = largeDrinkArrivals([{kind:'drink',drinkId:drink.id,quantity}], [drink])[0];
  const observed = hasRecordedStock(drink);
  $('#restock-summary').innerHTML = `${drink.perCase ? `每箱 <strong>${drink.perCase} ${h(drink.unit)}</strong>` : '每箱數量待設定，請先登記單包／瓶／罐'} · 目前帳面庫存 <strong>${observed ? `${drink.stock} ${h(drink.unit)}` : '待首次盤點'}</strong><br>本次入庫：<strong>${quantity} ${h(drink.unit)}</strong><br>入庫後帳面庫存：<strong>${observed ? `${drink.stock + quantity} ${h(drink.unit)}` : `${quantity} ${h(drink.unit)}（首次入庫）`}</strong>${warning?`<p class="arrival-quantity-warning" role="status">請核對單位：本次 ${quantity} ${h(drink.unit)}，超過一般單次 3 箱（${warning.limit} ${h(drink.unit)}）。${Number(form.elements.cases.value)>3?`你填了 ${Number(form.elements.cases.value)} 箱；若實際是 ${Number(form.elements.cases.value)} ${h(drink.unit)}，請改填「單${h(drink.unit)}數量」，整箱留白。`:'請確認實際到貨數量。'}</p>`:''}${drink.active===false?'<p>歷史品項：送出成功後會恢復供應，沿用原品項與庫存紀錄。</p>':''}`;
}

const wishStatus = (status) => ({ pending: ['待評估', 'pill-low'], purchased: ['已購買', 'pill-ok'], declined: ['暫不採購', 'pill-muted'] })[status] || ['待評估', 'pill-low'];

function legacyWishReviewLink() {
  const url = safeUrl(store.adminUrl);
  if (!url) return '';
  const sheet = new URL(url);
  sheet.hash = new URLSearchParams({ range: 'WishReview!E2:E' }).toString();
  return renderGoogleLink(sheet.href, '在試算表標記已購買');
}

function purchasedWishArt(wish) {
  const linked = wish.purchasedProduct;
  const kind = linked?.kind || wishKind(wish);
  const drink = kind === 'drink' && drinkById(linked?.id || wish.sourceDrinkId);
  const pack = drink || { name: linked?.name || wish.name };
  const photo = kind === 'frozen' ? renderFrozenProductPhoto(findFrozenProduct(pack.name), { thumbnail: true })
    : kind === 'drink' && findProductPhoto(pack.name) ? drinkPack(pack, { thumbnail: true }) : '';
  const fallback = `<span class="purchased-wish-fallback" aria-hidden="true">${h(SUPPLY_KINDS[kind] || wishKindLabel(kind))}</span>`;
  return `<div class="purchased-wish-art"${['snack', 'noodle'].includes(kind) ? ' data-purchased-snack-art' : ''}>${fallback}${photo}</div>`;
}

function hydratePurchasedWishArt(container, wish, outlineId, photoCandidates) {
  const art = container.querySelector('.purchased-wish-art');
  if (!art) return;
  const img = art.querySelector('img');
  if (img) {
    const removeBrokenImage = () => (img.closest('.drink-pack-group') || img).remove();
    img.addEventListener('error', removeBrokenImage, { once: true });
    if (img.complete && !img.naturalWidth) removeBrokenImage();
  }
  if (art.hasAttribute('data-purchased-snack-art')) loadSnackDrawerModule().then(({ renderPurchasedSnackArt }) => {
    if (art.isConnected) art.insertAdjacentHTML('beforeend', renderPurchasedSnackArt(wish, outlineId, photoCandidates));
  }).catch(() => {});
}

function renderPurchasedWishes(wishes) {
  if (!wishes.length) return '';
  return `<section class="purchased-wishes" aria-labelledby="purchased-wishes-title">
    <div class="purchased-wishes-heading"><h2 id="purchased-wishes-title">願望成真</h2><span>許願後，已到貨！</span>
      <div class="purchased-wishes-nav" hidden><button type="button" data-wish-slide="-1" aria-label="上一個到貨品項" aria-controls="purchased-wishes-list">‹</button><button type="button" data-wish-slide="1" aria-label="下一個到貨品項" aria-controls="purchased-wishes-list">›</button></div></div>
    <ul class="purchased-wishes-list" id="purchased-wishes-list" tabindex="0" aria-label="已到貨的願望">${wishes.map(wish => {
    const url = safeUrl(wish.url);
    const productLabel = wish.purchasedProduct ? supplyLabel(wish.purchasedProduct) : '';
    const content = `${purchasedWishArt(wish)}<span class="purchased-wish-caption"><b>${h(wish.name)}</b>${productLabel && productLabel !== wish.name ? `<small title="${h(productLabel)}">${h(productLabel)}</small>` : ''}</span>`;
    return `<li data-purchased-wish-id="${h(wish.id)}">${url ? `<a href="${h(url)}" target="_blank" rel="noopener noreferrer">${content}</a>` : `<div class="purchased-wish-tile">${content}</div>`}</li>`;
  }).join('')}</ul></section>`;
}

const PURCHASED_WISH_CARD_SCROLL_MS = 2500;
let disposePurchasedWishCarousel;

function bindPurchasedWishes(wishes) {
  const list = $('#purchased-wishes-list');
  if (!list) return;
  const section = list.parentElement;
  const nav = section.querySelector('.purchased-wishes-nav');
  const [previous, next] = nav.querySelectorAll('button');
  const tiles = [...list.children];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const controller = new AbortController();
  const { signal } = controller;
  let copies = [];
  let cycleWidth = 0;
  let cardStep = 0;
  let position = 0;
  let lastFrame;
  let frame;
  let manualTimer;
  let touching = false;
  let visible = false;

  function animate(now) {
    if (lastFrame !== undefined) {
      const elapsed = Math.min(now - lastFrame, 50);
      position = (position + cardStep * elapsed / PURCHASED_WISH_CARD_SCROLL_MS) % cycleWidth;
      list.scrollLeft = position;
    }
    lastFrame = now;
    frame = requestAnimationFrame(animate);
  }

  function sync() {
    cancelAnimationFrame(frame);
    lastFrame = undefined;
    if (signal.aborted || !cycleWidth || document.hidden || !visible || touching || manualTimer !== undefined || section.querySelector(':focus-visible')) return;
    position = list.scrollLeft % cycleWidth;
    frame = requestAnimationFrame(animate);
  }

  function measure() {
    const width = tiles.at(-1).offsetLeft + tiles.at(-1).offsetWidth - tiles[0].offsetLeft;
    nav.hidden = width <= list.clientWidth;
    const looping = !nav.hidden && !reducedMotion.matches;
    if (looping && !copies.length) {
      // Include the first card once more so the right arrow can move a full
      // card across the seam, even if almost every original card fits.
      copies = [...tiles, tiles[0]].map((tile, index) => {
        const copy = tile.cloneNode(true);
        copy.removeAttribute('data-purchased-wish-id');
        copy.setAttribute('aria-hidden', 'true');
        copy.querySelector('a')?.setAttribute('tabindex', '-1');
        copy.querySelector('[data-purchased-snack-art] .snack-product-art')?.remove();
        hydratePurchasedWishArt(copy, wishes[index % tiles.length], `purchased-loop-outline-${index}`);
        return copy;
      });
      list.append(...copies);
    } else if (!looping && copies.length) {
      const equivalent = cycleWidth ? list.scrollLeft % cycleWidth : list.scrollLeft;
      for (const copy of copies) copy.remove();
      copies = [];
      list.scrollLeft = equivalent;
    }
    list.classList.toggle('is-looping', looping);
    cycleWidth = looping ? copies[0].offsetLeft - tiles[0].offsetLeft : 0;
    cardStep = tiles.length > 1 ? tiles[1].offsetLeft - tiles[0].offsetLeft : 0;
    sync();
  }

  function resumeAfter(delay) {
    clearTimeout(manualTimer);
    manualTimer = setTimeout(() => { manualTimer = undefined; sync(); }, delay);
    sync();
  }

  function move(direction) {
    if (nav.hidden) return;
    if (cycleWidth) {
      let left = list.scrollLeft % cycleWidth;
      if (left + direction * cardStep < 0) left += cycleWidth;
      resumeAfter(500);
      list.scrollTo({ left, behavior: 'instant' });
      list.scrollTo({ left: left + direction * cardStep, behavior: 'smooth' });
      return;
    }
    const limit = list.scrollWidth - list.clientWidth;
    const wrap = direction > 0 ? list.scrollLeft >= limit - 2 : list.scrollLeft < 2;
    const left = wrap ? (direction > 0 ? 0 : limit) : list.scrollLeft + direction * cardStep;
    list.scrollTo({ left, behavior: 'instant' });
  }

  previous.addEventListener('click', () => move(-1), { signal });
  next.addEventListener('click', () => move(1), { signal });
  list.addEventListener('wheel', () => resumeAfter(650), { passive: true, signal });
  list.addEventListener('touchstart', () => { touching = true; sync(); }, { passive: true, signal });
  for (const event of ['touchend', 'touchcancel']) list.addEventListener(event, e => {
    if (!e.touches.length) { touching = false; resumeAfter(650); }
  }, { passive: true, signal });
  section.addEventListener('focusin', sync, { signal });
  section.addEventListener('focusout', () => queueMicrotask(sync), { signal });
  document.addEventListener('visibilitychange', sync, { signal });
  reducedMotion.addEventListener('change', measure, { signal });
  const resize = new ResizeObserver(measure);
  resize.observe(list);
  const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
  intersection.observe(section);
  disposePurchasedWishCarousel = () => {
    cancelAnimationFrame(frame);
    clearTimeout(manualTimer);
    controller.abort();
    resize.disconnect();
    intersection.disconnect();
  };
  measure();
  tiles.forEach((tile, index) => hydratePurchasedWishArt(tile, wishes[index], `purchased-outline-${index}`));
}

function renderWishes() {
  disposePurchasedWishCarousel?.();
  disposePurchasedWishCarousel = undefined;
  const managing = view === 'manage-wishes';
  const allWishes = [...store.data.wishes].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const purchased = allWishes.filter(wish => wish.status === 'purchased')
    .sort((a, b) => Date.parse(b.purchaseUpdatedAt || b.createdAt) - Date.parse(a.purchaseUpdatedAt || a.createdAt));
  const filter = managing ? wishManagementFilter : wishFilter;
  const wishes = managing
    ? allWishes.filter(wish => filter === 'all' || wish.status === filter)
      .sort((a, b) => Number(a.status === 'purchased') - Number(b.status === 'purchased'))
    : allWishes.filter(wish => wish.status !== 'purchased' && (filter === 'all' || wishKind(wish) === filter))
      .sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0));
  const options = managing ? [['all', '全部'], ['pending', '待評估'], ['purchased', '已購買'], ['declined', '暫不採購']] : [['all', '全部'], ...WISH_PRODUCT_KINDS.map(kind => [kind, wishKindLabel(kind)])];
  const tabs = `<div class="wish-pool-tabs" role="group" aria-label="篩選採買願望">${options.map(([value, label]) => `<button type="button" class="filter-tab${filter === value ? ' selected' : ''}" data-action="wish-pool" data-id="${value}" aria-pressed="${filter === value}">${label}</button>`).join('')}</div>`;
  const page = managing
    ? heading('', '願望管理', store.supportsWishPurchases ? '勾選「已購買」，選取對應的倉庫品項，確認後就會顯示在許願池。' : '待 Google Apps Script 更新後，即可在這裡標記「已購買」並選取倉庫品項。', store.supportsWishPurchases ? '' : legacyWishReviewLink())
    : heading('SOMETHING TO LOOK FORWARD TO', '採買許願池', '留下想喝的飲料，或想吃的零食、泡麵與冰品。', button('♡ 新增願望', 'new-wish'));
  main.innerHTML = page + (managing ? '' : renderPurchasedWishes(purchased)) + tabs +
    (wishes.length ? `<div class="wish-grid">${wishes.map((wish) => {
      const [label, style] = wishStatus(wish.status);
      const kindLabel = wishKindLabel(wishKind(wish));
      const url = safeUrl(wish.url);
      const voted = (store.mode === 'demo' || store.supportsWebsiteEntry) && store.hasVoted(wish.id);
      const unavailable = store.mode === 'google' && !store.supportsWebsiteEntry && (!store.voteForm?.url || !store.voteForm?.voterNameEntryId);
      return `<article class="panel wish-card" data-wish-id="${h(wish.id)}"><div class="wish-top"><div class="wish-type"><span class="wish-icon" aria-hidden="true">♡</span><span class="category-label">${kindLabel}</span></div><span class="pill ${style}">${label}</span></div><h2>${h(wish.name)}</h2><p>${h(wish.note || '一個值得試試的新選擇。')}</p>${url ? `<a href="${h(url)}" target="_blank" rel="noopener noreferrer" class="text-link">看看這款${kindLabel} ↗</a>` : '<span class="subtle">尚未附上購買連結</span>'}<div class="wish-vote-row"><button class="wish-vote-button${voted ? ' is-voted' : ''}" data-action="vote-wish" data-id="${h(wish.id)}" aria-pressed="${voted}"${voted || unavailable ? ' disabled' : ''}${unavailable ? ' title="請先更新 Google 贊同表單，加入必填姓名欄位"' : ''}>${voted ? '♥ 已贊同' : '♡ 我也喜歡'}</button>${renderWishSupportCount(wish)}</div><div class="wish-bottom"><span class="wish-date">${formatDate(wish.createdAt)} 加入許願池</span>${managing && store.canEdit ? `<button class="cell-action" data-action="edit-wish" data-id="${h(wish.id)}">管理願望 ↗</button>` : ''}</div>${managing ? renderWishPurchaseControl(wish) : ''}</article>`;
    }).join('')}</div>` : `<div class="panel">${managing || allWishes.length ? empty('目前沒有符合的願望', '') : empty('第一個採買願望，會是什麼？', '選擇飲料或零食，附上想買的品項與連結。', button('♡ 新增願望', 'new-wish'))}</div>`);
  if (!managing) bindPurchasedWishes(purchased);
  if (!managing && returnWishToShow) {
    const card = main.querySelector(`[data-wish-id="${CSS.escape(returnWishToShow)}"]`);
    returnWishToShow = undefined;
    if (card) {
      card.tabIndex = -1;
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: 'nearest' });
    }
  }
}

function renderWishPurchaseControl(wish) {
  const purchased = wish.status === 'purchased';
  const enabled = store.supportsWishPurchases;
  const product = wish.purchasedProduct;
  return `<div class="wish-purchase-control">
    <label><input type="checkbox" data-wish-purchase="${h(wish.id)}"${purchased ? ' checked' : ''}${enabled ? '' : ' disabled'}> 已購買</label>
    ${product ? `<span class="subtle">${h(supplyLabel(product))}</span>` : ''}
    ${purchased && enabled ? button(product ? '更換倉庫品項' : '連結倉庫品項', 'link-wish-product', `type="button" data-id="${h(wish.id)}"`, 'button-small button-outline') : ''}
  </div>`;
}

function renderHistory() {
  const filters = [['count', '盤點紀錄'], ['restock', '入庫紀錄'], ['expiry', '效期紀錄']];
  const events = stockEvents().filter(event => historyFilter === 'expiry' ? event.type.startsWith('expiry-') : event.type === historyFilter)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const tabs = `<div class="filter-tabs history-tabs" role="group" aria-label="異動類型">${filters.map(([value, label]) =>
    `<button type="button" class="filter-tab${historyFilter === value ? ' selected' : ''}" data-history-filter="${value}" aria-pressed="${historyFilter === value}">${label}</button>`
  ).join('')}</div>`;
  main.innerHTML = heading('EVERY LITTLE CHANGE', '每一次補給，都有跡可循', '保留飲料、零食、冰品、泡麵、咖啡豆與碳粉的實際盤點及入庫紀錄。', button('↓ 匯出紀錄', 'export-history', '', 'button-outline')) + tabs +
    `<div class="panel">${events.length ? `<div class="table-scroll"><table><thead><tr><th>時間</th><th>品項</th><th>異動</th><th>數量</th><th>登記人</th><th>備註</th></tr></thead><tbody>${events.slice(0, 200).map((event) => {
      const drink = eventItem(event);
      const type = event.type === 'count' ? '盤點' : event.type==='expiry-close'?'批次用完':event.type==='expiry-set'?'效期補登':'入庫';
      return `<tr><td class="cell-note">${formatDate(event.createdAt, true)}</td><td>${h(drink?.name || '已封存品項')}</td><td><span class="history-type history-${h(event.type)}">${type}</span></td><td class="history-number">${event.type==='expiry-close'?'—':`${event.type === 'restock' ? '＋' : ''}${event.quantity} ${h(event.unit || drink?.unit || '個')}`}</td><td class="subtle">${h(event.recorder || '未記錄')}</td><td class="subtle">${h(event.note || '—')}${eventExpiry(event)?`<br>保存期限 ${h(eventExpiry(event))}`:''}</td></tr>`;
    }).join('')}</tbody></table></div><div class="table-bottom"><span>顯示最近 ${Math.min(events.length, 200)} 筆，共 ${events.length} 筆</span><span>匯出可取得完整紀錄</span></div>` : empty('這一類還沒有紀錄', '')}</div>`;
}

function adminDisclosure(id,title,description) {
  return `<details id="${id}" class="panel admin-low-stock admin-disclosure"><summary><span><strong>${title}</strong><small>${description}</small></span><span class="admin-disclosure-count" data-admin-summary-count role="status">整理中…</span></summary><div data-admin-summary-content><p class="subtle">正在整理清單…</p></div></details>`;
}

function updateAdminDisclosure(id,count,content) {
  const target=$(`#${id}`);if(!target)return;
  target.querySelector('[data-admin-summary-count]').textContent=count;
  target.querySelector('[data-admin-summary-content]').innerHTML=content;
}

function adminStockList(items, { showArt = false } = {}) {
  const rows = items.map(({ item, purchasedFlavors, markedFlavors, photoCandidates }) => {
    const grouped = Boolean(photoCandidates);
    let note = '';
    if (grouped) {
      const hasPurchases = purchasedFlavors.length > 0;
      const flavors = hasPurchases ? purchasedFlavors : markedFlavors;
      if (flavors.length) note = `<small class="admin-restock-flavors">${hasPurchases ? '買過的口味' : '已勾選口味'} · ${h(flavors.join('、'))}</small>`;
    } else if (item.mode !== 'normal') {
      note = `<small>${h(RESTOCK_MODES[item.mode])}</small>`;
    }
    const label = `<span><small>${item.kind === 'drink' ? '飲料' : SUPPLY_KINDS[item.kind]}</small><strong>${h(grouped ? item.name : supplyLabel(item))}</strong>${note}</span>`;
    const product = showArt ? `<div class="admin-restock-product">${purchasedWishArt({ purchasedProduct: item })}${label}</div>` : label;
    const balance = grouped ? '' : `<b>${item.stock ?? '尚未確認'}<small>${h(item.unit)}</small></b>`;
    return `<li class="${item.mode === 'consider' ? 'needs-restock' : 'is-paused'}"${item.kind === 'snack' && item.mode === 'consider' ? ` data-manual-snack-id="${h(item.id)}"` : ''}>${product}${balance}</li>`;
  }).join('');
  return `<ul class="admin-low-list">${rows}</ul>`;
}

const restockCategoryGroup = option => option.group || option.kind;
const restockCategoryGroupLabels = { drink: '飲料類別', 'drink-pack': '飲料包裝', snack: '零食類別', noodle: '泡麵包裝', frozen: '冰品' };

function renderRestockCategoryPicker(target, settings) {
  if (!settings) {
    target.innerHTML = store.mode === 'google'
      ? '<p class="subtle">更新原 Google Apps Script 部署後，即可勾選補貨類別。<a class="text-link" href="https://github.com/reytai-hldwn/pantry/blob/main/docs/RESTOCK-NAMES-FLAVORS.md#類別補貨" target="_blank" rel="noopener noreferrer">更新步驟 ↗</a></p>' : '';
    return;
  }
  if (!target.querySelector('details')) {
    const groups = Object.entries(restockCategoryGroupLabels).map(([key, label]) => {
      const options = RESTOCK_CATEGORY_OPTIONS.filter(option => restockCategoryGroup(option) === key);
      return `<fieldset><legend>${h(label)}</legend>${options.map(option => `<label class="restock-toggle"><input type="checkbox" data-restock-category="${h(option.id)}"><span>${h(option.label)}</span></label>`).join('')}</fieldset>`;
    }).join('');
    target.innerHTML = `<details class="restock-category-picker"><summary>勾選補貨類別</summary><div class="restock-category-options">${groups}</div></details>`;
  }
  const marked = new Set(settings.items.filter(item => item.marked).map(item => item.id));
  target.querySelectorAll('[data-restock-category]').forEach(input => { input.checked = marked.has(input.dataset.restockCategory); });
}

function renderAdminRestockList() {
  const panel = $('#admin-restock');
  if (!panel) return;
  const content = panel.querySelector('[data-admin-summary-content]');
  if (!content.querySelector('#admin-restock-kind')) {
    content.innerHTML = `<div id="admin-restock-categories"></div><label class="admin-restock-filter">品類
      <select id="admin-restock-kind" aria-controls="admin-restock-results">
        <option value="all">全部</option>${adminRestockKinds.map(kind => `<option value="${kind}">${kind === 'drink' ? '飲料' : SUPPLY_KINDS[kind]}</option>`).join('')}
      </select></label><div id="admin-restock-results"></div>`;
  }
  const filter = content.querySelector('#admin-restock-kind');
  if (filter.value !== adminRestockKind) filter.value = adminRestockKind;
  const rows = adminRestockKind === 'all' ? adminRestockRows : adminRestockRows.filter(row => row.item.kind === adminRestockKind);
  const settings = adminRestockSummary?.categoryRestock;
  renderRestockCategoryPicker(content.querySelector('#admin-restock-categories'), settings);
  const categoryRows = RESTOCK_CATEGORY_OPTIONS.filter(option => (adminRestockKind === 'all' || option.kind === adminRestockKind) &&
    settings?.items.some(item => item.id === option.id && item.marked));
  const categories = categoryRows.length ? `<ul class="admin-low-list admin-restock-category-list">${categoryRows.map(option =>
    `<li class="needs-restock" data-restock-category-row="${h(option.id)}"><span><small>類別補貨 · ${h(restockCategoryGroupLabels[restockCategoryGroup(option)])}</small><strong>${h(option.label)}</strong></span></li>`).join('')}</ul>` : '';
  panel.querySelector('[data-admin-summary-count]').textContent = `${rows.length + categoryRows.length} 項`;
  const results = content.querySelector('#admin-restock-results');
  results.innerHTML = categories + (rows.length ? adminStockList(rows, { showArt: true }) : '');
  if (!rows.length && !categoryRows.length) results.innerHTML = '<p class="subtle">目前沒有勾選的補貨類別或品項。</p>';
  results.querySelectorAll('.admin-low-list li:not([data-restock-category-row])').forEach((element, index) => {
    const { item, photoCandidates } = rows[index];
    hydratePurchasedWishArt(element, { purchasedProduct: item }, `restock-outline-${index}`, photoCandidates);
  });
}

async function applyAdminRestockCategory(data) {
  await store.setRestockCategory(data);
  const settings = store.mode === 'google' ? store.adminSummary?.categoryRestock : store.categoryRestock;
  if (view === 'admin' && adminRestockSummary) {
    adminRestockSummary = { ...adminRestockSummary, categoryRestock: settings };
    renderAdminRestockList();
  }
  if (modal.open) modal.close();
  const saved = settings?.items.find(item => item.id === data.id)?.marked;
  googleWriteToast(saved !== data.marked ? '類別補貨已有較新的設定，已顯示最新狀態。' : data.marked ? '已加入補貨類別。' : '已取消類別補貨。');
}

function toggleAdminRestockCategory(control) {
  const id = control.dataset.restockCategory, marked = control.checked;
  const current = adminRestockSummary?.categoryRestock?.items.find(item => item.id === id);
  control.checked = current?.marked ?? false;
  if (busy || !adminRestockSummary?.categoryRestock) return;
  const data = { id, marked, expectedRevision: current?.revision ?? 0 };
  const intent = { operation: 'restock-category', ...data };
  if (store.requiresRestockAuth && !store.hasRestockAuthorization) { openRestockAuth(intent); return; }
  withBusy(async () => {
    try { await applyAdminRestockCategory(data); }
    catch (error) { if (error.code === 'restock_auth') openRestockAuth(intent); else throw error; }
  }, control);
}

function paintAdminRestock(summary, warehouse) {
  adminRestockSummary = summary;
  const marked = summary.restockItems || summary.manualSnackItems || [];
  const onHand = summary.inventoryTotals?.find(group => group.kind === 'snack')?.items || [];
  const supplies = warehouse?.supplies || onHand.map(item => ({ ...item, kind: 'snack' }));
  adminRestockRows = groupRestockItems(marked, supplies, warehouse?.supplyEvents);
  renderAdminRestockList();
}

function adminEmptyStockList(items) {
  const groups=groupEmptyStock(items),enabled=store.supportsZeroStockDecisions&&store.supportsNamedRestock;
  const list=(rows,title)=>rows.length?`<h3 class="empty-stock-group-title">${title}<small>${rows.length} 種</small></h3><ul class="admin-low-list empty-stock-list">${rows.map(item=>{
    const key=h(`${item.kind}:${item.id}`),pending=item.mode==='consider'&&item.zeroStockPending===true;
    return `<li data-empty-item="${key}" class="${pending?'needs-restock':''}"><span><small>${item.kind==='drink'?'飲料':SUPPLY_KINDS[item.kind]}</small><a class="text-link" href="#products" data-action="open-empty-stock" data-id="${h(item.kind)}"><strong>${h(supplyLabel(item))}</strong></a><small>${pending?'待補貨':'尚未決定後續處理'}</small></span><b>0 <small>${h(item.unit)}</small></b><div class="empty-stock-actions">${button(pending?'取消待補貨':'加入待補貨',pending?'empty-undecided':'empty-pending',`type="button" data-id="${key}"${enabled?'':' disabled'}`,'button-small button-outline')}${button('移至歷史品項','empty-archive',`type="button" data-id="${key}"${enabled?'':' disabled'}`,'button-small button-plain')}</div></li>`;
  }).join('')}</ul>`:'';
  return `${list(groups.pending,'待補貨')}${list(groups.undecided,'待處理')}<p class="subtle">待補貨品項到貨入庫後會自動取消補貨標記；歷史品項保留紀錄，之後仍可選原品項重新入庫。</p>${enabled?'':'<p class="subtle">處理選項尚未啟用。</p>'}`;
}

function renderAdminActivity(summary) {
  const target=$('#admin-activity');if(!target)return;
  const rows=summary.recentArrivals||[],groups=summary.inventoryTotals||[];
  const totals=summary.inventoryTotalsVersion===1?`<div class="count-activity-grid">${['drink','snack','frozen','noodle','toner'].map(kind=>{
    const group=groups.find(group=>group.kind===kind),items=group?.items||[],units={};
    for(const item of items)units[item.unit]=(units[item.unit]||0)+item.stock;
    const quantities=Object.entries(units).map(([unit,amount])=>`${amount} ${h(unit)}`).join(' · ');
    return `<details class="count-activity" data-inventory-total="${kind}"><summary><strong>${kind==='drink'?'飲料':SUPPLY_KINDS[kind]}</strong><span>${items.length} 項${quantities?' · '+quantities:' · 無已知庫存'}${group?.unknownCount?' · '+group.unknownCount+' 項待盤點':''}</span></summary>${items.length?`<ul class="activity-list">${[...items].sort((a,b)=>a.name.localeCompare(b.name,'zh-Hant-u-co-stroke')||a.flavor.localeCompare(b.flavor,'zh-Hant-u-co-stroke')).map(item=>`<li><span>${h(supplyLabel(item))}${item.active===false?' <small>歷史品項</small>':''}</span><b>${item.stock} ${h(item.unit)}</b></li>`).join('')}</ul>`:''}</details>`;
  }).join('')}</div><p class="subtle">依全部品項的最近盤點及後續入庫計算目前帳面總量；待盤點不列入合計，零庫存不計入項數。</p>`:'<p class="info-box">更新原 Google 部署後，這裡會顯示各分類的完整庫存總量。</p>';
  target.innerHTML=`<section class="panel"><div class="section-heading"><h2>最近入庫</h2><a class="text-link" href="#history">完整紀錄 ↗</a></div>${rows.length?`<ul class="activity-list">${rows.map(row=>`<li><span><small>${row.kind==='drink'?'飲料':SUPPLY_KINDS[row.kind]} · ${formatDate(row.createdAt,true)}</small><strong>${h(supplyLabel(row))}</strong></span><b>＋${row.quantity} <small>${h(row.unit)}</small></b></li>`).join('')}</ul>`:'<p class="subtle">尚無入庫紀錄。</p>'}</section><section class="panel"><h2>總量 · 分類查看</h2>${totals}</section>`;
}
let adminSummaryLoading=false;
async function loadAdminSummary({force=false}={}){
  if(adminSummaryLoading)return;adminSummaryLoading=true;
  function paint(summary,updating=false){
    if(view!=='admin')return;
    const status=$('#admin-data-status');if(status)status.textContent=(summary.snapshotAt?'資料讀取：'+formatDate(summary.snapshotAt,true):'')+(updating?' · 更新中…':'');
    const lowItems=summary.lowItems.filter(item=>!['snack','frozen','noodle'].includes(item.kind)||item.mode==='consider');
    paintAdminRestock(summary, store.mode === 'google' ? store.freshWarehouseSnapshot()?.result : store);
    updateAdminDisclosure('admin-low-stock',`${lowItems.length} 種`,lowItems.length?adminStockList(lowItems.map(item => ({ item }))):'<p class="subtle">目前沒有庫存量少的品項。</p>');
    adminZeroItems=[];
    renderAdminActivity(summary);
  }
  if(store.mode==='google'&&store.adminSummary)paint(store.adminSummary,true);
  try{
    const items=[...store.data.drinks.map(item=>({...item,kind:'drink'})),...supplyItems()];
    const modes=item=>({...item,mode:preferenceMode(item.kind,item.id),zeroStockPending:(store.restockPreferences||[]).some(entry=>entry.kind===item.kind&&entry.itemId===item.id&&entry.zeroStockPending===true)});
    const summary=store.mode==='google'?await store.readAdminSummary({force}):{activityVersion:1,inventoryTotalsVersion:1,inventoryTotals:inventoryTotals(items),...inventoryActivity(store.data.drinks,supplyItems(),store.data.events,store.supplyEvents||[]),restockItems:sortedStock(items.filter(item=>needsRestock(item,item.kind))).map(modes),lowItems:sortedStock(items.filter(item=>item.active!==false&&matchesInventoryStockFilter(item,'low',store.restockPreferences||[]))).map(modes),outOfStockItems:items.filter(item=>(item.active!==false||['snack','frozen','noodle'].includes(item.kind))&&isOutOfStockItem(item)).map(modes),categoryRestock:store.categoryRestock};
    paint(summary);
    // Use the same private warehouse prefetch to add flavors with verified history.
    const panel = $('#admin-restock');
    if (store.mode === 'google') setTimeout(async () => {
      if (view !== 'admin' || !panel?.isConnected || busy || document.hidden) return;
      await store.prefetchWarehouse().catch(() => {});
      const warehouse = store.freshWarehouseSnapshot()?.result;
      if (warehouse && view === 'admin' && panel.isConnected && adminRestockSummary === summary) {
        paintAdminRestock(summary, warehouse);
      }
    }, 200);
  }catch(error){if(view==='admin'){
    if(store.adminSummary){const status=$('#admin-data-status');if(status)status.textContent='暫時無法更新，顯示上次讀取的資料。';}
    else {const status=$('#admin-data-status');if(status)status.textContent='暫時無法讀取最新資料，請重新讀取。';for(const id of ['admin-restock','admin-low-stock'])updateAdminDisclosure(id,'讀取失敗',`<p class="subtle">${h(error.message)}</p>${button('重新讀取摘要','retry-admin-summary','type="button"','button-small button-outline')}`);}
  }}
  finally{adminSummaryLoading=false;}
}
function renderAdmin(){
  main.innerHTML=heading('PANTRY MANAGEMENT','今天的補給紀錄','先看看最近到貨與各類盤點。入庫、盤點及庫存管理可由功能列進入。')+`<p id="admin-data-status" class="subtle" role="status">正在讀取最新資料…</p>${adminDisclosure('admin-restock','準備補貨','查看已勾選的品項與補貨類別')}${adminDisclosure('admin-low-stock','庫存量少','查看目前庫存量少的品項')}<div id="admin-activity" class="admin-activity"><p class="subtle">正在整理近期紀錄…</p></div>`;
  loadAdminSummary();
}

function rankingData() {
  const refs=[store.data.drinks,store.supplies,store.data.events,store.supplyEvents],minute=Math.floor(Date.now()/60000);
  if(!rankingCache||rankingCache.minute!==minute||refs.some((ref,index)=>ref!==rankingCache.refs[index])){
    const now=Date.now();rankingCache={refs,minute,now,records:buildConsumptionRecords({drinks:refs[0],supplies:refs[1],events:refs[2],supplyEvents:refs[3]},now,{inStock:true})};
  }
  if(rankingCache.days!==rankingState.days){rankingCache.days=rankingState.days;rankingCache.metrics=consumptionPeriod(rankingCache.records,{days:rankingState.days,now:rankingCache.now});}
  return rankingCache.metrics;
}
function renderConsumption() {
  const selection=selectConsumption(rankingData(),rankingState);rankingState.unit=selection.unit;rankingState.category=selection.category;
  main.innerHTML=heading('PANTRY FAVORITES','茶水間人氣排行榜','依最近 90 天內確認有貨的工作日換算消耗，看看大家常取用的品項。')+renderConsumptionControls(selection,rankingState)+`<div id="ranking-results" aria-live="polite">${renderConsumptionResults(selection,{days:rankingState.days,now:rankingCache.now})}</div>`;
}
function updateRankingResults(){const target=$('#ranking-results');if(target)target.innerHTML=renderConsumptionResults(selectConsumption(rankingData(),rankingState),{days:rankingState.days,now:rankingCache.now});}

function gameStorage(){try{return globalThis.localStorage;}catch{return null;}}
function currentGacha(){
  const day=gachaDay();
  if(!gachaState||gachaState.day!==day)gachaState={day,draw:readDailyGacha(gameStorage(),gachaStorageKey),loading:false,phase:'ready',drinkState:'idle',snackState:'idle',saveFailed:false};
  return gachaState;
}
function gachaAnimating(state){return ['spinning','opening','flying','unfolding'].includes(state.phase);}
function positionGachaNote(){
  if(!gachaState?.draw||!['flying','unfolding','ready'].includes(gachaState.phase))return;
  const layout=$('.gacha-layout'),capsule=layout?.querySelector('.gacha-capsule-out'),target=layout?.querySelector('.gacha-ticket,.gacha-invitation');
  const matrix=capsule?.getScreenCTM();if(!matrix||!target)return;
  // Convert the actual responsive result position to the capsule's SVG units.
  // The same paper can then leave the shell and land in either layout column.
  const rect=target.getBoundingClientRect(),end=new DOMPoint(rect.left+rect.width/2,rect.top+rect.height/2).matrixTransform(matrix.inverse());
  layout.style.setProperty('--gacha-note-x',`${end.x}px`);
  layout.style.setProperty('--gacha-note-y',`${end.y}px`);
  if(gachaState.phase==='flying'){
    const note=layout.querySelector('.gacha-capsule-note');
    if(!note?.animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const frames=gachaFlightKeyframes(end);
    if(note.gachaFlightAnimation)note.gachaFlightAnimation.effect.setKeyframes(frames);
    else note.gachaFlightAnimation=note.animate(frames,{duration:GACHA_FLIGHT_MS,easing:'ease-in-out',fill:'both'});
  }
}
function renderGachaPage(){
  clearTimeout(gachaDayTimer);gachaDayTimer=setTimeout(()=>{if(view==='gacha')renderGachaPage();},gachaResetDelay());
  const state=currentGacha();
  const description=store.supportsGacha ? '轉一顆扭蛋，抽出今天的飲料和零食。' : '幸運籤先開放試玩，補給推薦準備中。';
  main.innerHTML=heading('A LITTLE LUCK, ON THE HOUSE','今日補給扭蛋',description)+renderGacha(state,store.data.drinks);
  const snackPhoto = main.querySelector('[data-gacha-snack-photo]');
  if (snackPhoto) {
    const snack = state.draw.snack;
    loadSnackDrawerModule().then(({ renderGachaSnackArt }) => {
      if (!snackPhoto.isConnected) return;
      snackPhoto.innerHTML = renderGachaSnackArt(snack);
      snackPhoto.hidden = false;
      positionGachaNote();
    }).catch(() => {});
  }
  positionGachaNote();
  if (!state.draw || state.loading) return;
  const shouldLoad = (selection, status) => !selection && (status === 'idle' || (status === 'pending' && store.supportsGacha));
  if (shouldLoad(state.draw.drinkId, state.drinkState) || shouldLoad(state.draw.snack, state.snackState)) loadGachaPair();
}

async function readGachaSnacks() {
  if (!store.supportsGacha) return null;
  if (store.mode !== 'google') return store.supplies;
  const { result } = await store.fetchWarehouseSnapshot();
  return result.supplySnackVersion === 1 ? result.supplies : null;
}

async function loadGachaPair() {
  const state = currentGacha(), draw = state.draw;
  if (!draw || state.loading || (draw.drinkId && draw.snack)) return;
  state.loading = true;
  if (view === 'gacha' && !gachaAnimating(state)) renderGachaPage();
  const [drinkRead, snackRead] = await Promise.allSettled([
    draw.drinkId ? null : store.readGachaOptions(),
    draw.snack ? null : readGachaSnacks(),
  ]);
  state.loading = false;
  if (gachaState !== state || draw !== state.draw || draw.day !== gachaDay()) return;

  const saved = readDailyGacha(gameStorage(), gachaStorageKey);
  const sameDraw = saved?.fortuneId === draw.fortuneId && saved.createdAt === draw.createdAt;
  const options = drinkRead.value;
  const snacks = snackRead.value;
  let changed = false;
  if (!draw.drinkId) {
    draw.drinkId = (sameDraw && saved.drinkId) || (options?.supported
      ? chooseGachaDrink(store.data.drinks, options.eligibleIds)?.id : null) || null;
    state.drinkState = draw.drinkId ? 'ready' : drinkRead.status === 'rejected' ? 'error' : options?.supported ? 'empty' : 'pending';
    changed = !!draw.drinkId;
  }
  if (!draw.snack) {
    draw.snack = (sameDraw && saved.snack) || (snacks ? chooseGachaSnack(snacks) : null);
    state.snackState = draw.snack ? 'ready' : snackRead.status === 'rejected' ? 'error' : snacks ? 'empty' : 'unavailable';
    changed ||= !!draw.snack;
  }
  if (changed) state.saveFailed = !saveDailyGacha(gameStorage(), gachaStorageKey, draw);
  if (view === 'gacha' && !gachaAnimating(state)) renderGachaPage();
}
async function startGacha(replay=false){
  const state=currentGacha();if(gachaAnimating(state)||(!replay&&state.draw)||(replay&&!state.draw))return;
  const saved=state.draw||readDailyGacha(gameStorage(),gachaStorageKey);
  state.draw=saved||drawGacha();state.phase=(!saved||replay)&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'spinning':'ready';state.saveFailed=!saveDailyGacha(gameStorage(),gachaStorageKey,state.draw);
  renderGachaPage();
  if(state.phase==='spinning')for(const [duration,next] of [[GACHA_ANIMATION_MS,'opening'],[GACHA_OPEN_MS,'flying'],[GACHA_FLIGHT_MS,'unfolding'],[GACHA_UNFOLD_MS,'ready']]){
    await new Promise(resolve=>setTimeout(resolve,duration));
    if(gachaState!==state||state.day!==gachaDay())return;
    if(view!=='gacha'){state.phase='ready';return;}
    state.phase=matchMedia('(prefers-reduced-motion: reduce)').matches?'ready':next;
    renderGachaPage();
    if(state.phase==='ready')break;
    if(next==='flying'&&matchMedia('(max-width: 800px)').matches)$('#gacha-result')?.scrollIntoView({block:'nearest',behavior:'smooth'});
  }
  if(view==='gacha'){
    const result=$('#gacha-result');result?.focus({preventScroll:true});
    if(matchMedia('(max-width: 800px)').matches)result?.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  }
}

function updateCoffeeTotal() {
  const form = modal.open ? modal.querySelector('#coffee-receipt-form,#coffee-stocktake-form') : $('#coffee-receipt-form');
  if (!form) return;
  const summary = form.querySelector('[data-coffee-total]');
  try {
    const pounds = coffeePounds(form.elements.weight.value), bags = Number(form.elements.bags.value);
    if (!Number.isSafeInteger(bags) || bags < (form.id==='coffee-stocktake-form'?0:1) || bags > (form.id==='coffee-stocktake-form'?999999:9999)) throw new Error();
    summary.textContent = `${form.id==='coffee-stocktake-form'?'盤點剩餘':'本次入庫'} ${coffeeWeight(pounds)}／包 × ${bags} 包 ＝ ${coffeeWeight(pounds * bags)}`;
  } catch { summary.textContent = '填入每包磅數與包數，即可預覽總磅數。'; }
}

function render() {
  clearTimeout(gachaDayTimer);
  syncFridgeScene(null);
  main.removeAttribute('aria-busy');
  store.preview = !adminViews.has(view);
  dirty = false;
  updateChrome();
  if (adminViews.has(view) && !store.canManage && !store.canEdit) {
    main.innerHTML = heading('EDITOR ACCESS', '這裡留給庫存管理者', '同事可以直接查看庫存與許願清單，修改資料需要登入。') + `<div class="panel">${empty('登入後繼續', '只有獲授權的帳號可以修改庫存。', button('管理員登入', 'login'))}</div>`;
    return;
  }
  if (store.mode === 'google' && !store.supportsWebsiteEntry && view === 'count') { renderGoogleEntry(); return; }
  if (Object.hasOwn(restockViews, view)) renderRestock();
  else ({ overview: renderOverview, 'snack-drawer': renderSnackDrawer, gacha:renderGachaPage, consumption:renderConsumption, products: renderWarehouse, admin: renderAdmin, count: renderCount, wishes: renderWishes, 'manage-wishes': renderWishes, history: renderHistory })[view]();
}

function showFirestoreWarehousePreview(snapshot) {
  const loading = main.querySelector('.warehouse-skeleton');
  if (!loading || warehouseKind === 'coffee') return;
  const rows = snapshot.rows.filter((row) => row.kind === warehouseKind && row.active);
  rows.sort((a, b) => (a.stock ?? Infinity) - (b.stock ?? Infinity) || countNameCollator.compare(a.name, b.name));
  loading.outerHTML = `<div class="panel" data-firestore-warehouse-preview><p class="subtle">庫存快照 ${formatDate(snapshot.capturedAt, true)} · 正在讀取盤點及補貨操作</p>
    <div class="table-scroll"><table><thead><tr><th>品項</th><th>庫存餘量</th></tr></thead><tbody>${rows.map((row) =>
      `<tr><td>${h(row.name)}${row.flavor ? ` · ${h(row.flavor)}` : ''}</td><td>${row.stock === null ? '尚無盤點' : `${row.stock} ${h(row.unit)}`}</td></tr>`).join('')}</tbody></table></div></div>`;
}

async function route() {
  if (!ready) return;
  let next = location.hash.slice(1) || 'overview';
  if(next==='coffee'){next='restock-coffee';history.replaceState(null,'','#restock-coffee');}
  // Keep previously shared snack links working after merging the navigation.
  if (next === 'snack-wishes') {
    wishFilter = 'snack';
    next = 'wishes';
    history.replaceState(null, '', '#wishes');
  }
  const legacyFridgeLink = next === 'archive' || next === 'overview-history';
  const nextView = legacyFridgeLink ? 'overview' : Object.hasOwn(viewNames, next) ? next : 'overview';
  if (dirty && nextView !== view && !confirm('這一頁還有未儲存的輸入，確定要離開嗎？')) {
    history.replaceState(null, '', `#${view}`);
    return;
  }
  if(nextView==='products'&&view!=='products'){filter=warehouseArchiveShortcut?'archived':'all';warehouseArchiveShortcut=false;supplyFilter=filter==='archived'?'archived':'all';query='';category='';supplyQuery='';supplyCategory='';supplyProduct='';}
  if ((view === 'snack-drawer' || view === 'overview') && nextView !== view && modal.open) modal.close();
  if (legacyFridgeLink) {
    fridgeOpen = true;
    query = ''; category = '';
    history.replaceState(null, '', '#overview');
  }
  view = nextView;
  fridgeShelfPreview = null;
  if (view !== 'wishes') {
    disposePurchasedWishCarousel?.();
    disposePurchasedWishCarousel = undefined;
  }
  const sequence = ++routeSequence;
  if(store.mode==='google'&&view!=='admin')store.cancelOtherViewReads(adminViews.has(view));
  const needsGoogleRead = store.mode === 'google' && view !== 'admin' && view !== 'snack-drawer' && (!store.googleViewLoaded || store.inWarehouse !== adminViews.has(view));
  routeLoading = needsGoogleRead;
  if (needsGoogleRead) {
    syncFridgeScene(null);
    updateChrome();
    main.setAttribute('aria-busy', 'true');
    const reading = adminViews.has(view) ? store.openWarehouse() : store.openPublic();
    if (view === 'overview') { if (!store.googleViewLoaded) renderOverview(); }
    else if (view === 'products' || view === 'count') {
      main.innerHTML = heading(view === 'products' ? 'WAREHOUSE INVENTORY' : 'QUICK STOCKTAKE', viewNames[view], '正在讀取共用庫存…') +
        `<div class="panel warehouse-skeleton" aria-hidden="true">${'<span><i></i><i></i><i></i></span>'.repeat(6)}</div>`;
    }
    else main.innerHTML = `<div class="loading-state"><span class="loader"></span><p>正在開啟${viewNames[view]}，讀取共用資料…</p></div>`;
    if (view === 'overview' || view === 'products') {
      const requested = view;
      fetchFirestorePreview(requested === 'overview' ? 'fridge' : 'warehouse')?.then((snapshot) => {
        if (!snapshot || sequence !== routeSequence || !routeLoading) return;
        if (requested === 'products') {
          showFirestoreWarehousePreview(snapshot);
        } else if (!store.googleViewLoaded && $('#inventory-table')) {
          fridgeShelfPreview = {
            drinks: snapshot.rows.filter((row) => row.kind === 'drink'),
            frozen: snapshot.rows.filter((row) => row.kind === 'frozen'),
          };
          renderInventoryTable();
          $('#connection-status').textContent = `Firestore 快照 ${formatDate(snapshot.capturedAt, true)} · 更新中…`;
        }
      });
    }
    try { await reading; }
    catch (error) {
      if (sequence !== routeSequence) return;
      fridgeShelfPreview = null;
      routeLoading = false;
      main.removeAttribute('aria-busy');
      main.innerHTML = `<div class="panel">${empty('暫時無法讀取資料', h(error.message), button('重新讀取', 'retry-route'))}</div>`;
      return;
    }
  }
  if (sequence !== routeSequence) return;
  fridgeShelfPreview = null;
  routeLoading = false;
  render();
  if ((store.revalidateOnStart && !store.inWarehouse)||(store.mode==='google'&&view==='consumption'&&!store.freshWarehouseSnapshot())) refreshCurrentView();
}

function showModal(title, description, content) {
  modal.classList.remove('modal-product-entry');
  delete modal.dataset.productIds;
  modalDirty = false;
  $('#modal-content').innerHTML = `<div class="modal-heading"><div><h2 id="modal-title">${title}</h2><p>${description}</p></div><button class="close-button" data-action="close-modal" aria-label="關閉視窗">×</button></div>${content}<div id="modal-error" class="modal-error" role="alert" hidden></div>`;
  if (!modal.open) modal.showModal();
  else (modal.querySelector('form input:not([disabled])') || modal.querySelector('.close-button'))?.focus({ preventScroll: true });
}

modal.addEventListener('close',()=>{if(!store.hasRestockAuthorization)store.clearRestockCode?.();});

function openRestockAuth(intent) {
  showModal('登記補貨姓名', '填寫姓名即可儲存；同一分頁 30 分鐘內免重填，重新整理後需再次填寫。', `<form id="restock-auth-form"><label class="field">姓名<input name="restockName" type="text" required maxlength="80" autocomplete="name" placeholder="請填姓名或大家認得的稱呼" aria-label="補貨登記姓名"></label><div class="form-actions">${button('取消','close-modal','type="button"','button-outline')}<button class="button" type="submit">確認並儲存</button></div></form>`);
  $('#restock-auth-form').restockIntent=intent;
}

function openLogin() {
  if (store.mode === 'demo') { location.hash = 'admin'; if (view === 'admin') render(); return; }
  showModal('歡迎回到茶水間', '使用獲授權的管理者帳號登入。帳號由公司管理者建立，不開放自行註冊。', `<form id="login-form"><div class="form-grid"><label class="field full-width">電子郵件<input type="email" name="email" required autocomplete="username" maxlength="254"></label><label class="field full-width">密碼<input type="password" name="password" required autocomplete="current-password"></label></div><div class="form-actions"><button class="button" type="submit">登入編輯</button></div></form>`);
}

const wishProductKey = product => `${product.kind}:${product.id}`;
const wishProductKindLabel = kind => SUPPLY_KINDS[kind] || '飲料';
const normalizeWishProductSearch = text => text.normalize('NFKC').toLocaleLowerCase('zh-TW');

function selectedWishProduct(form) {
  return form.wishProducts.find(product => wishProductKey(product) === form.elements.product.value);
}

function showWishProductPreview(form) {
  const preview = form.querySelector('[data-wish-product-preview]');
  const product = selectedWishProduct(form);
  preview.hidden = !product;
  preview.innerHTML = product ? `${purchasedWishArt({ purchasedProduct: product })}<span>${h(supplyLabel(product))}</span>` : '';
  if (product) hydratePurchasedWishArt(preview, { purchasedProduct: product }, 'wish-purchase-preview-outline');
}

function filterWishProducts(form, selected) {
  const search = normalizeWishProductSearch(form.elements.search.value).trim().split(/\s+/).filter(Boolean);
  const products = form.wishProducts.filter(product => {
    const label = normalizeWishProductSearch(`${supplyLabel(product)} ${product.category || ''} ${wishProductKindLabel(product.kind)}`);
    return search.every(term => label.includes(term));
  });
  const select = form.elements.product;
  const previous = selected || select.value;
  select.innerHTML = `<option value="">${products.length ? '請選擇倉庫品項' : '找不到符合的品項'}</option>${WISH_PRODUCT_KINDS.map(kind => {
    const group = products.filter(product => product.kind === kind);
    return group.length ? `<optgroup label="${h(wishProductKindLabel(kind))}">${group.map(product => `<option value="${h(wishProductKey(product))}">${h(supplyLabel(product))}${product.active === false ? '（歷史）' : ''}</option>`).join('')}</optgroup>` : '';
  }).join('')}`;
  select.value = products.some(product => wishProductKey(product) === previous) ? previous : '';
  form.querySelector('[data-wish-product-count]').textContent = `${products.length} 個品項`;
  showWishProductPreview(form);
}

function openWishPurchase(id, purchased) {
  if (view !== 'manage-wishes' || !store.supportsWishPurchases) return;
  const wish = store.data.wishes.find(item => item.id === id);
  if (!wish) throw new Error('找不到這筆願望，請重新整理。');
  const title = purchased ? (wish.status === 'purchased' ? '連結倉庫品項' : '確認已購買') : '取消已購買標記';
  const description = purchased ? `選擇「${h(wish.name)}」實際買到的品項，許願池會用選定商品的圖片。` : `取消後，「${h(wish.name)}」會從願望成真輪播移除。`;
  const picker = purchased ? `<div class="form-grid">
    <label class="field full-width">搜尋倉庫品項<input type="search" name="search" maxlength="100" placeholder="輸入品牌、品名或口味" autocomplete="off"></label>
    <label class="field full-width">對應商品<select name="product" required></select><small data-wish-product-count role="status"></small></label>
  </div><div class="wish-purchase-preview" data-wish-product-preview hidden></div>` : '';
  showModal(title, description, `<form id="wish-purchase-form">${picker}<label class="field">登記人<input name="recorder" required maxlength="80" autocomplete="name"></label><div class="form-actions">${button('取消', 'close-modal', 'type="button"', 'button-outline')}<button class="button" type="submit">${purchased ? '確認已購買' : '確認取消'}</button></div></form>`);
  const form = $('#wish-purchase-form');
  form.wishPurchase = { wishId: wish.id, purchased, expectedStatus: wish.status, expectedPurchaseAt: wish.purchaseUpdatedAt || '' };
  if (purchased) {
    form.wishProducts = wishWarehouseProducts(store.data.drinks, supplyItems()).sort((a, b) => supplyLabel(a).localeCompare(supplyLabel(b), 'zh-TW'));
    filterWishProducts(form, wish.purchasedProduct && wishProductKey(wish.purchasedProduct));
    form.elements.search.addEventListener('input', () => filterWishProducts(form));
    form.elements.product.addEventListener('change', () => showWishProductPreview(form));
  }
}

function openQuickDrink() {
  if (!adminViews.has(view) || (!store.canManage && !store.canEdit)) throw new Error('請從管理入口新增飲料。');
  if (store.mode === 'google' && !store.supportsWebsiteEntry) {
    const url = store.getProductFormUrl();
    showModal('快速新增飲料', '直接在下方填寫品名、分類、包裝與登記人。沒有圖片也能上架，之後可再補圖。', `<iframe class="product-entry-frame" title="快速新增飲料表單" src="${h(url)}" loading="lazy" referrerpolicy="no-referrer"></iframe><p class="subtle">表單送出後，按下方按鈕讀取新飲料；同步完成前不會顯示為已上架。新增品項的實際數量仍需盤點或登記到貨。</p><div class="form-actions">${button('關閉', 'close-modal', 'type="button"', 'button-outline')}${button('已送出，更新飲料架', 'refresh-new-drinks', 'type="button"')}</div>`);
    modal.classList.add('modal-product-entry');
    modal.dataset.productIds = JSON.stringify(store.data.drinks.map((drink) => drink.id));
    return;
  }
  showModal('快速新增飲料', '沒有圖片也能先上架，之後補圖會沿用這個品項與紀錄。', `<form id="quick-drink-form"><div class="form-grid"><label class="field full-width">飲料名稱<input name="name" required maxlength="80" placeholder="輸入新飲料的名稱"></label><label class="field">飲料分類<select name="category">${categories.map((name) => `<option value="${h(name)}">${h(name)}</option>`).join('')}</select></label><label class="field">包裝外觀<select name="packaging">${packagingTypes.map((type) => `<option value="${h(type)}">${h(type)}</option>`).join('')}</select></label><label class="field full-width">登記人<input name="recorder" required maxlength="80" autocomplete="name" placeholder="請填姓名或大家認得的稱呼"></label><p class="subtle full-width">先使用包裝示意圖。實際數量請在上架後盤點或登記到貨，每箱數量可稍後設定。</p></div><div class="form-actions">${button('取消', 'close-modal', 'type="button"', 'button-outline')}<button class="button" type="submit">新增並上架</button></div></form>`);
}

function openDrink(id) {
  const drink = drinkById(id);
  showModal(drink ? '編輯飲料與供應狀態' : '讓飲料架多一個選擇', '停買可收進歷史品項，原本庫存與入庫紀錄仍會保留。', `<form id="drink-form" data-id="${h(id || '')}"><div class="form-grid"><label class="field full-width">飲料名稱<input name="name" required maxlength="80" value="${h(drink?.name || '')}"></label><label class="field">飲料分類<select name="category">${categoryNames().map((name) => `<option value="${h(name)}"${drink?.category === name ? ' selected' : ''}>${h(name)}</option>`).join('')}</select></label><label class="field">包裝外觀<select name="packaging">${packagingTypes.map((type) => `<option value="${h(type)}"${drink?.packaging === type ? ' selected' : ''}>${h(type)}</option>`).join('')}</select></label><label class="field">單個計算單位<select name="unit">${['包', '瓶', '罐'].map((unit) => `<option${drink?.unit === unit ? ' selected' : ''}>${unit}</option>`).join('')}</select></label><label class="field">供應狀態<select name="active"><option value="true"${drink?.active !== false ? ' selected' : ''}>目前供應</option><option value="false"${drink?.active === false ? ' selected' : ''}>歷史品項（停買）</option></select></label><label class="field">每箱數量<input type="number" inputmode="numeric" min="1" max="9999" step="1" name="perCase" placeholder="待設定" value="${drink ? drink.perCase ?? '' : DEFAULT_CASE_SIZE}"><small>新飲料預設每箱 24 包／瓶／罐</small></label><label class="field">補貨提醒門檻<input type="number" inputmode="numeric" min="1" max="999999" step="1" name="threshold" required value="${drink?.threshold ?? 10}"><small>剩餘此數量以內標紅，包含此數量</small></label><label class="field full-width">補貨目標庫存（選填）<input type="number" inputmode="numeric" min="1" max="999999" step="1" name="target" placeholder="待設定" value="${drink?.target ?? ''}"></label></div><div class="form-actions">${button('取消', 'close-modal', 'type="button"', 'button-outline')}<button class="button" type="submit">儲存品項</button></div></form>`);
}

function openWish(id) {
  const wish = store.data.wishes.find((item) => item.id === id);
  const kind = wish ? wishKind(wish) : '';
  if (store.mode === 'google' && !store.supportsWebsiteEntry) {
    showModal('新增採買願望', '目前連線版本尚未支援具名許願。', `<div class="form-actions">${button('關閉', 'close-modal', 'type="button"', 'button-outline')}</div>`);
    return;
  }
  showModal(wish ? '管理採買願望' : '新增採買願望', '選擇類型並填寫品名，也可以附上購買連結。', `<form id="wish-form" data-id="${h(id || '')}"><div class="form-grid">${wish ? '' : '<label class="field full-width">姓名<input name="voterName" required maxlength="80" autocomplete="name"></label>'}<label class="field full-width">許願類型<select name="kind" required>${wishKindOptions(kind)}</select></label><label class="field full-width">品項名稱<input name="name" required maxlength="80" value="${h(wish?.name || '')}" placeholder="例如：無糖氣泡水、海鹽蘇打餅乾"></label><label class="field full-width">購買或產品連結（選填）<input name="url" type="url" maxlength="2000" placeholder="https://…" value="${h(wish?.url || '')}"></label><label class="field full-width">許願備註（選填）<textarea name="note" maxlength="500" placeholder="口味、偏好、想試試的原因…">${h(wish?.note || '')}</textarea></label>${wish ? `<label class="field full-width">採購狀態<select name="status">${[['pending', '待評估'], ['purchased', '已購買'], ['declined', '暫不採購']].map(([value, title]) => `<option value="${value}"${wish?.status === value ? ' selected' : ''}>${title}</option>`).join('')}</select></label>` : '<p class="subtle full-width">送出後，姓名會顯示在贊同名單，並登記為這個願望的第一票。</p>'}</div><div class="form-actions">${wish ? button('刪除願望', 'delete-wish', `type="button" data-id="${h(id)}"`, 'button-danger') : ''}${button('取消', 'close-modal', 'type="button"', 'button-outline')}<button class="button" type="submit">儲存願望</button></div></form>`);
}

function openVote(id) {
  const wish = store.data.wishes.find((item) => item.id === id);
  if (!wish) throw new Error('找不到這個願望，請重新整理後再試。');
  showModal('這個，我也喜歡', `支持「${h(wish.name)}」前，請填寫姓名；送出後會顯示在贊同名單。`, `<form id="vote-form" data-id="${h(id)}"><label class="field">姓名<input name="voterName" required maxlength="80" autocomplete="name" placeholder="請填寫姓名"></label><div class="form-actions">${button('取消', 'close-modal', 'type="button"', 'button-outline')}<button class="button" type="submit">${store.mode === 'google' && !store.supportsWebsiteEntry ? '下一步' : '送出贊同'}</button></div></form>`);
}

function openWishSupporters(id) {
  const saved = store.data.wishes.find(item => item.id === id);
  const snapshot = view === 'snack-drawer' ? main.firstElementChild?.archiveWish?.(id) : null;
  const wish = !saved || (snapshot && snapshot.votes > saved.votes) ? snapshot : saved;
  if (!wish) throw new Error('找不到這個願望，請重新整理後再試。');
  const { votes, names, unnamed } = wishSupportDetails(wish);
  const label = id.startsWith('wish-web-pf-') ? '想吃' : wish.sourceDrinkId ? '還想喝' : '喜歡';
  showModal('贊同名單', `「${h(wish.name)}」共有 ${votes} 人${label}。`, `${names.length ? `<ul class="wish-supporter-list">${names.map((name) => `<li>${h(name)}</li>`).join('')}</ul>` : !votes ? '<p class="subtle">還沒有人贊同這個提案。</p>' : ''}${unnamed ? `<p class="subtle">另有 ${unnamed} 位未提供姓名資料。</p>` : ''}<div class="form-actions">${button('關閉', 'close-modal', 'type="button"', 'button-outline')}</div>`);
}

function openDrinkLabel(id) {
  const drink = visibleDrinkById(id);
  const photo = drink && findProductPhoto(drink.name);
  if (!photo) throw new Error('這個品項還沒有可核對的包裝原圖。');
  showModal(`${h(drink.name)}｜包裝原圖`, '放大查看所提供的包裝版本；只有清楚可辨識的標示才會填入資料。', `<img class="drink-label-source" src="${h(photo.src)}" alt="${h(drink.name)}包裝原圖"><div class="form-actions">${button('查看飲料資訊', 'view-drink', `type="button" data-id="${h(id)}"`, 'button-outline')}${button('關閉', 'close-modal', 'type="button"', 'button-outline')}</div>`);
}

async function save(next, message, close = false) {
  await store.save(next);
  if (close) { modalDirty = false; modal.close(); }
  render();
  toast(message);
}

function addEvent(next, type, drink, quantity, createdAt, note, recorder) {
  next.events.push({ id: uid(), type, drinkId: drink.id, quantity, previousStock: drink.stock, createdAt, note, recorder });
}

function confirmStocktake(entries, findItem = entry => entry.drinkId ? drinkById(entry.drinkId) : supplyById(entry.supplyId)) {
  const warnings = entries.flatMap(entry => {
    const item = findItem(entry);
    const { quantity } = entry;
    const reasons = [
      ...(quantity > 100 ? ['超過 100'] : []),
      ...(item && hasRecordedStock(item) && quantity > item.stock ? [`超過紀錄庫存 ${item.stock} ${item.unit}`] : []),
    ];
    return reasons.length ? [`${item ? supplyLabel(item) : entry.label}：${quantity} ${item?.unit || entry.unit || ''}（${reasons.join('、')}）`] : [];
  });
  return !warnings.length || confirm(`請核對本次盤點數量\n\n${warnings.join('\n')}\n\n確認以上為實際數量後再送出。`);
}

function confirmDrinkArrivals(entries, detail = '') {
  const warnings = largeDrinkArrivals(entries, store.data.drinks);
  if (!warnings.length) return true;
  const lines = warnings.map(item => `「${item.name}」：${item.quantity} ${item.unit}（3 箱為 ${item.limit} ${item.unit}）`).join('\n');
  return confirm(`請再次核對入庫單位\n\n${detail ? detail + '\n\n' : ''}${lines}\n\n以上數量超過一般單次 3 箱。若把包／瓶／罐數填成箱數，請按「取消」返回修改。\n\n確定以上是實際到貨數量，要繼續入庫嗎？`);
}

async function submitForm(form) {
  const values = new FormData(form);
  if (form.id === 'supply-expiry-correction-form') {
    await store.correctSupplyExpiry({ batchId: form.dataset.id, expectedExpiresOn: form.dataset.previous || null, expiresOn: values.get('expiresOn'), recorder: values.get('recorder') });
    modalDirty = false;
    modal.close();
    render();
    googleWriteToast('已儲存這批的保存期限。');
    return;
  }
  if (form.id === 'wish-purchase-form') {
    const intent = form.wishPurchase;
    const product = intent.purchased ? selectedWishProduct(form) : null;
    if (intent.purchased && !product) throw new Error('請選擇對應的倉庫品項。');
    const recorder = wishVoterName(values.get('recorder'));
    await store.updateWishPurchase({ ...intent, recorder, ...(product ? { productId: product.id, productKind: product.kind } : {}) });
    modalDirty = false;
    modal.close();
    render();
    googleWriteToast(intent.purchased ? '已更新「願望成真」的商品。' : '已取消已購買標記。');
    return;
  }
  if (['coffee-receipt-form','coffee-stocktake-form'].includes(form.id)) {
    const data={brand:values.get('brand'),poundsPerBag:coffeePounds(values.get('weight')),bags:Number(values.get('bags')),recorder:values.get('recorder')};
    if(form.id==='coffee-stocktake-form') {
      const previous=coffeeInventory(store.coffeeReceipts || []).find(item=>coffeeKey(item)===coffeeKey(data));
      if (!confirmStocktake([{ quantity: data.bags, label: data.brand, unit: '包' }], () => previous)) return;
      await store.submitCoffeeStocktake(data);
    } else await store.submitCoffeeReceipt(data);
    if(modal.contains(form)){modalDirty=false;modal.close();}
    render();
    googleWriteToast(form.id==='coffee-stocktake-form'?'已儲存咖啡豆盤點。':'已記錄咖啡豆入庫，包數與總磅數已更新。');
    return;
  }
  if(form.id==='restock-auth-form'){
    const intent=form.restockIntent;
    store.setRestockName(String(values.get('restockName')||''));
    if(intent.operation==='zero-stock-decision'){
      const {operation,...data}=intent;await store.setZeroStockDecision(data);modalDirty=false;modal.close();render();googleWriteToast('已更新無庫存品項的處理狀態。');return;
    }
    if (intent.operation === 'restock-group') { await applySnackGroupRestock(intent.intents); return; }
    if (intent.operation === 'restock-category') {
      const { operation, ...data } = intent;
      await applyAdminRestockCategory(data);
      return;
    }
    const saved=await store.setRestockPreference(intent);
    modalDirty=false;modal.close();render();googleWriteToast(saved.mode!==intent.mode?'設定已有較新的更新，已顯示最新狀態。':intent.mode==='consider'?'已勾選需要補貨，紀錄數量不變。':'已取消補貨勾選，紀錄數量不變。');return;
  }
  if(form.id==='supply-expiry-set-form'){
    const recorder=String(values.get('recorder')||'').trim();
    if(!store.canManage||!recorder||recorder.length>80)throw new Error('請從管理入口填寫登記人，最多 80 字。');
    const batches=[...form.querySelectorAll('[data-expiry-row]')].map(row=>({quantity:number(row.querySelector('[data-expiry-quantity]').value),expiresOn:row.querySelector('[data-expiry-date]').value}));
    const expectedStock=Number(form.dataset.expectedStock);
    if(!batches.length||batches.length>20||batches.some(batch=>batch.quantity<1||batch.quantity>999999||!validSupplyExpiry(batch.expiresOn))||batches.reduce((sum,batch)=>sum+batch.quantity,0)!==expectedStock)throw new Error('請填寫有效日期與正整數數量；各批合計須等於目前庫存。');
    await store.setSupplyExpiry({supplyId:form.dataset.id,batches,expectedStock,expectedEventId:form.dataset.expectedEventId,recorder,note:String(values.get('note')||'').trim()});
    modalDirty=false;modal.close();render();googleWriteToast('已補登保存期限，庫存數量未變。');return;
  }
  const newKind=form.id==='restock-form'&&values.get('drinkId')===NEW_ARRIVAL_VALUE?'drink':form.id==='supply-restock-form'&&values.get('supplyId')===NEW_ARRIVAL_VALUE?form.dataset.kind:null;
  if(newKind){
    if(!store.canManage||!store.supportsNewArrivals)throw new Error('請先更新 Apps Script 部署，才能登記新品到貨。');
    const name=String(values.get('newName')||'').trim(),unit=values.get('newUnit'),recorder=String(values.get('recorder')||'').trim();
    const quantity=number(values.get(newKind==='drink'?'loose':'quantity'));
    if(!name||name.length>80)throw new Error('請填寫新品名稱，最多 80 字。');
    if(!recorder||recorder.length>80)throw new Error('請填寫登記人，最多 80 字。');
    if(!(newKind==='drink'?['包','瓶','罐']:supplyUnits(newKind)).includes(unit)||quantity<1||quantity>999999)throw new Error('請選擇新品單位並填寫 1 到 999999 的整數數量。');
    const expiresOn=supplyNeedsExpiry(newKind)?String(values.get('expiresOn')||''):null;
    const snackCategory=newKind==='snack'?String(values.get('newCategory')||''):null;
    if(newKind==='snack'&&(!store.supportsSnackNoExpiry||!SNACK_CATEGORIES.includes(snackCategory)))throw new Error('請選擇零食分類，並確認已更新零食功能。');
    if(supplyNeedsExpiry(newKind)&&(!validSupplyExpiry(expiresOn)||expiresOn<supplyToday()))throw new Error('請填寫有效的保存期限，不能早於今天。');
    const drinkCategory = newKind === 'drink' ? String(values.get('newCategory') || '') : null;
    if (newKind === 'drink' && !categories.includes(drinkCategory)) throw new Error('請選擇飲料分類。');
    await store.submitNewArrival({kind:newKind,name,unit,quantity,recorder,expiresOn,...(newKind==='drink'?{category:drinkCategory}:{}),...(newKind==='snack'?{category:snackCategory,flavor:String(values.get('newFlavor')||'').trim()}:{}),note:String(values.get('note')||'').trim()});
    render();dirty=false;googleWriteToast(`已新增「${name}」並記錄入庫 ${quantity} ${unit}。`);return;
  }
  if (form.id === 'restock-form') {
    const drink=drinkById(values.get('drinkId'));
    if (!drink) throw new Error('請選擇有效的飲料品項。');
    const quantity=restockQuantity(values.get('cases'),values.get('loose'),drink.perCase);
    const cases=Number(values.get('cases')||0),loose=Number(values.get('loose')||0);
    const detail=cases ? `${cases} 箱 × 每箱 ${drink.perCase} ${drink.unit} ＋ ${loose} ${drink.unit} ＝ ${quantity} ${drink.unit}` : '';
    if (!confirmDrinkArrivals([{kind:'drink',drinkId:drink.id,quantity}],detail)) return;
  }
  if(['supply-arrival-form','supply-restock-form','supply-count-form','supply-expiry-close-form'].includes(form.id)){
    if(!store.supportsSupplies||!store.canManage)throw new Error('請先更新 Google 部署並從管理入口登記。');
    const recorder=String(values.get('recorder')||'').trim();
    if(!recorder||recorder.length>80)throw new Error('請填寫登記人，最多 80 字。');
    let message;
    if(form.id==='supply-expiry-close-form'){
      await store.closeSupplyBatch({batchId:form.dataset.batchId,recorder,note:String(values.get('note')||'').trim()});message='已結束這個批次的效期提醒；總庫存請以盤點核對。';
    }else if(['supply-arrival-form','supply-restock-form'].includes(form.id)){
      const item=supplyById(values.get('supplyId')||form.dataset.id),quantity=number(values.get('quantity'));
      if(!item||(item.active===false&&!store.supportsArchivedArrivals)||quantity<1||quantity>999999)throw new Error('請填寫 1 到 999999 的整數數量。');
      const expiresOn=supplyNeedsExpiry(item.kind)?String(values.get('expiresOn')||''):null;
      if(supplyNeedsExpiry(item.kind)&&(!validSupplyExpiry(expiresOn)||expiresOn<supplyToday()))throw new Error('請填寫有效的保存期限，不能早於今天。');
      await store.submitSupplyArrival({supplyId:item.id,quantity,recorder,note:String(values.get('note')||'').trim(),expiresOn,...(item.active===false?{restoreArchived:true}:{})});
      message=`已記錄入庫 ${quantity} ${item.unit}${item.stock===null?'。':'。'}`;
    }else{
      const entries=[...form.querySelectorAll('[data-supply-count]')].filter(input=>input.value.trim()!=='').map(input=>({supplyId:input.name,quantity:number(input.value)}));
      if(!entries.length||entries.some(entry=>entry.quantity>999999))throw new Error('請至少填寫一個品項，數量須為 0 到 999999 的整數。');
      if (!confirmStocktake(entries)) return;
      await store.submitSupplyStocktake(entries,recorder);message=`已保存 ${entries.length} 個品項的實際盤點。`;
    }
    if(modal.contains(form)){modalDirty=false;modal.close();}
    render();dirty=false;googleWriteToast(message);return;
  }
  if (form.id === 'login-form') {
    await store.login(values.get('email').trim(), values.get('password'));
    modalDirty = false;
    modal.close();
    if (!adminViews.has(view)) { location.hash = 'admin'; }
    else render();
    toast('登入成功，可以開始整理飲料架了。');
    return;
  }
  if (form.id === 'quick-drink-form') {
    await store.addDrink({ name: values.get('name'), category: values.get('category'), packaging: values.get('packaging'), recorder: values.get('recorder') });
    modalDirty = false;
    modal.close();
    filter = 'all'; query = ''; category = ''; fridgeOpen = true;
    location.hash = 'overview';
    googleWriteToast('新飲料已上架，先使用包裝示意圖；記得補登實際數量。');
    return;
  }
  if(form.id==='batch-arrival-form'){
    const recorder=String(values.get('recorder')||'').trim();
    const entries=[...form.querySelectorAll('.batch-row')].map(row=>{
      const selectedKind=row.querySelector('[data-batch-kind]').value;
      if(selectedKind==='coffee')return {kind:'coffee',brand:row.querySelector('[data-batch-coffee-brand]').value.trim(),poundsPerBag:coffeePounds(row.querySelector('[data-batch-coffee-pounds]').value),bags:number(row.querySelector('[data-batch-quantity]').value)};
      const kind=row.querySelector('[data-batch-kind]').value,id=row.querySelector('[data-batch-item]').value,quantity=number(row.querySelector('[data-batch-quantity]').value),isNew=id===NEW_ARRIVAL_VALUE;
      if(!id||quantity<1||quantity>999999)throw new Error('每列都需要有效品項與 1 到 999999 的數量。');
      const entry={kind,isNew,quantity,note:row.querySelector('[data-batch-note]').value.trim(),...(kind==='noodle'?{expiresOn:row.querySelector('[data-batch-expiry]').value}:{})};
      if(kind==='noodle'&&(!validSupplyExpiry(entry.expiresOn)||entry.expiresOn<supplyToday()))throw new Error('請確認每列泡麵的保存期限。');
      if(isNew){entry.name=row.querySelector('[data-batch-name]').value.trim();entry.unit=row.querySelector('[data-batch-unit]').value;if(kind==='drink')entry.category=row.querySelector('[data-batch-category]').value;if(kind==='snack'){entry.category=row.querySelector('[data-batch-category]').value;entry.flavor=row.querySelector('[data-batch-flavor]').value.trim();}}
      else {entry[kind==='drink'?'drinkId':'supplyId']=id;const item=kind==='drink'?drinkById(id):supplyById(id);if(item?.active===false)entry.restoreArchived=true;}
      return entry;
    });
    if (!confirmDrinkArrivals(entries)) return;
    const result=await store.submitBatchArrival({entries,recorder});modalDirty=false;modal.close();if(!dirty)render();googleWriteToast(`整批 ${result.count} 列已入庫，數量與紀錄已保存。`);return;
  }
  if(form.id==='snack-details-form'){
    await store.updateSupplyDetails({supplyId:form.dataset.id,name:values.get('name').trim(),flavor:String(values.get('flavor')||'').trim(),expectedName:form.dataset.expectedName,expectedFlavor:form.dataset.expectedFlavor});modalDirty=false;modal.close();render();googleWriteToast('品名與口味已更新，庫存紀錄保留。');return;
  }
  if (form.id === 'archive-food-wish-form') {
    const product = archivedFoodForWish(form.dataset.id);
    if (!product) throw new Error('找不到這個歷史品項。');
    const voterName = wishVoterName(values.get('voterName'));
    if (store.mode === 'google') await store.openPublic();
    const result = await store.supportArchivedFood({ key: product.key, name: archivedFoodTitle(product), kind: product.kind }, voterName);
    modalDirty = false;
    modal.close();
    if (product.kind === 'frozen') {
      wishFilter = 'frozen';
      returnWishToShow = archivedFoodWishId(product.key, product.kind);
      location.hash = 'wishes';
    } else main.firstElementChild?.updateArchiveWishes?.();
    googleWriteToast(result?.alreadyVoted ? '這個瀏覽器已登記過。' : '已記下你還想吃這個品項。');
    return;
  }
  if (form.id === 'archive-wish-form') {
    const result=await store.supportArchivedDrink(form.dataset.id,String(values.get('voterName')||'').trim());
    modalDirty = false;
    modal.close();
    wishFilter = 'drink';
    returnWishToShow = result?.id || store.data.wishes.find(wish => wish.sourceDrinkId === form.dataset.id)?.id;
    location.hash = 'wishes';
    googleWriteToast(result?.alreadyVoted ? '這個瀏覽器已經登記過，保留原本的一票。' : '已記下你的回購願望！');
    return;
  }
  if (form.id === 'vote-form') {
    const voterName = String(values.get('voterName') || '').trim();
    if (!voterName || voterName.length > 80) throw new Error('請填寫姓名，最多 80 字。');
    if (store.mode === 'google' && !store.supportsWebsiteEntry) {
      const url = store.getVoteUrl(form.dataset.id, voterName);
      showModal('送出這份喜歡', '姓名已預填。請送出 Google 贊同表單，再回來重新整理查看人數；同一瀏覽器重複送出不會多加票。', `<div class="form-actions">${renderGoogleLink(url, '開啟贊同表單')}${button('關閉', 'close-modal', 'type="button"', 'button-outline')}</div>`);
    } else {
      const result = await store.voteWish(form.dataset.id, voterName);
      modalDirty = false;
      modal.close();
      renderWishes();
      googleWriteToast(result?.alreadyVoted ? '這個瀏覽器已經贊同過，保留原本的一票。' : '已記下你的贊同！');
    }
    return;
  }
  if (form.id === 'wish-form' && !form.dataset.id) {
    await store.submitNamedWish({ kind: values.get('kind'), name: values.get('name').trim(), url: values.get('url').trim(), note: values.get('note').trim() }, values.get('voterName'));
    modalDirty = false;
    modal.close();
    if (wishFilter !== 'all') wishFilter = values.get('kind');
    render();
    celebrateWish();
    googleWriteToast('願望已送出，姓名已加入贊同名單。');
    return;
  }
  if (store.mode === 'google' && store.supportsWebsiteEntry && ['count-form', 'restock-form'].includes(form.id)) {
    const recorder = String(values.get('recorder') || '').trim();
    if (!recorder || recorder.length > 80) throw new Error('請填寫登記人，最多 80 字。');
    if (form.id === 'count-form') {
      const entries = stocktakeQuantities(store.data.drinks, Object.fromEntries(values));
      if (!confirmStocktake(entries)) return;
      await store.submitStocktake(entries, recorder);
      dirty = false;
      render();
      googleWriteToast(`已完成 ${entries.length} 種飲料的盤點，其他品項保留原紀錄。`);
    } else {
      const drink = drinkById(values.get('drinkId'));
      if (!drink || (drink.active===false&&!store.supportsArchivedArrivals)) throw new Error('請更新 Google 部署後，再選擇歷史品項入庫。');
      const quantity = restockQuantity(values.get('cases'), values.get('loose'), drink.perCase);
      const result = await store.submitArrival({ drinkId: drink.id, cases: values.get('cases'), loose: values.get('loose'), recorder, note: String(values.get('note') || '').trim(),...(drink.active===false?{restoreArchived:true}:{}) });
      dirty = false;
      render();
      googleWriteToast(`已入庫 ${result.quantity ?? quantity} ${drink.unit}，紀錄已保存。`);
    }
    return;
  }
  if (!store.canEdit) throw new Error('請從管理入口使用對應的登記表單。');
  const next = clone();
  const now = new Date().toISOString();
  const recorder = String(values.get('recorder') || '').trim();
  if (['count-form', 'restock-form'].includes(form.id) && (!recorder || recorder.length > 80)) throw new Error('請填寫登記人，最多 80 字。');
  if (form.id === 'count-form') {
    const entries = stocktakeQuantities(next.drinks, Object.fromEntries(values));
    if (!confirmStocktake(entries)) return;
    for (const { drinkId, quantity } of entries) {
      const drink = next.drinks.find((item) => item.id === drinkId);
      addEvent(next, 'count', drink, quantity, now, '定期盤點', recorder);
      drink.stock = quantity;
      drink.lastCountAt = now;
    }
    if (entries.length === activeDrinks().length) next.lastInventoryAt = now;
    await save(next, `已完成 ${entries.length} 種飲料的盤點，其他品項保留原紀錄。`);
  } else if (form.id === 'drink-form') {
    const perCase = values.get('perCase').trim() ? number(values.get('perCase')) : null;
    const threshold = number(values.get('threshold'));
    const target = values.get('target').trim() ? number(values.get('target')) : null;
    const name = values.get('name').trim();
    if (!name) throw new Error('請填寫飲料名稱。');
    if (perCase === 0 || !threshold || (target !== null && target < threshold)) throw new Error('每箱數量與提醒門檻須大於 0，目標庫存不可低於提醒門檻。');
    if (next.drinks.some((drink) => drink.name.toLocaleLowerCase() === name.toLocaleLowerCase() && drink.id !== form.dataset.id)) throw new Error('已經有同名的飲料品項了。');
    const updates = { name, category: values.get('category'), packaging: values.get('packaging'), active: values.get('active') !== 'false', unit: values.get('unit'), perCase, threshold, target };
    const existing = next.drinks.find((drink) => drink.id === form.dataset.id);
    if (existing) {
      Object.assign(existing, updates, { icon: iconFor(updates.category) });
    } else next.drinks.push({ id: uid(), ...updates, icon: iconFor(updates.category), stock: 0, lastCountAt: null });
    await save(next, existing ? '品項設定已更新。' : '飲料已新增，記得進行首次盤點。', true);
  } else if (form.id === 'wish-form') {
    const urlInput = values.get('url').trim();
    const url = safeUrl(urlInput);
    if (urlInput && !url) throw new Error('請填入有效的 http 或 https 連結，且不要包含帳號密碼。');
    const name = values.get('name').trim();
    if (!name) throw new Error('請填寫品項名稱。');
    const kind = values.get('kind');
    if (!['drink', 'snack'].includes(kind)) throw new Error('請選擇飲料許願或零食許願。');
    const updates = { kind, name, url, note: values.get('note').trim(), status: values.get('status') };
    const existing = next.wishes.find((wish) => wish.id === form.dataset.id);
    if (existing) Object.assign(existing, updates);
    else next.wishes.push({ id: uid(), ...updates, createdAt: now });
    if (wishFilter !== 'all') wishFilter = kind;
    await save(next, '小願望已經好好記下來了。', true);
  } else if (form.id === 'restock-form') {
    const drink = next.drinks.find((item) => item.id === values.get('drinkId'));
    if(!drink||(drink.active===false&&!store.supportsArchivedArrivals))throw new Error('請確認歷史品項入庫功能已啟用。');
    drink.active=true;
    const quantity = restockQuantity(values.get('cases'), values.get('loose'), drink.perCase);
    if (drink.stock + quantity > 999999) throw new Error('累計數量不可超過 999,999，請確認輸入。');
    const note = values.get('note').trim();
    addEvent(next, 'restock', drink, quantity, now, note || '到貨入庫', recorder);
    drink.stock += quantity;
    await save(next, `已入庫 ${quantity} ${drink.unit}，庫存與入庫時間已記錄。`);
  }
}

async function runAction(action, id, trigger) {
  if (action === 'reset-showcase' && store.showcase) {
    if (!window.confirm('重置本瀏覽器的示範資料？')) return;
    localStorage.removeItem(store.dataKey);
    localStorage.removeItem(gachaStorageKey);
    location.reload();
    return;
  }
  if(action==='gacha-draw'){if(view==='gacha')await startGacha();return;}
  if(action==='gacha-replay'){if(view==='gacha')await startGacha(true);return;}
  if(action==='gacha-retry'){if(view==='gacha')await loadGachaPair();return;}
  if(action==='ranking-kind'){
    if(view==='consumption'&&Object.hasOwn(CONSUMPTION_KINDS,id)){Object.assign(rankingState,{kind:id,unit:'',category:'',query:''});renderConsumption();}return;
  }
  if(['empty-pending','empty-undecided','empty-archive'].includes(action)){
    const [kind,itemId]=id.split(':'),item=adminZeroItems.find(item=>item.kind===kind&&item.id===itemId);
    if(view!=='admin'||!item)throw new Error('請重新整理無庫存清單。');
    const decision=action.slice(6);
    if(decision==='archive'&&!confirm(`將「${supplyLabel(item)}」移至歷史品項？\n原品項與紀錄會保留；之後仍可重新入庫恢復供應。`))return;
    if(store.requiresRestockAuth&&!store.hasRestockAuthorization){openRestockAuth({operation:'zero-stock-decision',kind,itemId,decision,expectedMode:item.mode});return;}
    try{await store.setZeroStockDecision({kind,itemId,decision,expectedMode:item.mode});}
    catch(error){store.adminSummaryReadAt=-Infinity;await loadAdminSummary();throw error;}
    await loadAdminSummary();toast(decision==='archive'?'已移至歷史品項，原紀錄已保留。':decision==='pending'?'已加入待補貨。':'已取消待補貨。');return;
  }
  if(action==='count-kind'){if(['drink','snack','frozen','noodle','toner'].includes(id)){if(dirty)throw new Error('請先儲存目前盤點，或重新整理後再切換分類。');countKind=id;renderCount();}return;}
  if(action==='batch-arrival'){openBatchArrival();return;}
  if (action === 'batch-new-item' || action === 'arrival-new-item') {
    const row = trigger.closest('.batch-row');
    const form = trigger.closest('form');
    const picker = row ? row.querySelector('[data-batch-item]') : form.elements.drinkId || form.elements.supplyId;
    picker.value = NEW_ARRIVAL_VALUE;
    picker.dispatchEvent(new Event('change', { bubbles: true }));
    (row?.querySelector('[data-batch-name]') || form.elements.newName).focus();
    return;
  }
  if(action==='batch-add'){appendBatchRow($('#batch-arrival-form'),$('#batch-arrival-form .batch-row:last-child [data-batch-kind]')?.value||'snack');modalDirty=true;return;}
  if(action==='batch-remove'){const row=document.getElementById(id);if(row&&row.parentElement.children.length>1){row.remove();modalDirty=true;}else throw new Error('請保留至少一列。');return;}
  if(action==='snack-details'){openSnackDetails(id);return;}
  if(action==='supply-stock-filter'){if(view==='products'&&['all','low','archived'].includes(id)){supplyFilter=id;if(supplyProduct&&!snackProductNames().includes(supplyProduct))supplyProduct='';renderWarehouse();}return;}
  if(action==='supply-expiry-set'){if(view==='products'&&store.canManage)openSupplyExpiryEditor(id);return;}
  if (action === 'supply-expiry-correction') {
    if (view !== 'products' || !store.supportsSupplyExpiryCorrection) return;
    const batch = store.supplyEvents.find(event => event.id === id);
    const item = batch && supplyById(batch.supplyId);
    if (!item || !supplyBatches(item.id, store.supplyEvents).some(event => event.id === id)) throw new Error('找不到可更正的入庫批次。');
    showModal('更正這批保存期限', `${h(supplyLabel(item))} · ${batch.quantity} ${h(item.unit)} · ${formatDate(batch.createdAt, true)}`, `<form id="supply-expiry-correction-form" data-id="${h(id)}" data-previous="${h(batch.expiresOn)}">${recorderField()}<label class="field">保存期限<input name="expiresOn" type="date" required value="${h(batch.expiresOn)}"></label><div class="form-actions">${button('取消', 'close-modal', 'type="button"', 'button-outline')}<button type="submit" class="button">儲存保存期限</button></div></form>`);
    return;
  }
  if(['supply-expiry-add','supply-expiry-remove'].includes(action)){
    const form=$('#supply-expiry-set-form');if(!modal.open||!form)return;
    const rows=form.querySelectorAll('[data-expiry-row]');
    if(action==='supply-expiry-add'){
      if(rows.length>=20)throw new Error('一次最多填寫 20 個效期批次。');
      form.querySelector('.expiry-edit-rows').insertAdjacentHTML('beforeend',expiryEditorRow(form.dataset.unit));
    }else{
      if(rows.length<=1)throw new Error('請保留至少一個效期批次。');
      [...rows].find(row=>row.dataset.expiryRow===id)?.remove();
    }
    modalDirty=true;inputSequence++;updateExpiryEditorSummary();return;
  }
  if(action==='open-empty-stock'){warehouseKind=['drink','snack','frozen','noodle'].includes(id)?id:'drink';filter='archived';supplyFilter='archived';warehouseArchiveShortcut=view!=='products';query='';supplyQuery='';category='';supplyCategory='';supplyProduct='';if(view==='products')renderWarehouse();else{location.hash='products';}return;}
  if(action==='open-snack-stock'){warehouseKind='snack';supplyQuery='';supplyFilter='all';supplyCategory='';supplyProduct='';location.hash='products';return;}
  if(action==='snack-new'){
    const form=$('#supply-restock-form');if(!form||form.dataset.kind!=='snack'||!store.supportsSnackNoExpiry||!store.supportsNewArrivals)throw new Error('請先更新 Google 部署，啟用零食入庫。');
    form.elements.supplyId.value=NEW_ARRIVAL_VALUE;toggleNewArrivalFields(form,true);
    if(!form.elements.newName.value.trim())form.elements.newName.value=form.querySelector('[data-snack-query]').value.trim();
    const category=form.querySelector('[data-snack-category]').value;
    if(category&&!form.elements.newCategory.value)form.elements.newCategory.value=category;
    dirty=true;inputSequence++;updateSupplyArrivalSummary(form);updateSnackSelection(form);form.elements.newName.focus();return;
  }
  if(['coffee-arrival','coffee-count'].includes(action)){
    if(view!=='products'||!store.canManage||!store.supportsCoffee)throw new Error('請從倉庫庫存的咖啡豆分類登記。');
    const item=coffeeInventory(store.coffeeReceipts).find(item=>item.id===id);if(!item)throw new Error('找不到咖啡豆品項，請重新整理。');
    const count=action==='coffee-count';
    showModal(`${h(item.brand)}｜${count?'盤點':'快速入庫'}`,`${coffeeWeight(item.poundsPerBag)}／包 · 目前 ${item.stock} 包`,`<form id="${count?'coffee-stocktake-form':'coffee-receipt-form'}">${coffeeFormFields({item,count})}</form>`);return;
  }
  if(action==='warehouse-kind'){
    if(view!=='products'||!['drink','snack','coffee','frozen','noodle','toner'].includes(id))return;
    warehouseKind=id;supplyQuery='';supplyFilter='all';supplyCategory='';supplyProduct='';renderWarehouse();return;
  }
  if(['supply-arrival','supply-count','supply-count-kind','supply-expiry-close'].includes(action)){openSupplyForm(action,id);return;}
  if (action === 'close-modal') {
    if (modalDirty && !confirm('視窗內還有未儲存的輸入，確定關閉嗎？')) return;
    modalDirty = false;
    modal.close();
    return;
  }
  if (action === 'quick-add-drink') { if(store.mode==='google'&&!store.googleViewLoaded)await store.readPublic(); if(view!=='admin'&&view!=='products')return;openQuickDrink(); return; }
  if (action === 'retry-admin-summary') { store.adminSummaryReadAt=-Infinity;loadAdminSummary({force:true});return; }
  if (action === 'archive-food-wish') {
    const product = archivedFoodForWish(id);
    if (!product) throw new Error('找不到這個歷史品項。');
    showModal(product.kind === 'frozen' ? '我還想吃，希望有機會可以再買' : '我還想要吃這個！', `支持「${h(archivedFoodTitle(product))}」，送出後姓名會顯示在名單上。`, `<form id="archive-food-wish-form" data-id="${h(id)}"><label class="field">姓名<input name="voterName" required maxlength="80" autocomplete="name"></label><div class="form-actions">${button('取消','close-modal','type="button"','button-outline')}<button type="submit" class="button">送出回購願望</button></div></form>`);
    return;
  }
  if (action === 'archive-wish') {
    const drink=store.data.drinks.find(item=>item.id===id&&item.active===false);if(!drink)throw new Error('找不到這個歷史品項。');
    showModal('這款，我還想喝',`留下姓名，讓採買時知道大家還想喝「${h(drink.name)}」。`, `<form id="archive-wish-form" data-id="${h(id)}"><label class="field">姓名<input name="voterName" required maxlength="80" autocomplete="name"></label><div class="form-actions">${button('取消','close-modal','type="button"','button-outline')}<button type="submit" class="button">送出回購願望</button></div></form>`);return;
  }
  if (action === 'refresh-new-drinks') {
    if (store.mode !== 'google' || !adminViews.has(view)) throw new Error('請從管理入口更新飲料架。');
    const previous = new Set(JSON.parse(modal.dataset.productIds || '[]'));
    await store.read();
    const added = store.data.drinks.filter((drink) => !previous.has(drink.id));
    if (!added.length) {
      toast('尚未讀到新飲料；請確認表單已送出，稍後再更新。同名品項不會重複上架，可先查看倉庫或歷史品項。');
      return;
    }
    modalDirty = false;
    modal.close();
    filter = 'all'; query = ''; category = ''; fridgeOpen = true;
    location.hash = 'overview';
    toast(`已同步 ${added.length} 款新飲料，飲料架已更新。`);
    return;
  }
  if (action === 'login') { openLogin(); return; }
  if (action === 'retry-route') { await route(); return; }
  if (action === 'wish-pool') {
    if (view === 'manage-wishes') wishManagementFilter = ['pending', 'purchased', 'declined'].includes(id) ? id : 'all';
    else wishFilter = ['drink', 'snack'].includes(id) ? id : 'all';
    renderWishes();
    return;
  }
  if (action === 'link-wish-product') { openWishPurchase(id, true); return; }
  if (action === 'vote-wish') { openVote(id); return; }
  if (action === 'view-wish-supporters') { openWishSupporters(id); return; }
  if (action === 'view-drink-label') { openDrinkLabel(id); return; }
  if (action === 'view-drink') { openDrinkDetails(id); return; }
  if (action === 'view-frozen') {
    const item = fridgeFrozenItems().find(item => item.id === id);
    if (item) {
      const product = findFrozenProduct(item.name);
      const archived = !fridgeShelfPreview && archivedFoodForWish(id);
      let wishAction = '';
      if (archived) {
        const wishId = archivedFoodWishId(archived.key, archived.kind);
        const wish = store.data.wishes.find(item => item.id === wishId);
        const voted = wish && store.hasVoted(wishId);
        const label = voted ? '♥ 已記下你的回購願望' : '♡ 我還想吃，希望有機會可以再買';
        wishAction = `<div class="archive-detail-actions">${button(label, 'archive-food-wish',
          `type="button" data-id="${h(id)}"${voted || (store.mode === 'google' && !store.supportsWebsiteEntry) ? ' disabled' : ''}`, 'button-outline')}${wish ? renderWishSupportCount(wish, '想吃') : ''}</div>`;
      }
      showModal(h(product?.name || item.name), '冰品', wishAction + renderFrozenProductDetails(product));
    }
    return;
  }
  if (action === 'retry-frozen') { await loadFrozenShelf(true); return; }
  if (action === 'toggle-mobile-menu') {
    const expanded = document.body.classList.toggle('mobile-menu-open');
    $('.mobile-menu-toggle').setAttribute('aria-expanded', String(expanded));
    return;
  }
  if (action === 'copy-low') { if (!store.canManage && !store.canEdit) throw new Error('請從倉庫管理產生補貨清單。'); await copyLowStock(); return; }
  if (action === 'toggle-door') {
    fridgeOpen = !fridgeOpen;
    syncFridgeDoor($('.fridge'), fridgeOpen);
    if (fridgeOpen) {
      if (store.mode === 'google' && frozenShelf.status === 'ready' && !store.freshWarehouseSnapshot()) loadFrozenShelf();
      else updateFrozenShelf();
    }
    if (fridgeOpen && popularityExpanded) loadFridgePopularity();
    return;
  }
  if (action === 'retry-popularity') { loadFridgePopularity(true); return; }
  if (action === 'new-wish') { openWish(); return; }
  if (action === 'export' || action === 'export-history') {
    if (!store.canManage && !store.canEdit) throw new Error('請從管理入口匯出紀錄。');
    exportCSV(action === 'export-history'); return;
  }
  if (!store.canEdit) throw new Error('這項操作需要編輯權限。');
  if (action === 'new-drink' || action === 'edit-drink') { openDrink(id); return; }
  if (action === 'edit-wish') { openWish(id); return; }
  const next = clone();
  if (action === 'delete-wish') {
    if (!confirm('確定刪除這個願望嗎？')) return;
    next.wishes = next.wishes.filter((wish) => wish.id !== id);
    await save(next, '願望已刪除。', true);
  }
}

function exportCSV(historyExport = false) {
  const rows = historyExport ? [
    ['時間（台北）', '品項', '類型', '數量', '原帳面庫存', '單位', '登記人', '備註', '保存期限'],
    ...stockEvents().map((event) => [formatDate(event.createdAt, true), eventItem(event)?.name || event.supplyId || event.drinkId,
      event.type === 'count' ? '盤點' : event.type === 'expiry-close' ? '批次用完' : event.type === 'expiry-set' ? '效期補登' : '入庫',
      event.type === 'expiry-close' ? '' : event.quantity, event.previousStock, event.unit || eventItem(event)?.unit || '', event.recorder || '未記錄', event.note, eventExpiry(event) || '']),
  ] : view==='products'&&warehouseKind==='coffee' ? [
    ['品牌','每包重量（磅）','庫存包數','庫存總重量（磅）','最近入庫（台北）','最近盤點（台北）'],
    ...coffeeInventory(store.coffeeReceipts).map(item=>[item.brand,item.poundsPerBag,item.stock,item.stock*item.poundsPerBag,formatDate(item.lastArrivalAt,true),item.lastCountAt?formatDate(item.lastCountAt,true):'尚未盤點']),
  ] : view==='products'&&warehouseKind!=='drink' ? [
    ['品項',warehouseKind==='snack'?'零食分類':'分類','口味','庫存數量','單位','最近盤點（台北）','補貨標示'],
    ...sortedStock(supplyItems().filter(item=>item.kind===warehouseKind)).map(item=>[item.name,item.kind==='snack'?item.category:SUPPLY_KINDS[item.kind],item.flavor||'',item.stock===null?'待盤點':item.stock,item.unit,formatDate(item.lastCountAt,true),RESTOCK_MODES[preferenceMode(item.kind,item.id)]]),
  ] : [
    ['飲料名稱', '分類', '帳面庫存', '單位', '每箱數量', '提醒門檻', '目標庫存', '最近盤點（台北）', '補貨標示'],
    ...sortedStock(store.data.drinks).map((drink) => [drink.name, drink.category, drink.stock, drink.unit, drink.perCase, drink.threshold, drink.target, formatDate(drink.lastCountAt, true),RESTOCK_MODES[preferenceMode('drink',drink.id)]]),
  ];
  const csv = rows.map((row) => row.map((value) => {
    let text = String(value ?? '');
    if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${siteTitle}-${store.mode === 'demo' ? '示範-' : ''}${historyExport ? '異動紀錄' : '庫存'}-${new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' })}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function withBusy(task, element) {
  if (busy) return;
  busy = true;
  const buttons = element?.matches('form') ? [...element.querySelectorAll('button')] : element ? [element] : [];
  let saveStatus;
  if (element?.matches('form') && store.mode === 'google' && store.supportsWebsiteEntry) {
    element.setAttribute('aria-busy', 'true');
    saveStatus = document.createElement('p');
    saveStatus.className = 'form-save-status';
    saveStatus.setAttribute('role', 'status');
    saveStatus.textContent = '正在儲存共用資料，請稍候…';
    element.appendChild(saveStatus);
  }
  buttons.forEach((item) => { item.disabled = true; });
  try { await task(); }
  catch (error) {
    if (modal.open && $('#modal-error')) {
      $('#modal-error').textContent = error.message;
      $('#modal-error').hidden = false;
    } else toast(error.message || '操作失敗，請稍後再試。', true);
    updateChrome();
  } finally {
    saveStatus?.remove();
    element?.removeAttribute('aria-busy');
    buttons.forEach((item) => { item.disabled = false; }); busy = false;
    if(store.stocktakeRefreshPending){store.stocktakeRefreshPending=false;setTimeout(()=>refreshCurrentView(),0);}
  }
}

function prefetchWarehouseNavigation(event) {
  if (store.mode !== 'google' || store.inWarehouse || busy || dirty) return;
  const link = event.target.closest('a[data-view="products"],a[data-view="count"]');
  if (!link || link.hidden) return;
  if (event.type === 'pointerover' && (event.pointerType !== 'mouse' || link.contains(event.relatedTarget))) return;
  store.prefetchWarehouse().catch(() => {});
}

for (const event of ['pointerover', 'pointerdown', 'focusin']) {
  navigation.addEventListener(event, prefetchWarehouseNavigation);
}

document.addEventListener('click', (event) => {
  const restockMark=event.target.closest('[data-restock-mode]');
  if(restockMark){event.preventDefault();saveRestockPreference(restockMark,restockMark.dataset.restockMode);return;}
  if (busy && event.target.closest('a[href^="#"]')) { event.preventDefault(); return; }
  const action = event.target.closest('[data-action]');
  if (action) {
    event.preventDefault();
    if (['coffee-arrival','coffee-count','gacha-draw','gacha-replay','gacha-retry','count-kind','batch-arrival','batch-add','batch-remove','batch-new-item','arrival-new-item','snack-details','open-empty-stock','open-snack-stock','snack-new','retry-admin-summary','archive-food-wish','archive-wish','supply-stock-filter','supply-expiry-set','supply-expiry-add','supply-expiry-remove','warehouse-kind','supply-arrival','supply-count','supply-count-kind','supply-expiry-close','close-modal', 'quick-add-drink', 'new-drink', 'new-wish', 'edit-drink', 'edit-wish', 'vote-wish', 'view-wish-supporters', 'view-drink-label', 'login', 'view-drink', 'view-frozen', 'retry-frozen', 'toggle-door', 'retry-popularity', 'retry-route'].includes(action.dataset.action)) {
      if (!busy) runAction(action.dataset.action, action.dataset.id, action).catch((error) => toast(error.message, true));
    } else withBusy(() => runAction(action.dataset.action, action.dataset.id, action), action);
  }
  const displayButton = event.target.closest('[data-display]');
  if (displayButton && !busy) {
    display = displayButton.dataset.display;
    try { localStorage.setItem('holdwin-display', display); } catch { /* optional display preference */ }
    document.querySelectorAll('[data-display]').forEach((element) => {
      element.classList.toggle('selected', element === displayButton);
      element.setAttribute('aria-pressed', element === displayButton ? 'true' : 'false');
    });
    renderInventoryTable();
  }
  const pager = event.target.closest('[data-pantry-page]');
  if (pager) movePantryPager(pager);
  const historyTab = event.target.closest('[data-history-filter]');
  if (historyTab && !busy && view === 'history' && historyTab.dataset.historyFilter !== historyFilter) {
    historyFilter = historyTab.dataset.historyFilter;
    renderHistory();
    main.querySelector('[data-history-filter][aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  const categoryButton = event.target.closest('.fridge-panel [data-pantry-category]');
  if (categoryButton && !busy && fridgeOpen && view === 'overview' && categoryButton.dataset.pantryCategory !== category) {
    category = categoryButton.dataset.pantryCategory;
    inputSequence++;
    selectPantryCategory(categoryButton.parentElement, category);
    renderInventoryTable();
  }
  const tab = event.target.closest('[data-filter]');
  if (tab && !busy) {
    filter = tab.dataset.filter;
    document.querySelectorAll('[data-filter]').forEach((element) => {
      element.classList.toggle('selected', element === tab);
      element.setAttribute('aria-pressed', element === tab ? 'true' : 'false');
    });
    renderInventoryTable();
  }
});

window.addEventListener('resize',()=>{if(view==='gacha')positionGachaNote();});
matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',event=>{
  if(event.matches)document.querySelector('.gacha-capsule-note')?.gachaFlightAnimation?.finish();
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&view==='gacha'&&gachaState&&gachaState.day!==gachaDay())renderGachaPage();});
document.addEventListener('input', (event) => {
  inputSequence += 1;
  if(event.target.id==='count-search'){countFilters[countKind].query=event.target.value;updateCountFilters();return;}
  if(event.target.closest('[data-count-item]'))updateCountFilters();
  if(event.target.id==='ranking-search'){rankingState.query=event.target.value;updateRankingResults();return;}
  if(event.target.matches('[data-batch-search]')){modalDirty=true;updateBatchPicker(event.target.closest('.batch-row'));return;}
  if(event.target.matches('[data-snack-query],[data-snack-category]')){updateSnackPicker(event.target.closest('form'));return;}
  if (event.target.closest('dialog form:not(#restock-auth-form)')) modalDirty = true;
  if (event.target.closest('#supply-expiry-set-form')) updateExpiryEditorSummary();
  if(event.target.id==='supply-search'){supplyQuery=event.target.value.trim();renderSupplyInventory();}
  else if (event.target.id === 'search') { query = event.target.value.trim(); renderInventoryTable(); }
  else if (event.target.closest('main form')) { dirty = true; }
  if (event.target.closest('#restock-form')) updateRestockSummary();
  if (event.target.closest('#coffee-receipt-form,#coffee-stocktake-form')) updateCoffeeTotal();
  const supplyForm = event.target.closest('#supply-arrival-form,#supply-restock-form');
  if (supplyForm) updateSupplyArrivalSummary(supplyForm);
});
document.addEventListener('change', (event) => {
  if (view === 'admin' && event.target.matches('[data-restock-category]')) {
    toggleAdminRestockCategory(event.target);
    return;
  }
  if (view === 'admin' && event.target.id === 'admin-restock-kind') {
    const requested = event.target.value;
    if (requested === 'all' || adminRestockKinds.includes(requested)) {
      adminRestockKind = requested;
      renderAdminRestockList();
    }
    return;
  }
  const purchase = event.target.closest('[data-wish-purchase]');
  if (purchase) {
    const purchased = purchase.checked;
    purchase.checked = !purchased;
    if (!busy) openWishPurchase(purchase.dataset.wishPurchase, purchased);
    return;
  }
  if(event.target.id==='count-category-filter'){countFilters[countKind].category=event.target.value;updateCountFilters();return;}
  if(event.target.id==='count-product-filter'){countFilters[countKind].product=event.target.value;updateCountFilters();return;}
  inputSequence += 1;
  if(event.target.matches('[data-ranking-filter]')){
    const key=event.target.dataset.rankingFilter;
    if(key==='archived')rankingState.archived=event.target.checked;
    else if(['category','unit'].includes(key))rankingState[key]=event.target.value;
    renderConsumption();document.querySelector(`[data-ranking-filter="${key}"]`)?.focus();return;
  }
  if(event.target.matches('[data-batch-kind]')){const row=event.target.closest('.batch-row'),quantity=row.querySelector('[data-batch-quantity]').value,note=row.querySelector('[data-batch-note]').value;row.innerHTML=batchRowMarkup(event.target.value);row.querySelector('[data-action=batch-remove]').dataset.id=row.id;row.querySelector('[data-batch-quantity]').value=quantity;row.querySelector('[data-batch-note]').value=note;updateBatchPicker(row);modalDirty=true;return;}
  if(event.target.matches('[data-batch-unit]')){updateBatchQuantityLabel(event.target.closest('.batch-row'));modalDirty=true;return;}
  if(event.target.matches('[data-batch-item]')){updateBatchPicker(event.target.closest('.batch-row'));modalDirty=true;return;}
  if(event.target.matches('[data-snack-query],[data-snack-category]')){updateSnackPicker(event.target.closest('form'));return;}
  if (event.target.matches('[data-restock-group]')) { toggleSnackRestockGroup(event.target); return; }
  if(event.target.matches('[data-restock-toggle]')){saveRestockPreference(event.target,event.target.checked?('consider'):'normal');return;}
  if (event.target.closest('dialog form:not(#restock-auth-form)')) modalDirty = true;
  if (event.target.id === 'snack-category-filter') { supplyCategory=event.target.value; if(!snackProductNames().includes(supplyProduct))supplyProduct=''; $('#snack-product-filter').innerHTML=snackProductOptions(); renderSupplyInventory(); return; }
  if (event.target.id === 'snack-product-filter') { supplyProduct=event.target.value; renderSupplyInventory(); return; }
  if (event.target.id === 'category-filter') { category = event.target.value; renderInventoryTable(); }
  else if (event.target.closest('#restock-form')) { dirty = true; updateRestockSummary(); }
  else if (event.target.closest('#supply-arrival-form,#supply-restock-form')) {
    if (event.target.closest('main')) dirty = true;
    updateSupplyArrivalSummary(event.target.closest('form'));
    const snackForm=event.target.closest('form');
    if(snackForm.dataset.kind==='snack'){
      if(event.target===snackForm.elements.supplyId&&event.target.value===NEW_ARRIVAL_VALUE){
        if(!snackForm.elements.newName.value.trim())snackForm.elements.newName.value=snackForm.querySelector('[data-snack-query]').value.trim();
        const chosen=snackForm.querySelector('[data-snack-category]').value;
        if(chosen&&!snackForm.elements.newCategory.value)snackForm.elements.newCategory.value=chosen;
      }
      updateSnackSelection(snackForm);
    }
  }
});
document.addEventListener('submit', (event) => {
  if (!event.target.matches('form')) return;
  event.preventDefault();
  withBusy(() => submitForm(event.target), event.target);
});
modal.addEventListener('cancel', (event) => {
  event.preventDefault();
  if (!busy) runAction('close-modal');
});
$('#auth-button').addEventListener('click', () => {
  if (!ready || busy) return;
  if (dirty && !confirm('切換頁面會捨棄未儲存的輸入，確定繼續嗎？')) return;
  dirty = false;
  if (adminViews.has(view) && (store.canManage || store.canEdit)) { location.hash = 'overview'; return; }
  if (store.mode === 'demo' || store.mode === 'google' || store.isEditor) { location.hash = 'admin'; return; }
  openLogin();
});
$('#logout-button').addEventListener('click', () => {
  if (!ready || busy) return;
  if (dirty && !confirm('登出會捨棄未儲存的輸入，確定登出嗎？')) return;
  withBusy(async () => {
    try { await store.logout(); }
    finally { dirty = false; location.hash = 'overview'; if (view === 'overview') render(); }
    toast('已登出管理者帳號。');
  }, $('#logout-button'));
});
async function refreshCurrentView(manual = false) {
  if (!ready || busy || refreshing || routeLoading) return;
  if (!manual && (dirty || modal.open || (!['overview', 'wishes', 'history', 'consumption', 'products', 'count'].includes(view) && !/^restock(?:-|$)/.test(view)) || document.hidden)) return;
  if (manual && dirty && !confirm('重新讀取會捨棄未儲存的輸入，確定繼續嗎？')) return;
  const sequence = routeSequence, inputs = inputSequence, currentView = view, revision = store.revision;
  const button = $('#refresh-button');
  refreshing = true;
  if (store.revalidateOnStart) updateChrome();
  if (manual) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
  try {
    if(view==='admin'&&store.mode==='google'){store.adminSummaryReadAt=-Infinity;await loadAdminSummary({force:true});return;}
    if (view === 'snack-drawer' && manual && main.firstElementChild?.refreshInventory) {
      await main.firstElementChild.refreshInventory(true);
      if (view === currentView) toast('已讀取最新庫存。');
      return;
    }
    await store.read();
    // A read must never replace a newer page, an open dialog, or fresh input.
    if (sequence !== routeSequence || inputs !== inputSequence || currentView !== view || busy || modal.open || (!manual && dirty)) return;
    if(manual&&view==='overview'&&fridgeOpen&&popularityExpanded)loadFridgePopularity(true);
    if(view==='consumption'&&!manual){updateRankingResults();updateChrome();}
    else if (manual || revision !== store.revision) render();
    else updateChrome();
    if(view==='overview'&&fridgeOpen&&popularityExpanded)loadFridgePopularity();
    if (manual && view === 'overview' && fridgeOpen) loadFrozenShelf(true);
    if (manual) toast('已讀取最新庫存。');
  } catch (error) {
    if (sequence !== routeSequence || currentView !== view || busy) return;
    if (manual) toast(error.message || '暫時無法更新資料，請稍後再試。', true);
    else $('#connection-status').textContent = '連線暫時中斷 · 資料可能較舊';
  } finally {
    refreshing = false;
    if (manual) { button.disabled = false; button.removeAttribute('aria-busy'); }
  }
}

$('#refresh-button').addEventListener('click', () => {
  if (!ready) { location.reload(); return; }
  refreshCurrentView(true);
});
main.addEventListener('toggle',event=>{
  if(!event.target.matches('.fridge-popularity'))return;
  popularityExpanded=event.target.open;
  if(popularityExpanded&&fridgeOpen&&view==='overview')loadFridgePopularity();
},true);
window.addEventListener('hashchange', route);
window.addEventListener('beforeunload', (event) => {
  if (dirty || modalDirty || busy) { event.preventDefault(); event.returnValue = ''; }
});

// Read-only refreshes keep navigation available and preserve unfinished input.
setInterval(() => {
  refreshCurrentView();
}, 60000);

document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&view==='consumption'&&store.mode==='google'&&!store.freshWarehouseSnapshot())refreshCurrentView();
});

try {
  if (store.mode !== 'google') await store.init();
  ready = true;
  await route();
  if (store.revalidateOnStart && !store.inWarehouse) refreshCurrentView();
} catch (error) {
  $('#connection-status').textContent = '資料尚未載入';
  $('#auth-button').hidden = true;
  main.innerHTML = `<div class="panel">${empty('暫時打不開飲料架', h(error.message), '<button class="button" onclick="location.reload()">重試</button>')}</div>`;
}
