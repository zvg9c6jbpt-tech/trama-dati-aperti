// Il flusso intero della pagina, senza finestre: la pagina vera in un DOM simulato, con il ponte collegato alla sessione vera
// e un archivio di prova costruito qui (nessun dato vero). Si apre, si guardano fondi, schede e recap, si esporta; l'archivio non cambia.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { JSDOM } from 'jsdom';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apriDb } from 'trama-nucleo/archivio/db.js';
import { importaRighe } from 'trama-nucleo/archivio/importa.js';
import { normalizzaFoglio, type Riga } from 'trama-nucleo/foglio/foglio.js';
import { apri, chiudi, esporta, fondi, recap, recapDi, scheda, schede, type Archivio } from '../src/sessione.js';

const radice = fileURLToPath(new URL('..', import.meta.url));
const cartella = mkdtempSync(join(tmpdir(), 'trama-flusso-da-'));
afterAll(() => rmSync(cartella, { recursive: true, force: true }));
const attendi = async (f: () => boolean, ms = 15000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('Tempo scaduto'); await new Promise(r => setTimeout(r, 25)); } };
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

const archivio = join(cartella, 'archivio.sqlite'), uscita = join(cartella, 'uscita');
const riga = (segnatura: string, titolo: string, extra: Partial<Riga> = {}) => ({ Segnatura: segnatura, Titolo: titolo, ...extra }) as Riga;
const GRANDE = 26 * 20;   // più di 500 schede: l'elenco non deve tagliare
let dom: JSDOM, doc: Document, aperto: Archivio | null = null, prossimaScelta: 'ok' | 'errore' = 'ok', hashPrima = '';
const $ = (id: string) => doc.getElementById(id) as HTMLElement;
const clic = (e: Element | null) => (e as HTMLElement).click();
const testo = (id: string) => ($(id).textContent ?? '').replace(/\s+/g, ' ').trim();

beforeAll(async () => {
  const db = apriDb(archivio);
  importaRighe(db, normalizzaFoglio([
    riga('b. 1, fasc. 1', 'Atti contro Maria Rossi', { 'Persone citate o indicizzate': 'Maria Rossi|Anna Bianchi', 'Luoghi citati o indicizzati': 'Modena', Soggettario: 'Magia', 'Estremo remoto': '1650', Note: 'Una nota.' }),
    riga('b. 1, fasc. 2', 'Processo', { 'Persone citate o indicizzate': 'Maria Rossi', 'Luoghi citati o indicizzati': 'Modena|Bologna', 'Estremo remoto': '1652' }),
    riga('b. 2, fasc. 1', 'Lettere', { 'Estremo remoto': '1700' }),
  ], { archivio: 'Archivio di prova', fondo: 'Fondo Alfa' }));
  importaRighe(db, normalizzaFoglio(Array.from({ length: GRANDE }, (_, i) => riga(`b. ${Math.floor(i / 20) + 1}, fasc. ${(i % 20) + 1}`, `Carta numero ${i}`)), { archivio: 'Archivio di prova', fondo: 'Fondo Grande' }));
  db.close(); hashPrima = sha(archivio);

  const dizionari = ['condiviso/trama-en.json', 'condiviso/trama-en-ts.json', 'trama-en-dati-aperti.json'].map(f => JSON.parse(readFileSync(join(radice, 'interfaccia', f), 'utf8')));
  const a = () => { if (!aperto) throw new Error('Apri prima un archivio.'); return aperto; };
  dom = await JSDOM.fromFile(join(radice, 'interfaccia', 'index.html'), {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
    beforeParse(w) {
      const win = w as unknown as Record<string, unknown>;
      win.CSS = { escape: (s: string) => String(s).replace(/[^\w-]/g, c => `\\${c}`) };
      (w.Element.prototype as unknown as { scrollIntoView: () => void }).scrollIntoView = () => {};
      win.scrollTo = () => {};
      win.trama = {
        nativo: true, dizionarioEn: async () => dizionari,
        scegliArchivio: async () => {
          if (prossimaScelta === 'errore') throw new Error("Error invoking remote method 'scegli-archivio': Error: Il file non è un archivio di Trama.");
          const nuovo = apri(archivio); if (aperto) chiudi(aperto); aperto = nuovo; return { nome: 'archivio.sqlite' };
        },
        fondi: async () => fondi(a()), schede: async (o: { fondoId?: string; cerca?: string }) => schede(a(), o), scheda: async (id: string) => scheda(a(), id),
        recap: async (t: 'persone' | 'luoghi' | 'inquisiti', f?: string) => recap(a(), t, f), recapDi: async (t: 'persone' | 'luoghi' | 'inquisiti', n: string, f?: string) => recapDi(a(), t, n, f),
        esporta: async (fondoId: string, formato: 'xlsx' | 'csv') => ({ file: `${formato === 'csv' ? 'uscita.csv' : 'uscita.xlsx'}`, schede: await esporta(a(), fondoId, formato, uscita) }),
      };
    },
  });
  doc = dom.window.document;
  await attendi(() => dom.window.eval('typeof Traduci !== "undefined"') === true && !!$('apri')?.onclick);
});
afterAll(() => { dom?.window.close(); if (aperto) chiudi(aperto); });

