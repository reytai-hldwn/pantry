import { fetchGooglePublicData, validateGoogleScriptUrl } from './google-read.js';

const config = globalThis.DRINKS_CONFIG;
const hash = location.hash;
const warehouseRoute = /^#(?:snack-drawer|count|products|history|consumption|manage-wishes|coffee|restock(?:-(?:snack|frozen|noodle|coffee|toner))?)$/;
const action = hash === '#admin' ? 'admin' : warehouseRoute.test(hash) ? 'warehouse' :
  ['', '#overview', '#overview-history', '#archive', '#wishes', '#snack-wishes', '#gacha'].includes(hash) ? 'public' : '';
if (config?.provider === 'google' && action && !globalThis.pantryInventoryReadBegun) {
  try {
    const endpoint = validateGoogleScriptUrl(config.googleScriptUrl);
    const request = fetchGooglePublicData(endpoint, { action });
    request.catch(() => {});
    globalThis.pantryEarlyInventory = { endpoint, action, request, startedAt: Date.now() };
  } catch { /* The application handles invalid shared configuration. */ }
}
