// La pagina e il processo principale di Dati aperti: controlli sul testo dei file (Electron non si avvia nelle prove).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const radice = fileURLToPath(new URL('..', import.meta.url));
const leggi = (...p: string[]) => readFileSync(join(radice, ...p), 'utf8');
const html = leggi('interfaccia', 'index.html'), app = leggi('interfaccia', 'app.js'), ponte = leggi('interfaccia', 'ponte.cjs'), principale = leggi('src', 'principale.ts'), css = leggi('interfaccia', 'dati-aperti.css');
const dizionario = JSON.parse(leggi('interfaccia', 'trama-en-dati-aperti.json')) as { esatti: Record<string, string>; modelli: { re: string; en: string; en1?: string }[] };

describe('pagina', () => {
  it('parte vuota: «Apri un fondo» è in vista, le sezioni e il dorso sono nascosti', () => {
    expect(html).toMatch(/id="p-vuoto"/); expect(html).not.toMatch(/id="p-vuoto"[^>]*hidden/);
    for (const id of ['p-fondi', 'p-schede', 'p-recap', 'selettore', 'dorso']) expect(html, id).toMatch(new RegExp(`id="${id}"[^>]*hidden`));
    expect(html).toContain('id="apri"'); expect(html).toContain('Apri un fondo');
  });
  it('si chiama Trama Dati aperti e ha tre sezioni: Fondi, Schede, Recap', () => {
    expect(html).toContain('<title>Trama Dati aperti</title>'); expect(html).toContain('<div class="marca">Trama Dati aperti</div>'); expect(principale).toContain("title: 'Trama Dati aperti'");
    expect([...html.matchAll(/<button role="tab" data-sez="([a-z]+)"/g)].map(m => m[1])).toEqual(['fondi', 'schede', 'recap']);
  });
  it('la politica dei contenuti non ammette script né stili in linea', () => {
    expect(html).toContain("default-src 'self'; style-src 'self'");
    expect(html).not.toMatch(/unsafe-inline/); expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/); expect(html).not.toMatch(/\sstyle=|\son[a-z]+=/);
    expect(app).not.toMatch(/\.style\.|cssText|eval\(|new Function/);
  });
  it('la scheda e il recap sono in sola lettura: nessun campo da compilare fuori dai filtri di ricerca', () => {
    const scheda = html.slice(html.indexOf('id="s-scheda"'), html.indexOf('id="p-recap"'));
    expect(scheda).not.toMatch(/<(input|textarea|select)/); expect(scheda).not.toContain('contenteditable');
    const dettaglio = html.slice(html.indexOf('id="r-dettaglio"'), html.indexOf('</main>'));
    expect(dettaglio).not.toMatch(/<(input|textarea|select)/);
    expect(app).not.toMatch(/contentEditable|contenteditable|\.readOnly\s*=\s*false/);
  });
  it('le schede si mostrano tutte: nessun limite né paginazione nella pagina', () => {
    expect(app).not.toMatch(/limite|MAX_|slice\(0,|\.slice\(\s*0/); expect(app).not.toMatch(/pagina\s*[+-]|pag\s*[+-]/);
    expect(app).toContain("T.schede({ fondoId, cerca })");
  });
  it('mostra la frase dell\'errore, senza il prefisso tecnico di Electron', () => {
    expect(app).toContain('Error invoking remote method'); expect(app).toContain('guarda = f =>');
  });
  it('usa solo ciò che chiede: le chiamate della pagina esistono nel ponte', () => {
    const chiamate = new Set([...app.matchAll(/\bT\.([a-zA-Z]+)\(/g)].map(m => m[1]!));
    const nelPonte = new Set([...ponte.matchAll(/([a-zA-Z]+): v\('/g)].map(m => m[1]!));
    for (const c of chiamate) expect(nelPonte, c).toContain(c);
    expect([...chiamate].sort()).toEqual(['esporta', 'fondi', 'recap', 'recapDi', 'scegliArchivio', 'scheda', 'schede']);
  });
  it('tutti i testi fissi della pagina sono nel dizionario inglese', () => {
    const testi = [...html.matchAll(/>([^<>{}]*[A-Za-zÀ-ú][^<>{}]*)</g)].map(m => m[1]!.trim()).filter(t => t && !/^(English|Trama Dati aperti)$/.test(t));
    const mancanti = [...new Set(testi)].filter(t => !(t in dizionario.esatti));
    expect(mancanti).toEqual([]);
  });
});

describe('processo principale', () => {
  const registrati = [...principale.matchAll(/gestisci\('([a-z-]+)'/g)].map(m => m[1]!);
  const camel = (c: string) => c.replace(/-([a-z])/g, (_, x: string) => x.toUpperCase());
  it('i canali registrati e le voci del ponte coincidono, e solo la nostra pagina li chiama', () => {
    const voci = [...ponte.matchAll(/([a-zA-Z]+): v\('([a-z-]+)'\)/g)].map(m => ({ chiave: m[1]!, canale: m[2]! }));
    expect(new Set(voci.map(v => v.canale))).toEqual(new Set(registrati));
    for (const v of voci) expect(v.chiave).toBe(camel(v.canale));
    expect(principale).toContain("e.senderFrame?.url !== paginaNostra()");
    expect(principale).not.toMatch(/ipcMain\.handle\(\s*'/);
  });
  it('non sa scrivere nell\'archivio: nessuna funzione di scrittura e apriDb solo tramite la sessione', () => {
    for (const parola of ['writeFileSync', 'appendFileSync', 'unlinkSync', 'renameSync', 'copyFileSync', 'mkdirSync', 'apriDb', 'DatabaseSync']) expect(principale, parola).not.toContain(parola);
    const senzaPonte = principale.replace(/registraPonte/g, 'collegaPonte');   // il nome della funzione che collega i canali non è una scrittura
    for (const parola of ['salva', 'crea', 'importa', 'elimina', 'backup', 'registra', 'decidi']) expect(senzaPonte, parola).not.toMatch(new RegExp(`\\b${parola}[A-Za-z]*\\(`));
    expect(principale).toContain("from './sessione.js'");
  });
  it('l\'unico dialogo di scrittura è il salvataggio dell\'esportazione', () => {
    expect(principale.match(/showSaveDialog/g)).toHaveLength(1);
    expect(principale).toContain('showOpenDialog');
  });
  it('la finestra non naviga altrove e non ne apre altre; nessun percorso personale', () => {
    expect(principale).toContain("'will-navigate'"); expect(principale).toContain('setWindowOpenHandler'); expect(principale).toContain('contextIsolation: true'); expect(principale).toContain('sandbox: true');
    for (const parola of ['homedir', 'Desktop', 'TRAMA_UI', 'interfaccia-nuova']) expect(principale, parola).not.toContain(parola);
  });
  it('ogni gestore controlla gli argomenti prima di usarli', () => {
    expect(principale).toContain('Richiesta non valida.');
    for (const c of ['schede', 'scheda', 'recap', 'recap-di', 'esporta']) expect(principale, c).toMatch(new RegExp(`gestisci\\('${c}', async \\(_e`));
  });
  it('il file dello stile di questa app non copia regole del dorso o della Revisione', () => {
    expect(css).not.toMatch(/^\.dorso|^nav\b|\.r-strumenti/m);
  });
});
