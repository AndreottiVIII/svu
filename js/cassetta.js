// ===== La cassetta: finestrelle, righello del voto, fogli da compilare =====
(function () {
  'use strict';

  // crea un elemento: el('p', {class: 'x', onclick: f}, 'testo', nodo)
  function el(tag, attributi, ...figli) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attributi || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'stile') for (const [p, x] of Object.entries(v)) n.style.setProperty(p, x);
      else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...figli.flat().filter(f => f != null && f !== false));
    return n;
  }
  const punti = n => (n === 1 ? '1 punto' : n + ' punti');
  const giorno = (s, o) => new Date(s + 'T12:00').toLocaleDateString('it-IT', o || { day: 'numeric', month: 'long', year: 'numeric' });
  const oggi = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
  const fermo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const GAY = [['no', "Non c'è"], ['si', "C'è"], ['male', "C'è, ma detto come non si direbbe più"]];

  // Bobina: raggio del nastro in millimetri, da 13,9 (voto 0) a 39,5 (voto 100); 10,13 unità della foto per millimetro
  const R0 = 13.9, PASSO = .256, MM = 10.13;
  const LATO = { sx: { cx: 553 - 106, verso: -1 }, dx: { cx: 1505 - 1488, verso: 1 } };

  function arcoScala(lato) {
    const { cx, verso } = LATO[lato], cy = 597 - 346 - 266;
    let g = '';
    for (let v = 0; v <= 100; v += 5) {
      const r = (R0 + PASSO * v) * MM, grande = v % 25 === 0, h = grande ? 62 : v % 10 === 0 ? 34 : 22;
      const x = y => cx + verso * Math.sqrt(Math.max(0, r * r - (y - cy) * (y - cy)));
      let d = '';
      for (let y = 0; y <= h; y += 4) d += (y ? 'L' : 'M') + x(y).toFixed(1) + ' ' + y;
      g += `<path d="${d}" fill="none" stroke="#0c0c0e" stroke-width="${grande ? 3 : 1.6}"/>`;
      if (grande) g += `<text x="${(x(62) + (v === 100 ? verso * -10 : 0)).toFixed(1)}" y="84" text-anchor="middle">${v}</text>`;
    }
    return `<svg viewBox="0 0 460 238" aria-hidden="true">${g}</svg>`;
  }

  // la finestrella con la bobina; metti(v) la porta al voto
  function finestra(chi, nome, lato, conScala) {
    const cifra = el('span', { class: 'voto ' + chi });
    const giro = el('div', { class: 'giro' }, el('img', { class: 'vuota', src: 'foto/bobina-vuota.webp', alt: '' }),
      el('div', { class: 'nastro' }, el('img', { src: 'foto/bobina-piena.webp', alt: '' })));
    const adesivo = el('div', { class: 'scala' });
    if (conScala) adesivo.innerHTML = arcoScala(lato);
    if (conScala) adesivo.append(el('span', { class: 'spunto' }, 'Trascina il nastro', el('br'), 'per votare'));
    adesivo.append(el('span', { class: 'nome' }, 'Voto', el('br'), 'di ' + nome), cifra);
    const nodo = el('div', { class: 'finestra ' + lato }, el('div', { class: 'bobina' }, giro), adesivo);
    function metti(v) {
      nodo.style.setProperty('--mm', v == null ? R0 : R0 + PASSO * v);
      giro.style.setProperty('--giro', LATO[lato].verso * -((v || 0) * 2.2 - 150) + 'deg');
      cifra.textContent = v == null ? '' : v; nodo.classList.toggle('vuota-ancora', v == null);
    }
    metti(null);
    // dal punto toccato al voto
    const daPunto = x => {
      const b = nodo.getBoundingClientRect(), { cx, verso } = LATO[lato];
      return (((x - b.left) / b.width * 460 - cx) * verso / MM - R0) / PASSO;
    };
    return { nodo, metti, daPunto };
  }

  // Trascinare di lato vota, scorrere in verticale scorre la pagina. Un gesto interrotto rimette il voto di prima.
  function gesto(nodo, daPunto, voto) {
    let g = null;
    const intero = v => Math.max(0, Math.min(100, Math.round(v)));
    const muovi = x => { const v = intero(daPunto(x)); g.storia.push([performance.now(), v]); if (g.storia.length > 60) g.storia.shift(); voto.muovi(v); };
    nodo.addEventListener('pointerdown', e => {
      if (!voto.libero() || g || (e.pointerType === 'mouse' && e.button)) return;
      g = { id: e.pointerId, x: e.clientX, y: e.clientY, prima: voto.valore(), storia: [], mosso: false };
      if (e.pointerType === 'mouse') { e.preventDefault(); nodo.focus({ preventScroll: true }); g.mosso = true; nodo.setPointerCapture(e.pointerId); voto.inizio(); muovi(e.clientX); }
    });
    nodo.addEventListener('pointermove', e => {
      if (!g || e.pointerId !== g.id) return;
      if (!g.mosso) {
        const dx = Math.abs(e.clientX - g.x), dy = Math.abs(e.clientY - g.y);
        if (dx < 4 || dx < dy) return;
        g.mosso = true; voto.inizio();
        try { nodo.setPointerCapture(e.pointerId); } catch (_) { }
      }
      muovi(e.clientX);
    });
    nodo.addEventListener('pointerup', e => {
      if (!g || e.pointerId !== g.id) return;
      if (!g.mosso) { if (Math.abs(e.clientY - g.y) > 8) { g = null; return; } voto.inizio(); muovi(e.clientX); }
      else { // il dito, staccandosi, scivola di un punto o due: vale dov'era fermo un attimo prima
        const t = performance.now(), fine = g.storia[g.storia.length - 1], calmo = g.storia.filter(s => t - s[0] > 90).pop();
        if (fine && calmo && Math.abs(fine[1] - calmo[1]) <= 2) voto.muovi(calmo[1]);
      }
      g = null; voto.fine();
    });
    nodo.addEventListener('pointercancel', e => { if (g && e.pointerId === g.id) { const p = g.prima, m = g.mosso; g = null; if (m) voto.annulla(p); } });
    nodo.addEventListener('touchmove', e => { if (g && g.mosso && e.cancelable) e.preventDefault(); }, { passive: false });
  }
  function tasti(nodo, voto) {
    nodo.addEventListener('keydown', e => {
      const s = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
      const v = voto.valore() == null ? 50 : voto.valore();
      const n = s ? v + s : e.key === 'Home' ? 0 : e.key === 'End' ? 100 : null;
      if (n == null) return;
      e.preventDefault();
      if (!voto.libero()) return;
      voto.muovi(Math.max(0, Math.min(100, n))); voto.fine();
    });
  }

  // il righello largo, per il pollice
  function righello() {
    let g = '';
    for (let v = 0; v <= 100; v++) {
      const h = v % 10 === 0 ? 20 : v % 5 === 0 ? 14 : 8;
      g += `<path d="M${v * 10} 0V${h}" stroke="#0c0c0e" stroke-width="${v % 10 === 0 ? 2 : 1}" vector-effect="non-scaling-stroke"/>`;
    }
    const corsa = el('div', { class: 'corsa' });
    corsa.innerHTML = `<svg viewBox="0 0 1000 20" preserveAspectRatio="none" aria-hidden="true">${g}</svg>`;
    for (const v of [0, 25, 50, 75, 100]) corsa.append(el('b', { stile: { left: v + '%' } }, String(v)));
    corsa.append(el('i', { class: 'pieno' }), el('i', { class: 'presa' }));
    const invito = el('span', { class: 'invito' }, 'Trascina qui per votare');
    const nodo = el('div', { class: 'righello' }, corsa, invito);
    return {
      nodo,
      metti(v) { nodo.classList.toggle('vuoto', v == null); nodo.style.setProperty('--v', v || 0); },
      daPunto(x) { const b = corsa.getBoundingClientRect(); return (x - b.left) / b.width * 100; },
    };
  }

  // elenco di frasi: una per riga; al massimo 30 righe da 500 caratteri
  const righe = t => t.split('\n').map(r => Array.from(r.trim()).slice(0, 500).join('')).filter(Boolean).slice(0, 30);

  const uguali = (x, y) => JSON.stringify(x) === JSON.stringify(y);

  function foglioMio(id, chi, nome, salva) {
    const m = Archivio.mia(id);
    // "letta" è la scheda che ho davanti: serve all'archivio per capire cosa ho aggiunto e cosa ho tolto
    const letta = { ...m, topici: [...m.topici], niente: [...m.niente] };
    const campi = {};
    let conto = 0;
    const sospese = {};
    function scarica() {
      clearTimeout(conto); conto = 0;
      if (Archivio.io() !== chi) return; // in un'altra finestra è entrata l'altra persona: qui non si scrive più
      for (const c of Object.keys(sospese)) {
        const mie = sospese[c]; delete sospese[c];
        salva({ [c]: mie }, { ...letta });
        letta[c] = mie; // il campo contiene queste righe, non quelle arrivate intanto
      }
    }
    // rimette nel campo le righe unite, solo quando non ci si sta scrivendo
    function riporta(c) {
      const t = campi[c], v = Archivio.mia(id)[c];
      if (Archivio.io() !== chi || document.activeElement === t || c in sospese) return;
      letta[c] = [...v];
      if (!uguali(righe(t.value), v)) { t.value = v.join('\n'); t.cresci(); }
    }
    function area(campo, testo) {
      const avviso = el('small', { class: 'limite', role: 'status' });
      const t = el('textarea', { id: 'c-' + campo, class: chi, rows: 3, maxlength: 9000, spellcheck: 'false', autocapitalize: 'sentences', placeholder: 'Una cosa per riga', 'aria-describedby': 'l-' + campo });
      avviso.id = 'l-' + campo;
      t.value = m[campo].join('\n');
      const cresci = () => { if (!matchMedia('(min-width:1240px)').matches) { t.style.height = 'auto'; t.style.height = Math.max(3 * 34, t.scrollHeight) + 'px'; } };
      t.addEventListener('input', () => {
        const tutte = t.value.split('\n').filter(r => r.trim());
        avviso.textContent = tutte.length > 30 ? 'Si salvano le prime 30 righe.' : tutte.some(r => Array.from(r.trim()).length > 500) ? 'Ogni riga si salva fino a 500 caratteri.' : '';
        sospese[campo] = righe(t.value); clearTimeout(conto); conto = setTimeout(scarica, 500); cresci();
      });
      t.addEventListener('blur', () => { scarica(); setTimeout(() => riporta(campo)); });
      campi[campo] = t; t.cresci = cresci;
      return [el('label', { class: 'cap', for: 'c-' + campo }, testo), t, avviso];
    }
    const scelte = GAY.map(([v, t]) => el('label', {}, el('input', { type: 'radio', name: 'gay', value: v, checked: m.gay === v }), el('span', {}, t)));
    const gruppo = el('fieldset', { class: chi + '-c' }, el('legend', { class: 'cap' }, 'Gay tracker'), ...scelte);
    gruppo.addEventListener('change', e => salva({ gay: e.target.value }));
    // toccare di nuovo la crocetta la toglie
    let era = null;
    gruppo.addEventListener('pointerdown', e => { const i = e.target.closest('label')?.querySelector('input'); era = i && i.checked ? i : null; });
    gruppo.addEventListener('click', e => { if (e.target === era) { era.checked = false; era = null; salva({ gay: null }); } });
    const nodo = el('section', { class: 'foglio mio', 'aria-label': 'La scheda di ' + nome }, el('div', { class: 'intesta' }, el('h2', {}, nome)),
      ...area('topici', 'Momenti topici'), ...area('niente', 'Non si può più dire niente'), gruppo);
    return {
      nodo, scarica,
      misura() { for (const t of Object.values(campi)) t.cresci(); },
      // dati arrivati da fuori: mai sopra a ciò che si sta scrivendo
      aggiorna() {
        const n = Archivio.mia(id);
        riporta('topici'); riporta('niente');
        if (!gruppo.contains(document.activeElement)) for (const i of gruppo.querySelectorAll('input')) i.checked = i.value === n.gay;
      },
    };
  }

  function foglioAltro(chi, nome, scheda) {
    const elenco = v => (v.length ? el('ul', { class: 'scritto ' + chi }, v.map(t => el('li', {}, t))) : el('p', { class: 'bianco' }, scheda ? 'Nessun appunto' : ''));
    const s = scheda || { topici: [], niente: [], gay: null };
    return el('section', { class: 'foglio altro' + (scheda ? '' : ' coperto'), 'aria-label': 'La scheda di ' + nome }, el('h2', {}, nome),
      el('h3', { class: 'cap' }, 'Momenti topici'), elenco(s.topici),
      el('h3', { class: 'cap' }, 'Non si può più dire niente'), elenco(s.niente),
      el('h3', { class: 'cap' }, 'Gay tracker'),
      el('ul', { class: 'crocette ' + chi + '-c' }, GAY.map(([v, t]) => el('li', { class: s.gay === v ? 'si' : '' }, el('i'), el('span', {}, t, s.gay === v ? el('span', { class: 'sr' }, ' (scelto)') : null)))));
  }

  // ---------- MVP: il bollino e la scelta rapida ----------
  const nomeMvp = t => t.replace(/\s*\([^()]*\)\s*$/, '') || t; // sul bollino basta il personaggio
  // orlo a zig zag, come i bollini del prezzo
  const ORLO = 'polygon(' + Array.from({ length: 56 }, (_, i) => { const a = i / 56 * 2 * Math.PI, r = i % 2 ? 50 : 46.5; return `${(50 + r * Math.cos(a)).toFixed(1)}% ${(50 + r * Math.sin(a)).toFixed(1)}%`; }).join() + ')';
  function bollino(testo, chi, tag, attributi) {
    const nome = testo ? nomeMvp(testo) : '', q = Math.max(nome.length, ...nome.split(/\s+/).map(x => x.length * 2.3));
    return el(tag || 'div', { ...attributi, class: 'bollino' + (testo ? '' : ' libero') + (q > 32 ? ' grande' : '') }, el('span', { class: 'orlo', stile: { 'clip-path': ORLO } }, el('b', {}, 'MVP'),
      el('span', { class: testo ? 'chi-e ' + chi : 'chi-e', stile: { '--q': q <= 14 ? 1 : q <= 20 ? .86 : q <= 32 ? .72 : .66 } }, nome || 'Chi è?')));
  }
  function suggeriti(p) {
    const riga = ([attore, chi]) => (chi ? `${chi} (${attore})` : attore), visti = new Set();
    const pulisci = v => v.map(riga).map(t => Array.from(t).slice(0, 80).join('')).filter(t => !visti.has(t) && visti.add(t));
    return [['La squadra', pulisci(SQUADRA.filter(s => p.numero >= s[2] && p.numero <= s[3]))], ['In questa puntata', pulisci([...p.ospiti, ...p.altri])]];
  }
  function mvpMio(p, id, chi, salva) {
    const posto = el('div', { class: 'posto-mvp' });
    let pannello = null, campo = null, toccato = false;
    const ora = () => Archivio.mia(id).mvp || null;
    const metti = v => { toccato = false; if (Archivio.io() === chi && v !== ora()) salva({ mvp: v }); mostra(); };
    const scrivi = () => { if (campo && toccato) metti(campo.value.trim() || null); };
    function mostra() {
      const v = ora(), prima = posto.firstChild, fuoco = prima && prima === document.activeElement;
      if (prima && prima.dataset.v === (v || '')) return;
      posto.replaceChildren(bollino(v, chi, 'button', { type: 'button', 'data-v': v || '', 'aria-haspopup': 'dialog', 'aria-label': v ? `MVP di puntata: ${v}. Cambia` : 'Scegli MVP di puntata', onclick: apri }));
      if (fuoco) posto.firstChild.focus({ preventScroll: true });
    }
    function chiudi(torna) {
      if (!pannello) return;
      scrivi(); pannello.remove(); pannello = campo = null; visualViewport?.removeEventListener('resize', sopra); removeEventListener('pointerdown', altrove, true);
      if (torna) posto.firstChild.focus({ preventScroll: true });
    }
    // con la tastiera del telefono aperta il foglio le sta sopra
    function sopra() {
      const v = visualViewport, coperto = Math.max(0, innerHeight - v.height - v.offsetTop), su = coperto > 80;
      pannello.style.bottom = su ? coperto + 6 + 'px' : ''; pannello.style.maxHeight = su ? v.height - 12 + 'px' : '';
    }
    const altrove = e => { if (pannello && !pannello.contains(e.target) && !posto.contains(e.target)) chiudi(); };
    function apri() {
      if (pannello) { chiudi(true); return; }
      const v = ora(), lista = el('div', { class: 'lista' }), prendi = t => { toccato = false; metti(t); chiudi(true); };
      campo = el('input', { type: 'text', id: 'c-mvp', maxlength: 80, value: v || '', autocomplete: 'off', autocapitalize: 'sentences', spellcheck: 'false', enterkeyhint: 'done', placeholder: 'Chi o che cosa vuoi' });
      // mentre si scrive restano solo i nomi che c'entrano
      const riempi = cerca => lista.replaceChildren(...suggeriti(p).flatMap(([titolo, voci]) => {
        const buone = voci.filter(t => t.toLowerCase().includes(cerca));
        return buone.length ? [el('h3', {}, titolo), el('ul', {}, buone.map(t => { const k = nomeMvp(t); return el('li', {}, el('button', { type: 'button', 'aria-pressed': String(t === ora()), onclick: () => prendi(t) }, el('b', {}, k), t.slice(k.length))); }))] : [];
      }));
      campo.addEventListener('input', () => { toccato = true; riempi(campo.value.trim().toLowerCase()); });
      riempi('');
      pannello = el('section', { class: 'richiesta etichetta scelta-mvp', role: 'dialog', 'aria-label': 'MVP di puntata', onkeydown: e => { if (e.key === 'Escape') { toccato = false; chiudi(true); } } },
        el('div', { class: 'banda' }, el('span', {}, 'MVP di puntata'), el('button', { type: 'button', onclick: () => chiudi(true) }, 'Fatto')),
        el('form', { onsubmit: e => { e.preventDefault(); chiudi(true); } }, el('label', { class: 'cap', for: 'c-mvp' }, 'Tocca un nome o scrivi tu'), campo,
          v ? el('button', { type: 'button', class: 'togli', onclick: () => prendi(null) }, 'Togli') : null), lista);
      document.body.append(pannello); addEventListener('pointerdown', altrove, true); visualViewport?.addEventListener('resize', sopra);
      pannello.querySelector('.banda button').focus({ preventScroll: true }); // niente tastiera finché non serve
    }
    mostra();
    return { posto, scrivi, chiudi, aggiorna() { mostra(); if (campo && !toccato && document.activeElement !== campo) campo.value = ora() || ''; } };
  }

  // ---------- la pagina ----------
  function cassetta(p, { largo, cambiato }) {
    const id = p.id, io = Archivio.io(), lui = io === 'a' ? 'b' : 'a', N = Archivio.nomi();
    const latoDi = chi => (chi === 'a' ? 'sx' : 'dx');
    const mioLato = largo ? latoDi(io) : 'dx', suoLato = largo ? latoDi(lui) : 'sx';
    let valore = Archivio.mia(id).voto, trascino = false, aperto = false, chiede = false, mutato = false;
    const salva = (m, letta) => { if (Archivio.io() !== io) return; const r = Archivio.salva(id, m, letta); cambiato(); return r; };

    const mia = finestra(io, N[io], mioLato, largo), sua = finestra(lui, N[lui], suoLato, largo);
    const riga = largo ? null : righello(); if (riga) riga.nodo.classList.add(io);
    const cursore = largo ? mia.nodo : riga.nodo;
    for (const [k, v] of Object.entries({ role: 'slider', tabindex: 0, 'aria-label': 'Voto di ' + N[io], 'aria-valuemin': 0, 'aria-valuemax': 100 })) cursore.setAttribute(k, v);

    const distanza = el('span', { 'aria-live': 'polite' });
    const comandi = el('div', { class: 'comandi' });
    const foglio = foglioMio(id, io, N[io], salva);
    let altro = foglioAltro(lui, N[lui], null);
    const mvp = mvpMio(p, id, io, salva), suoMvp = el('div', { class: 'posto-mvp suo' });
    mvp.posto.classList.add(mioLato); suoMvp.classList.add(suoLato);

    const consegnato = () => Archivio.mia(id).consegnato;
    const voto = {
      libero: () => !consegnato() || aperto,
      valore: () => valore,
      inizio() { trascino = true; document.documentElement.classList.add('trascino'); if (chiede) { chiede = false; mostraComandi(); } },
      muovi(v) { const prima = valore; valore = v; mostraVoto(); if (prima == null) mostraComandi(); },
      fine() { trascino = false; document.documentElement.classList.remove('trascino'); salva({ voto: valore }); mostraVoto(); mostraDistanza(); ripresa(); },
      annulla(v) { trascino = false; document.documentElement.classList.remove('trascino'); valore = v; mostraVoto(); mostraComandi(); ripresa(); },
    };
    // dati arrivati mentre trascinavo: si guardano appena il dito si stacca
    let arrivati = false;
    const ripresa = () => { if (arrivati) { arrivati = false; pagina.aggiorna(); } };
    function mostraVoto() {
      mia.metti(valore); if (riga) riga.metti(valore);
      cursore.setAttribute('aria-valuenow', valore == null ? 0 : valore);
      cursore.setAttribute('aria-valuetext', valore == null ? 'ancora nessun voto' : valore + ' su 100');
      cursore.setAttribute('aria-disabled', String(!voto.libero()));
      mia.nodo.classList.toggle('ferma', !voto.libero());
    }
    function mostraDistanza() {
      const s = Archivio.altra(id).scheda;
      distanza.textContent = !s ? '' : valore === s.voto ? 'Stesso voto' : 'Ci separano ' + punti(Math.abs(valore - s.voto));
    }

    const bottone = (testo, classe, f, extra) => el('button', { type: 'button', class: classe, onclick: f, ...extra }, testo);
    const piu = d => bottone(d > 0 ? '+1' : '−1', 'tocco', () => { voto.muovi(Math.max(0, Math.min(100, (valore == null ? 50 : valore) + (valore == null ? 0 : d)))); voto.fine(); }, { 'aria-label': d > 0 ? 'Un punto in più' : 'Un punto in meno' });
    function mostraComandi(fuoco) {
      const ha = Archivio.altra(id).haVotato;
      let dentro;
      if (consegnato() && !aperto) dentro = [el('p', { class: 'esito' }, 'Voto consegnato'), bottone('Correggi il voto', 'carta', () => { aperto = true; mostraVoto(); mostraComandi('.fatto'); })];
      else if (consegnato()) dentro = [piu(-1), bottone('Fatto', 'giallo fatto', () => { aperto = false; mostraVoto(); mostraComandi('button'); }), piu(1)];
      else if (chiede) dentro = [el('p', { class: 'domanda' }, mutato ? `Il voto è cambiato da un altro dispositivo: ora è ${valore}. Lo consegni? ` : `Consegni ${valore}? ` + (ha ? `Poi scopri il voto di ${N[lui]}.` : 'Poi potrai solo correggerlo.')),
        bottone('Aspetta', 'carta aspetta', () => { chiede = false; mostraComandi('.consegna'); }), bottone(`Sì, consegna ${valore}`, 'giallo', () => consegna(valore))];
      else dentro = [piu(-1), bottone('Consegna il voto', 'giallo consegna', () => { chiede = true; mutato = false; mostraComandi('.aspetta'); }, { disabled: valore == null }), piu(1)];
      comandi.className = 'comandi' + (chiede && !consegnato() ? ' chiede' : '') + (consegnato() && !aperto ? ' chiuso' : '');
      comandi.replaceChildren(...dentro);
      if (riga) riga.nodo.hidden = consegnato() && !aperto;
      if (fuoco) comandi.querySelector(fuoco)?.focus({ preventScroll: true });
    }

    // la custodia: cartoncino stampato con una foto di New York di quegli anni. Copre la metà dell'altro, poi resta sfilata
    const foto = FOTO[p.numero];
    const stampata = () => [el('div', { class: 'ny', stile: { '--x': foto.x + '%', '--y': foto.y + '%' } }, el('img', { src: `foto/ny/${String(p.numero).padStart(2, '0')}.webp`, alt: foto.alt })),
      el('i', { class: 'righe' }), el('p', { class: 'credito' }, `New York, ${foto.anno}. `, el('a', { href: foto.pagina, target: '_blank', rel: 'noopener' }, 'Foto'), ` di ${foto.autore}, `, el('a', { href: foto.link, target: '_blank', rel: 'noopener' }, foto.licenza)), el('i', { class: 'usura' })];
    const scritta = el('strong'), sotto = el('span');
    const custodia = el('div', { class: 'cartoncino ' + suoLato }, ...stampata(), el('p', { class: 'adesivo' }, scritta, sotto));
    let scoperto = false, impronta = '';
    function mostraAltro(conMossa) {
      const { haVotato, scheda } = Archivio.altra(id);
      scritta.textContent = haVotato ? `${N[lui]} ha già votato` : `${N[lui]} non ha ancora votato`;
      sotto.textContent = haVotato ? 'Si apre quando consegni il tuo voto' : consegnato() ? 'Il suo voto comparirà qui' : '';
      if (scheda) {
        if (impronta !== JSON.stringify(scheda)) { impronta = JSON.stringify(scheda); const nuovo = foglioAltro(lui, N[lui], scheda); altro.replaceWith(nuovo); altro = nuovo;
          suoMvp.replaceChildren(...(scheda.mvp ? [bollino(scheda.mvp, lui, 'div', { role: 'img', 'aria-label': `MVP di ${N[lui]}: ${scheda.mvp}` })] : [])); }
        if (radice.classList.contains('apre')) return; // si sta già aprendo
        if (!scoperto && conMossa && !fermo()) {
          radice.classList.add('apre');
          setTimeout(() => sua.metti(scheda.voto), 350);
          setTimeout(() => { radice.classList.remove('apre'); radice.classList.add('scoperta', 'appena'); }, 1500);
        } else { radice.classList.add('scoperta'); sua.metti(scheda.voto); }
        scoperto = true;
      }
      sua.nodo.setAttribute('role', 'img');
      sua.nodo.setAttribute('aria-label', scheda ? `Voto di ${N[lui]}: ${scheda.voto}` : scritta.textContent);
      mostraDistanza();
    }

    function consegna(visto) {
      if (Archivio.io() !== io) return;
      foglio.scarica();
      // si consegna solo il numero che si è letto nella domanda
      const cambiatoIntanto = () => { valore = Archivio.mia(id).voto; chiede = valore != null; mutato = chiede; mostraVoto(); mostraComandi('.aspetta'); };
      try { Archivio.consegna(id, visto); }
      catch (e) { if (e.codice === 'voto-cambiato') cambiatoIntanto(); else { chiede = false; mostraComandi(); } return; }
      if (!Archivio.mia(id).vista) { salva({ vista: oggi() }); vista.value = Archivio.mia(id).vista; }
      chiede = false; valore = Archivio.mia(id).voto;
      cambiato(); mostraVoto(); mostraComandi('button');
      if (!largo) { // le due finestrelle insieme sullo schermo, poi si sfila la custodia
        const b = sua.nodo.getBoundingClientRect(), giu = b.bottom + 24 - innerHeight;
        if (giu > 0) scrollBy({ top: giu, behavior: fermo() ? 'auto' : 'smooth' });
      }
      mostraAltro(true);
    }

    const vista = el('input', { type: 'date', class: 'm', id: 'c-vista', value: Archivio.mia(id).vista || '', max: '2099-12-31' });
    vista.addEventListener('change', () => { if (!vista.value || /^20\d\d-/.test(vista.value)) salva({ vista: vista.value || null }); });

    const testata = [
      el('div', { class: 'banda' }, el('span', {}, `Puntata ${p.numero} di ${PUNTATE.length}`), distanza),
      el('h1', { class: 'riga' }, p.titolo),
      el('div', { class: 'date riga' },
        el('div', {}, el('span', { class: 'cap' }, 'Prima visione in TV'), el('span', { class: 'm' }, giorno(p.data))),
        el('div', {}, el('label', { class: 'cap', for: 'c-vista' }, 'Rivista il'), vista)),
      el('p', { class: 'trama' + (largo ? ' riga' : '') }, p.trama, ' ', p.wiki ? el('a', { href: p.wiki, target: '_blank', rel: 'noopener' }, 'Wikipedia') : null, p.wiki ? ', ' : null, el('a', { href: p.link, target: '_blank', rel: 'noopener' }, p.wiki ? 'TVmaze' : 'Scheda su TVmaze')),
    ];

    let radice;
    if (largo) {
      const due = io === 'a' ? [foglio.nodo, altro] : [altro, foglio.nodo];
      comandi.classList.add(mioLato);
      const zona = el('div', { class: 'zona ' + mioLato }, comandi);
      radice = el('div', { class: 'cassetta larga' }, el('div', { class: 'sfilata' }, ...stampata()), mia.nodo, sua.nodo, el('img', { class: 'scocca', src: 'foto/scocca.webp', alt: '' }), zona, mvp.posto, suoMvp,
        el('article', { class: 'etichetta' }, ...testata, el('div', { class: 'due' }, due)), custodia);
    } else {
      radice = el('div', { class: 'cassetta alta' },
        el('div', { class: 'guscio' }, el('div', { class: 'fondo' }),
          el('article', { class: 'etichetta' }, ...testata),
          el('div', { class: 'pannello dx' }, mia.nodo, el('img', { src: 'foto/guscio-dx.webp', alt: '' }), mvp.posto),
          riga.nodo, comandi,
          el('div', { class: 'coda' }, el('div', { class: 'pannello sx' }, sua.nodo, el('img', { src: 'foto/guscio-sx.webp', alt: '' }), suoMvp), custodia)),
        el('div', { class: 'fogli' }, foglio.nodo, altro));
    }

    gesto(mia.nodo, mia.daPunto, voto); if (riga) gesto(riga.nodo, riga.daPunto, voto);
    tasti(cursore, voto);
    mostraVoto(); mostraComandi(); mostraAltro(false);

    const via = p.numero - 1, dorso = (q, che) => q && el('a', { class: 'dorso ' + (che === 'Dopo' ? 'dopo' : ''), href: '#/' + q.id }, el('span', {}, el('small', {}, che), el('b', { class: 'm' }, q.numero + ' ' + q.titolo)));
    const ospiti = el('details', { class: 'ospiti', open: largo }, el('summary', {}, `Attori ospiti (${p.ospiti.length})`),
      el('ul', {}, p.ospiti.map(([a, r]) => el('li', {}, el('b', {}, a), r ? ', ' + r : ''))));
    const nodo = el('main', { class: 'puntata' }, radice, el('div', { class: 'sotto' }, ospiti,
      el('nav', { class: 'vicine', 'aria-label': 'Altre puntate' }, dorso(PUNTATE[via - 1], 'Prima'), dorso(PUNTATE[via + 1], 'Dopo'))));

    const pagina = {
      nodo, titolo: p.titolo, salvaSubito() { foglio.scarica(); mvp.scrivi(); },
      montata() { foglio.misura(); document.fonts?.ready.then(() => foglio.misura()); },
      chiudi() { foglio.scarica(); mvp.chiudi(); document.documentElement.classList.remove('trascino'); },
      aggiorna() {
        if (trascino) { arrivati = true; return; }
        const m = Archivio.mia(id);
        if (m.voto !== valore) { valore = m.voto; mostraVoto(); if (chiede) { chiede = mutato = valore != null; mostraComandi('.aspetta'); } }
        if (!chiede && !comandi.contains(document.activeElement)) mostraComandi();
        if (document.activeElement !== vista) vista.value = m.vista || '';
        foglio.aggiorna(); mvp.aggiorna(); mostraAltro(true);
      },
    };
    return pagina;
  }

  window.Pezzi = { el, punti, giorno, oggi, fermo, GAY, bollino, nomeMvp };
  window.VistaCassetta = cassetta;
})();
