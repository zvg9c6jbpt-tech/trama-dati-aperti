// La sessione di Dati aperti, senza Electron: un archivio di prova costruito qui (nessun dato vero), letto in sola lettura.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, linkSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { apriDb } from 'trama-nucleo/archivio/db.js';
import { importaRighe } from 'trama-nucleo/archivio/importa.js';
import { normalizzaFoglio, type Riga } from 'trama-nucleo/foglio/foglio.js';
import { apri, chiudi, esporta, fondi, recap, recapDi, scheda, schede, type Archivio } from '../src/sessione.js';

const cartella = mkdtempSync(join(tmpdir(), 'trama-dati-aperti-'));
afterAll(() => rmSync(cartella, { recursive: true, force: true }));
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

const A = { archivio: 'Archivio di prova', fondo: 'Fondo Alfa' }, B = { archivio: 'Archivio di prova', fondo: 'Fondo Beta' };
const riga = (segnatura: string, titolo: string, extra: Partial<Riga> = {}) => ({ Segnatura: segnatura, Titolo: titolo, ...extra }) as Riga;
const percorso = join(cartella, 'prova.sqlite');
let a: Archivio | null = null;

beforeAll(() => {
  const db = apriDb(percorso);
  importaRighe(db, normalizzaFoglio([
    riga('b. 1, fasc. 1', 'Atti contro Maria Rossi', { 'Persone citate o indicizzate': 'Maria Rossi|Anna Bianchi', 'Luoghi citati o indicizzati': 'Modena', Soggettario: 'Magia', 'Estremo remoto': '1650' }),
    riga('b. 1, fasc. 2', 'Processo', { 'Persone citate o indicizzate': 'Maria Rossi', 'Luoghi citati o indicizzati': 'Modena|Bologna', 'Estremo remoto': '1652' }),
    riga('b. 2, fasc. 1', 'Lettere', { 'Estremo remoto': '1700' }),
  ], A));
  importaRighe(db, normalizzaFoglio([riga('b. 1, fasc. 1', 'Carte di un altro fondo')], B));
  db.close();
});
afterAll(() => { if (a) chiudi(a); });

describe('apri', () => {
  it('apre l\'archivio di prova e dà i fondi con il numero di schede', () => {
    a = apri(percorso);
    expect(fondi(a).map(f => [f.denominazione, f.schede])).toEqual([['Fondo Alfa', 3], ['Fondo Beta', 1]]);
  });
  it('rifiuta ciò che non è un archivio di Trama, con una frase italiana, e non crea nessun file', () => {
    const prima = readdirSync(cartella).sort();
    const testo = join(cartella, 'testo.sqlite'); writeFileSync(testo, 'Questo è solo testo, non un database.');
    const vuoto = join(cartella, 'vuoto.sqlite'); writeFileSync(vuoto, '');
    const altro = join(cartella, 'altro.sqlite'); { const d = new DatabaseSync(altro); d.exec('CREATE TABLE cose (x TEXT)'); d.close(); }
    const dopoCreati = readdirSync(cartella).sort();
    for (const p of [testo, vuoto, altro]) expect(() => apri(p), p).toThrow('Il file non è un archivio di Trama.');
    expect(readdirSync(cartella).sort()).toEqual(dopoCreati);
    expect(dopoCreati.filter(f => !prima.includes(f))).toEqual(['altro.sqlite', 'testo.sqlite', 'vuoto.sqlite']);
  });
  it('rifiuta un archivio di una versione più vecchia (senza fondo_id) e ne dice la strada', () => {
    const vecchio = join(cartella, 'vecchio.sqlite'); { const d = new DatabaseSync(vecchio); d.exec('CREATE TABLE fondi (id TEXT); CREATE TABLE fascicoli (id TEXT, titolo TEXT)'); d.close(); }
    expect(() => apri(vecchio)).toThrow('L\'archivio è di una versione più vecchia: aprilo prima con Trama Schedatore.');
  });
  it('un file che non c\'è più dà la sua frase e non viene creato', () => {
    const p = join(cartella, 'sparito.sqlite');
    expect(() => apri(p)).toThrow('Il file non c\'è più.');
    expect(existsSync(p)).toBe(false);
  });
});

