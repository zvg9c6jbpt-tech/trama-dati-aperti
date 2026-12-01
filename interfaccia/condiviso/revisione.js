// La Revisione, ripensata per chi ha compilato il foglio ma non conosce il programma: una pagina sola, i cambiamenti uguali raggruppati,
// un interruttore a tre posizioni per cambiamento («Applica la regola», «Lascia com'è», «Scrivo io») e «Salva» acceso solo a lavoro finito.
// La logica dei gruppi sta in `revisione-gruppi.js`; qui si disegna la pagina. Le decisioni restano `{passi, mano}`, come le conosce il motore.
// L'app ospite fornisce, con `init(H)`, i suoi strumenti ({$, T, esc, bollo, messaggio, guarda, passo, attiva}) e, con `mostra(r, opz)`, il foglio da rivedere.
// Le decisioni vivono qui e viaggiano con «Salva il foglio corretto»; un foglio nuovo le azzera.
const Revisione = (() => {
  let $, T, esc, bollo, messaggio, guarda, passo = () => {}, attiva = () => true;
  let revisione = null;
  const RS = RevisioneStato, RG = RevisioneGruppi;
  const decisioniVuote = () => ({ passi: {}, mano: {} });
  let dec = decisioniVuote(), storia = RS.nuovaStoria(), rv = null, sez = null, perId = new Map(), spegniStato;
  const vistaNuova = () => ({ attiva: null, guida: false, aperti: new Set(), mano: null, errore: '', conferma: null, tutti: false, bozza: null, scritto: {} });
  const campoBreve = c => String(c).replace(/ o indicizzat[ei]$/, '').replace(/ o descrizione sintetica$/, '').replace(/ \(data topica\)$/, '');
  const pulisciMotivo = t => String(t ?? '').replace(/\s*\((?:D\d+[a-z]?(?:,\s*)?)+\)/g, '').trim();
  // Segnatura breve per l'elenco: da busta/fascicolo in poi («b. 2, fasc. 1»); la completa resta nel titolo.
  const segnaturaBreve = s => { const p = String(s ?? '').split(/,\s*/); const k = p.findIndex(x => /^(b|bb|busta|buste|fasc|f|ff|filza|reg|vol|n|c|cc|mazzo|cart|cartella|pacco|fascicolo|registro|volume)\b\.?/i.test(x)); return (k > 0 ? p.slice(k) : p.slice(-2)).join(', '); };
  const plurale = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;
  const celle = g => new Set(g.voci.map(v => v.cella)).size;
  // Il cambiamento in una riga: solo il pezzo che cambia, con un po' di testo attorno (le celle lunghe non si leggerebbero).
  const finestra = (a, b) => { const [pre, via, nuovo, post] = RG.differenza(a, b), P = 14; const p = pre.length > P ? `…${pre.slice(-P)}` : pre, q = post.length > P ? `${post.slice(0, P)}…` : post; return [p, via, nuovo, q]; };
  const segnato = (pre, mezzo, post, cl) => `${esc(pre)}${mezzo ? `<mark class="${cl}">${esc(mezzo)}</mark>` : ''}${esc(post)}`;
  const vuoto = t => t === '' ? '<span class="sotto">(vuoto)</span>' : t;

  /** Gli strumenti dell'app ospite. `attiva()` dice se la Revisione è la schermata in vista (per i tasti). */
  function init(H) {
    ({ $, T, esc, bollo, messaggio, guarda } = H);
    if (H.passo) passo = H.passo;
    if (H.attiva) attiva = H.attiva;
    if (!tastiCollegati) { tastiCollegati = true; collegaTasti(); }
  }
  let tastiCollegati = false;

  const bottone = b => `<button type="button" id="${esc(b.id)}"${b.classe ? ` class="${esc(b.classe)}"` : ''}${b.disabilitato ? ' disabled' : ''}${b.titolo ? ` title="${esc(b.titolo)}"` : ''}>${esc(b.testo)}</button>`;

  /**
   * Apre la Revisione di un foglio. `r` = la risposta di `normalizza` (con `voci`).
   * `opz`: `intestazione` (html già escapato, sopra il testo di spiegazione), `prima` e `dopo` (bottoni dell'app: `{id, testo, classe, titolo, disabilitato, onclick({decisioni, senzaCorrezioni})}`
   * prima e dopo i due di salvataggio), `pulito` (`{testo, titolo}` del bottone «solo correzioni sicure»), `ricomincia` (testo del bottone che chiude il foglio),
   * `dopoSalva(esito)` e `dopoAzzera()` (che cosa fare a salvataggio avvenuto e quando si chiude).
   */
  function mostra(r, opz = {}) {
    r.voci = RS.conBuste(r.voci); revisione = r;
    // Le correzioni di contenuto partono applicate, come quelle di forma: restano da decidere solo i dubbi veri.
    // `opz.controllaContenuto` (spento nell'uso normale) rimette le correzioni di contenuto tra quelle da guardare una a una.
    const automatico = !opz.controllaContenuto;
    dec = { passi: automatico ? Object.fromEntries(r.voci.filter(v => v.classe === 'contenuto').map(v => [v.id, 'applica'])) : {}, mano: {} }; storia = RS.nuovaStoria(); rv = vistaNuova(); passo(2);
    sez = RG.raggruppa(r.voci, automatico); [...sez.decidere, ...sez.controllare].forEach((g, i) => { g.id = `g${i}`; });
    $('p-foglio').hidden = true; const p = $('p-revisione'); p.hidden = false; p.classList.add('revisione');
    perId = new Map(r.voci.map(v => [v.id, v]));
    const pulito = opz.pulito ?? { testo: 'Scarica file normalizzato, senza importare', titolo: 'Salva il foglio con tutte le correzioni proposte già applicate, senza importare' };
    const extra = [...(opz.prima ?? []), ...(opz.dopo ?? [])];
    p.innerHTML = `
      ${opz.intestazione ?? ''}
      <div class="r-testa">
        <div><h2 id="r-titolo">Controlla i cambiamenti</h2>
          <p id="r-spiega" class="r-spiega">Il programma ha confrontato il tuo foglio con le regole comuni a tutti i ricercatori. Qui vedi cosa cambierebbe. Per ogni cambiamento scegli se applicare la regola o lasciare le cose come stanno.</p></div>
        <button type="button" id="r-guida">Comincia dal primo</button>
      </div>
      <div id="r-elenco" class="r-elenco" aria-label="Cambiamenti"></div>
      <div class="r-barra">
        <div class="r-conti"><span id="r-mancano" class="r-mancano" role="status" aria-live="polite"></span><span id="r-nota"></span><span id="r-stato" class="r-stato" role="status" aria-live="polite"></span></div>
        <div id="r-conferma-tutti" class="r-conferma-tutti" hidden></div>
        <div class="r-pulsanti">
          <button type="button" id="r-tutti" class="secondario" hidden></button>
          ${(opz.prima ?? []).map(bottone).join('')}
          <button type="button" id="scarica-pulito" class="secondario" title="${esc(pulito.titolo)}">${esc(pulito.testo)}</button>
          <button type="button" id="esporta">Salva il foglio corretto</button>
          ${(opz.dopo ?? []).map(bottone).join('')}
          <button type="button" id="ricomincia" class="link">${esc(opz.ricomincia ?? 'Scegli un altro foglio')}</button>
        </div>
      </div>`;
    for (const k of ['r-fuori', 'r-colonne']) if ($(k)) $(k).onclick = () => { const e = $(k + '-elenco'); e.hidden = !e.hidden; $(k).setAttribute('aria-expanded', String(!e.hidden)); };
    $('r-guida').onclick = () => { rv.guida = true; vaiA(RG.prossimo(sez, dec)); };
    $('r-elenco').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      const li = b.closest('li[data-gruppo]'), g = li && gruppoDi(li.dataset.gruppo);
      if (b.dataset.pos && g) return sceglie(g, b.dataset.pos);
      if (b.classList.contains('r-gr-celle') && g) { rv.aperti.has(g.id) ? rv.aperti.delete(g.id) : rv.aperti.add(g.id); return aggiorna(); }
      if (b.dataset.az && g) return azione(g, b.dataset.az, b.dataset.voce);
    };
    $('r-elenco').oninput = e => { if (e.target.id === 'r-mano-testo') rv.bozza = e.target.value; };
    $('r-tutti').onclick = () => { rv.tutti = true; aggiorna(); $('r-tutti-si')?.focus(); };
    $('r-conferma-tutti').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'r-tutti-si') { cambia(RG.aTutti(dec, sez)); statoBasso('Regola applicata a tutti i restanti', true); }
      rv.tutti = false; aggiorna(); $('r-tutti')?.focus();
    };
    for (const b of extra) $(b.id).onclick = guarda(() => b.onclick({
      decisioni: RG.pura(dec),
      // «Com'è»: nessuna correzione applicata, nemmeno le sicure; le scelte a mano non contano.
      senzaCorrezioni: { passi: Object.fromEntries(r.voci.filter(RS.spuntabile).map(v => [v.id, 'respingi'])), mano: {} },
    }));
    const salva = guarda(async d => {
      const e = await T.esporta(d); if (!e) return;
      const f = e.file ?? e, n = (e.avvisi?.nonScattate ?? 0) + (e.avvisi?.diverse ?? 0);
      const avviso = n ? ` Attenzione: ${n} correzioni accettate non sono uscite come nell'elenco, perché dipendevano da una che hai respinto: le trovi nel foglio «Da correggere».` : '';
      const consegna = typeof e.modifiche === 'number' ? ` ${RevisioneStato.messaggioConsegna(e.modifiche, e.daCorreggere)}` : '';
      messaggio(`Foglio salvato: ${f}.${consegna}${avviso}`, !!n, !!consegna); statoBasso(`Foglio salvato: ${f.split(/[\\/]/).pop()}.${avviso}`);
      opz.dopoSalva?.(e);
    });
    $('esporta').onclick = () => salva(RG.pura(dec));
    // Il foglio già corretto: tutte le proposte del programma applicate; restano fuori solo i dubbi e ciò che manca (stanno in «Da correggere»).
    $('scarica-pulito').onclick = () => salva({ passi: Object.fromEntries(r.voci.filter(RS.spuntabile).map(v => [v.id, 'applica'])), mano: {} });
    $('ricomincia').onclick = () => {
      if ((Object.keys(dec.passi).length || Object.keys(dec.mano).length) && !confirm('Chiudere il foglio? Le decisioni prese finora andranno perse.')) return;
      azzera(); opz.dopoAzzera?.();
    };
    aggiorna();
    $('r-titolo').scrollIntoView({ block: 'start' });   // si apre sui cambiamenti, non sull'elenco delle schede che li precede
  }

  /** Chiude la Revisione e rimette la schermata del foglio; le decisioni si perdono. */
  function azzera() {
    revisione = null; rv = null; sez = null; dec = decisioniVuote(); storia = RS.nuovaStoria(); passo(1);
    const p = $('p-revisione'); p.hidden = true; p.classList.remove('revisione'); p.innerHTML = '';
    $('p-foglio').hidden = false; messaggio('');
  }
  /** Le decisioni prese finora (per chi importa o salva da fuori). */
  const decisioni = () => RG.pura(dec);

  const tuttiGruppi = () => [...sez.decidere, ...sez.controllare];
  const gruppoDi = id => tuttiGruppi().find(g => g.id === id);

  // ── Disegno ──
  const PAROLE = { applica: 'Regola applicata', lascia: 'Lasciata com\'era (scelta tua)', scrivo: 'Scritta da te', altrove: 'Da guardare' };
  const NOMI = { applica: 'Applica la regola', lascia: 'Lascia com\'è', scrivo: 'Scrivo io' };
  function statoGruppo(g) {
    const p = RG.posizione(g, dec);
    if (p.pos === null) return { chiave: 'attesa', testo: g.tipo === 'decidere' ? 'Da decidere' : 'Da guardare' };
    if (p.pos !== 'misto') return { chiave: p.pos, testo: PAROLE[p.pos] };
    const n = k => g.voci.filter(v => RG.posVoce(v, dec) === k).length;
    const parti = [n('applica') && `${n('applica')} con la regola`, n('lascia') && `${n('lascia')} com'è`, n('scrivo') && `${n('scrivo')} scritte da te`].filter(Boolean);
    return { chiave: 'misto', testo: parti.join(', ') };
  }
  function cambioGruppo(g) {
    const v = g.voci[0];
    if (g.tipo === 'decidere') return `<p class="r-gr-riga"><span class="r-et">Nel tuo foglio</span><span class="testo r-gr-prima">${vuoto(esc(g.prima))}</span></p>`;
    const [p, via, nuovo, q] = finestra(v.prima, v.dopo);
    return `<p class="r-gr-riga"><span class="r-et">Nel tuo foglio</span><span class="testo r-gr-prima">${vuoto(segnato(p, via, q, 'via'))}</span></p><p class="r-gr-riga"><span class="r-et">La regola propone</span><span class="testo r-gr-dopo">${vuoto(segnato(p, nuovo, q, 'nuovo'))}</span></p>`;
  }
  function righeCelle(g) {
    return `<ul class="r-gr-lista">${g.voci.map(v => {
      const k = RG.posVoce(v, dec), sc = dec.mano[v.cella], propria = k === 'scrivo';
      const [a, b] = g.tipo === 'decidere' ? [g.prima, sc ?? null] : [v.prima, sc ?? v.dopo];   // dove c'è un testo scritto, è quello che esce nel foglio
      const dopo = b === null ? '<span class="sotto">(da decidere)</span>' : vuoto(esc(b));
      const nota = sc !== undefined && !propria ? 'Esce il testo che hai scritto in un altro cambiamento' : k ? PAROLE[k] : 'Da guardare';
      const pulsante = g.tipo === 'contenuto' && k !== 'lascia' && sc === undefined ? `<button type="button" class="link" data-az="eccezione" data-voce="${esc(v.id)}">Lascia com'è</button>` : '';
      return `<li data-voce="${esc(v.id)}"><span class="et" title="${esc(v.segnatura)}">${esc(segnaturaBreve(v.segnatura) || 'riga ' + v.riga)}</span><span class="testo">${vuoto(esc(a))}</span><span aria-hidden="true">→</span><span class="testo">${dopo}</span><span class="r-gr-cella-stato">${esc(nota)}</span>${pulsante}</li>`;
    }).join('')}</ul>`;
  }
  function righeGruppo(g) {
    const st = statoGruppo(g), p = RG.posizione(g, dec), v = g.voci[0], aperto = rv.aperti.has(g.id), n = celle(g);
    const bott = (g.tipo === 'decidere' ? ['scrivo', 'lascia'] : ['applica', 'lascia', 'scrivo'])
      .map(k => `<button type="button" class="r-sw-b r-sw-${k}" data-pos="${k}" aria-pressed="${p.pos === k}">${NOMI[k]}</button>`).join('');
    const conf = rv.conferma?.chiave === g.chiave ? `<p class="r-gr-conferma" role="alert">${esc(`Hai già deciso ${plurale(rv.conferma.n, 'cella', 'celle')} in modo diverso: cambiando, vale per tutte.`)} <button type="button" data-az="conferma-si">Sì, vale per tutte</button> <button type="button" class="secondario" data-az="conferma-no">No, lascio com'è</button></p>` : '';
    const scrive = rv.mano === g.id ? `<div class="r-gr-mano"><label>${g.tipo === 'decidere' ? 'Testo della cella' : 'Al posto del pezzo che cambia'}<textarea id="r-mano-testo" rows="2">${esc(rv.bozza ?? rv.scritto[g.chiave] ?? (g.tipo === 'decidere' ? (dec.mano[v.cella] ?? g.prima) : g.nuovo))}</textarea></label>${rv.errore ? `<p class="errore" role="alert">${esc(rv.errore)}</p>` : ''}<div class="r-azioni"><button type="button" data-az="mano-ok">Scrivo questo</button><button type="button" class="secondario" data-az="mano-no">Annulla</button></div></div>` : '';
    return `<li class="r-gr stato-${st.chiave}${g.id === rv.attiva ? ' attiva' : ''}" data-gruppo="${g.id}">
      <div class="r-gr-testa"><span class="r-gr-colonna dato" title="${esc(g.colonna)}">${esc(campoBreve(g.colonna))}</span><span class="r-gr-n">${plurale(n, 'cella', 'celle')}</span></div>
      ${cambioGruppo(g)}
      <p class="r-gr-riga r-gr-perche"><span class="r-et">Perché</span><span>${esc(pulisciMotivo(v.motivo))}</span></p>
      <div class="r-sw" role="group" aria-label="Che cosa fare con questo cambiamento">${bott}</div>
      <p class="r-gr-stato esito-${st.chiave}">${esc(st.testo)}</p>
      ${conf}${scrive}
      <button type="button" class="link r-gr-celle" aria-expanded="${aperto}">${aperto ? 'Nascondi le celle' : n === 1 ? 'Vedi la cella' : `Vedi le ${n} celle`}</button>
      ${aperto ? righeCelle(g) : ''}
    </li>`;
  }
  function sezione(id, titolo, spiega, gruppi) {
    if (!gruppi.length) return '';
    return `<section id="${id}" class="r-sez"><h3>${esc(titolo)} <span class="r-sez-n">${gruppi.length}</span></h3><p class="r-sez-spiega">${esc(spiega)}</p><ul class="r-gruppi-lista">${gruppi.map(righeGruppo).join('')}</ul></section>`;
  }
  function disegnaElenco() {
    const el = $('r-elenco'), a = document.activeElement;
    let foco = null;
    if (el.contains(a)) {
      const li = a.closest('li[data-gruppo]'), pre = li ? `li[data-gruppo="${li.dataset.gruppo}"] ` : '';
      foco = a.id === 'r-mano-testo' ? '#r-mano-testo' : a.dataset.pos ? `${pre}[data-pos="${a.dataset.pos}"]` : a.dataset.az ? `${pre}[data-az="${a.dataset.az}"]${a.dataset.voce ? `[data-voce="${a.dataset.voce.replace(/["\\]/g, '\\$&')}"]` : ''}` : a.classList.contains('r-gr-celle') ? `${pre}.r-gr-celle` : null;
    }
    const forma = RS.tipi(sez.forma), fuori = sez.foglio;
    el.innerHTML =
      sezione('r-s-decidere', 'Da decidere', 'Il programma ha trovato un dubbio, di solito su un nome, e non vuole indovinare. Scrivi tu la forma giusta oppure lascia la cella com\'è.', sez.decidere)
      + sezione('r-s-controllare', 'Da controllare', 'La regola propone di cambiare questi testi.', sez.controllare)
      + (sez.forma.length ? `<details id="r-s-forma" class="r-sez r-sez-ripiegata"><summary>Correzioni apportate <span class="r-sez-n">${sez.forma.length}</span></summary><p class="r-sez-spiega">Il programma le ha già fatte da sole: spazi, maiuscole, punteggiatura, forma dei luoghi, santi e simili. Le ritrovi una per una nel foglio «Registro modifiche» del file salvato.</p><ul class="r-forma-lista">${forma.map(f => `<li><span>${esc(f.nome)}</span><b>${f.n}</b></li>`).join('')}</ul></details>` : '')
      + (fuori.length ? `<details id="r-s-foglio" class="r-sez r-sez-ripiegata"><summary>Da correggere nel tuo foglio <span class="r-sez-n">${fuori.length}</span></summary><p class="r-sez-spiega">Qui non si possono sistemare: li trovi nel foglio «Da correggere» del file salvato.</p><ul class="r-foglio-lista">${fuori.map(v => `<li><span class="et" title="${esc(v.segnatura)}">${esc(segnaturaBreve(v.segnatura) || 'riga ' + v.riga)}</span><span class="r-gr-colonna dato">${esc(campoBreve(v.colonna))}</span><span class="testo">${vuoto(esc(v.prima))}</span><span class="sotto">${esc(pulisciMotivo(v.motivo))}</span></li>`).join('')}</ul></details>` : '')
      || '<p class="vuoto">Non c\'è niente da controllare.</p>';
    if (foco) el.querySelector(foco)?.focus({ preventScroll: true });
  }
  const mancano = c => {
    const g = plurale(c.daGuardare, 'cambiamento', 'cambiamenti'), d = plurale(c.daDecidere, 'cambiamento', 'cambiamenti');
    if (c.daGuardare && c.daDecidere) return `Mancano ${g} da guardare e ${c.daDecidere} da decidere.`;
    if (c.daGuardare) return `${c.daGuardare === 1 ? 'Manca' : 'Mancano'} ${g} da guardare.`;
    return `${c.daDecidere === 1 ? 'Manca' : 'Mancano'} ${d} da decidere.`;
  };
  function disegnaBarra() {
    const c = RG.conti(sez, dec), finito = RG.completo(sez, dec), rest = RG.restanti(sez, dec), nessuno = !sez.decidere.length && !sez.controllare.length;
    $('r-mancano').textContent = nessuno ? 'Non c\'è niente da controllare.'
      : finito ? `Hai guardato tutto. Regola applicata in ${plurale(c.regola, 'cella', 'celle')}, lasciate come stavano ${c.comera}, scritte da te ${c.scritte}.` : mancano(c);
    $('esporta').disabled = !finito;
    $('r-guida').hidden = finito;
    const t = $('r-tutti'); t.hidden = rest.gruppi === 0; t.textContent = `Va bene a tutti i restanti (${rest.gruppi})`;
    const cf = $('r-conferma-tutti'); cf.hidden = !rv.tutti || rest.gruppi === 0;
    cf.innerHTML = cf.hidden ? '' : `<p>${esc(rest.gruppi === 1 ? `Applichi la regola a 1 cambiamento che non hai ancora guardato? Riguarda ${plurale(rest.celle, 'cella', 'celle')}.` : `Applichi la regola ai ${rest.gruppi} cambiamenti che non hai ancora guardato? Riguardano ${plurale(rest.celle, 'cella', 'celle')}.`)}</p><button type="button" id="r-tutti-si">Sì, applica</button> <button type="button" id="r-tutti-no" class="secondario">No, torno indietro</button>`;
    // Le schede a cui manca un campo fondamentale non sono cambiamenti: stanno a parte, ma finiscono in «Da correggere».
    const m = revisione.mancanze ?? 0;
    $('r-nota').textContent = m > 0 ? `${m} ${m === 1 ? 'campo fondamentale vuoto' : 'campi fondamentali vuoti'}, da compilare nel tuo foglio` : '';
  }
  function aggiorna() { disegnaElenco(); disegnaBarra(); }

  // ── Scelte ──
  const cambia = nuove => { storia.salva(dec); dec = nuove; };
  function vaiA(g) {
    if (!g) { rv.guida = false; rv.attiva = null; aggiorna(); return; }
    rv.attiva = g.id; aggiorna();
    const li = $('r-elenco').querySelector(`li[data-gruppo="${g.id}"]`);
    li?.scrollIntoView({ block: 'center' }); li?.querySelector('[data-pos]')?.focus({ preventScroll: true });
  }
  // Dopo una scelta: nella visita guidata si passa al prossimo da guardare, altrimenti si resta dove si è.
  function dopoScelta(g) { if (rv.guida) { const n = RG.prossimo(sez, dec, g.chiave); if (n) return vaiA(n); rv.guida = false; } rv.attiva = g.id; aggiorna(); }
  function sceglie(g, pos) {
    rv.attiva = g.id; rv.errore = '';
    if (pos === 'scrivo') { rv.mano = rv.mano === g.id ? null : g.id; rv.bozza = null; rv.conferma = null; aggiorna(); return void $('r-mano-testo')?.focus(); }
    rv.mano = null;
    const n = RG.eccezioniPer(g, dec, pos);
    if (n > 0 && rv.conferma?.chiave !== g.chiave) { rv.conferma = { chiave: g.chiave, pos, n }; return aggiorna(); }
    rv.conferma = null; cambia(RG.scegli(dec, g, pos)); dopoScelta(g);
  }
  function azione(g, az, idVoce) {
    if (az === 'conferma-no') { rv.conferma = null; return aggiorna(); }
    if (az === 'conferma-si') { const pos = rv.conferma.pos; rv.conferma = null; cambia(RG.scegli(dec, g, pos)); return dopoScelta(g); }
    if (az === 'eccezione') { cambia(RG.eccezione(dec, perId.get(idVoce))); rv.attiva = g.id; return aggiorna(); }
    if (az === 'mano-no') { rv.mano = null; rv.bozza = null; rv.errore = ''; return aggiorna(); }
    if (az === 'mano-ok') {
      let nuove; try { nuove = RG.scrivi(dec, g, $('r-mano-testo').value); } catch (e) { rv.errore = e.message; aggiorna(); $('r-mano-testo')?.focus(); return; }
      rv.scritto[g.chiave] = $('r-mano-testo').value; cambia(nuove); rv.mano = null; rv.bozza = null; rv.errore = ''; return dopoScelta(g);
    }
  }
  function muovi(d) {
    const tutti = tuttiGruppi(); if (!tutti.length) return;
    const i = tutti.findIndex(g => g.id === rv.attiva), n = i < 0 ? (d > 0 ? 0 : tutti.length - 1) : Math.min(tutti.length - 1, Math.max(0, i + d));
    vaiA(tutti[n]);
  }
  // Riga di stato della barra: si spegne dopo 5 secondi; i conteggi restano.
  function statoBasso(t, annullabile) {
    const s = $('r-stato'); if (!s) return; clearTimeout(spegniStato);
    s.innerHTML = t ? `${esc(t)}${annullabile ? ' <button type="button" class="link">Annulla</button>' : ''}` : '';
    s.querySelector('button')?.addEventListener('click', annulla);
    if (t) spegniStato = setTimeout(() => { s.innerHTML = ''; }, 5000);
  }
  function annulla() {
    const prima = storia.annulla();
    if (!prima) return statoBasso('Niente da annullare');
    dec = prima; rv.conferma = null; rv.tutti = false; aggiorna(); statoBasso('Ultima azione annullata');
  }
  function collegaTasti() {
    document.addEventListener('keydown', e => {
      if (!attiva() || !rv || !$('r-elenco') || $('p-revisione').hidden) return;
      const a = document.activeElement, scrive = (/^(INPUT|TEXTAREA|SELECT)$/.test(a?.tagName) && a.type !== 'checkbox') || a?.isContentEditable;
      if (scrive) return;
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && k === 'z') { e.preventDefault(); annulla(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (k === 'arrowdown' || k === 'arrowup') { e.preventDefault(); muovi(k === 'arrowdown' ? 1 : -1); }
    });
  }

  return { init, mostra, azzera, decisioni, stato: statoBasso };
})();
