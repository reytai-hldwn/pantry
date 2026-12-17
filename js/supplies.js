import { drinkAvailability } from './drink-availability.js';
import { matchesInventoryStockFilter } from './restock-preferences.js';

/** Back-office supplies are independent of the public drinks catalog. */
export const SUPPLY_KINDS = Object.freeze({ snack:'零食', frozen:'冰品', noodle: '泡麵', toner: '碳粉' });
export const SNACK_CATEGORIES = Object.freeze(['太空包','巧克力','甜/鹹餅乾','健康零食','蛋白質零食','其他鹹食','其他甜食']);
export const canonicalSnackCategory = category => ['燕麥棒/餅','燕麥棒／餅','燕麥棒'].includes(category) ? '健康零食' : category;
export const isCornStick = item => item?.kind === 'snack' &&
  /^鴻津玉米棒(?:\(量販包\))?$/.test(String(item.name || '').normalize('NFKC').replace(/\s+/g, ''));
export const CORN_STICK_REQUEST_PREFIX = 'corn-stick-unit-';
export const canonicalSupplyUnit = (kind, name, unit) => isCornStick({ kind, name }) ? '條' : unit;
export function snackPackHint(item) {
  if (isCornStick(item)) return '以單條登記，舊包數保留在異動紀錄。';
  return /[（(]量販包[）)]/.test(item?.name || '') ? '量販包以整個大包為 1 包，不換算內袋數量。' : '';
}

function cornStickEventUnit(event) {
  return event.unit === '條' || String(event.id).startsWith(`website:${CORN_STICK_REQUEST_PREFIX}`) ? '條' : '包';
}

export function cornStickBalance(item, events) {
  const history = events.filter(event => event.supplyId === item.id && event.accepted !== false &&
    ['count', 'restock'].includes(event.type));
  const hasBagHistory = history.some(event => cornStickEventUnit(event) === '包');
  let stock = null, lastCountAt = null, lastArrivalAt = null;
  for (const event of history.filter(event => cornStickEventUnit(event) === '條')
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))) {
    if (event.type === 'count') {
      stock = event.quantity;
      lastCountAt = event.createdAt;
    } else {
      if (stock !== null || !hasBagHistory) stock = (stock ?? 0) + event.quantity;
      lastArrivalAt = event.createdAt;
    }
  }
  if (stock !== null && (!Number.isSafeInteger(stock) || stock < 0 || stock > 999999)) {
    throw new Error('累計庫存超出上限，請核對紀錄。');
  }
  const reopen = item.autoArchived === true && stock === null;
  if (!reopen && item.unit === '條' && item.stock === stock && (item.lastCountAt ?? null) === lastCountAt &&
      (item.lastArrivalAt ?? null) === lastArrivalAt) return item;
  return { ...item, unit: '條', stock, lastCountAt, lastArrivalAt, ...(reopen ? {active:true,autoArchived:false} : {}) };
}

function markCornStickEvents(supplies, events) {
  const ids = new Set(supplies.filter(isCornStick).map(item => item.id));
  if (!ids.size) return events;
  return events.map(event => {
    if (!ids.has(event.supplyId)) return event;
    const unit = cornStickEventUnit(event);
    return event.unit === unit ? event : { ...event, unit };
  });
}
export const SNACK_UNITS = Object.freeze(['包','盒','條','個','顆']);
export const FROZEN_UNITS = Object.freeze(['支','杯','盒','包','個','桶']);
export const supplyUnits = kind => kind==='snack'?SNACK_UNITS:kind==='frozen'?FROZEN_UNITS:kind==='noodle'?['杯','碗']:kind==='toner'?['盒']:[];
export const supplyNeedsExpiry = kind => kind==='noodle';
// Existing snack expiry entries stay readable even though new snack entries need no date.
export const supplySupportsExpiryHistory = kind => kind==='snack'||kind==='noodle';

// Availability is derived from recorded balances; source IDs/history stay intact.
export const supplyAvailability = item => ['snack','frozen','noodle'].includes(item.kind) ? drinkAvailability(item) : item;
export function matchesSupplyInventoryFilter(item,filter='all',preferences=[]) {
  if(filter==='archived')return item.active===false;
  return item.active!==false&&matchesInventoryStockFilter(item,filter,preferences);
}

