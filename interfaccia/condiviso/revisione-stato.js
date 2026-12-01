// La logica della schermata di revisione, senza toccare la pagina: stati, conteggi, filtri, decisioni, annulla.
// Funzioni pure: non modificano mai ciò che ricevono. Provate da prove/revisione-stato.test.ts.
const RevisioneStato = (() => {
  const PER_PAGINA = 200;
  const stato = (v, dec) => {
    const d = dec.passi[v.id];
    if (d === 'respingi') return 'respinta';
    if (v.classe === 'decidere') return dec.mano[v.cella] !== undefined ? 'decisa' : 'da decidere';
    if (d === 'applica') return v.classe === 'contenuto' ? 'validata' : 'applicata';
    return v.classe === 'forma' ? 'applicata' : 'da validare';
  };
  const applicata = s => s === 'applicata' || s === 'validata' || s === 'decisa';
  const conteggi = (voci, dec) => {
    const c = { tutte: voci.length, daValidare: 0, daDecidere: 0, forma: 0, applicate: 0, respinte: 0 };
    for (const v of voci) {
      const s = stato(v, dec);
      if (v.classe === 'forma') c.forma++;
      if (s === 'da validare') c.daValidare++; else if (s === 'da decidere') c.daDecidere++; else if (s === 'respinta') c.respinte++; else if (applicata(s)) c.applicate++;
    }
    return c;
  };
  const FILTRI = {
    validare: (v, s) => s === 'da validare', decidere: (v, s) => s === 'da decidere', forma: v => v.classe === 'forma',
    tutte: () => true, applicate: (v, s) => applicata(s), respinte: (v, s) => s === 'respinta',
  };
  const filtra = (voci, dec, { filtro = 'tutte', campo, tipo, cerca } = {}) => {
    const test = FILTRI[filtro] ?? FILTRI.tutte, q = (cerca ?? '').trim().toLowerCase();
    return voci.filter(v => test(v, stato(v, dec)) && (!campo || v.colonna === campo) && (!tipo || v.tipo === tipo)
      && (!q || `${v.prima} ${v.dopo ?? ''} ${v.motivo} ${v.segnatura} ${v.colonna}`.toLowerCase().includes(q)));
  };
  const conta = chiave => voci => {
    const m = new Map(); for (const v of voci) m.set(v[chiave], (m.get(v[chiave]) ?? 0) + 1);
    return [...m].map(([nome, n]) => ({ nome, n })).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, 'it'));
  };
  const imposta = (dec, ids, azione) => {
    const passi = { ...dec.passi };
    for (const id of ids) { if (azione === 'azzera') delete passi[id]; else passi[id] = azione; }
    return { passi, mano: dec.mano };
  };
  const scrivi = (dec, cella, valore) => {
    if (!String(valore).trim()) throw new Error('Per lasciare com\'era usa «Lascia com\'è»');
    return { passi: dec.passi, mano: { ...dec.mano, [cella]: valore } };
  };
  const togliMano = (dec, cella) => { const mano = { ...dec.mano }; delete mano[cella]; return { passi: dec.passi, mano }; };
  const pagina = (voci, n, per = PER_PAGINA) => {
    const pagine = Math.max(1, Math.ceil(voci.length / per)), k = Math.min(Math.max(0, n), pagine - 1);
    return { voci: voci.slice(k * per, (k + 1) * per), pagine, n: k };
  };
  const nuovaStoria = () => {
    const pila = [];
    return { salva: dec => { pila.push(dec); if (pila.length > 100) pila.shift(); }, annulla: () => pila.pop() ?? null };
  };
  // ── Come in Trama Lite in R: ogni correzione ha una spunta (inclusa o no); le «sicure» (di forma) partono spuntate, le altre no. ──
  // La busta si ricava dalla segnatura («Archivio, Fondo, b.1, f.19» → «b.1»); senza, la voce sta in «Senza busta».
  const SENZA_BUSTA = 'Senza busta';
  const bustaDi = segnatura => {
    const p = String(segnatura ?? '').split(/,\s*/).map(x => x.trim()), da = p.length > 2 ? 2 : 0;
    return p.slice(da).find(x => /^(b|bb|busta|buste|filza|mazzo|cartella|pacco|registro|reg|volume|vol)\b\.?(\s|\d|$)/i.test(x)) ?? SENZA_BUSTA;
  };
  const conBuste = voci => voci.map(v => v.busta ? v : { ...v, busta: bustaDi(v.segnatura) });
  const spuntabile = v => v.classe !== 'decidere';
  const spuntata = (v, dec) => spuntabile(v) && applicata(stato(v, dec));
  // Le quattro condizioni di una difformità (come nel foglio «Da correggere»): le proposte senza scelta si correggono nel foglio, non qui.
  const nelFoglio = v => v.classe === 'decidere' && (v.colonna === 'Segnatura' || v.tipo === 'Date' || v.tipo === 'Segnaposto');
  const statoD = (v, dec) => nelFoglio(v) ? 'da correggere nel foglio' : v.classe === 'decidere' ? 'da decidere' : applicata(stato(v, dec)) ? 'corretta' : 'da validare';
  const contaStato = (voci, dec) => { const c = { 'corretta': 0, 'da validare': 0, 'da decidere': 0, 'da correggere nel foglio': 0 }; for (const v of voci) c[statoD(v, dec)]++; return c; };
  const perRiga = (voci, riga) => voci.filter(v => v.riga === riga);
  // La spunta «Seleziona le mostrate» a tre stati: tutte, nessuna o alcune delle voci spuntabili.
  const statoTre = (voci, dec) => { const s = voci.filter(spuntabile), k = s.filter(v => spuntata(v, dec)).length; return !s.length || k === 0 ? 'nessuna' : k === s.length ? 'tutte' : 'alcune'; };
  // Gruppi: «sicure» = di forma; «controllare» = contenuto e da decidere. `busta` filtra per busta.
  const filtraR = (voci, { gruppo = 'tutte', campo, tipo, busta, cerca, stato: statoScelto, dec } = {}) => {
    const q = (cerca ?? '').trim().toLowerCase(), d = dec ?? { passi: {}, mano: {} };
    return voci.filter(v => (!statoScelto || statoD(v, d) === statoScelto) && (gruppo === 'tutte' || (gruppo === 'sicure' ? v.classe === 'forma' : v.classe !== 'forma'))
      && (!campo || v.colonna === campo) && (!tipo || v.tipo === tipo) && (!busta || (v.busta ?? bustaDi(v.segnatura)) === busta)
      && (!q || `${v.prima} ${v.dopo ?? ''} ${v.motivo} ${v.segnatura} ${v.colonna} ${v.tipo}`.toLowerCase().includes(q)));
  };
  const contaR = voci => ({ tutte: voci.length, sicure: voci.filter(v => v.classe === 'forma').length, controllare: voci.filter(v => v.classe !== 'forma').length });
  const buste = voci => {
    const m = new Map(); for (const v of voci) { const b = v.busta ?? bustaDi(v.segnatura); m.set(b, (m.get(b) ?? 0) + 1); }
    return [...m].map(([nome, n]) => ({ nome, n })).sort((a, b) => a.nome.localeCompare(b.nome, 'it', { numeric: true }));
  };
  // Spunta o toglie la spunta a più voci insieme. Togliere a una «sicura» la respinge; a una da validare la riporta com'era.
  const spunta = (dec, voci, acceso) => {
    const passi = { ...dec.passi };
    for (const v of voci) {
      if (!spuntabile(v)) continue;
      if (acceso) passi[v.id] = 'applica'; else if (v.classe === 'forma') passi[v.id] = 'respingi'; else delete passi[v.id];
    }
    return { passi, mano: dec.mano };
  };
  const contaSpunte = (voci, dec) => { const s = voci.filter(spuntabile); return { spuntate: s.filter(v => spuntata(v, dec)).length, totale: s.length }; };
  // «Importa com'è, senza correggere»: nessuna correzione applicata.
  const comeSta = voci => ({ passi: Object.fromEntries(voci.filter(spuntabile).map(v => [v.id, 'respingi'])), mano: {} });
  // L'etichetta che sta a destra di ogni voce: [tipo del bollo, parola].
  const pillola = (v, dec) => {
    const s = stato(v, dec);
    if (v.classe === 'decidere') return s === 'decisa' ? ['vidimata', 'Decisa'] : ['decidere', 'Da decidere'];
    if (v.classe === 'forma') return applicata(s) ? ['vidimata', 'Sicura'] : ['respinta', 'Esclusa'];
    return applicata(s) ? ['vidimata', 'Inclusa'] : ['tracciata', 'Da controllare'];
  };
  // Le voci della stessa busta una dopo l'altra (l'ordine dentro la busta è quello del foglio).
  const perBusta = voci => {
    const g = new Map(); for (const v of voci) { const b = v.busta ?? bustaDi(v.segnatura); if (!g.has(b)) g.set(b, []); g.get(b).push(v); }
    return [...g].map(([busta, lista]) => ({ busta, voci: lista }));
  };
  // Il messaggio dopo «Salva il foglio corretto»: dice che il file ha due fogli, con i conti.
  const messaggioConsegna = (modifiche, daCorreggere) => {
    const prima = modifiche === 1 ? 'la correzione apportata (1 correzione)' : `le correzioni apportate (${modifiche})`;
    const dopo = daCorreggere === 0 ? 'nessuna difformità da correggere' : `uno con ciò che resta da correggere (${daCorreggere === 1 ? '1 difformità' : daCorreggere})`;
    return `Il file contiene un foglio con ${prima} in rapporto agli errori riscontrati e ${dopo}.`;
  };
  return { PER_PAGINA, SENZA_BUSTA, stato, conteggi, filtra, tipi: conta('tipo'), campi: conta('colonna'), imposta, scrivi, togliMano, pagina, nuovaStoria,
           bustaDi, conBuste, spuntabile, spuntata, filtraR, contaR, buste, spunta, contaSpunte, comeSta, pillola, perBusta, messaggioConsegna, nelFoglio, statoD, contaStato, perRiga, statoTre };
})();