describe('flusso della pagina', () => {
  it('parte vuota: «Apri un fondo», niente sezioni', () => {
    expect($('p-vuoto').hidden).toBe(false); expect($('dorso').hidden).toBe(true); expect($('p-fondi').hidden).toBe(true);
  });
  it('un file che non è un archivio dà la frase italiana, senza il prefisso tecnico, e la pagina resta vuota', async () => {
    prossimaScelta = 'errore'; clic($('apri'));
    await attendi(() => $('messaggio').textContent !== '');
    expect($('messaggio').textContent).toBe('Il file non è un archivio di Trama.'); expect($('messaggio').className).toBe('errore');
    expect($('p-vuoto').hidden).toBe(false); expect($('dorso').hidden).toBe(true);
    prossimaScelta = 'ok'; $('messaggio').click();
  });
  it('dopo l\'apertura compaiono i fondi con il numero di schede, e il nome del file', async () => {
    clic($('apri'));
    await attendi(() => !$('p-fondi').hidden);
    expect($('p-vuoto').hidden).toBe(true); expect($('dorso').hidden).toBe(false);
    expect($('archivio-nome').textContent).toBe('archivio.sqlite');
    const nomi = [...doc.querySelectorAll('.fondo-nome strong')].map(e => e.textContent);
    expect(nomi).toEqual(['Fondo Alfa', 'Fondo Grande']);
    expect(testo('f-conti')).toMatch(/2\s*fondi/); expect(testo('f-conti')).toMatch(new RegExp(`${GRANDE + 3}\\s*schede`));
  });
  it('«Apri le schede» mostra TUTTE le buste e TUTTE le schede del fondo, oltre le 500', async () => {
    const grande = [...doc.querySelectorAll('.fondo')].find(f => f.textContent!.includes('Fondo Grande'))!;
    clic(grande.querySelector('button[data-azione="schede"]'));
    await attendi(() => !$('p-schede').hidden && doc.querySelectorAll('#s-corpo tr[data-id]').length === GRANDE);
    expect(doc.querySelectorAll('#s-corpo tr.fg-gruppo')).toHaveLength(26);
    expect(testo('s-conti')).toMatch(/26\s*buste/); expect(testo('s-conti')).toMatch(new RegExp(`${GRANDE}\\s*schede`));
    expect(doc.querySelector('#s-corpo tr.fg-gruppo')!.textContent).toContain('Busta 1');
  });
  it('si cambia fondo e si vedono quelle schede, con le buste e il titolo di ognuna', async () => {
    const s = $('s-fondo') as HTMLSelectElement; s.value = [...s.options].find(o => o.textContent === 'Fondo Alfa')!.value; s.dispatchEvent(new dom.window.Event('change'));
    await attendi(() => doc.querySelectorAll('#s-corpo tr[data-id]').length === 3);
    expect(doc.querySelectorAll('#s-corpo tr.fg-gruppo')).toHaveLength(2);
    expect([...doc.querySelectorAll('#s-corpo tr[data-id] td:nth-child(2)')].map(e => e.textContent)).toEqual(['Atti contro Maria Rossi', 'Processo', 'Lettere']);
    expect(testo('s-conti')).toMatch(/2\s*buste/); expect(testo('s-conti')).toMatch(/3\s*schede/);
  });
  it('la ricerca filtra e dice se non trova niente', async () => {
    const c = $('s-cerca') as HTMLInputElement; c.value = 'Lettere'; c.dispatchEvent(new dom.window.Event('input'));
    await attendi(() => doc.querySelectorAll('#s-corpo tr[data-id]').length === 1);
    c.value = 'zzzz'; c.dispatchEvent(new dom.window.Event('input'));
    await attendi(() => doc.querySelectorAll('#s-corpo tr[data-id]').length === 0);
    expect(testo('s-conti')).toContain('Nessuna scheda corrisponde alla ricerca.');
    c.value = ''; c.dispatchEvent(new dom.window.Event('input'));
    await attendi(() => doc.querySelectorAll('#s-corpo tr[data-id]').length === 3);
  });
  it('la scheda ha i valori del database e nessun campo modificabile', async () => {
    clic(doc.querySelector('#s-corpo tr[data-id]'));
    await attendi(() => !$('s-scheda').hidden);
    const campi = new Map([...doc.querySelectorAll('#s-campi dt')].map(dt => [dt.textContent, dt.nextElementSibling!.textContent]));
    expect(campi.get('Titolo')).toBe('Atti contro Maria Rossi'); expect(campi.get('Persone citate')).toBe('Maria Rossi; Anna Bianchi'); expect(campi.get('Luoghi citati')).toBe('Modena');
    expect(campi.get('Reati')).toBe('Magia'); expect(campi.get('Estremi cronologici')).toBe('1650'); expect(campi.get('Note')).toBe('Una nota.'); expect(campi.get('Fondo')).toBe('Fondo Alfa');
    expect($('s-scheda').querySelectorAll('input, textarea, select, [contenteditable]')).toHaveLength(0);
    clic($('s-indietro'));
    await attendi(() => !$('s-elenco').hidden);
  });
  it('il Recap mostra tutti i nomi e il dettaglio di uno, con le sue schede', async () => {
    clic(doc.querySelector('#dorso button[data-sez="recap"]'));
    await attendi(() => !$('p-recap').hidden && doc.querySelectorAll('#r-corpo tr').length === 2);
    expect([...doc.querySelectorAll('#r-corpo tr td:first-child')].map(e => e.textContent)).toEqual(['Anna Bianchi', 'Maria Rossi']);
    expect(testo('r-conti')).toMatch(/2\s*nomi/);
    clic(doc.querySelector('#r-corpo tr[data-nome="Maria Rossi"]'));
    await attendi(() => !$('r-dettaglio').hidden);
    expect($('r-nome').textContent).toBe('Maria Rossi'); expect(testo('r-sintesi')).toContain('2 schede');
    expect([...doc.querySelectorAll('#r-corpo-dettaglio tr[data-id] td:nth-child(3)')].map(e => e.textContent)).toEqual(['Atti contro Maria Rossi', 'Processo']);
    clic($('r-indietro')); expect($('r-elenco').hidden).toBe(false);
    clic(doc.querySelector('.tipi button[data-tipo="luoghi"]'));
    await attendi(() => [...doc.querySelectorAll('#r-corpo tr td:first-child')].map(e => e.textContent).join() === 'Bologna,Modena');
  });
  it('l\'esportazione scrive il file e dice quante schede', async () => {
    clic(doc.querySelector('#dorso button[data-sez="fondi"]'));
    const alfa = [...doc.querySelectorAll('.fondo')].find(f => f.textContent!.includes('Fondo Alfa'))!;
    clic(alfa.querySelector('button[data-azione="csv"]'));
    await attendi(() => $('messaggio').textContent !== '');
    expect($('messaggio').textContent).toBe('Salvato: 3 schede in uscita.csv.');
    expect(existsSync(`${uscita}.csv`)).toBe(true); expect(readFileSync(`${uscita}.csv`, 'utf8')).toContain('Atti contro Maria Rossi');
  });
  it('con l\'inglese i testi dell\'interfaccia si traducono e i dati no', async () => {
    clic($('inglese'));
    await attendi(() => $('inglese').getAttribute('aria-pressed') === 'true' && doc.querySelector('#dorso button[data-sez="schede"]')!.textContent === 'Records');
    expect(doc.querySelector('.fondo button[data-azione="schede"]')!.textContent).toBe('Open the records');
    expect(doc.querySelector('.fondo-nome strong')!.textContent).toBe('Fondo Alfa');
    clic(doc.querySelector('#dorso button[data-sez="schede"]'));
    await attendi(() => !$('p-schede').hidden && doc.querySelectorAll('#s-corpo tr[data-id]').length === 3);
    await attendi(() => testo('s-conti').includes('boxes'));
    expect([...doc.querySelectorAll('#s-scroll thead th')].map(t => t.textContent)).toEqual(['File', 'Title', 'Year', 'Completeness']);
    expect(testo('s-conti')).toMatch(/3\s*records/);
    // i titoli composti dal programma («Atti contro …») si traducono come in Trama Lite in R; i nomi propri mai
    expect(doc.querySelector('#s-corpo tr[data-id] td:nth-child(2)')!.textContent).toContain('Maria Rossi');
    clic($('inglese'));
    await attendi(() => $('inglese').getAttribute('aria-pressed') === 'false');
  });
  it('alla fine l\'archivio è identico, byte per byte, e nella cartella ci sono solo l\'archivio e l\'esportazione', () => {
    expect(sha(archivio)).toBe(hashPrima);
    expect(readdirSync(cartella).sort()).toEqual(['archivio.sqlite', 'uscita.csv']);
  });
});