describe('letture', () => {
  it('schede: tutte, senza tagliare, nell\'ordine di consultazione; si filtra per fondo e si cerca', () => {
    const tutte = schede(a!, {});
    expect(tutte).toHaveLength(4);
    const alfa = fondi(a!).find(f => f.denominazione === 'Fondo Alfa')!;
    expect(schede(a!, { fondoId: alfa.id }).map(r => [r.busta, r.fascicolo, r.titolo])).toEqual([[1, 1, 'Atti contro Maria Rossi'], [1, 2, 'Processo'], [2, 1, 'Lettere']]);
    expect(schede(a!, { cerca: 'Lettere' }).map(r => r.titolo)).toEqual(['Lettere']);
  });
  it('non taglia a 500: un fondo grande si vede per intero', () => {
    const grande = join(cartella, 'grande.sqlite'); const db = apriDb(grande);
    importaRighe(db, normalizzaFoglio(Array.from({ length: 620 }, (_, i) => riga(`b. ${Math.floor(i / 20) + 1}, fasc. ${(i % 20) + 1}`, `Scheda ${i}`)), A)); db.close();
    const g = apri(grande); try { expect(schede(g, {})).toHaveLength(620); } finally { chiudi(g); }
  });
  it('scheda: i valori sono quelli del database; un id che non c\'è dà null', () => {
    const r = schede(a!, { cerca: 'Atti contro' })[0]!;
    const s = scheda(a!, r.id)!;
    expect(s.titolo).toBe('Atti contro Maria Rossi'); expect(s.persone).toEqual(['Maria Rossi', 'Anna Bianchi']); expect(s.luoghi).toEqual(['Modena']); expect(s.reati).toEqual(['Magia']); expect(s.estremoRemoto).toBe(1650);
    expect(scheda(a!, 'non-esiste')).toBeNull();
  });
  it('recap: nomi e menzioni; il dettaglio di un nome elenca le sue schede', () => {
    const p = recap(a!, 'persone');
    expect(p.voci.map(v => [v.nome, v.menzioni])).toEqual([['Anna Bianchi', 1], ['Maria Rossi', 2]]);
    const d = recapDi(a!, 'persone', 'Maria Rossi')!;
    expect(d.menzioni).toBe(2); expect(d.schede.map(s => s.titolo)).toEqual(['Atti contro Maria Rossi', 'Processo']);
    expect(recapDi(a!, 'persone', 'Nessuno')).toBeNull();
    expect(recap(a!, 'luoghi').voci.map(v => v.nome)).toEqual(['Bologna', 'Modena']);
  });
});

describe('sola lettura', () => {
  it('una scrittura sulla connessione lancia e il file resta com\'è', () => {
    const prima = sha(percorso);
    expect(() => a!.db.exec('DELETE FROM fascicoli')).toThrow();
    expect(sha(percorso)).toBe(prima);
  });
  it('dopo tutte le letture e un\'esportazione il file ha gli stessi byte e nella cartella c\'è solo l\'esportazione', async () => {
    const dir = mkdtempSync(join(cartella, 'lettura-')); const copia = join(dir, 'archivio.sqlite'); copyFileSync(percorso, copia);
    const hash = sha(copia), c = apri(copia);
    try {
      const f = fondi(c); schede(c, {}); for (const r of schede(c, {})) scheda(c, r.id); recap(c, 'persone'); recap(c, 'luoghi'); recap(c, 'inquisiti'); recapDi(c, 'persone', 'Maria Rossi');
      const n = await esporta(c, f.find(x => x.denominazione === 'Fondo Alfa')!.id, 'csv', join(dir, 'alfa.csv'));
      expect(n).toBe(3);
    } finally { chiudi(c); }
    expect(sha(copia)).toBe(hash);
    expect(readdirSync(dir).sort()).toEqual(['alfa.csv', 'archivio.sqlite']);
  });
});

describe('esporta', () => {
  it('scrive Excel e csv con le schede del fondo, e dice quante', async () => {
    const f = fondi(a!).find(x => x.denominazione === 'Fondo Alfa')!;
    expect(await esporta(a!, f.id, 'xlsx', join(cartella, 'alfa.xlsx'))).toBe(3);
    expect(existsSync(join(cartella, 'alfa.xlsx'))).toBe(true);
    const sen = join(cartella, 'senza-estensione');
    expect(await esporta(a!, f.id, 'csv', sen)).toBe(3);
    expect(existsSync(`${sen}.csv`)).toBe(true);
    expect(readFileSync(`${sen}.csv`, 'utf8')).toContain('Atti contro Maria Rossi');
  });
  it('non scrive sopra l\'archivio, nemmeno con un altro nome per lo stesso file', async () => {
    const f = fondi(a!)[0]!, prima = sha(percorso);
    await expect(esporta(a!, f.id, 'csv', percorso)).rejects.toThrow('Non si scrive sopra l\'archivio');
    const collegamento = join(cartella, 'altro-nome.sqlite'); linkSync(percorso, collegamento);
    await expect(esporta(a!, f.id, 'csv', collegamento)).rejects.toThrow('Non si scrive sopra l\'archivio');
    expect(sha(percorso)).toBe(prima);
  });
  it('un fondo senza schede e un fondo che non c\'è rifiutano con la loro frase', async () => {
    const db = apriDb(join(cartella, 'fondo-vuoto.sqlite'));
    db.prepare("INSERT INTO fondi (id, archivio, denominazione, creato, chiave, dichiarato) VALUES ('f1','A','Vuoto','2026-01-01','a|vuoto',1)").run(); db.close();
    const v = apri(join(cartella, 'fondo-vuoto.sqlite'));
    try {
      await expect(esporta(v, 'f1', 'csv', join(cartella, 'v.csv'))).rejects.toThrow('Il fondo non ha schede da esportare.');
      await expect(esporta(v, 'nessuno', 'csv', join(cartella, 'v2.csv'))).rejects.toThrow('Il fondo non c\'è.');
      expect(existsSync(join(cartella, 'v.csv'))).toBe(false); expect(existsSync(join(cartella, 'v2.csv'))).toBe(false);
    } finally { chiudi(v); }
  });
});