export const SUPPLY_CATALOG = Object.freeze([
  ['supply-snack-01','多力多滋','snack','包','太空包','超濃起司'],
  ['supply-snack-02','多力多滋','snack','包','太空包','香菜'],
  ['supply-snack-03','樂事','snack','包','太空包','海苔'],
  ['supply-snack-04','華元洋芋片','snack','包','太空包','蚵仔煎'],
  ['supply-noodle-01','來一客海鮮','noodle','杯'],
  ['supply-noodle-02','滿漢大餐牛肉麵','noodle','碗'],
  ['supply-noodle-03','拉麵道味噌拉麵','noodle','杯'],
  ['supply-noodle-04','拉麵道豚骨拉麵','noodle','杯'],
  ['supply-noodle-05','奶油白醬辣火雞麵','noodle','杯'],
  ['supply-noodle-06','辛拉麵','noodle','杯'],
  ['supply-toner-black','黑色碳粉','toner','盒'],
  ['supply-toner-yellow','黃色碳粉','toner','盒'],
  ['supply-toner-red','紅色碳粉','toner','盒'],
  ['supply-toner-blue','藍色碳粉','toner','盒'],
].map(([id,name,kind,unit,category,flavor])=>Object.freeze({id,name,kind,unit,active:true,...(kind==='snack'?{category,flavor:flavor||''}: {})})));

export function initialSupplies() {
  return SUPPLY_CATALOG.map(item=>normalizeNoodleVariant({...item,stock:null,lastCountAt:null}));
}

const manhanBeefName = '滿漢大餐牛肉麵';
const manhanBeefFlavors = new Map([
  ['滿漢大餐麻辣鍋牛肉麵', '麻辣鍋牛肉麵'],
  ['滿漢大餐蔥燒牛肉麵', '蔥燒牛肉麵'],
  [manhanBeefName, '珍味牛肉'],
]);

export function canonicalSupplyName(kind, id, name) {
  return kind === 'noodle' && id === 'supply-noodle-79bce2aa5e0147b71b8dcc3306edbc26d2c79f05ebcd2bb2218e0dd4d001b562' && name === '阿Q桶麵'
    ? '阿Q桶麵生猛海鮮風味' : name;
}

// Older warehouse rows store the variant in the product name. Keep using the
// original supply ID for counts, expiration dates and restock preferences.
function normalizeNoodleVariant(item) {
  if (item.kind !== 'noodle') return item;
  const name = item.name.trim();
  const canonicalName = canonicalSupplyName(item.kind, item.id, name);
  if (canonicalName !== name) return { ...item, name: canonicalName };
  const flavor = manhanBeefFlavors.get(name);
  if (!flavor || (name === manhanBeefName && item.flavor)) return item;
  return { ...item, name: manhanBeefName, flavor };
}

export function supplyLabel(item) {
  const { name, flavor } = normalizeNoodleVariant(item);
  return flavor ? `${name}｜${flavor}` : name;
}
export const snackProductKey = name => name.trim().normalize('NFKC').toLowerCase();
/** Group presentation only; every flavor retains its original product ID and balance. */
export function groupSnackItems(items) {
  const groups=new Map();
  for(const item of items){
    const key=snackProductKey(item.name);
    if(!groups.has(key))groups.set(key,{key,name:item.name,items:[]});
    groups.get(key).items.push(item);
  }
  return [...groups.values()];
}

export function supplyNameKey(item) { item = normalizeNoodleVariant(item);const aliases={'多力多滋雙倍起司口味':['多力多滋','超濃起司'],'多力多滋香菜口味':['多力多滋','香菜'],'樂事海苔口味':['樂事','海苔'],'華元蚵仔煎':['華元洋芋片','蚵仔煎'],'華元辣蚵仔煎':['華元洋芋片','辣蚵仔煎']},alias=Object.hasOwn(aliases,item.name.trim().normalize('NFKC').toLowerCase())?aliases[item.name.trim().normalize('NFKC').toLowerCase()]:null;if(!item.flavor&&alias)item={name:alias[0],flavor:alias[1]};return `${item.name.trim().normalize('NFKC').toLowerCase()}\u0000${(item.flavor||'').trim().normalize('NFKC').toLowerCase()}`; }

const cadinaFriesName = '卡迪那95℃薯條';
const excludedSnackHistory = new Set(['烤馬鈴薯風味', '柚子胡椒風味'].map(flavor => supplyNameKey({ name: cadinaFriesName, flavor })));
export const isExcludedSnackHistory = item => excludedSnackHistory.has(supplyNameKey(item));

