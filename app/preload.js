// Arayüzün ana sürece güvenli şekilde ulaşması için köprü
const { contextBridge, ipcRenderer } = require('electron');
const call = (ch, ...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('api', {
  shop: force => call('shop', force),
  packs: force => call('packs', force),
  psPacks: force => call('psPacks', force),
  lists: () => call('lists'),
  cartAdd: item => call('cartAdd', item),
  cartRemove: id => call('cartRemove', id),
  cartClear: () => call('cartClear'),
  balance: v => call('balance', v),
  exact: v => call('exact', v),
  reward: v => call('reward', v),
  buyFrom: v => call('buyFrom', v),
  watchAdd: item => call('watchAdd', item),
  watchRemove: id => call('watchRemove', id),
  search: q => call('search', q),
  cosmetics: force => call('cosmetics', force),
  leaks: () => call('leaks'),
  season: force => call('season', force),
  history: id => call('history', id),
  open: url => call('open', url),
  diagnose: () => call('diagnose'),
  updateCheck: () => call('updateCheck'),
  updateInstall: () => call('updateInstall'),
  version: () => call('version'),
  ggFind: ids => call('ggFind', ids),
  onUpdated: fn => ipcRenderer.on('updated', fn)
});
