// I gruppi della Revisione: i cambiamenti uguali (stessa colonna, stesso pezzo che cambia) messi insieme, così una scelta vale per tutti.
// Funzioni pure sulle decisioni `{passi, mano}`: non cambiano il formato che il motore già conosce, e non modificano mai ciò che ricevono.
// Si carica dopo `revisione-stato.js` e `revisione-lettura.js`. Provate da prove/revisione-gruppi.test.ts.
const RevisioneGruppi = (() => {
  const RS = RevisioneStato, RL = RevisioneLettura;
  const SEP = '\u0001';
  // Che cosa cambia: il pezzo in mezzo fra la parte iniziale e quella finale uguali.
  const parola = c => c !== undefined && /[\p{L}\p{N}]/u.test(c);
  function differenza(a, b) {
    let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
    let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    // Si allarga alle parole intere: «contro» → «circa» non diventa «ontro» → «irca».
    while (i > 0 && parola(a[i - 1]) && (parola(a[i]) || parola(b[i]))) i--;
    while (j > 0 && parola(a[a.length - j]) && (parola(a[a.length - j - 1]) || parola(b[b.length - j - 1]))) j--;
    return [a.slice(0, i), a.slice(i, a.length - j), b.slice(i, b.length - j), a.slice(a.length - j)];
  }
  // Il testo intero della cella se il pezzo che la regola cambia lo scrive la persona.
  const componi = (v, scritto) => { const [pre, , , post] = differenza(v.prima, v.dopo); return pre + scritto + post; };
  const posto = c => { const i = RL.COLONNE.indexOf(c); return i < 0 ? RL.COLONNE.length : i; };

  const gruppoDi = new WeakMap();   // voce → chiave del suo gruppo
  const raggruppa = (voci, automatico = false) => {
    const s = { decidere: [], controllare: [], forma: [], foglio: [] }, mappe = { decidere: new Map(), controllare: new Map() };
    // Il valore originale di una cella è quello che ha davanti la prima correzione; un «da decidere» mostra il valore già normalizzato.
    const originale = new Map();
    for (const v of voci) if (v.classe !== 'decidere' && !originale.has(v.cella)) originale.set(v.cella, v.prima);
    for (const v of voci) {
      const cat = RL.categoria(v);
      // `automatico`: anche le correzioni di contenuto si fanno da sole e stanno con quelle di forma, in «Correzioni apportate».
      if (cat === 'forma' || (automatico && cat === 'conferma')) { s.forma.push(v); continue; }
      if (cat === 'foglio') { s.foglio.push(v); continue; }
      const sez = cat === 'conferma' ? 'controllare' : 'decidere';
      const [, via, nuovo] = sez === 'controllare' ? differenza(v.prima, v.dopo) : [0, '', ''];
      const prima = sez === 'decidere' ? (originale.get(v.cella) ?? v.prima) : v.prima;
      const chiave = sez === 'controllare' ? [v.colonna, v.tipo, via, nuovo].join(SEP) : [v.colonna, prima].join(SEP);
      let g = mappe[sez].get(chiave);
      if (!g) { g = { chiave, tipo: sez === 'controllare' ? 'contenuto' : 'decidere', colonna: v.colonna, via, nuovo, prima, voci: [] }; mappe[sez].set(chiave, g); s[sez].push(g); }
      g.voci.push(v); gruppoDi.set(v, chiave);
    }
    for (const k of ['decidere', 'controllare']) s[k] = s[k].map((g, i) => [g, i]).sort((a, b) => posto(a[0].colonna) - posto(b[0].colonna) || a[1] - b[1]).map(x => x[0]);
    return s;
  };

  // Chi ha scritto il testo di una cella: `dec.chi` (cella → chiave del gruppo). Serve solo alla pagina: chi esporta usa `pura(dec)`.
  const pura = dec => ({ passi: dec.passi, mano: dec.mano });
  const con = (nuova, chi) => ({ ...nuova, chi });
  const scritta = (v, dec) => dec.mano[v.cella] !== undefined;
  const dAltri = (v, dec) => scritta(v, dec) && dec.chi?.[v.cella] !== undefined && dec.chi[v.cella] !== gruppoDi.get(v);

  const posVoce = (v, dec) => {
    if (scritta(v, dec)) {
      if (!dAltri(v, dec)) return 'scrivo';
      const d = dec.passi[v.id];   // la cella ha il testo scritto in un altro gruppo: qui conta solo se la persona ha scelto
      return d === 'applica' ? 'applica' : d === 'respingi' ? 'lascia' : 'altrove';
    }
    const d = dec.passi[v.id];
    return d === 'applica' ? 'applica' : d === 'respingi' ? 'lascia' : null;
  };
  const aperta = p => p === null || p === 'altrove';
  const ORDINE = ['applica', 'lascia', 'scrivo'];
  const posizione = (g, dec) => {
    const p = g.voci.map(v => posVoce(v, dec));
    if (p.some(aperta)) return { pos: null, guardato: false, eccezioni: 0 };
    const n = Object.fromEntries(ORDINE.map(k => [k, p.filter(x => x === k).length])), tipi = ORDINE.filter(k => n[k]);
    if (tipi.length === 1) return { pos: tipi[0], guardato: true, eccezioni: 0 };
    const maggiore = tipi.reduce((a, b) => n[b] > n[a] ? b : a);
    return { pos: 'misto', guardato: true, eccezioni: p.length - n[maggiore] };
  };
  // Quante celle già decise a parte il cambio di posizione le farebbe perdere (per chiedere conferma).
  const eccezioniPer = (g, dec, pos) => {
    const intero = posizione(g, dec);
    if (intero.guardato) return intero.eccezioni;
    return g.voci.filter(v => { const p = posVoce(v, dec); return !aperta(p) && p !== pos && p !== 'scrivo'; }).length;
  };

  const scegli = (dec, g, pos, solo) => {
    const v = solo ?? g.voci, chi = { ...(dec.chi ?? {}) };
    // Il testo scritto in un altro gruppo resta: vince sulla regola e non si cancella da qui.
    const propri = v.filter(y => !dAltri(y, dec));
    let d = propri.reduce((x, y) => { delete chi[y.cella]; return RS.togliMano(x, y.cella); }, dec);
    return con(RS.imposta(d, v.map(y => y.id), pos === 'applica' ? 'applica' : 'respingi'), chi);
  };
  const scrivi = (dec, g, testo) => {
    let d = dec; const chi = { ...(dec.chi ?? {}) };
    for (const v of g.voci) { d = RS.imposta(RS.scrivi(d, v.cella, g.tipo === 'contenuto' ? componi(v, testo) : testo), [v.id], 'azzera'); chi[v.cella] = g.chiave; }
    return con(d, chi);
  };
  const eccezione = (dec, v) => scegli(dec, null, 'lascia', [v]);

  const daApplicare = (sez, dec) => sez.controllare.filter(g => !posizione(g, dec).guardato).flatMap(g => g.voci.filter(v => aperta(posVoce(v, dec))));
  const restanti = (sez, dec) => ({
    gruppi: sez.controllare.filter(g => !posizione(g, dec).guardato).length,
    celle: new Set(daApplicare(sez, dec).map(v => v.cella)).size,
  });
  const aTutti = (dec, sez) => { const v = daApplicare(sez, dec); return con(RS.imposta(dec, v.map(x => x.id), 'applica'), dec.chi ?? {}); };

  const conti = (sez, dec) => {
    const c = { regola: 0, comera: 0, scritte: 0, daGuardare: 0, daDecidere: 0, forma: sez.forma.length };
    for (const g of [...sez.decidere, ...sez.controllare]) {
      for (const v of g.voci) { const p = posVoce(v, dec); if (p === 'applica') c.regola++; else if (p === 'lascia') c.comera++; else if (p === 'scrivo') c.scritte++; }
      if (!posizione(g, dec).guardato) c[g.tipo === 'decidere' ? 'daDecidere' : 'daGuardare']++;
    }
    return c;
  };
  const completo = (sez, dec) => { const c = conti(sez, dec); return c.daGuardare === 0 && c.daDecidere === 0; };

  // Il prossimo gruppo da guardare, nell'ordine della pagina (prima i da decidere); dopo l'ultimo si riparte dal primo.
  const prossimo = (sez, dec, dopo) => {
    const tutti = [...sez.decidere, ...sez.controllare], da = Math.max(-1, tutti.findIndex(g => g.chiave === dopo));
    const giro = [...tutti.slice(da + 1), ...tutti.slice(0, da + 1)];
    return giro.find(g => !posizione(g, dec).guardato) ?? null;
  };

  return { differenza, componi, raggruppa, posVoce, posizione, eccezioniPer, scegli, scrivi, eccezione, restanti, aTutti, conti, completo, prossimo, pura };
})();