// The purchaser confirmed these flavors even though older arrivals were unrecorded.
const confirmedSnackHistory = new Set([
  '經典原味', '經典海苔風味', '北海道起司風味', '松露風味', '奶油玉米風味',
  '蒜香胡椒風味', '雙濃起司風味', '香菜刈包風味', '川香椒麻風味', '甜心地瓜',
].map(flavor => supplyNameKey({ name: cadinaFriesName, flavor })));

export function groupRestockItems(marked, supplies = [], events = []) {
  const snackGroups = groupSnackItems(marked.filter(item => item.kind === 'snack'))
    .filter(group => group.items.length > 1 && group.items.some(item => item.flavor));
  const byName = new Map(snackGroups.map(group => [group.key, group.items]));
  const observed = new Set(events.filter(event => event.accepted !== false && event.quantity > 0 &&
    (event.type === 'restock' || event.type === 'count')).map(event => event.supplyId));
  const purchased = groupSnackItems([...supplies, ...marked].filter(item => item.kind === 'snack' &&
    byName.has(snackProductKey(item.name)) && !isExcludedSnackHistory(item) &&
    (item.stock > 0 || observed.has(item.id) || confirmedSnackHistory.has(supplyNameKey(item)))));
  const purchaseByName = new Map(purchased.map(group => [group.key, group.items]));
  const flavors = items => [...new Map(items.filter(item => item.flavor?.trim())
    .map(item => [snackProductKey(item.flavor), item.flavor.trim()])).values()];

  return marked.flatMap(item => {
    const key = snackProductKey(item.name);
    const group = item.kind === 'snack' ? byName.get(key) : null;
    if (!group) return [{ item }];
    if (group[0] !== item) return [];
    const purchasedItems = purchaseByName.get(key) || [];
    const listed = group.filter(entry => !isExcludedSnackHistory(entry));
    const photoCandidates = [...new Map([...listed, ...purchasedItems].map(entry => [entry.id, entry])).values()];
    return [{
      item,
      purchasedFlavors: flavors(purchasedItems),
      markedFlavors: flavors(listed),
      photoCandidates,
    }];
  });
}

/** Upgrade local previews once without changing any observed stock/history. */
export function prepareSupplyCatalog(data) {
  if((data.supplies!=null&&!Array.isArray(data.supplies))||(data.supplyEvents!=null&&!Array.isArray(data.supplyEvents)))throw new Error('本機庫存或紀錄格式不正確，原資料已保留。');
  const legacy={'supply-snack-01':'多力多滋雙倍起司口味','supply-snack-02':'多力多滋香菜口味','supply-snack-03':'樂事海苔口味','supply-snack-04':'華元蚵仔煎'};
  let changed=false;
  const history = Array.isArray(data.supplyEvents) ? data.supplyEvents : [];
  const supplies=(Array.isArray(data.supplies)?data.supplies:[]).map(item=>{
    const seed=SUPPLY_CATALOG.find(seed=>seed.id===item.id);
    if (isCornStick(item)) {
      const converted = cornStickBalance(item, history);
      changed ||= converted !== item;
      item = converted;
    }
    if(item.kind==='snack'&&canonicalSnackCategory(item.category)!==item.category){
      changed=true;item={...item,category:canonicalSnackCategory(item.category)};
    }
    if(item.id==='supply-snack-01'&&item.name==='多力多滋'&&item.flavor==='雙倍起司'){
      changed=true;item={...item,flavor:'超濃起司'};
    }
    if(seed&&legacy[item.id]===item.name&&!item.flavor){changed=true;return {...item,name:seed.name,flavor:seed.flavor};}
    return item;
  });
  const missing=SUPPLY_CATALOG.filter(seed=>!supplies.some(item=>item.id===seed.id));
  const supplyEvents = markCornStickEvents(supplies, history);
  changed ||= supplyEvents.some((event, index) => event !== history[index]);
  if(!changed&&!missing.length&&Array.isArray(data.supplies)&&Array.isArray(data.supplyEvents))return data;
  return {...data,supplies:[...supplies,...missing.map(item=>({...item,stock:null,lastCountAt:null}))],supplyEvents};
}

export function supplyToday(now = new Date()) {
  return new Date(+new Date(now)+8*3600000).toISOString().slice(0,10);
}

