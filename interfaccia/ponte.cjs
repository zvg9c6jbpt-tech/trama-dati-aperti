const { contextBridge, ipcRenderer } = require('electron');
const v = canale => (...a) => ipcRenderer.invoke(canale, ...a);
contextBridge.exposeInMainWorld('trama', {
  nativo: true,
  dizionarioEn: v('dizionario-en'),
  scegliArchivio: v('scegli-archivio'), fondi: v('fondi'), schede: v('schede'), scheda: v('scheda'),
  recap: v('recap'), recapDi: v('recap-di'), esporta: v('esporta'),
});
