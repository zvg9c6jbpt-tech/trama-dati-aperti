// L'elenco di ciò che il foglio contiene, appena è stato letto: tutte le buste e tutte le schede, anche quelle senza correzioni
// e quelle che restano fuori (con il motivo). Chi lo usa passa l'elenco che arriva dal motore e riceve html già escapato.
const ContenutoFoglio = (() => {
  const chiaveBusta = s => `${s.busta ?? ''}|${s.bustaSuffisso}`;
  const plurale = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;

  /** `H = { esc, bollo }`: l'escape dei dati e il bollo colorato della pagina. Un foglio senza schede non ha elenco (stringa vuota). */
  function html(e, H) {
    if (!e || !e.schede || !e.schede.length) return '';
    const { esc, bollo } = H, t = e.totali;
    const per = new Map();
    for (const s of e.schede) { const k = chiaveBusta(s); if (!per.has(k)) per.set(k, []); per.get(k).push(s); }
    const righe = [];
    for (const b of e.buste) {
      const schede = per.get(chiaveBusta(b)) || [];
      const nome = b.busta === null ? '<span>Senza busta</span>' : `<span>Busta</span> <span class="dato">${esc(`${b.busta}${b.bustaSuffisso}`)}</span>`;
      const fuori = b.fuori ? ` <span class="sotto">${esc(`${b.fuori} fuori`)}</span>` : '';
      righe.push(`<tr class="fg-gruppo"><th colspan="5" scope="rowgroup">${nome} <span class="sotto">${esc(plurale(b.schede, 'scheda', 'schede'))}</span>${fuori}</th></tr>`);
      for (const s of schede) {
        righe.push(`<tr${s.fuori ? ' class="fg-fuori"' : ''}><td class="mono">${s.riga}</td><td class="mono">${esc(s.segnatura)}</td><td class="libero">${esc(s.titolo)}</td><td class="mono">${s.correzioni || ''}</td><td class="libero">${esc(s.fuori || s.nota || '')}</td></tr>`);
      }
    }
    const testata = ['Riga', 'Segnatura', 'Titolo', 'Correzioni', 'Esito'].map(h => `<th scope="col">${h}</th>`).join('');
    return `<details class="fg" id="fg-elenco" open><summary><strong>Le schede del foglio</strong></summary>
      <p class="fg-conti">${bollo('tracciata', t.buste === 1 ? 'busta' : 'buste', t.buste)} ${bollo('vidimata', t.schede === 1 ? 'scheda' : 'schede', t.schede)}${t.fuori ? ` ${bollo('respinta', 'fuori', t.fuori)}` : ''}</p>
      <div class="scroll fg-corpo"><table><thead><tr>${testata}</tr></thead><tbody>${righe.join('')}</tbody></table></div></details>`;
  }
  return { html };
})();
