// Trama Dati aperti: la pagina. Mostra un archivio di Trama in sola lettura: i fondi, tutte le buste e tutte le schede, la scheda, il recap.
// Nessun campo si può modificare: la sola cosa che la pagina chiede di scrivere è l'esportazione di un fondo, scelta nel dialogo di salvataggio.
const $ = id => document.getElementById(id);
const T = window.trama;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const bollo = (tipo, testo, n) => `<span class="bollo bollo--${tipo}">${n !== undefined ? `<b>${n}</b>` : ''}${esc(testo)}</span>`;
const plurale = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;
const el = (tag, classe, testo) => { const e = document.createElement(tag); if (classe) e.className = classe; if (testo !== undefined) e.textContent = testo; return e; };

// Esito di un'azione: una riga di testo.
let chiudiMessaggio;
const messaggio = (t, errore) => { const m = $('messaggio'); m.className = errore ? 'errore' : ''; m.textContent = t || ''; m.title = t ? 'Clic per chiudere' : ''; clearTimeout(chiudiMessaggio); if (t && !errore) chiudiMessaggio = setTimeout(() => messaggio(''), 8000); };
$('messaggio').onclick = () => messaggio('');
// Gli errori del processo principale arrivano con un prefisso tecnico di Electron: all'utente va la frase sola.
const frase = m => String(m ?? '').replace(/^Error invoking remote method '[^']*': (?:Error: )?/, '');
const guarda = f => async (...a) => { try { await f(...a); } catch (e) { messaggio(frase(e.message), true); } };

let elencoFondi = [], fondoId = '', sezione = 'fondi', ultimoElenco = 0;
const SEZIONI = ['fondi', 'schede', 'recap'];

