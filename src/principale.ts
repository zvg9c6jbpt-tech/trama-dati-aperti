// Trama Dati aperti: la finestra. Apre un archivio di Trama (.sqlite) in sola lettura e lo mostra: fondi, schede, recap.
// Non scrive nulla di suo: l'unico file che può nascere è l'esportazione che l'utente sceglie nel dialogo di salvataggio.
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { apri, chiudi, esporta, fondi, recap, recapDi, scheda, schede, type Archivio, type TipoRecap } from './sessione.js';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..');
const cartellaUi = 'interfaccia';
let aperto: Archivio | null = null;

// Solo la nostra pagina può chiamare il ponte: un file trascinato nella finestra o una pagina aperta altrove non passa.
const paginaNostra = () => pathToFileURL(join(radice, cartellaUi, 'index.html')).href;
const gestisci: typeof ipcMain.handle = (canale, f) => ipcMain.handle(canale, (e, ...a) => {
  if (e.senderFrame?.url !== paginaNostra()) throw new Error('Chiamata non consentita');
  return f(e, ...a);
});

const richiesta = (): Archivio => { if (!aperto) throw new Error('Apri prima un archivio.'); return aperto; };
const TIPI: readonly string[] = ['persone', 'luoghi', 'inquisiti'];
const testo = (x: unknown): string => { if (typeof x !== 'string') throw new Error('Richiesta non valida.'); return x; };
const testoOpz = (x: unknown): string | undefined => (x === undefined || x === null || x === '' ? undefined : testo(x));
const tipo = (x: unknown): TipoRecap => { const t = testo(x); if (!TIPI.includes(t)) throw new Error('Richiesta non valida.'); return t as TipoRecap; };

function registraPonte(): void {
  // I dizionari dell'inglese: la pagina non può leggere file da sola (CSP e sandbox), glieli passa il processo principale.
  gestisci('dizionario-en', async () => ['condiviso/trama-en.json', 'condiviso/trama-en-ts.json', 'trama-en-dati-aperti.json']
    .map(f => JSON.parse(readFileSync(join(radice, cartellaUi, f), 'utf8')) as unknown));
  gestisci('scegli-archivio', async () => {
    const r = await dialog.showOpenDialog({ title: 'Apri un archivio di Trama', filters: [{ name: 'Archivio di Trama', extensions: ['sqlite', 'db', 'sqlite3'] }], properties: ['openFile'] });
    const p = r.canceled ? null : r.filePaths[0] ?? null;
    if (!p) return null;
    const nuovo = apri(p);                 // se non è un archivio lancia, e quello già aperto resta com'è
    if (aperto) chiudi(aperto);
    aperto = nuovo;
    return { nome: basename(p) };
  });
  gestisci('fondi', async () => fondi(richiesta()));
  gestisci('schede', async (_e, o: unknown) => {
    const q = (o ?? {}) as { fondoId?: unknown; cerca?: unknown };
    return schede(richiesta(), { fondoId: testoOpz(q.fondoId), cerca: testoOpz(q.cerca) });
  });
  gestisci('scheda', async (_e, id: unknown) => scheda(richiesta(), testo(id)));
  gestisci('recap', async (_e, t: unknown, fondoId: unknown) => recap(richiesta(), tipo(t), testoOpz(fondoId)));
  gestisci('recap-di', async (_e, t: unknown, nome: unknown, fondoId: unknown) => recapDi(richiesta(), tipo(t), testo(nome), testoOpz(fondoId)));
  gestisci('esporta', async (_e, fondoId: unknown, formato: unknown) => {
    const a = richiesta(), id = testo(fondoId), f = testo(formato);
    if (f !== 'xlsx' && f !== 'csv') throw new Error('Richiesta non valida.');
    const fondo = fondi(a).find(x => x.id === id);
    if (!fondo) throw new Error('Il fondo non c\'è.');
    const r = await dialog.showSaveDialog({ title: 'Esporta le schede del fondo', defaultPath: join(dirname(a.percorso), `${fondo.denominazione}.${f}`),
      filters: [{ name: f === 'xlsx' ? 'Foglio Excel' : 'File csv', extensions: [f] }] });
    if (r.canceled || !r.filePath) return null;
    const schedeScritte = await esporta(a, id, f, r.filePath);
    return { file: basename(/\.(xlsx|csv)$/i.test(r.filePath) ? r.filePath : `${r.filePath}.${f}`), schede: schedeScritte };
  });
}

app.whenReady().then(async () => {
  registraPonte();
  const finestra = new BrowserWindow({ width: 1180, height: 800, title: 'Trama Dati aperti', webPreferences: { preload: join(radice, cartellaUi, 'ponte.cjs'), contextIsolation: true, sandbox: true } });
  // La finestra non naviga altrove e non ne apre altre: un file trascinato sopra non diventa la pagina.
  finestra.webContents.on('will-navigate', e => e.preventDefault());
  finestra.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  await finestra.loadFile(join(radice, cartellaUi, 'index.html'));
});
app.on('window-all-closed', () => { if (aperto) chiudi(aperto); app.quit(); });
