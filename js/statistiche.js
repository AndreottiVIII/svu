// ===== Le statistiche: la custodia arriva al voto più basso, la cassetta esce fino al più alto =====
(function () {
  'use strict';
  const { el, punti, giorno, GAY, bollino, nomeMvp } = Pezzi;
  const volte = k => (k === 1 ? 'una volta' : k + ' volte');
  // stesso MVP anche se scritto con maiuscole o attore diversi
  const chiaveMvp = t => nomeMvp(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() || t;
  const numero = x => x.toLocaleString('it-IT', { maximumFractionDigits: 1 });
  // una custodia diversa per ogni mese di messa in onda
  const mesi = [...new Set(PUNTATE.map(p => p.data.slice(0, 7)))], CUSTODIE = [1, 0, 3, 4, 2, 5, 6, 7];
  const custodia = p => CUSTODIE[mesi.indexOf(p.data.slice(0, 7)) % 8];

  // stanghette a pennarello, a gruppi di cinque
  function segni(n) {
    const gruppi = Math.ceil(n / 5) || 1; let s = '';
    for (let g = 0; g < gruppi; g++) {
      const q = Math.min(5, n - g * 5), w = Math.min(q, 4) * 9, x0 = g * 50;
      for (let i = 0; i < Math.min(q, 4); i++) { const x = x0 + 22 - w / 2 + 4 + i * 9, k = (i * 7 + q * 3) % 5 - 2; s += `<path d="M${x + k * .5} 3Q${x + k * .4 + 1} 17 ${x - k * .5} ${31 - Math.abs(k)}"/>`; }
      if (q > 4) s += `<path d="M${x0} 25Q${x0 + 20} 18 ${x0 + 44} 7"/>`;
    }
    const t = document.createElement('span'); t.className = 'segni';
    t.innerHTML = `<svg viewBox="0 0 ${gruppi * 50 - 6} 34" fill="none" stroke="#0c0c0e" stroke-width="3.4" stroke-linecap="round" aria-hidden="true">${s}</svg>`;
    return t;
  }

  function statistiche({ largo, ordine = 'onda', scelta = null, ricorda }) {
    const N = Archivio.nomi(), per = new Map(Archivio.confronto().map(r => [r.id, r]));
    const P = PUNTATE.filter(p => per.has(p.id)).map(p => {
      const { a, b } = per.get(p.id), alto = Math.max(a.voto, b.voto), basso = Math.min(a.voto, b.voto);
      const ga = a.gay, gb = b.gay, noti = [ga, gb].filter(Boolean);
      // gay tracker: se le due risposte non coincidono si dice, non si sceglie
      const gay = !noti.length ? null : new Set(noti).size > 1 ? 'diverso' : noti[0];
      return { ...p, a, b, alto, basso, q: alto - basso, m: (a.voto + b.voto) / 2, chi: a.voto > b.voto ? 'A' : b.voto > a.voto ? 'B' : '', cose: a.niente.length + b.niente.length, gay };
    });
    const fuori = PUNTATE.filter(p => !per.has(p.id));
    const n = P.length, somma = f => P.reduce((t, p) => t + f(p), 0), cima = f => P.reduce((x, y) => (f(y) > f(x) ? y : x));
    const conto = chi => PUNTATE.filter(p => (chi === Archivio.io() ? Archivio.mia(p.id).consegnato : Archivio.altra(p.id).haVotato)).length;

    const testo = [];
    if (!n) testo.push(el('h1', {}, 'Qui si vedrà quanto litighiamo'),
      el('p', {}, `Una cassetta esce dalla scatola quando ha il voto di tutti e due. Per ora ${N.a} ne ha votate ${conto('a')}, ${N.b} ${conto('b')}, e nessuna è in comune.`));
    else {
      const ma = numero(somma(p => p.a.voto) / n), mb = numero(somma(p => p.b.voto) / n);
      testo.push(el('h1', {}, 'Più sporge la cassetta, più abbiamo litigato'),
        el('p', {}, 'Ogni custodia arriva al voto più basso dei due, la cassetta esce fino al più alto. ',
          n < 3 ? `Per ora ${n === 1 ? "c'è una sola puntata votata" : 'ci sono due puntate votate'} da tutti e due: per le medie è presto.`
            : ma === mb ? `In media diamo lo stesso voto: ${ma}.` : `In media ${N.a} dà ${ma}, ${N.b} ${mb}.`),
        el('p', { class: 'chiave' }, el('span', {}, el('i', { class: 'tacca A' }), `${N.a} ha dato di più`), el('span', {}, el('i', { class: 'tacca B' }), `${N.b} ha dato di più`)));
    }

    // la puntata scelta
    const scheda = el('section', { class: 'scelta', 'aria-live': 'polite', 'aria-label': 'Puntata scelta', hidden: true });
    const cima3 = n >= 3 ? cima(p => p.q) : null;
    function scegli(p) {
      scelta = p.id; ricorda({ scelta });
      for (const x of P) x.b_.setAttribute('aria-pressed', String(x === p));
      const chi = p.q ? `${p.a.voto > p.b.voto ? N.a : N.b} ha dato ${punti(p.q)} in più` : 'Stesso voto';
      scheda.hidden = false;
      scheda.replaceChildren(
        el('div', { class: 'banda' }, el('span', {}, 'Puntata ' + p.numero), largo ? el('span', {}, 'In TV il ' + giorno(p.data)) : el('button', { type: 'button', class: 'chiudi', 'aria-label': 'Chiudi', onclick: () => { scheda.hidden = true; scelta = null; ricorda({ scelta }); for (const x of P) x.b_.setAttribute('aria-pressed', 'false'); } }, '×')),
        el('h2', {}, p.titolo),
        el('div', { class: 'voti' }, el('span', {}, N.a, el('b', { class: 'a' }, String(p.a.voto))), el('span', {}, N.b, el('b', { class: 'b' }, String(p.b.voto))), el('span', { class: 'che' }, chi)),
        el('div', { class: 'giu' }, largo ? el('span', {}, `Non si può più dire niente: ${p.cose === 1 ? '1 cosa' : p.cose ? p.cose + ' cose' : '0 cose'}. Gay tracker: ${{ no: "non c'è", si: "c'è", male: "c'è, ma detto come non si direbbe più", diverso: 'risposte diverse' }[p.gay] || 'nessuna risposta'}.`) : null,
          el('a', { href: '#/' + p.id }, 'Apri la cassetta')));
    }

    // la fila
    const fila = el('div', { class: 'fila' });
    for (const p of P) {
      p.b_ = el('button', { type: 'button', class: 'pezzo ' + p.chi, 'aria-pressed': 'false', 'aria-label': `${p.numero}, ${p.titolo}: ${N.a} ${p.a.voto}, ${N.b} ${p.b.voto}`, stile: { '--alto': p.alto, '--basso': p.basso, '--c': custodia(p) }, onclick: () => scegli(p) },
        el('span', { class: 'nera' }, el('i'), p.q >= 6 ? el('b', {}, String(p.q)) : null), el('span', { class: 'custodia' }), el('span', { class: 'titolo' }, p.titolo), el('span', { class: 'num' }, String(p.numero)));
      if (largo) p.b_.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') scegli(p); });
      fila.append(p.b_);
    }
    const scaffale = el('div', { class: 'scaffale' + (n ? '' : ' vuoto'), stile: { '--n': largo ? 22 : n } });
    if (n) for (const v of [0, 25, 50, 75, 100]) scaffale.append(el('div', { class: 'linea' + (v ? '' : ' zero'), stile: { '--v': v } }, el('b', {}, String(v))));
    scaffale.append(fila);

    // sul cartone: segni e gay tracker
    const ncose = somma(p => p.cose), con = P.filter(p => p.cose).length;
    const G = k => P.filter(p => p.gay === k).length, ngay = P.filter(p => [p.a.gay, p.b.gay].some(Boolean) && ![p.a.gay, p.b.gay].includes('no')).length; // c'è: nessuno dei due ha detto di no
    const su = k => (k === 1 ? '1 puntata' : k + ' puntate');
    const tCose = [el('b', {}, 'Non si può più dire niente'), ncose ? `: ${ncose === 1 ? '1 cosa' : ncose + ' cose'} in ${su(con)} su ${n}` : ': ancora nessun appunto'];
    const tGay = [el('b', {}, 'Gay tracker'), `: c'è in ${su(ngay)} su ${n}`, G('male') ? `, ${G('male') === 1 ? 'una volta' : G('male') + ' volte'} detto come non si direbbe più (ahi)` : '', G('diverso') ? `. ${G('diverso') === 1 ? 'Una volta' : G('diverso') + ' volte'} abbiamo risposto cose diverse (?)` : ''];
    const targhetta = p => (p.gay === 'si' ? el('span', { class: 'gay si' }, "c'è") : p.gay === 'male' ? el('span', { class: 'gay male' }, 'ahi') : p.gay === 'diverso' ? el('span', { class: 'gay diverso' }, '?') : null);
    const davanti = el('div', { class: 'davanti' });
    const sotto = [], capiMese = el('h3', { class: 'r1' });
    if (largo && n) {
      davanti.append(capiMese, el('hr', { class: 'h1' }), el('h3', { class: 'r2' }, ...tCose), el('hr', { class: 'h2' }), el('h3', { class: 'r3' }, ...tGay));
      for (const p of PUNTATE) {
        const d = P.find(x => x.id === p.id), s = el('div', { class: 'colonna' }, el('span', { class: 'mese' }), d && d.cose ? segni(d.cose) : null, d ? targhetta(d) : null);
        davanti.append(s); sotto.push([d || p, s]);
        if (!d) { const c = el('a', { class: 'cima', href: '#/' + p.id, 'aria-label': `${p.numero}, ${p.titolo}: ancora nella scatola`, stile: { '--c': custodia(p) } }); fila.append(c); p.cima_ = c; }
      }
    } else if (n) {
      const griglia = (cosa, classe) => el('div', { class: 'griglia ' + classe }, P.map(d => el('span', { class: 'casella' }, el('small', {}, String(d.numero)), cosa(d))));
      davanti.append(el('h3', {}, ...tCose)); if (ncose) davanti.append(griglia(d => (d.cose > 5 ? el('b', { class: 'tanti' }, String(d.cose)) : d.cose ? segni(d.cose) : null), 'g1'));
      davanti.append(el('hr'), el('h3', {}, ...tGay)); if (ngay || G('diverso')) davanti.append(griglia(targhetta, 'g2'));
    }
    if (fuori.length && (!largo || !n)) {
      if (n) davanti.append(el('hr'));
      davanti.append(el('h3', {}, el('b', {}, 'Ancora nella scatola'), n ? `: ${fuori.length}, manca un voto o tutti e due` : ''),
        el('div', { class: 'resto' }, fuori.map(p => el('a', { href: '#/' + p.id, 'aria-label': `${p.numero}, ${p.titolo}`, stile: { '--c': custodia(p) } }, el('b', {}, String(p.numero))))));
    }

    // annotazioni solo quando c'è davvero un confronto
    const note = [];
    if (n >= 3) {
      const alta = cima(p => p.m), bassa = cima(p => -p.m), voci = new Map();
      const segna = (p, t) => voci.set(p, [...(voci.get(p) || []), t]);
      segna(alta, 'la migliore'); segna(bassa, 'la peggiore'); if (cima3.q) segna(cima3, 'il litigio più grosso');
if (largo) for (const [p, t] of voci) { const e = el('div', { class: 'nota', stile: { '--alto': p.alto } }, t.join(', ')); scaffale.append(e); note.push([p, e]); }
      else testo.push(el('ul', { class: 'primati' }, [...voci].map(([p, t]) => el('li', {}, t.join(', ') + ': ', el('a', { href: '#/' + p.id }, p.titolo), p === cima3 ? ` (${punti(p.q)})` : ` (${numero(p.m)} di media)`))));
    }
    scaffale.append(largo ? davanti : '');

    function ordina(o) {
      ordine = o; ricorda({ ordine });
      const f = [...P].sort(o === 'voto' ? (x, y) => y.m - x.m || x.numero - y.numero : o === 'lite' ? (x, y) => y.q - x.q || x.numero - y.numero : (x, y) => x.numero - y.numero);
      const tutte = largo ? (o === 'onda' ? PUNTATE.map(p => P.find(x => x.id === p.id) || p) : [...f, ...fuori]) : f;
      let prima = '';
      tutte.forEach((p, i) => {
        for (const e of [p.b_, p.cima_]) if (e) { e.style.setProperty('--i', i); if (p.b_ && document.activeElement !== p.b_) fila.append(e); }
        const s = sotto.find(x => x[0] === p); if (!s) return;
        s[1].style.setProperty('--i', i);
        const m = p.data.slice(0, 7), t = s[1].querySelector('.mese');
        t.textContent = o !== 'onda' ? 'n. ' + p.numero : m === prima ? '' : giorno(p.data, { month: 'short' }) + (prima.slice(0, 4) !== m.slice(0, 4) ? ' ' + m.slice(0, 4) : '');
        t.classList.toggle('inizio', o === 'onda'); prima = m;
      });
      if (largo) for (const [p, e] of note) e.style.setProperty('--i', tutte.indexOf(p));
      capiMese.replaceChildren(el('b', {}, o === 'onda' ? 'Messa in onda' : 'Numero della puntata'), fuori.length ? ` (${fuori.length} ${fuori.length === 1 ? 'è ancora' : 'sono ancora'} nella scatola: manca un voto o tutti e due)` : '');
    }
    const ordini = n > 1 ? el('fieldset', { class: 'ordine', onchange: e => ordina(e.target.value) }, el('legend', {}, 'In fila per'),
      [['onda', 'messa in onda'], ['voto', 'voto'], ['lite', 'litigio']].map(([v, t]) => el('label', {}, el('input', { type: 'radio', name: 'ordine', value: v, checked: v === ordine }), t))) : null;

    // MVP: la classifica di ciascuno, con le stanghette, e quando siamo d'accordo
    function classifica(chi) {
      const m = new Map();
      for (const p of P) if (p[chi].mvp) { const k = chiaveMvp(p[chi].mvp), v = m.get(k) || { nome: nomeMvp(p[chi].mvp), n: 0 }; v.n++; m.set(k, v); }
      return [...m.values()].sort((x, y) => y.n - x.n);
    }
    function mvp() {
      const G = { a: classifica('a'), b: classifica('b') }; if (!G.a.length && !G.b.length) return null;
      const pari = P.filter(p => p.a.mvp && p.b.mvp && chiaveMvp(p.a.mvp) === chiaveMvp(p.b.mvp)), insieme = P.filter(p => p.a.mvp && p.b.mvp).length;
      const colonna = chi => {
        const g = G[chi], primi = g.filter(v => v.n === g[0].n), re = g.length && g[0].n > 1 ? primi : [];
        const dice = !g.length ? `${N[chi]} non ha ancora scelto.` : !re.length ? `${N[chi]}: per ora nessuno più di una volta.` : re.length === 1 ? `${N[chi]} ha scelto più spesso ${re[0].nome}, ${volte(re[0].n)}.` : `${N[chi]}: primi alla pari, ${volte(re[0].n)}.`;
        return el('div', { class: 'di' }, re.length === 1 ? bollino(re[0].nome, chi) : null, el('div', {}, el('h3', {}, dice),
          el('ul', {}, g.slice(0, 5).map(v => el('li', {}, el('span', { class: chi }, v.nome), segni(v.n), el('span', { class: 'sr' }, volte(v.n))))), g.length > 5 ? el('p', {}, g.length === 6 ? 'E un altro.' : `E altri ${g.length - 5}.`) : null));
      };
      return el('section', { class: 'podio' }, el('h2', {}, 'MVP'), el('div', { class: 'gara' }, colonna('a'), colonna('b')),
        insieme ? el('p', { class: 'accordo' }, pari.length ? `D'accordo ${volte(pari.length)} su ${insieme}: ` : insieme === 1 ? "Sull'unica puntata con due MVP non siamo d'accordo." : `Mai d'accordo, su ${insieme} puntate.`,
          pari.flatMap((p, i) => [i ? ', ' : '', `${nomeMvp(p.a.mvp)} in `, el('a', { href: '#/' + p.id }, p.titolo)]), pari.length ? '.' : '') : null);
    }

    const G2 = { no: GAY[0][1], si: GAY[1][1], male: GAY[2][1] };
    const tabella = n ? el('details', { class: 'tabella' }, el('summary', {}, 'Tutti i numeri in tabella'), el('div', { class: 'scorre', tabindex: 0, role: 'region', 'aria-label': 'Tabella dei voti' }, el('table', {},
      el('thead', {}, el('tr', {}, ['N.', 'Titolo', 'In TV', N.a, N.b, 'Distanza', 'Non si può più dire niente', 'Gay tracker', 'MVP'].map(t => el('th', { scope: 'col' }, t)))),
      el('tbody', {}, P.map(p => el('tr', {}, el('td', {}, String(p.numero)), el('td', {}, el('a', { href: '#/' + p.id }, p.titolo)), el('td', {}, giorno(p.data)), el('td', {}, String(p.a.voto)), el('td', {}, String(p.b.voto)), el('td', {}, String(p.q)), el('td', {}, String(p.cose)),
        el('td', {}, p.a.gay === p.b.gay ? G2[p.a.gay] || '' : [[N.a, p.a.gay], [N.b, p.b.gay]].filter(x => x[1]).map(([k, g]) => `${k}: ${G2[g]}`).join('; ')),
        el('td', {}, [[N.a, p.a.mvp], [N.b, p.b.mvp]].filter(x => x[1]).map(([k, t]) => `${k}: ${t}`).join('; ')))))))) : null;

    // il titolo sta dove entra: sulla custodia, sulla cassetta che sporge o accanto
    function misura() {
      for (const p of P) {
        const t = p.b_.querySelector('.titolo'), corpo = largo ? 23 : 22, unita = (largo ? fila.clientHeight - 40 : fila.clientWidth) / 100;
        const lungo = () => (largo ? t.offsetHeight : t.offsetWidth) + (largo ? 20 : 9);
        const posti = [['custodia', p.basso, 0], ['fuori', p.q, p.basso], ['accanto', 100 - p.alto, p.alto]].map(([k, l, da]) => [k, l * unita, da]);
        // prima la custodia, anche con lettere un po' più piccole; poi gli altri posti
        let messo = null;
        for (const posto of posti) { for (let c = corpo; !messo && c >= 16; c--) { t.style.fontSize = c + 'px'; if (posto[1] >= lungo()) messo = posto; } if (messo) break; }
        if (!messo) messo = posti.reduce((x, y) => (y[1] > x[1] ? y : x));
        p.b_.classList.remove('su-custodia', 'su-fuori', 'su-accanto'); p.b_.classList.add('su-' + messo[0]);
        t.style.setProperty('--da', messo[2]); t.style.setProperty('--a', messo[0] === 'custodia' ? p.basso : messo[0] === 'fuori' ? p.alto : 104);
        const nota = note.find(x => x[0] === p); if (nota) nota[1].style.setProperty('--su', messo[0] === 'accanto' ? t.offsetHeight + 12 + 'px' : '0px');
      }
    }
    ordina(ordine);
    const gia = P.find(p => p.id === scelta) || (largo && n ? cima3 || P[0] : null);
    const nodo = el('main', { class: 'statistiche ' + (largo ? 'larghe' : 'strette') + (n ? '' : ' senza') }, el('div', { class: 'capo' }, el('div', {}, testo, ordini), largo && n ? scheda : null), scaffale, largo && n ? null : davanti, n ? mvp() : null, tabella, !largo && n ? scheda : null);
    if (gia) scegli(gia);
    return { nodo, titolo: 'Statistiche', montata() { misura(); document.fonts?.ready.then(misura); } };
  }
  window.VistaStatistiche = statistiche;
  window.Pezzi.custodia = custodia;
})();