export function validSupplyExpiry(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const stamp=Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===value;
}

export function supplyExpiryStatus(value,now=new Date()) {
  if(!validSupplyExpiry(value))return {kind:'unknown',label:'效期待補'};
  const days=Math.round((Date.parse(`${value}T00:00:00Z`)-Date.parse(`${supplyToday(now)}T00:00:00Z`))/86400000);
  return days<0?{kind:'expired',label:'已到期'}:days===0?{kind:'near',label:'今天到期'}:days<=30?{kind:'near',label:`${days} 天後到期`}:{kind:'fresh',label:'效期正常'};
}

// Arrival amounts are original batch sizes, never inferred remaining amounts.
// Only an explicit "used up" mark or a later zero count ends a reminder.
export function supplyBatches(supplyId,events) {
  const timeline=events.map((event,index)=>({event,index})).filter(entry=>entry.event.supplyId===supplyId)
    .sort((a,b)=>Date.parse(a.event.createdAt)-Date.parse(b.event.createdAt)||a.index-b.index).map(entry=>entry.event);
  let batches=[],expiryGroup=null;
  for(const event of timeline){
    if(event.type==='count'&&event.quantity===0)batches=[];
    else if(event.type==='restock')batches.push({...event});
    else if(event.type==='expiry-set'){
      if(event.batchId!==expiryGroup){batches=[];expiryGroup=event.batchId;}
      batches.push({...event});
    }
    else if(event.type==='expiry-close')batches=batches.filter(batch=>batch.id!==event.batchId);
  }
  return batches.sort((a,b)=>(a.expiresOn||'9999').localeCompare(b.expiresOn||'9999'));
}

export function supplyHasUntrackedExpiry(supplyId,events) {
  let stock=null,unknown=false;
  const timeline=events.map((event,index)=>({event,index})).filter(entry=>entry.event.supplyId===supplyId)
    .sort((a,b)=>Date.parse(a.event.createdAt)-Date.parse(b.event.createdAt)||a.index-b.index);
  for(const {event} of timeline){
    if(event.type==='count'){
      if(event.quantity===0)unknown=false;
      else if(stock===null||event.quantity>stock)unknown=true;
      stock=event.quantity;
    }else if(event.type==='restock'&&stock!==null)stock+=event.quantity;
    else if(event.type==='expiry-set')unknown=false;
  }
  return unknown;
}

