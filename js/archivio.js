// ===== Salvataggio dei voti (window.Archivio, contratto in PROGETTO.md) =====
// Senza chiave il sito vive solo sul dispositivo ("locale"). Con la chiave (js/chiave.js) i voti
// stanno in un repository GitHub privato: voti/a.json, voti/b.json, nomi.json. Ognuno scrive SOLO
// il proprio file. La chiave GitHub è cifrata con la parola d'ordine (PBKDF2 + AES-GCM).
// Il "voto al buio" è una regola del sito, non un segreto: chi apre il repository vede tutto.
(function () {
  'use strict';

  // Archivio privato dei voti. Finché js/chiave.js è vuoto il sito resta locale.
  const DEPOSITO = { proprietario: 'AndreottiVIII', nome: 'svu-voti' };

  const ATTESA_SCRITTURA = 4000;          // le modifiche si raggruppano: una scrittura ogni pochi secondi
  const RITARDI = [500, 1500, 3000, 6000]; // attese tra un tentativo e l'altro se il file è cambiato
  const OGNI_QUANTO = 60000;              // rilettura dei voti dell'altro mentre la pagina è aperta
  const CHI = ['a', 'b'];
  const CAMPI = ['voto', 'consegnato', 'topici', 'niente', 'gay', 'vista', 'mvp'];
  const ELENCHI = ['topici', 'niente'];   // si uniscono riga per riga
  const MOTIVO_CHIAVE = 'La chiave non è più accettata: rientra con la tua parola d’ordine.';
  const ID = /^\d{1,2}x\d{2}$/;
  const prova = /[?&]prova\b/.test(location.search + location.hash);
  const qui = document.currentScript && document.currentScript.src;

  let online = false, spazio = prova ? 'svu:prova:' : 'svu:locale:';
  let sessione = null;                    // {io, token}; in locale solo {io}
  let shaMio, remotoMio = null;           // versione del mio file letta da GitHub
  let coda = Promise.resolve(), lettura = null, orologio = null, ultimaLettura = 0;
  let guasto = null, motivo = '', ultimoStato = 'locale', ascolto = false;
  const funzioni = { dati: [], stato: [], chiave: [] };

  // ---------- memoria del dispositivo (se localStorage non c'è, si tiene in memoria) ----------
  const ricordi = new Map(), falliti = new Set();
  let disco = null;
  try { disco = window.localStorage; disco.getItem('svu:x'); } catch (e) { disco = null; }
  const inMemoria = k => (ricordi.has(k) ? ricordi.get(k) : null);
  const leggi = k => {
    if (!disco || falliti.has(k)) return inMemoria(k);
    try { return disco.getItem(k); } catch (e) { return inMemoria(k); }
  };
  const scrivi = (k, v) => { ricordi.set(k, v); try { if (disco) disco.setItem(k, v); falliti.delete(k); } catch (e) { falliti.add(k); } };
  const togli = k => { ricordi.delete(k); falliti.delete(k); try { if (disco) disco.removeItem(k); } catch (e) { } };
  const leggiJson = k => { try { return JSON.parse(leggi(k) || 'null'); } catch (e) { return null; } };

  // ---------- forma e limiti dei dati ----------
  const oggetto = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const tempo = t => typeof t === 'number' && isFinite(t) && t > 0 && t < 4102444800000;
  const testi = v => Array.isArray(v) // righe doppie una volta sola
    ? [...new Set(v.filter(s => typeof s === 'string' && s.trim()).map(s => Array.from(s).slice(0, 500).join('')))].slice(0, 30)
    : undefined;

  // restituisce il valore pulito, oppure undefined se non va bene
  function pulito(campo, v) {
    if (campo === 'voto') return v === null || (Number.isInteger(v) && v >= 0 && v <= 100) ? v : undefined;
    if (campo === 'consegnato') return v === true ? true : undefined;
    if (campo === 'topici' || campo === 'niente') return testi(v);
    if (campo === 'gay') return v === null || v === 'no' || v === 'si' || v === 'male' ? v : undefined;
    if (campo === 'vista') return v === null || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? v : undefined;
    if (campo === 'mvp') { // una riga sola, al massimo 80 caratteri; vuoto = null
      if (v === null) return null;
      if (typeof v !== 'string') return undefined;
      const riga = v.replace(/[\r\n\u2028\u2029]+/g, ' ');
      return riga.trim() ? Array.from(riga).slice(0, 80).join('') : null;
    }
    return undefined;
  }

  // documento di una persona: { versione, puntate: { "1x01": { campo: {v, t} } } }, sempre nello stesso ordine
  function pulisci(doc) {
    const esce = { versione: 1, puntate: {} };
    const p = doc && doc.puntate;
    if (!oggetto(p)) return esce;
    for (const id of Object.keys(p).filter(k => ID.test(k)).sort().slice(0, 1000)) {
      if (!oggetto(p[id])) continue;
      const o = {};
      for (const c of CAMPI) {
        const f = p[id][c];
        if (!oggetto(f) || !tempo(f.t)) continue;
        const v = pulito(c, f.v);
        if (v !== undefined) o[c] = { v, t: f.t };
      }
      if (Object.keys(o).length) esce.puntate[id] = o;
    }
    return esce;
  }

  const stesso = (u, v) => JSON.stringify(u) === JSON.stringify(v);

  // unione a tre di un elenco: le righe aggiunte da una parte restano, quelle tolte da una parte restano tolte
  function terna(base, mio, suo) {
    const b = new Set(base), m = new Set(mio), s = new Set(suo);
    return [...new Set([...mio, ...suo])].filter(r => !(b.has(r) && (!m.has(r) || !s.has(r)))).slice(0, 30);
  }
  // f = sul dispositivo, g = in linea, h = ultima versione in linea già vista (può mancare)
  function unisciElenco(f, g, h) {
    const nuovo = v => ({ v, t: Math.max(f.t, g.t) + 1 });
    if (stesso(f.v, g.v)) return f.t >= g.t ? f : g;
    if (!h) return nuovo(terna([], f.v, g.v));
    if (g.t < h.t) return f;                   // GitHub ha restituito una versione vecchia
    if (stesso(f.v, h.v)) return g;
    if (stesso(g.v, h.v)) return f;
    return nuovo(terna(h.v, f.v, g.v));
  }
  const campoDi = (doc, id, c) => doc && doc.puntate[id] && doc.puntate[id][c];

  // Unione con ciò che sta in linea: gli elenchi riga per riga rispetto alla base, per gli altri campi
  // vince la modifica più recente; "consegnato" non torna indietro.
  function unisci(x, y, base, spedito) {
    const esce = { puntate: {} };
    for (const id of new Set([...Object.keys(x.puntate), ...Object.keys(y.puntate)])) {
      const a = x.puntate[id] || {}, b = y.puntate[id] || {}, o = {};
      for (const c of CAMPI) {
        const f = a[c], g = b[c];
        if (!f && !g) continue;
        if (!f || !g) o[c] = f || g;
        else if (ELENCHI.includes(c)) {
          // se in linea c'è proprio ciò che avevo spedito (risposta persa), la base è quella
          const s = campoDi(spedito, id, c);
          o[c] = unisciElenco(f, g, s && s.t === g.t && stesso(s.v, g.v) ? s : campoDi(base, id, c));
        } else if (c === 'consegnato') o[c] = f.t <= g.t ? f : g;
        else if (f.t !== g.t) o[c] = f.t > g.t ? f : g;
        else o[c] = JSON.stringify(f.v) >= JSON.stringify(g.v) ? f : g;
      }
      // un voto consegnato non può restare vuoto
      if (o.consegnato && o.voto && o.voto.v === null) o.voto = [a.voto, b.voto].find(f => f && f.v !== null) || o.voto;
      esce.puntate[id] = o;
    }
    return pulisci(esce);
  }
  // la nuova base: ciò che ho letto ora, senza tornare indietro se la risposta è vecchia
  function nuovaBase(base, remoto) {
    const esce = { puntate: {} };
    for (const id of new Set([...Object.keys(base.puntate), ...Object.keys(remoto.puntate)])) {
      const o = esce.puntate[id] = {};
      for (const c of CAMPI) {
        const a = campoDi(base, id, c), b = campoDi(remoto, id, c);
        if (a || b) o[c] = !a || (b && b.t >= a.t) ? b : a;
      }
    }
    return pulisci(esce);
  }

  const chiaveDati = p => spazio + 'dati:' + p;
  const documentoIn = k => pulisci(leggiJson(spazio + k));
  const documento = p => documentoIn('dati:' + p);
  const metti = (p, doc) => scrivi(chiaveDati(p), JSON.stringify(doc));

  function scheda(doc, id) {
    const r = doc.puntate[id] || {}, val = (c, d) => (r[c] ? r[c].v : d);
    const voto = val('voto', null);
    return {
      voto, consegnato: !!r.consegnato && voto !== null,
      topici: [...val('topici', [])], niente: [...val('niente', [])],
      gay: val('gay', null), vista: val('vista', null), mvp: val('mvp', null),
      agg: Math.max(0, ...Object.values(r).map(f => f.t)),
    };
  }

  // ---------- avvisi e stato ----------
  const errore = (codice, testo) => Object.assign(new Error(testo), { codice });
  function avvisa(evento, ...valori) { for (const f of funzioni[evento]) { try { f(...valori); } catch (e) { setTimeout(() => { throw e; }); } } }
  const inAttesa = () => !!sessione && leggi(spazio + 'attesa:' + sessione.io) === '1';
  const segnaAttesa = si => { if (!sessione) return; if (si) scrivi(spazio + 'attesa:' + sessione.io, '1'); else togli(spazio + 'attesa:' + sessione.io); };
  const collegato = () => online && !!sessione && !!sessione.token;
  function stato() {
    if (!online || !sessione) return 'locale';
    if (!sessione.token || guasto === 'errore') return 'errore';
    if (guasto === 'rete' || navigator.onLine === false) return 'senza rete';
    return inAttesa() ? 'in attesa' : 'salvato';
  }
  function spiegazione() {
    if (online && sessione && !sessione.token) return MOTIVO_CHIAVE;
    const s = stato();
    return s === 'errore' || s === 'senza rete' ? motivo : '';
  }
  function aggiornaStato() { const s = stato(); if (s !== ultimoStato) { ultimoStato = s; avvisa('stato', s, spiegazione()); } }

  // l'ora di GitHub sta nel corpo della risposta a una scrittura (l'intestazione Date il browser non la lascia leggere)
  const adesso = () => Date.now() + (online ? Number(leggi(spazio + 'scarto')) || 0 : 0);
  function impara(risposta) {
    const d = Date.parse(risposta && risposta.commit && risposta.commit.committer && risposta.commit.committer.date);
    if (!isFinite(d)) return;
    const s = d - Date.now();
    scrivi(spazio + 'scarto', String(Math.abs(s) > 30000 ? Math.round(s) : 0));
  }

  // ---------- GitHub ----------
  const inB64 = testo => { const b = new TextEncoder().encode(testo); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s); };
  const byte = s => Uint8Array.from(atob(String(s).replace(/\s/g, '')), c => c.charCodeAt(0));
  const daB64 = s => new TextDecoder().decode(byte(s));
  const pausa = ms => new Promise(r => setTimeout(r, ms));

  // la chiave viaggia solo nell'intestazione: mai nell'indirizzo, nei messaggi o nei registri
  async function chiama(token, metodo, percorso, corpo, ultimo) {
    const base = `https://api.github.com/repos/${DEPOSITO.proprietario}/${DEPOSITO.nome}`;
    const stop = new AbortController(), scadenza = setTimeout(() => stop.abort(), 15000);
    const testo = corpo ? JSON.stringify(corpo) : undefined;
    try {
      let r;
      try {
        r = await fetch(base + percorso + (metodo === 'GET' ? '?_=' + Date.now() : ''), {
          method: metodo, cache: 'no-store', signal: stop.signal, body: testo,
          keepalive: !!ultimo && !!testo && testo.length < 20000, // così parte anche se la pagina si chiude
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
        });
      } catch (e) { throw errore('rete', 'Non riesco a raggiungere GitHub.'); }
      if (!r.ok) {
        let detto = '';
        try { detto = String((await r.json()).message || ''); } catch (e) { }
        // 403 vuol dire anche "troppe richieste": in quel caso la chiave è buona e si tiene
        const troppe = r.status === 429 || (r.status === 403 && (r.headers.get('x-ratelimit-remaining') === '0' ||
          r.headers.get('retry-after') !== null || /rate limit|abuse/i.test(detto)));
        const codice = troppe ? 'troppe' : r.status === 401 || r.status === 403 ? 'chiave' : 'github';
        const perche = troppe ? 'GitHub chiede di rallentare: riprovo tra poco.'
          : codice === 'chiave' ? MOTIVO_CHIAVE : 'GitHub ha risposto ' + r.status + '.';
        throw Object.assign(errore(codice, perche), { status: r.status });
      }
      try { return await r.json(); } catch (e) { throw errore('rete', 'Risposta interrotta.'); }
    } finally { clearTimeout(scadenza); }
  }

  // chiave rifiutata: si butta solo la chiave. Voti e modifiche in attesa restano, e si resta chi si è
  function scartaChiave() {
    sessione = { io: sessione.io };
    scrivi(spazio + 'sessione', JSON.stringify(sessione));
    clearTimeout(orologio); orologio = null; shaMio = undefined; remotoMio = null;
    guasto = 'errore'; motivo = MOTIVO_CHIAVE;
    aggiornaStato(); avvisa('chiave');
  }
  async function conChiave(s, metodo, percorso, corpo, ultimo) {
    try { return await chiama(s.token, metodo, percorso, corpo, ultimo); }
    catch (e) { if (e.codice === 'chiave' && sessione === s) scartaChiave(); throw e; }
  }

  // un file del repository: {sha, dati}; null se non esiste; dati = null se è illeggibile
  async function scarica(s, percorso) {
    let j;
    try { j = await conChiave(s, 'GET', '/contents/' + percorso); }
    catch (e) { if (e.status === 404) return null; throw e; }
    let dati = null;
    try { dati = JSON.parse(daB64(j.content)); } catch (e) { }
    return { sha: j.sha, dati };
  }
  const leggibile = d => oggetto(d) && oggetto(d.puntate);

  // dopo ogni attesa: l'utente può essere uscito (anche da un'altra scheda del browser)
  const ancora = s => { if (sessione !== s || !leggi(spazio + 'sessione')) throw errore('uscito', 'Uscito.'); };

  // legge il file di una persona e lo unisce alla copia sul dispositivo; true se è cambiato qualcosa
  async function leggiVoti(p) {
    const s = sessione, f = await scarica(s, `voti/${p}.json`);
    ancora(s);
    if (f && !leggibile(f.dati)) {
      if (p !== s.io) return false; // quello dell'altro: si tiene la copia che c'è
      shaMio = undefined; remotoMio = null;
      throw errore('rovinato', `Il file voti/${p}.json in linea è vuoto o illeggibile e non lo sovrascrivo. I voti restano su questo dispositivo; il file si recupera dalla storia del deposito.`);
    }
    const remoto = pulisci(f && f.dati), base = documentoIn('base:' + p), prima = documento(p);
    const dopo = unisci(prima, remoto, base, p === s.io ? documentoIn('inviato:' + p) : null);
    scrivi(spazio + 'base:' + p, JSON.stringify(nuovaBase(base, remoto)));
    if (p === s.io) { shaMio = f ? f.sha : null; remotoMio = JSON.stringify(remoto); }
    if (stesso(dopo, prima)) return false;
    metti(p, dopo);
    return true;
  }

  // scrive il mio file; se nel frattempo è cambiato: rilegge, unisce, riprova
  async function invia(ultimo, comunque) {
    if (!collegato()) return;
    const s = sessione;
    for (let n = 0; n <= RITARDI.length; n++) {
      ancora(s);
      if (shaMio === undefined && await leggiVoti(s.io)) avvisa('dati');
      const testo = JSON.stringify(documento(s.io));
      if (testo === remotoMio && !comunque) { segnaAttesa(false); return; }
      const corpo = { message: 'voti ' + s.io, content: inB64(testo) };
      if (shaMio) corpo.sha = shaMio;
      scrivi(spazio + 'inviato:' + s.io, testo);
      try {
        const r = await conChiave(s, 'PUT', `/contents/voti/${s.io}.json`, corpo, ultimo);
        ancora(s);
        shaMio = r.content.sha; remotoMio = testo;
        scrivi(spazio + 'base:' + s.io, testo);
        impara(r);
        if (JSON.stringify(documento(s.io)) === testo) segnaAttesa(false); else programma(ATTESA_SCRITTURA);
        return;
      } catch (e) {
        if (e.status !== 409 && e.status !== 422) throw e;
        shaMio = undefined;
        if (n < RITARDI.length) await pausa(RITARDI[n] + Math.random() * 250);
      }
    }
    throw errore('conflitto', 'Il file continua a cambiare: riprovo più tardi.');
  }

  // le operazioni in rete si fanno una alla volta
  function inFila(fa) { const p = coda.then(fa); coda = p.catch(() => { }); return p; }
  function andata() { guasto = null; motivo = ''; aggiornaStato(); }
  function fallita(e) { if (e.codice === 'uscito') return; guasto = e.codice === 'rete' ? 'rete' : 'errore'; motivo = e.message; aggiornaStato(); }
  const spedisci = ultimo => inFila(() => invia(ultimo)).then(andata, fallita);
  function programma(fra) {
    if (!collegato() || orologio) return;
    orologio = setTimeout(() => { orologio = null; spedisci(); }, fra);
  }
  function subito() { if (collegato() && inAttesa()) { clearTimeout(orologio); orologio = null; spedisci(true); } }

  async function scaricaTutto() {
    if (!collegato()) return;
    const s = sessione;
    let cambiato = false, guaio = null;
    for (const p of CHI) {
      try { cambiato = await leggiVoti(p) || cambiato; }
      catch (e) { if (e.codice !== 'rovinato') throw e; guaio = e; }
    }
    const f = await scarica(s, 'nomi.json');
    ancora(s);
    if (f && oggetto(f.dati)) {
      const nuovi = JSON.stringify({ a: f.dati.a, b: f.dati.b });
      if (nuovi !== leggi(spazio + 'nomi')) { scrivi(spazio + 'nomi', nuovi); cambiato = true; }
    }
    const diverso = !guaio && JSON.stringify(documento(s.io)) !== remotoMio;
    if (!guaio) segnaAttesa(diverso);
    if (cambiato) avvisa('dati');
    if (guaio) throw guaio;
    if (diverso) programma(300);
  }
  function rileggi() {
    if (!collegato()) return Promise.resolve();
    if (!lettura) {
      ultimaLettura = Date.now();
      lettura = inFila(scaricaTutto).then(andata, fallita).then(() => { lettura = null; });
    }
    return lettura;
  }

  function ascolta() {
    if (ascolto) return;
    ascolto = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') subito();
      else if (Date.now() - ultimaLettura > 5000) rileggi();
    });
    window.addEventListener('pagehide', subito);
    window.addEventListener('online', () => { guasto = null; aggiornaStato(); rileggi(); });
    window.addEventListener('offline', aggiornaStato);
    // un'altra scheda del browser ha cambiato qualcosa
    window.addEventListener('storage', e => {
      if (!e.key || !e.key.startsWith(spazio)) return;
      const quale = e.key.slice(spazio.length);
      if (quale === 'sessione') {
        const s = leggiJson(e.key);
        sessione = s && CHI.includes(s.io) ? s : null; shaMio = undefined; remotoMio = null;
        if (online && sessione && !sessione.token) avvisa('chiave');
      }
      if (/^(dati:|nomi$|sessione$)/.test(quale)) avvisa('dati');
      aggiornaStato();
    });
    setInterval(() => {
      if (document.visibilityState !== 'hidden' && Date.now() - ultimaLettura >= OGNI_QUANTO - 1000) rileggi();
    }, OGNI_QUANTO);
  }

  // ---------- avvio, ingresso, uscita ----------
  function carica(nome) {
    return new Promise(fatto => {
      const s = document.createElement('script');
      s.src = qui ? new URL(nome, qui).href : 'js/' + nome;
      s.onload = s.onerror = () => fatto();
      document.head.appendChild(s);
    });
  }

  // voti di esempio (js/prova.js), in uno spazio a parte
  async function preparaProva() {
    if (!window.VOTI_PROVA) await carica('prova.js');
    for (const p of CHI) { // aggiunge solo ciò che manca: chi aveva già aperto la prova vede anche i campi nuovi
      const esempio = pulisci(window.VOTI_PROVA && window.VOTI_PROVA[p]), mio = documento(p);
      for (const id in esempio.puntate) mio.puntate[id] = Object.assign({}, esempio.puntate[id], mio.puntate[id]);
      metti(p, pulisci(mio));
    }
  }

  async function avvia() {
    if (prova) await preparaProva();
    else {
      if (window.CHIAVE_ONLINE === undefined) await carica('chiave.js');
      const k = window.CHIAVE_ONLINE;
      // file mancante e file vuoto sono due cose diverse: solo il secondo vuol dire "lavora in locale"
      if (k === undefined) throw errore('non-caricato', 'Non ho caricato tutto il sito. Ricarica la pagina.');
      online = !!(k && Array.isArray(k.voci) && k.voci.length && DEPOSITO.proprietario && DEPOSITO.nome &&
        window.crypto && window.crypto.subtle);
      const sulPc = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
      if (k !== null && !online && !sulPc) throw errore('non-caricato', 'Il sito non si è aperto bene. Ricarica la pagina.');
      if (online) spazio = 'svu:online:';
    }
    const s = leggiJson(spazio + 'sessione');
    sessione = s && CHI.includes(s.io) ? s : null;
    ascolta();
    aggiornaStato();
    if (online && sessione) {
      if (sessione.token) rileggi(); // in sottofondo: la pagina si apre subito, poi arriva "dati"
      else setTimeout(() => avvisa('chiave'), 0);
    }
    return { online, io: io() };
  }

  async function apri(voce, parola, giri) {
    try {
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(parola), 'PBKDF2', false, ['deriveKey']);
      const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: byte(voce.salt), iterations: giri, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      const d = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: byte(voce.iv) }, k, byte(voce.ct))));
      return CHI.includes(d.io) && typeof d.token === 'string' ? { io: d.io, token: d.token } : null;
    } catch (e) { return null; }
  }

  async function entra(parolaDOrdine) {
    if (!online) throw errore('rete', 'La parola d’ordine serve solo sul sito online.');
    const parola = String(parolaDOrdine || '').normalize('NFC').trim();
    const k = window.CHIAVE_ONLINE;
    const dentro = (await Promise.all(k.voci.map(v => apri(v, parola, k.giri)))).find(Boolean);
    if (!dentro) throw errore('parola-sbagliata', 'Parola d’ordine sbagliata.');
    try { await chiama(dentro.token, 'GET', ''); }
    catch (e) {
      throw errore('rete', e.codice === 'rete' ? 'Non riesco a raggiungere GitHub. Sei in rete?'
        : e.codice === 'troppe' ? e.message
          : 'GitHub non accetta la chiave: è scaduta o è stata rifatta. Ricarica la pagina e riprova.');
    }
    const prima = sessione;
    const comePrima = () => {
      sessione = prima; shaMio = undefined; remotoMio = null;
      if (prima) scrivi(spazio + 'sessione', JSON.stringify(prima)); else togli(spazio + 'sessione');
      guasto = null; aggiornaStato();
    };
    sessione = dentro; shaMio = undefined; remotoMio = null; guasto = null; motivo = '';
    scrivi(spazio + 'sessione', JSON.stringify(dentro));
    ultimaLettura = Date.now();
    try { await inFila(scaricaTutto); }
    catch (e) {
      if (e.codice === 'rovinato') { fallita(e); return dentro.io; } // si entra, ma quel file non si tocca
      comePrima();
      throw errore('rete', 'Non sono riuscito a leggere i voti. Riprova.');
    }
    andata();
    // una scrittura subito: si impara l'ora di GitHub e si controlla che la chiave possa scrivere
    await inFila(() => invia(false, true)).then(andata, fallita);
    if (!collegato()) {
      comePrima();
      throw errore('rete', 'GitHub non lascia scrivere con questa chiave: va rifatta con il permesso di lettura e scrittura.');
    }
    return dentro.io;
  }

  function scegli(p) {
    if (online || !CHI.includes(p)) return;
    sessione = { io: p };
    scrivi(spazio + 'sessione', JSON.stringify(sessione));
  }

  function svuota() {
    clearTimeout(orologio); orologio = null;
    const mio = io();
    for (const p of CHI) {
      // modifiche non ancora spedite dell'altra persona: restano finché non rientra lei
      if (p !== mio && leggi(spazio + 'attesa:' + p) === '1') continue;
      for (const k of ['dati:', 'base:', 'inviato:', 'attesa:']) togli(spazio + k + p);
    }
    togli(spazio + 'nomi'); togli(spazio + 'scarto'); togli(spazio + 'sessione');
    sessione = null; shaMio = undefined; remotoMio = null; guasto = null; motivo = '';
  }

  // In locale dimentica solo chi sei (i voti restano: sono l'unica copia).
  // Online cancella chiave e copia dei dati, ma prima salva ciò che è in attesa: se non ci riesce
  // NON esce e restituisce un errore. esci({forza: true}) esce comunque, perdendo quelle modifiche.
  function esci(opzioni) {
    if (!online) { sessione = null; togli(spazio + 'sessione'); return Promise.resolve(true); }
    if (!sessione || !inAttesa() || (opzioni && opzioni.forza)) { svuota(); aggiornaStato(); return Promise.resolve(true); }
    if (!sessione.token) return Promise.reject(errore('chiave', 'Ci sono modifiche da salvare: prima rientra con la tua parola d’ordine.'));
    clearTimeout(orologio); orologio = null;
    return inFila(async () => { await invia(); if (inAttesa()) await invia(); }).then(() => {
      if (inAttesa()) throw errore('rete', 'Le ultime modifiche non sono ancora salvate: non sono uscito.');
      svuota(); aggiornaStato(); return true;
    }, e => {
      fallita(e);
      if (e.codice === 'chiave' || e.codice === 'rovinato') throw errore(e.codice, e.message + ' Non sono uscito.');
      throw errore('rete', 'Non riesco a salvare le ultime modifiche: non sono uscito. Riprova quando c’è rete.');
    });
  }

  // ---------- voti ----------
  const io = () => (sessione ? sessione.io : null);
  const nome = (v, d) => (typeof v === 'string' && v.trim() ? v.slice(0, 40) : d);
  function nomi() {
    const n = (online && leggiJson(spazio + 'nomi')) || {};
    return { a: nome(n.a, 'Lui'), b: nome(n.b, 'Lei') };
  }
  const vuota = () => scheda({ puntate: {} }, '');
  const mia = id => (sessione ? scheda(documento(sessione.io), id) : vuota());

  function cambia(id, nuovi) {
    const doc = documento(sessione.io), r = doc.puntate[id] || (doc.puntate[id] = {});
    let toccato = false;
    for (const c in nuovi) {
      const prima = r[c] ? r[c].v : c === 'topici' || c === 'niente' ? [] : null;
      if (JSON.stringify(prima) === JSON.stringify(nuovi[c])) continue;
      r[c] = { v: nuovi[c], t: Math.max(adesso(), r[c] ? r[c].t + 1 : 0) };
      toccato = true;
    }
    if (!toccato) return false;
    metti(sessione.io, pulisci(doc));
    if (online) { segnaAttesa(true); programma(ATTESA_SCRITTURA); aggiornaStato(); }
    return true;
  }

  // letta (facoltativa): la scheda che la pagina aveva davanti quando si è cominciato a scrivere.
  // Serve da base per gli elenchi: ciò che intanto è arrivato da fuori non va perso. Si può ripassare
  // sempre la stessa: salva la aggiorna con le righe appena scritte.
  function salva(id, modifiche, letta) {
    if (!sessione) throw errore('chi', 'Prima bisogna entrare.');
    if (!ID.test(id)) throw errore('puntata', 'Puntata sconosciuta.');
    const ora = mia(id), consegnata = ora.consegnato, nuovi = {};
    for (const c of ['voto', 'topici', 'niente', 'gay', 'vista', 'mvp']) {
      if (!modifiche || modifiche[c] === undefined) continue;
      let v = modifiche[c];
      if (c === 'voto' && v === '') v = null;
      else if (c === 'voto' && (typeof v === 'number' || (typeof v === 'string' && v.trim())) && isFinite(Number(v))) v = Math.round(Number(v));
      v = pulito(c, v);
      if (v === undefined || (c === 'voto' && v === null && consegnata)) continue;
      nuovi[c] = v;
      if (ELENCHI.includes(c) && letta && Array.isArray(letta[c])) {
        const base = testi(letta[c]);
        if (!stesso(ora[c], base)) nuovi[c] = terna(base, v, ora[c]);
        try { letta[c] = [...v]; } catch (e) { }
      }
    }
    cambia(id, nuovi);
    return mia(id);
  }

  // votoVisto (facoltativo): il numero che la persona aveva davanti quando ha premuto "consegna"
  function consegna(id, votoVisto) {
    if (!sessione) throw errore('chi', 'Prima bisogna entrare.');
    if (!ID.test(id) || mia(id).voto === null) throw errore('voto-mancante', 'Manca il voto.');
    if (votoVisto !== undefined && (typeof votoVisto === 'string' ? Number(votoVisto) : votoVisto) !== mia(id).voto) {
      throw errore('voto-cambiato', 'Il voto è cambiato: guarda il numero e consegna di nuovo.');
    }
    if (!mia(id).consegnato) {
      cambia(id, { consegnato: true });
      if (online) { clearTimeout(orologio); orologio = null; programma(800); }
    }
    return mia(id);
  }

  const altroDaMe = () => (sessione.io === 'a' ? 'b' : 'a');
  // voto al buio: la scheda dell'altro esce solo se l'abbiamo consegnata tutti e due
  function altra(id) {
    if (!sessione) return { haVotato: false, scheda: null };
    const sua = scheda(documento(altroDaMe()), id);
    return { haVotato: sua.consegnato, scheda: sua.consegnato && mia(id).consegnato ? sua : null };
  }

  function confronto() {
    if (!sessione) return [];
    const a = documento('a'), b = documento('b');
    return Object.keys(a.puntate).sort((x, y) => parseInt(x, 10) - parseInt(y, 10) || x.localeCompare(y))
      .map(id => ({ id, a: scheda(a, id), b: scheda(b, id) }))
      .filter(r => r.a.consegnato && r.b.consegnato);
  }

  // testo con ciò che io posso vedere; la chiave non c'è mai
  function esporta() {
    const esce = { io: io(), nomi: nomi(), puntate: {} };
    if (sessione) {
      const me = sessione.io, lui = altroDaMe();
      for (const id of Object.keys(documento(me).puntate)) esce.puntate[id] = { [me]: mia(id) };
      for (const r of confronto()) esce.puntate[r.id] = { [me]: r[me], [lui]: r[lui] };
    }
    return JSON.stringify(esce, null, 1);
  }

  function quando(evento, funzione) { if (funzioni[evento] && typeof funzione === 'function') funzioni[evento].push(funzione); }

  window.Archivio = { avvia, entra, scegli, esci, io, nomi, mia, salva, consegna, altra, confronto, stato, spiegazione, quando, esporta };
})();