// ── Sezioni ──
function vai(nome) {
  sezione = nome;
  for (const s of SEZIONI) $(`p-${s}`).hidden = s !== nome;
  document.querySelectorAll('#dorso button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.sez === nome)));
  if (nome === 'schede') guarda(caricaSchede)();
  if (nome === 'recap') guarda(caricaRecap)();
}
document.querySelectorAll('#dorso button').forEach(b => { b.onclick = () => { chiudiScheda(); chiudiDettaglio(); vai(b.dataset.sez); }; });

// ── Aprire un archivio ──
const apriArchivio = guarda(async () => {
  const r = await T.scegliArchivio(); if (!r) return;
  $('archivio-nome').textContent = r.nome;
  $('p-vuoto').hidden = true; $('selettore').hidden = false; $('dorso').hidden = false;
  await caricaFondi();
  chiudiScheda(); chiudiDettaglio();
  vai('fondi');
});
$('apri').onclick = apriArchivio; $('cambia').onclick = apriArchivio;

// ── Fondi ──
async function caricaFondi() {
  elencoFondi = await T.fondi();
  if (!elencoFondi.some(f => f.id === fondoId)) fondoId = elencoFondi[0]?.id ?? '';
  const totale = elencoFondi.reduce((n, f) => n + f.schede, 0);
  $('f-conti').innerHTML = `${bollo('tracciata', elencoFondi.length === 1 ? 'fondo' : 'fondi', elencoFondi.length)} ${bollo('vidimata', totale === 1 ? 'scheda' : 'schede', totale)}`;
  const lista = $('f-elenco'); lista.textContent = '';
  if (!elencoFondi.length) lista.append(el('p', 'sotto', 'Questo archivio non ha ancora nessun fondo.'));
  for (const f of elencoFondi) {
    const riga = el('div', 'fondo');
    const nome = el('div', 'fondo-nome'); nome.append(el('strong', 'dato', f.denominazione), el('span', 'sotto dato', f.archivio));
    const conti = el('div'); conti.innerHTML = bollo('vidimata', f.schede === 1 ? 'scheda' : 'schede', f.schede);
    const azioni = el('div', 'azioni-revisione');
    for (const [azione, testo] of [['schede', 'Apri le schede'], ['recap', 'Apri il recap'], ['xlsx', 'Esporta in Excel'], ['csv', 'Esporta in csv']]) {
      const b = el('button', azione === 'schede' ? '' : 'secondario', testo); b.type = 'button'; b.dataset.azione = azione; b.dataset.id = f.id; azioni.append(b);
    }
    riga.append(nome, conti, azioni); lista.append(riga);
  }
  for (const id of ['s-fondo', 'r-fondo']) {
    const s = $(id); s.textContent = '';
    for (const f of elencoFondi) { const o = el('option', '', elencoFondi.filter(x => x.denominazione === f.denominazione).length > 1 ? `${f.denominazione} · ${f.archivio}` : f.denominazione); o.value = f.id; s.append(o); }
    s.value = fondoId;
  }
}
$('f-elenco').onclick = guarda(async e => {
  const b = e.target.closest('button[data-azione]'); if (!b) return;
  fondoId = b.dataset.id; $('s-fondo').value = fondoId; $('r-fondo').value = fondoId;
  if (b.dataset.azione === 'schede') { chiudiScheda(); vai('schede'); }
  else if (b.dataset.azione === 'recap') { chiudiDettaglio(); vai('recap'); }
  else {
    const r = await T.esporta(fondoId, b.dataset.azione); if (!r) return;
    messaggio(`Salvato: ${plurale(r.schede, 'scheda', 'schede')} in ${r.file}.`);
  }
});
const scegliFondo = guarda(async id => {
  fondoId = id; $('s-fondo').value = id; $('r-fondo').value = id;
  if (sezione === 'schede') await caricaSchede(); else await caricaRecap();
});
$('s-fondo').onchange = e => scegliFondo(e.target.value);
$('r-fondo').onchange = e => scegliFondo(e.target.value);

// ── Schede: TUTTE, raggruppate per busta ──
const chiaveBusta = r => `${r.busta ?? ''}|${r.bustaSuffisso ?? ''}`;
const nomeBusta = r => (r.busta === null ? '' : `${r.busta}${r.bustaSuffisso ?? ''}`);
const nomeFascicolo = r => (r.fascicolo === null ? '' : `${r.fascicolo}${r.fascicoloSuffisso ?? ''}`);

async function caricaSchede() {
  if (!fondoId) { $('s-conti').textContent = ''; $('s-corpo').textContent = ''; return; }
  const questo = ++ultimoElenco, cerca = $('s-cerca').value.trim();
  const righe = await T.schede({ fondoId, cerca });
  if (questo !== ultimoElenco) return;       // nel frattempo è partita un'altra richiesta
  const gruppi = new Map();
  for (const r of righe) { const k = chiaveBusta(r); if (!gruppi.has(k)) gruppi.set(k, []); gruppi.get(k).push(r); }
  const html = [];
  for (const [, g] of gruppi) {
    const nome = nomeBusta(g[0]) ? `<span>Busta</span> <span class="dato">${esc(nomeBusta(g[0]))}</span>` : '<span>Senza busta</span>';
    html.push(`<tr class="fg-gruppo"><th colspan="4" scope="rowgroup">${nome} <span class="sotto">${esc(plurale(g.length, 'scheda', 'schede'))}</span></th></tr>`);
    for (const r of g) html.push(`<tr data-id="${esc(r.id)}"><td class="mono">${esc(nomeFascicolo(r))}</td><td class="libero">${esc(r.titolo ?? '')}</td><td class="mono">${r.estremoRemoto ?? ''}</td><td class="mono">${r.completezza}/4</td></tr>`);
  }
  $('s-corpo').innerHTML = html.join('');
  const conti = [bollo('tracciata', gruppi.size === 1 ? 'busta' : 'buste', gruppi.size), bollo('vidimata', righe.length === 1 ? 'scheda' : 'schede', righe.length)];
  $('s-conti').innerHTML = conti.join(' ');
  $('s-scroll').hidden = !righe.length;
  if (!righe.length) $('s-conti').innerHTML += ` <span class="sotto">${cerca ? 'Nessuna scheda corrisponde alla ricerca.' : 'Questo fondo non ha ancora nessuna scheda.'}</span>`;
}
let attesaCerca;
$('s-cerca').oninput = () => { clearTimeout(attesaCerca); attesaCerca = setTimeout(guarda(caricaSchede), 200); };
$('s-corpo').onclick = e => { const r = e.target.closest('tr[data-id]'); if (r) guarda(apriScheda)(r.dataset.id); };

// ── La scheda, in sola lettura ──
let provenienza = 'schede';
const sino = v => (v ? 'sì' : '');   // l'unico valore che è un testo dell'interfaccia e non un dato: si traduce
const lista = v => (v && v.length ? v.join('; ') : '');
const estremi = s => { const a = s.dataNd ? 'n.d.' : s.estremoRemoto, b = s.estremoRecente; return [a, b].filter(x => x !== null && x !== undefined && x !== '').join(' – '); };
function campi(s) {
  return [
    ['Archivio', s.archivio], ['Fondo', s.fondo], ['Serie', s.serie], ['Busta', `${s.busta ?? ''}${s.bustaSuffisso ?? ''}`], ['Fascicolo', `${s.fascicolo ?? ''}${s.fascicoloSuffisso ?? ''}`],
    ['Altra segnatura', s.altraSegnatura], ['Titolo', s.titolo], ['Estremi cronologici', estremi(s)], ['Definizione', s.definizione], ['Supporto', s.supporto],
    ['Tipologia documentaria', s.tipologiaDocumentaria], ['Luogo di conservazione', s.luogoConservazione], ['Luogo di produzione', s.luogoProduzione],
    ['Regesto', s.regesto], ['Note', s.note], ['Reati', lista(s.reati)], ['Persone citate', lista(s.persone)], ['Luoghi citati', lista(s.luoghi)], ['Lingue', lista(s.lingue)],
    ['Soggetto produttore', lista(s.produttori)],
    ['Imputati', lista((s.imputati || []).map(i => i.indicizzato && i.indicizzato !== i.esteso ? `${i.esteso ?? ''} (${i.indicizzato})` : i.esteso ?? i.indicizzato ?? ''))],
    ['Tortura', s.tortura === 'n.d.' ? '' : s.tortura], ['Sentenza', s.sentenza === 'n.d.' ? '' : s.sentenza], ['Non consultabile', sino(s.nonConsultabile)], ['Non è un procedimento', sino(s.nonProcedimento)],
    ...Object.entries(s.extra || {}), ['Creata', s.creato], ['Modificata', s.modificato],
  ].filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '');
}
async function apriScheda(id) {
  const s = await T.scheda(id);
  if (!s) throw new Error('La scheda non c\'è più.');
  provenienza = sezione === 'recap' ? 'recap' : 'schede';
  $('s-titolo').textContent = s.titolo || `Busta ${s.busta ?? '—'}, fascicolo ${s.fascicolo ?? '—'}`;
  const dl = $('s-campi'); dl.textContent = '';
  for (const [k, v] of campi(s)) dl.append(el('dt', '', k), el('dd', v === 'sì' ? '' : 'dato', String(v)));
  if (sezione !== 'schede') { for (const x of SEZIONI) $(`p-${x}`).hidden = x !== 'schede'; document.querySelectorAll('#dorso button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.sez === 'schede'))); sezione = 'schede'; }
  $('s-elenco').hidden = true; $('s-scheda').hidden = false; window.scrollTo(0, 0);
}
function chiudiScheda() { $('s-scheda').hidden = true; $('s-elenco').hidden = false; }
$('s-indietro').onclick = guarda(async () => {
  chiudiScheda();
  if (provenienza === 'recap') { vai('recap'); } else await caricaSchede();
});

// ── Recap: tutti i nomi ──
let tipoRecap = 'persone', nomiRecap = [];
const anni = v => (v.annoDa === null ? '' : v.annoA !== null && v.annoA !== v.annoDa ? `${v.annoDa}–${v.annoA}` : String(v.annoDa));
async function caricaRecap() {
  if (!fondoId) { $('r-corpo').textContent = ''; $('r-conti').textContent = ''; return; }
  const questo = ++ultimoElenco;
  const r = await T.recap(tipoRecap, fondoId);
  if (questo !== ultimoElenco) return;
  nomiRecap = r.voci;
  $('r-conti').innerHTML = `${bollo('tracciata', r.totale === 1 ? 'nome' : 'nomi', r.totale)} ${bollo('vidimata', 'in più schede', r.inPiuSchede)} ${bollo('decidere', 'in una sola', r.inUnaSola)}`;
  disegnaRecap();
}
function disegnaRecap() {
  const q = $('r-cerca').value.trim().toLowerCase();
  const voci = q ? nomiRecap.filter(v => v.nome.toLowerCase().includes(q)) : nomiRecap;
  $('r-corpo').innerHTML = voci.map(v => `<tr data-nome="${esc(v.nome)}"><td class="libero">${esc(v.nome)}</td><td class="mono">${v.menzioni}</td><td class="mono">${esc(anni(v))}</td></tr>`).join('');
  $('r-scroll').hidden = !voci.length;
}
document.querySelectorAll('.tipi button').forEach(b => { b.onclick = guarda(async () => {
  tipoRecap = b.dataset.tipo; document.querySelectorAll('.tipi button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); await caricaRecap();
}); });
$('r-cerca').oninput = disegnaRecap;
$('r-corpo').onclick = e => { const r = e.target.closest('tr[data-nome]'); if (r) guarda(apriNome)(r.dataset.nome); };

async function apriNome(nome) {
  const d = await T.recapDi(tipoRecap, nome, fondoId);
  if (!d) throw new Error('Il nome non c\'è più.');
  $('r-nome').textContent = d.nome;
  $('r-sintesi').textContent = `${plurale(d.menzioni, 'scheda', 'schede')}${d.annoDa !== null ? ` · ${d.annoDa}${d.annoA !== null && d.annoA !== d.annoDa ? `–${d.annoA}` : ''}` : ''}`;
  const corpo = $('r-corpo-dettaglio'); corpo.textContent = '';
  const elenco = (titolo, righe) => { if (!righe.length) return; corpo.append(el('h3', 'sottotitolo', titolo)); const ul = el('ul'); for (const r of righe) ul.append(el('li', 'dato', r)); corpo.append(ul); };
  elenco('Reati nelle sue schede', d.reati.map(x => `${x.reato} (${x.n})`));
  elenco('Citati con', d.insieme.map(x => `${x.nome} (${x.n})`));
  corpo.append(el('h3', 'sottotitolo', 'Schede'));
  const t = el('div', 'scroll'); t.innerHTML = `<table><thead><tr><th scope="col">Busta</th><th scope="col">Fascicolo</th><th scope="col">Titolo</th><th scope="col">Anno</th></tr></thead><tbody>${
    d.schede.map(s => `<tr data-id="${esc(s.id)}"><td class="mono">${esc(`${s.busta ?? ''}${s.bustaSuffisso ?? ''}`)}</td><td class="mono">${esc(`${s.fascicolo ?? ''}${s.fascicoloSuffisso ?? ''}`)}</td><td class="libero">${esc(s.titolo ?? '')}</td><td class="mono">${s.estremoRemoto ?? ''}</td></tr>`).join('')}</tbody></table>`;
  t.onclick = e => { const r = e.target.closest('tr[data-id]'); if (r) guarda(apriScheda)(r.dataset.id); };
  corpo.append(t);
  $('r-elenco').hidden = true; $('r-dettaglio').hidden = false; window.scrollTo(0, 0);
}
function chiudiDettaglio() { $('r-dettaglio').hidden = true; $('r-elenco').hidden = false; }
$('r-indietro').onclick = chiudiDettaglio;

// ── Lingua dell'interfaccia: l'italiano è l'originale, l'inglese traduce lo schermo (non i dati). La scelta si ricorda. ──
const CHIAVE_LINGUA = 'trama.lingua';
const linguaSalvata = () => { try { return localStorage.getItem(CHIAVE_LINGUA) === 'en' ? 'en' : 'it'; } catch { return 'it'; } };
const cambiaLingua = async lingua => {
  try { await Traduci.imposta(lingua); } catch (e) { messaggio(frase(e.message), true); return; }
  $('inglese').setAttribute('aria-pressed', String(lingua === 'en'));
  try { localStorage.setItem(CHIAVE_LINGUA, lingua); } catch { /* ricordare la scelta è una comodità */ }
};
$('inglese').onclick = () => cambiaLingua($('inglese').getAttribute('aria-pressed') === 'true' ? 'it' : 'en');
if (linguaSalvata() === 'en') cambiaLingua('en');
