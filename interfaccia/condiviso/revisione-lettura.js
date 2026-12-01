// Come si presentano le correzioni a chi rivede il foglio senza conoscere il programma. Funzioni pure, senza toccare la pagina.
// Una sola classificazione, stabile (non cambia quando si spunta): da confermare, da decidere, di forma, nel foglio originale.
// Si carica dopo `revisione-stato.js`, di cui usa `stato` e `nelFoglio`. Provate da prove/revisione-lettura.test.ts.
const RevisioneLettura = (() => {
  const RS = RevisioneStato;
  // L'ordine è quello di lavoro: prima ciò che chiede una scelta, poi ciò che il programma ha già sistemato.
  const CATEGORIE = [
    { chiave: 'conferma', nome: 'Da confermare', spiega: 'Il programma propone di cambiare il contenuto della cella (per esempio «Tunisi» in «Tunis»). Non cambia nulla se non accetti: spunta le proposte giuste.' },
    { chiave: 'decidere', nome: 'Da decidere', spiega: 'Qui il programma ha trovato un problema ma non sa come risolverlo. Scrivi tu il testo giusto, oppure lascia la cella com\'era.' },
    { chiave: 'forma', nome: 'Di forma', spiega: 'Sono sistemazioni di forma (spazi doppi, maiuscole, punteggiatura) che non cambiano il senso. Sono già spuntate: togli la spunta solo a quelle che non vuoi.' },
    { chiave: 'foglio', nome: 'Nel foglio originale', spiega: 'Problemi che non si possono risolvere qui (una segnatura illeggibile, una data incerta). Vanno corretti nel tuo foglio; li trovi elencati nel foglio «Da correggere».' },
  ];
  const categoria = v => v.classe === 'forma' ? 'forma' : v.classe === 'contenuto' ? 'conferma' : RS.nelFoglio(v) ? 'foglio' : 'decidere';
  const contaCategorie = voci => { const c = { conferma: 0, decidere: 0, forma: 0, foglio: 0, tutte: voci.length }; for (const v of voci) c[categoria(v)]++; return c; };
  const categoriaIniziale = voci => { const c = contaCategorie(voci); return CATEGORIE.find(x => c[x.chiave] > 0)?.chiave ?? 'tutte'; };
  const filtra = (voci, chiave) => chiave === 'tutte' ? voci : voci.filter(v => categoria(v) === chiave);
  // Che cosa succederà a questa cella: la parola per chi legge, la chiave per lo stile.
  const esito = (v, dec) => {
    if (RS.nelFoglio(v)) return { chiave: 'foglio', testo: 'Da correggere nel foglio' };
    const s = RS.stato(v, dec);
    if (s === 'respinta') return { chiave: 'resta', testo: 'Resta com\'era' };
    if (v.classe === 'decidere') return s === 'decisa' ? { chiave: 'mano', testo: 'Scritta a mano' } : { chiave: 'attesa', testo: 'Da decidere' };
    return s === 'applicata' || s === 'validata' ? { chiave: 'corretta', testo: 'Sarà corretta' } : { chiave: 'resta', testo: 'Resta com\'era' };
  };
  // Che cosa succede salvando: ogni correzione sta in una sola voce, quindi la somma è sempre il totale.
  const riepilogo = (voci, dec) => {
    const r = { corrette: 0, restano: 0, daDecidere: 0, nelFoglio: 0, totale: voci.length };
    for (const v of voci) { const k = esito(v, dec).chiave; if (k === 'corretta' || k === 'mano') r.corrette++; else if (k === 'resta') r.restano++; else if (k === 'attesa') r.daDecidere++; else r.nelFoglio++; }
    return r;
  };
  const cambio = (v, dec) => ({ prima: v.prima, dopo: v.classe === 'decidere' ? (dec.mano[v.cella] ?? null) : v.dopo });
  // Le 28 colonne del modello, nell'ordine del tracciato (le stesse di `nucleo/src/motore/colonne.ts`: una prova le tiene uguali).
  const COLONNE = [
    'Segnatura', 'Altra segnatura', 'Titolo', 'Estremo remoto', 'Estremo recente', 'definizione.tipologia',
    'Supporto (materiale)', 'dimensioni/altezza', 'dimensioni/larghezza', 'tipo di numerazione', 'Numerazione',
    'epoca numerazione', 'consistenza.quantità', 'consistenza.unitàMisura', 'Tipologia documentaria',
    'Regesto o descrizione sintetica', 'Persone citate o indicizzate', 'Luogo di conservazione',
    'Luogo di produzione (data topica)', 'Luoghi citati o indicizzati', 'Soggetto produttore',
    'Soggetti citati o indicizzati', 'Soggettario', 'Eventi', 'Note libere', 'Lingua', 'Manifest IIIF',
    'Identificativo immagine o cartella',
  ];
  return { CATEGORIE, categoria, contaCategorie, categoriaIniziale, filtra, esito, riepilogo, cambio, COLONNE };
})();