export function normalizeSupplyWarehouse(payload) {
  if (payload.supplyEntry?.version !== 1) return { supplies: [], supplyEvents: [], supplyEntryVersion: 0, supplyExpiryVersion:0, supplyExpirySetVersion:0 };
  if (!Array.isArray(payload.supplies) || payload.supplies.length>1000 || !Array.isArray(payload.supplyEvents) || payload.supplyEvents.length>100000) throw new Error('零食、冰品、泡麵與碳粉庫存資料格式不正確。');
  const ids=new Set(),eventIds=new Set();
  const validCount=value=>Number.isSafeInteger(value)&&value>=0&&value<=999999;
  const validDate=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
  const supplies=payload.supplies.map(item=>{
    if(!item||typeof item.id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(item.id)||ids.has(item.id)||typeof item.name!=='string'||!item.name.trim()||item.name.length>80||!Object.hasOwn(SUPPLY_KINDS,item.kind)||!supplyUnits(item.kind).includes(item.unit)||typeof item.active!=='boolean')throw new Error('零食、冰品、泡麵與碳粉品項格式不正確。');
    const known=SUPPLY_CATALOG.find(known=>known.id===item.id);
    if(item.flavor!==undefined&&(typeof item.flavor!=='string'||item.flavor.length>80))throw new Error('口味最多 80 字。');
    if(item.kind==='frozen'&&payload.supplyEntry.frozenVersion!==1)throw new Error('請先更新 Apps Script 部署，啟用冰品庫存。');
    if(item.kind==='snack'&&(payload.supplyEntry.snackVersion!==1||!SNACK_UNITS.includes(item.unit)||!SNACK_CATEGORIES.includes(canonicalSnackCategory(item.category))))throw new Error('零食分類、單位或部署版本不正確。');
    if(item.kind==='noodle'&&!['杯','碗'].includes(item.unit))throw new Error('泡麵請使用杯或碗登記。');
    if(known&&(known.kind!==item.kind||known.unit!==item.unit))throw new Error('零食、冰品、泡麵與碳粉單位不符合已確認設定。');
    if(item.kind==='toner'&&!SUPPLY_CATALOG.some(known=>known.kind==='toner'&&known.id===item.id))throw new Error('碳粉限黑、黃、紅、藍四個顏色。');
    if(item.stock!==null&&!validCount(item.stock))throw new Error('零食、冰品、泡麵與碳粉庫存數量不正確。');
    if(item.lastCountAt!==null&&!validDate(item.lastCountAt))throw new Error('零食、冰品、泡麵與碳粉盤點時間不正確。');
    ids.add(item.id);
    return supplyAvailability(normalizeNoodleVariant({id:item.id,name:item.name.trim(),kind:item.kind,unit:canonicalSupplyUnit(item.kind,item.name,item.unit),active:item.active,...(item.autoArchived===true?{autoArchived:true}:{}),stock:item.stock,lastCountAt:item.lastCountAt,...(item.lastArrivalAt?{lastArrivalAt:validDate(item.lastArrivalAt)?item.lastArrivalAt:(()=>{throw new Error('入庫時間不正確。');})()}:{}),...(item.kind==='snack'?{category:canonicalSnackCategory(item.category),flavor:item.flavor||''}:item.kind==='noodle'&&item.flavor?{flavor:item.flavor}:{})}));
  });
  const supplyEvents=markCornStickEvents(supplies,payload.supplyEvents.map(event=>{
    if(!event||typeof event.id!=='string'||!event.id||event.id.length>240||eventIds.has(event.id)||!ids.has(event.supplyId)||!['count','restock','expiry-close','expiry-set'].includes(event.type)||!validCount(event.quantity)||(['restock','expiry-set'].includes(event.type)&&event.quantity===0)||(event.type==='expiry-close'&&event.quantity!==0)||!validDate(event.createdAt)||event.accepted===false||typeof event.recorder!=='string'||!event.recorder.trim()||event.recorder.length>80||typeof event.note!=='string'||event.note.length>500)throw new Error('零食、冰品、泡麵與碳粉異動紀錄不正確。');
    const expiresOn=event.expiresOn||null,batchId=event.batchId||null;
    if(expiresOn!==null&&!validSupplyExpiry(expiresOn))throw new Error('保存期限格式不正確。');
    if(['expiry-close','expiry-set'].includes(event.type)&&(typeof batchId!=='string'||batchId.length>240||!batchId))throw new Error('效期批次代號不正確。');
    if(event.type==='expiry-set'&&(!expiresOn||!supplySupportsExpiryHistory(supplies.find(item=>item.id===event.supplyId)?.kind)))throw new Error('效期補登資料不正確。');
    eventIds.add(event.id);
    return {id:event.id,supplyId:event.supplyId,type:event.type,quantity:event.quantity,createdAt:event.createdAt,recorder:event.recorder,note:event.note,expiresOn,batchId,...(event.unit==='條'?{unit:event.unit}:{})};
  }));
  for(const event of supplyEvents.filter(event=>event.type==='expiry-close')){
    const batch=supplyEvents.find(batch=>batch.id===event.batchId&&['restock','expiry-set'].includes(batch.type)&&batch.supplyId===event.supplyId);
    if(!batch||!supplySupportsExpiryHistory(supplies.find(item=>item.id===event.supplyId)?.kind))throw new Error('效期批次來源不正確。');
  }
  const currentSupplies = supplies.map(item => isCornStick(item) ? supplyAvailability(cornStickBalance(item, supplyEvents)) : item);
  return {supplies:currentSupplies,supplyEvents,supplyEntryVersion:1,supplyFrozenVersion:payload.supplyEntry.frozenVersion===1?1:0,snackCatalogVersion:payload.supplyEntry.snackCatalogVersion===1?1:0,supplyExpiryVersion:payload.supplyEntry.expiryVersion===1?1:0,supplyExpirySetVersion:payload.supplyEntry.expirySetVersion===1?1:0,supplyExpiryCorrectionVersion:payload.supplyEntry.expiryCorrectionVersion===1?1:0,snackFlavorVersion:payload.supplyEntry.snackFlavorVersion===1?1:0,supplySnackVersion:payload.supplyEntry.snackVersion===1?1:0,supplySnackPolicyVersion:payload.supplyEntry.snackPolicyVersion===2?2:0};
}
