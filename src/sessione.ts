// La sessione di Dati aperti: apre un archivio di Trama (.sqlite) solo in lettura e lo legge. Niente Electron.
// L'unica cosa che l'app scrive è l'esportazione che l'utente sceglie: mai l'archivio, mai altro.
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { apriDb, tabelle, type Db } from 'trama-nucleo/archivio/db.js';
import { elencoSchede, leggiScheda, type RigaElenco, type Scheda } from 'trama-nucleo/archivio/schede.js';
import { recapElenco, recapScheda, type ElencoRecap, type SchedaNome, type TipoRecap } from 'trama-nucleo/archivio/recap.js';
import { esportaFondo } from 'trama-nucleo/archivio/esportaFondo.js';

export type { RigaElenco, Scheda, ElencoRecap, SchedaNome, TipoRecap };
export interface Archivio { db: Db; percorso: string }
export interface FondoElenco { id: string; archivio: string; denominazione: string; schede: number }

// Le tabelle che un archivio di Trama di oggi ha e che le letture usano. Se ne manca una, l'archivio è più vecchio.
const TABELLE = ['fondi', 'fascicoli', 'ordine_fascicoli', 'persone', 'luoghi', 'reati', 'imputati', 'reato_termini', 'campi_extra', 'lingue', 'produttori'];
const NON_TRAMA = 'Il file non è un archivio di Trama.';
const VECCHIO = 'L\'archivio è di una versione più vecchia: aprilo prima con Trama Schedatore.';

/** Apre l'archivio in sola lettura. Non crea mai un file e non tocca quello che apre. */
export function apri(percorso: string): Archivio {
  if (!existsSync(percorso)) throw new Error('Il file non c\'è più.');
  let db: Db | null = null;
  try {
    db = apriDb(percorso, { soloLettura: true });
    const presenti = new Set(tabelle(db));          // su un file che non è un database lancia qui
    if (!presenti.has('fondi') || !presenti.has('fascicoli')) { db.close(); throw new Error(NON_TRAMA); }
    const colonne = (db.prepare("SELECT name FROM pragma_table_info('fascicoli')").all() as { name: string }[]).map(c => c.name);
    if (!colonne.includes('fondo_id') || TABELLE.some(t => !presenti.has(t))) { db.close(); throw new Error(VECCHIO); }
    return { db, percorso };
  } catch (e) {
    try { db?.close(); } catch { /* già chiuso */ }
    if (e instanceof Error && (e.message === NON_TRAMA || e.message === VECCHIO)) throw e;
    throw new Error(NON_TRAMA);
  }
}

export function chiudi(a: Archivio): void { try { a.db.close(); } catch { /* già chiuso */ } }

export function fondi(a: Archivio): FondoElenco[] {
  return a.db.prepare('SELECT f.id, f.archivio, f.denominazione, (SELECT COUNT(*) FROM fascicoli x WHERE x.fondo_id = f.id) AS schede FROM fondi f ORDER BY f.denominazione').all() as unknown as FondoElenco[];
}

/** Tutte le schede che rispondono (nessun taglio, salvo un limite chiesto esplicitamente), nell'ordine di consultazione. */
export function schede(a: Archivio, o: { fondoId?: string; cerca?: string; limite?: number }): RigaElenco[] {
  return elencoSchede(a.db, { fondoId: o.fondoId, cerca: o.cerca, limite: o.limite ?? 10_000_000 });
}

export function scheda(a: Archivio, id: string): Scheda | null { return leggiScheda(a.db, id); }

export function recap(a: Archivio, tipo: TipoRecap, fondoId?: string): ElencoRecap { return recapElenco(a.db, tipo, fondoId ?? null); }

export function recapDi(a: Archivio, tipo: TipoRecap, nome: string, fondoId?: string): SchedaNome | null { return recapScheda(a.db, tipo, nome, fondoId ?? null); }

/** Lo stesso file, anche con un altro nome (collegamenti fisici o simbolici, maiuscole su un disco che non le distingue). */
const stessoFile = (x: string, y: string): boolean => {
  if (resolve(x) === resolve(y)) return true;
  if (!existsSync(x) || !existsSync(y)) return false;
  const p = statSync(x), q = statSync(y); return p.dev === q.dev && p.ino === q.ino;
};

/** Scrive le schede del fondo nel modello a 28 colonne. Ritorna quante. Mai sopra l'archivio. */
export async function esporta(a: Archivio, fondoId: string, formato: 'xlsx' | 'csv', destinazione: string): Promise<number> {
  const file = new RegExp(`\\.${formato}$`, 'i').test(destinazione) ? destinazione : `${destinazione}.${formato}`;
  if (stessoFile(file, a.percorso) || stessoFile(destinazione, a.percorso)) throw new Error('Non si scrive sopra l\'archivio: scegli un altro nome.');
  if (!a.db.prepare('SELECT 1 FROM fondi WHERE id = ?').get(fondoId)) throw new Error('Il fondo non c\'è.');
  return esportaFondo(a.db, fondoId, formato, file);
}
