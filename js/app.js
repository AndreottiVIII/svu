// ===== Percorso tra le schermate, ingresso, scatola, crediti =====
(function () {
  'use strict';
  const { el, giorno, custodia } = Pezzi;
  const pagina = document.getElementById('pagina'), largo = matchMedia('(min-width:1240px)');
  const prova = /[?&]prova\b/.test(location.search + location.hash);
  const inLinea = { si: false };
  let ora = null, indirizzo = null, disegnatoPer = null;
  const scorsi = new Map(), memoria = {};
  history.scrollRestoration = 'manual';

  // ---------- la riga in alto ----------
  const STATI = {
    locale: 'Salvato qui', salvato: 'Salvato', 'in attesa': 'Salvo…',
    'senza rete': 'Senza rete, invio dopo', errore: 'Non inviato: perché?',
  };
  const stato = el('span', { class: 'stato', role: 'status' });
  // se qualcosa non va, la scritta si tocca e spiega perché
  function mostraStato() {
    const s = Archivio.stato(), perche = Archivio.spiegazione ? Archivio.spiegazione() : '', t = STATI[s] || s;
    stato.replaceChildren(perche ? el('button', { type: 'button', onclick: () => (serveParola ? chiediParola() : avvisa(perche)) }, t) : t);
    stato.classList.toggle('male', s === 'errore' || s === 'senza rete');
  }
  let foglietto = null, serveParola = false;
  function apriFoglietto(titolo, chiudi, ...dentro) {
    if (foglietto) foglietto.remove();
    foglietto = el('section', { class: 'richiesta etichetta', role: 'region', 'aria-label': titolo }, el('div', { class: 'banda' }, el('span', {}, titolo), el('button', { type: 'button', onclick: via }, chiudi)), ...dentro);
    document.body.append(foglietto);
  }
  function via() { if (foglietto) foglietto.remove(); foglietto = null; }
  const avvisa = testo => apriFoglietto('Salvataggio', 'Chiudi', el('p', { role: 'status' }, testo));
  let lampo = 0;
  function cambiato() { mostraStato(); stato.classList.add('ora'); clearTimeout(lampo); lampo = setTimeout(() => stato.classList.remove('ora'), 1200); }
  const testa = (...voci) => el('header', { class: 'testa' }, el('nav', { 'aria-label': 'Percorso' }, voci), prova ? el('span', { class: 'esempio' }, 'Voti di esempio') : null, stato);

  // ---------- ingresso ----------
  function modulo(dopo) {
    const errore = el('p', { class: 'errore', role: 'alert' });
    const campo = el('input', { type: 'password', id: 'parola', autocomplete: 'current-password', autocapitalize: 'none', spellcheck: 'false', required: true });
    const entra = el('button', { type: 'submit', class: 'giallo' }, 'Entra');
    return el('form', { onsubmit: async e => {
      e.preventDefault(); errore.textContent = '';
      entra.disabled = true; entra.textContent = 'Controllo…';
      try { await Archivio.entra(campo.value); dopo(); }
      catch (x) { errore.textContent = x.codice === 'parola-sbagliata' ? "Parola d'ordine sbagliata." : x.message || 'Non riesco a entrare. Riprova.'; entra.disabled = false; entra.textContent = 'Entra'; campo.focus(); }
    } }, el('label', { class: 'cap', for: 'parola' }, "La tua parola d'ordine"), campo, errore, entra);
  }

  // la chiave del sito non vale più: si richiede la parola d'ordine senza toccare la schermata aperta
  function chiediParola() {
    if (!Archivio.io()) { disegna(true); return; }
    serveParola = true;
    apriFoglietto("Serve di nuovo la parola d'ordine", 'Più tardi', el('p', {}, 'La chiave del sito è scaduta o è stata cambiata. Voti e appunti restano salvati qui e partono appena rientri.'),
      modulo(() => { serveParola = false; via(); if (Archivio.io() !== disegnatoPer || !ora.aggiorna) disegna(true); else ora.aggiorna(); mostraStato(); }));
  }

  function ingresso() {
    const N = Archivio.nomi();
    let corpo;
    if (!inLinea.si) corpo = [el('h2', {}, 'Chi sei?'), el('div', { class: 'chi' }, ['a', 'b'].map(c => el('button', { type: 'button', class: c, stile: { '--l': N[c].length }, onclick: () => { Archivio.scegli(c); disegna(true); } }, N[c])))];
    else corpo = [modulo(() => disegna(true))];
    const bobina = lato => el('div', { class: 'finestra ferma ' + lato, stile: { '--mm': lato === 'sx' ? 32 : 19 } }, el('div', { class: 'bobina' }, el('div', { class: 'giro' }, el('img', { class: 'vuota', src: 'foto/bobina-vuota.webp', alt: '' }), el('div', { class: 'nastro' }, el('img', { src: 'foto/bobina-piena.webp', alt: '' })))));
    const etichetta = el('article', { class: 'etichetta' }, el('div', { class: 'banda' }, el('span', {}, prova ? 'Voti di esempio' : 'Stagione 1'), el('span', {}, `${PUNTATE[0].data.slice(0, 4)}-${PUNTATE[PUNTATE.length - 1].data.slice(0, 4)}`)), el('h1', { class: 'riga' }, 'SVU tracker'), corpo);
    const nodo = largo.matches
      ? el('div', { class: 'cassetta larga' }, bobina('sx'), bobina('dx'), el('img', { class: 'scocca', src: 'foto/scocca.webp', alt: '' }), etichetta)
      : el('div', { class: 'cassetta alta' }, el('div', { class: 'guscio' }, el('div', { class: 'fondo' }), etichetta, el('div', { class: 'pannello dx' }, bobina('dx'), el('img', { src: 'foto/guscio-dx.webp', alt: '' })), el('div', { class: 'chiusura' })));
    return { nodo: el('main', { class: 'ingresso' }, nodo), titolo: '' };
  }

  // ---------- la scatola ----------
  function scatola() {
    const io = Archivio.io(), lui = io === 'a' ? 'b' : 'a', N = Archivio.nomi();
    const righe = PUNTATE.map(p => ({ p, m: Archivio.mia(p.id), s: Archivio.altra(p.id) }));
    const mie = righe.filter(r => r.m.consegnato).length, sue = righe.filter(r => r.s.haVotato).length;
    const prossima = righe.find(r => !r.m.consegnato);
    const tessere = righe.map(({ p, m, s }) => {
      const fatta = { [io]: m.consegnato, [lui]: s.haVotato }, valore = { [io]: m.voto, [lui]: s.scheda ? s.scheda.voto : null };
      const una = fatta.a || fatta.b, e = prossima && prossima.p === p;
      const dice = c => (!fatta[c] ? `${N[c]} non ha votato` : valore[c] == null ? `${N[c]} ha già votato` : `${N[c]} ${valore[c]}`);
      return el('li', {}, el('a', { class: 'cas' + (una ? ' fuori' : '') + (fatta.a && fatta.b ? ' tutti' : '') + (e ? ' prossima' : ''), href: '#/' + p.id, stile: { '--c': custodia(p), '--n': p.numero - 1 }, 'aria-label': `${p.numero}, ${p.titolo}. ${una ? dice('a') + ', ' + dice('b') : 'Ancora da vedere'}${e ? '. La prossima' : ''}` },
        una ? el('span', { class: 'nera' }, ['a', 'b'].map(c => el('span', { class: 'bollo ' + c + (fatta[c] ? valore[c] == null ? ' cieco' : '' : ' manca') }, fatta[c] ? (valore[c] == null ? 'votato' : String(valore[c])) : ''))) : null,
        el('span', { class: 'custodia' }), el('span', { class: 'titolo' + (p.titolo.length > 19 ? ' lungo' : '') }, el('small', {}, String(p.numero)), ' ' + p.titolo)));
    });
    const quante = c => (c === io ? mie : sue);
    const comando = prossima ? el('a', { class: 'avanti', href: '#/' + prossima.p.id }, el('small', {}, mie ? 'La prossima da vedere' : 'Si comincia da qui'), el('b', { class: 'm' }, `${prossima.p.numero} ${prossima.p.titolo}`))
      : el('a', { class: 'avanti', href: '#/statistiche' }, el('small', {}, 'Le hai votate tutte'), el('b', { class: 'm' }, 'Guarda le statistiche'));
    const avviso = el('div', { class: 'uscita', role: 'alert' });
    async function esci(forza) {
      try { avviso.replaceChildren(); await Archivio.esci(forza ? { forza: true } : undefined); location.hash = '#/'; disegna(true); }
      catch (x) {
        avviso.replaceChildren(el('p', {}, x.message || 'Non sono uscito: ci sono modifiche da salvare.'), x.codice === 'chiave' ? el('button', { type: 'button', class: 'giallo', onclick: chiediParola }, 'Rientra') : el('button', { type: 'button', class: 'giallo', onclick: () => esci() }, 'Riprova'),
          el('button', { type: 'button', class: 'carta', onclick: () => avviso.replaceChildren(el('p', {}, 'Se esci adesso, le ultime modifiche si perdono.'), el('button', { type: 'button', class: 'giallo', onclick: () => avviso.replaceChildren() }, 'Resto'), el('button', { type: 'button', class: 'carta', onclick: () => esci(true) }, 'Esci e perdile')) }, 'Esci comunque'));
      }
    }
    function copia() {
      const u = URL.createObjectURL(new Blob([Archivio.esporta()], { type: 'application/json' }));
      const a = el('a', { href: u, download: `voti-stagione-1-${Pezzi.oggi()}.json` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    }
    const nodo = el('main', { class: 'scatola' },
      el('div', { class: 'capo' }, el('div', {}, el('h1', {}, 'Stagione 1'), el('p', {}, `${N.a} ne ha votate ${quante('a')} su ${PUNTATE.length}, ${N.b} ${quante('b')}.`)), comando),
      el('div', { class: 'cassette' }, el('p', { class: 'colonne', 'aria-hidden': 'true' }, ['a', 'b'].map(c => el('span', { class: N[c].length > 6 ? 'lungo' : '' }, N[c]))), el('ol', {}, tessere)),
      el('div', { class: 'davanti' }, el('a', { class: 'stat', href: '#/statistiche' }, 'Le statistiche'),
        el('p', { class: 'spiega' }, 'Quelle chiuse sono da vedere. Quando uno dei due vota, la cassetta esce dalla custodia.'),
        el('p', { class: 'servizio' }, el('span', {}, `Stai votando come ${N[io]}.`), el('button', { type: 'button', onclick: () => esci() }, inLinea.si ? 'Esci' : 'Cambia persona'), el('button', { type: 'button', onclick: copia }, 'Scarica una copia dei voti'), el('a', { href: '#/crediti' }, 'Fonti e crediti')), avviso));
    return { nodo, titolo: 'Stagione 1' };
  }

  // ---------- fonti e crediti ----------
  function crediti() {
    const L = (t, u) => el('a', { href: u, target: '_blank', rel: 'noopener' }, t), C = 'https://commons.wikimedia.org/wiki/File:';
    const BY = 'https://creativecommons.org/licenses/';
    const foto = [
      ['La cassetta', 'JVC SX Gold T-120 VHS Tape (Front)', 'JVC_SX_Gold_T-120_VHS_Tape_(Front).jpg', 'Dillan Payne', 'CC BY-SA 4.0', BY + 'by-sa/4.0/', 'ritagliata, finestre aperte, marchi tolti, rimontata in verticale per il telefono'],
      ['Le bobine', 'VHS cassette tape 12', 'VHS_cassette_tape_12.JPG', 'Toby Hudson', 'CC BY-SA 2.5 AU', BY + 'by-sa/2.5/au/deed.en', 'ritagliate, quantità di nastro modificata'],
      ['Il dorso', 'Bitteres16', 'Bitteres16.jpg', 'Rainer Hällfritzsch', 'CC BY-SA 3.0 DE', BY + 'by-sa/3.0/de/deed.en', 'raddrizzato, etichetta e sigle coperte'],
      ['Le custodie', 'Impressive music collection (Unsplash)', 'Impressive_music_collection_(Unsplash).jpg', 'Tracy Thomas', 'CC0', 'https://creativecommons.org/publicdomain/zero/1.0/', 'ritagliate, marchi e scritte coperti'],
      ['Il cartone della scatola', '20200417-FNS-LSC-0410', '20200417-FNS-LSC-0410_(49785830128).jpg', 'Lance Cheung, U.S. Department of Agriculture', 'pubblico dominio', '', 'ritagliato, etichetta tolta, colore schiarito'],
    ];
    const wiki = [...new Set(PUNTATE.map(x => x.wiki).filter(Boolean).map(u => u.split('#')[0]))].sort().reverse(); // prima la voce italiana
    return { titolo: 'Fonti e crediti', nodo: el('main', { class: 'crediti' }, el('article', { class: 'etichetta' }, el('div', { class: 'banda' }, el('span', {}, 'Fonti e crediti')), el('h1', { class: 'riga' }, 'Chi ringraziare'),
      el('h2', {}, 'Le puntate'), el('p', {}, 'Titoli, date e attori ospiti vengono da ', L('TVmaze', 'https://www.tvmaze.com/'), ', con licenza ', L('CC BY-SA 4.0', BY + 'by-sa/4.0/'), PUNTATE.every(x => x.wiki) ? '. Ogni cassetta porta alla sua scheda.' : '. Le trame sono riscritte da noi in italiano. Ogni cassetta porta alla sua scheda.'),
      wiki.length ? el('p', {}, wiki.length < PUNTATE.length ? 'Dove è indicato, i riassunti sono adattati da ' : 'I riassunti sono adattati da ', wiki.flatMap((u, i) => [i ? ' e ' : '', L('Wikipedia in ' + (u.includes('//it.') ? 'italiano' : 'inglese'), u)]), ', con licenza ', L('CC BY-SA 4.0', BY + 'by-sa/4.0/'), ', e restano sotto la stessa licenza.') : null,
      el('h2', {}, 'Le fotografie'), el('p', {}, 'Da Wikimedia Commons, tutte modificate. Quelle con licenza CC BY-SA restano sotto la stessa licenza anche qui.'),
      el('ul', {}, foto.map(([cosa, t, f, autore, lic, u, come]) => el('li', {}, el('b', {}, cosa), ': ', L(t, C + f), ', di ', autore, ', ', u ? L(lic, u) : lic, '; ', come, '.'))),
      el('h2', {}, 'Le foto sulle custodie e sui dorsi'), el('p', {}, 'Mostrano New York tra il 1997 e il 2002, non le puntate. Vengono da Wikimedia Commons, ritagliate e con i colori ritoccati; quelle CC BY-SA restano sotto la stessa licenza.'),
      el('ol', {}, PUNTATE.map(x => FOTO[x.numero] && el('li', { value: x.numero }, L(FOTO[x.numero].titolo, FOTO[x.numero].pagina), `, di ${FOTO[x.numero].autore}, ${FOTO[x.numero].anno}, `, L(FOTO[x.numero].licenza, FOTO[x.numero].link), '.'))),
      el('h2', {}, 'I caratteri'), el('p', {}, 'Archivo, Covered By Your Grace, Reenie Beanie e Mynerve, con licenza ', L('SIL Open Font License 1.1', 'https://openfontlicense.org/'), '.'))) };
  }

  // ---------- percorso ----------
  const daIndirizzo = () => (location.hash.replace(/^#\/?/, '').split('?')[0]);
  function disegna(nuova) {
    if (ora && ora.chiudi) ora.chiudi();
    disegnatoPer = Archivio.io();
    const dove = daIndirizzo(), y = scrollY;
    if (indirizzo !== null && !nuova) scorsi.set(indirizzo, y);
    const p = PUNTATE.find(x => x.id === dove), dentro = !!Archivio.io();
    const casa = el('a', { href: '#/' }, 'Tutte le cassette');
    if (dove && !p && dove !== 'statistiche' && dove !== 'crediti') { location.replace('#/'); return; }
    let t;
    if (!dentro && dove !== 'crediti') { ora = ingresso(); t = null; }
    else if (p) { ora = VistaCassetta(p, { largo: largo.matches, cambiato }); t = testa(casa); }
    else if (dove === 'statistiche') { ora = VistaStatistiche({ largo: largo.matches, ...memoria, ricorda: m => Object.assign(memoria, m) }); t = testa(casa); }
    else if (dove === 'crediti') { ora = crediti(); t = testa(casa); }
    else { ora = scatola(); t = testa(el('a', { href: '#/statistiche' }, 'Le statistiche')); }
    document.title = [p ? `${p.numero}. ${p.titolo}` : ora.titolo, 'SVU tracker'].filter(Boolean).join(', ');
    pagina.replaceChildren(...[t, ora.nodo].filter(Boolean));
    // nella cassetta lo stato sta accanto al mio nome, dove si scrive; altrove nella riga in alto
    const capo = pagina.querySelector('.foglio.mio .intesta'); if (capo) capo.append(stato);
    mostraStato();
    if (ora.montata) ora.montata();
    const stessa = indirizzo === dove; indirizzo = dove;
    // la scatola e le statistiche si riaprono dov'erano; una cassetta si apre sempre dall'inizio
    scrollTo(0, stessa ? y : p || !dentro ? 0 : scorsi.get(dove) || 0);
    if (!stessa) { const h = pagina.querySelector('h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
  }

  // l'indirizzo cambia prima del disegno: la posizione si segna qui
  addEventListener('hashchange', () => disegna());
  largo.addEventListener('change', () => disegna(true));

  // persona cambiata in un'altra finestra: si ridisegna tutto, senza salvare qui ciò che era in sospeso
  const persona = () => { if (ora && Archivio.io() !== disegnatoPer) { disegna(true); return true; } return false; };
  Archivio.quando('stato', () => { if (!persona()) mostraStato(); });
  Archivio.quando('dati', () => {
    if (!ora || persona() || !Archivio.io()) return;
    if (ora.aggiorna) ora.aggiorna(); else disegna(true);
  });
  Archivio.quando('chiave', chiediParola);
  // si salva subito anche quando la pagina si chiude o passa in secondo piano
  const subito = () => { if (ora && ora.salvaSubito) ora.salvaSubito(); };
  addEventListener('pagehide', subito, true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') subito(); else persona(); }, true);

  Archivio.avvia().then(r => { inLinea.si = r.online; disegna(true); }, () => {
    pagina.replaceChildren(el('main', { class: 'attesa' }, el('p', {}, 'Il sito non si è caricato bene, ricarica.'), el('button', { type: 'button', class: 'giallo', onclick: () => location.reload() }, 'Ricarica')));
  });
})();
