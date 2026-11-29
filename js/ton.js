/*
  Ruhepol – Klang im Ablauf (Bauschritt 5; ersetzt den Platzhalter-Ton aus Bauschritt 3)

  Was zu hören ist:
    - ein Naturklang (Regen, Meer oder Wald – voreingestellt Regen, Auswahl folgt in Bauschritt 6),
      echte Aufnahmen von BigSoundBank (Joseph Sardin, CC0), Nachweis: nachweise/klaenge/,
    - er setzt beim Tipp leise ein (3 s Einblenden) und läuft durch den ganzen Ablauf,
    - er „atmet“ dezent mit dem Kreis: beim Einatmen (4 s) etwas lauter, beim Ausatmen (6 s)
      etwas leiser – zwischen 75 % und 100 %,
    - solange die Stimme spricht, ist er deutlich leiser (etwa −9 dB),
    - „Sanft beenden“: Er klingt in 5 s aus, nie ein harter Schnitt.

  Technik: Web Audio. Nur damit lässt sich auf dem iPhone die Lautstärke steuern (bei einem
  Audio-Element nicht) und ohne Lücke wiederholen.
    - Die Datei (94 s Ausschnitt, werkzeuge/klaenge-schneiden.py) wird beim Öffnen der App
      mit einem stillen Rechen-Kontext (OfflineAudioContext) gelesen und zu einer nahtlosen
      Schleife von 90 s: Die letzten 4 s werden weich in den Anfang überblendet. Die
      Lautstärke wird angeglichen (Ziel −30 dBFS).
    - Der Atem-Takt ist ein eigenes, unhörbares Steuersignal (10 s, wiederholt), das die
      Lautstärke führt. Seine Uhr ist die Uhr des Tons – der Atemkreis folgt ihr (zeitImZyklus).
    - Der hörbare Ton-Kontext entsteht erst im Tipp (dann läuft er sofort), sonst blockiert
      iOS ihn; beim Öffnen wird nur gerechnet, nichts abgespielt.
    - Im Hintergrund wird er angehalten; beim Zurückkommen beginnt ein neuer Atemzug.
  Keine Verbindung nach außen: Die Klänge liegen in der App und in der Offline-Kopie.

  Vor jedem Abspielen: navigator.audioSession.type = "playback" (Ergebnis iPhone-Test,
  Bauschritt 1: so klingt der Ton auch bei Stummschalter und über den Lautsprecher).
*/

export const ZYKLUS = 10; // Sekunden: 4 ein + 6 aus
export const EIN = 4;

/** Mitgelieferte Klänge (Ausschnitte von 94 s, MP3). */
export const KLAENGE = {
  regen: { datei: "./klaenge/regen.mp3" },
  meer: { datei: "./klaenge/meer.mp3" },
  wald: { datei: "./klaenge/wald.mp3" },
};
const STANDARD = "regen";
const SCHLUESSEL = "ruhepol-klang"; // die Wahl im Koffer folgt in Bauschritt 6

const ZIEL_PEGEL = 10 ** (-30 / 20); // −30 dBFS im Mittel
const SPITZE = 0.9;
const LAUT = 0.4;           // Grundlautstärke nach dem Angleichen (s5-v6: von 0,7 gesenkt, iPhone-Test)
const UNTER_STIMME = 0.25;  // Anteil, solange die Stimme spricht (s5-v6: von 0,35 gesenkt)
const ATEM_TIEFE = 0.25;    // so viel leiser am Ende des Ausatmens
const EINBLENDEN = 3;       // s
const AUSKLINGEN = 5;       // s
const WIEDER_EIN = 2;       // s, nach dem Zurückkommen aus dem Hintergrund
const UEBERBLENDEN = 4;     // s, Naht der Schleife
const VORLAUF = 0.1;        // s am Anfang des Ausschnitts überspringen (Einschwingen der MP3)
const NACHLAUF = 0.05;      // s am Ende nicht verwenden

const k = {
  ctx: null,
  master: null,      // Ein- und Ausblenden
  stimmeGain: null,  // leiser unter der Stimme
  atemGain: null,    // atmet mit dem Kreis
  klangGain: null,   // Angleichen und Einblenden des Klangs
  schleife: null,    // { puffer, von, bis } – fertige Schleife
  angleich: 1,
  quelle: null,
  atemQuelle: null,
  anker: 0,          // Tonzeit, zu der ein Atemzug beginnt
  laeuft: false,     // Ablauf hat den Ton gestartet (auch während des Ausklingens)
  ausklingend: false,
  pausiert: false,   // angehalten (Hintergrund, Anruf) – wartet auf neues Einblenden
  nr: 0,             // Nummer des Zustands: verspätete Rückmeldungen erkennen (Codex R8 Nr. 2)
  wecker: null,      // stille Quelle, die das Ende des Ausklingens auf der Tonuhr meldet
  uhr: null,         // liefert die Stelle des Atemkreises (js/akut.js)
  unterStimme: false,
  laden: null,
  dekoder: null,     // stiller Rechen-Kontext zum Lesen der Datei
  atemDaten: null,
};

/** Hüllkurve: 0 → 1 in 4 s (weich), 1 → 0 in 6 s (weich). */
function huelle(t) {
  if (t < EIN) return 0.5 - 0.5 * Math.cos((Math.PI * t) / EIN);
  return 0.5 + 0.5 * Math.cos((Math.PI * (t - EIN)) / (ZYKLUS - EIN));
}

/**
 * Audio-Sitzung setzen: "playback" zum Abspielen (Lautsprecher, auch bei Stummschalter),
 * "play-and-record" nur während einer Aufnahme (Bauschritt 4, js/koffer.js).
 */
export function setzeSitzung(typ = "playback") {
  try {
    if ("audioSession" in navigator) navigator.audioSession.type = typ;
  } catch {
    // ältere Geräte: ohne Audio-Sitzung weiter
  }
}

/** Welcher Klang ist eingestellt? Nur bekannte Werte, sonst Regen. */
export function gewaehlterKlang() {
  try {
    const wert = localStorage.getItem(SCHLUESSEL);
    return Object.hasOwn(KLAENGE, wert ?? "") ? wert : STANDARD;
  } catch {
    return STANDARD;
  }
}

/** Baut einmal den Tonweg: Klang → Angleichen → Atem → Stimme → Ein/Aus → Lautsprecher. */
function kontext() {
  if (k.ctx) return k.ctx;
  const Kontext = window.AudioContext || window.webkitAudioContext;
  if (!Kontext) return null;
  try {
    k.ctx = new Kontext();
  } catch {
    return null;
  }
  const c = k.ctx;
  k.klangGain = c.createGain();
  k.atemGain = c.createGain();
  k.stimmeGain = c.createGain();
  k.master = c.createGain();
  k.klangGain.gain.value = 0;
  k.atemGain.gain.value = 1 - ATEM_TIEFE; // das Steuersignal legt 0 … ATEM_TIEFE darauf
  k.stimmeGain.gain.value = k.unterStimme ? UNTER_STIMME : 1;
  k.master.gain.value = 0;
  k.klangGain.connect(k.atemGain).connect(k.stimmeGain).connect(k.master).connect(c.destination);
  c.addEventListener("statechange", zustandGeaendert);
  return c;
}

/** Steuersignal für den Atem: 10 s, ATEM_TIEFE × Hüllkurve. Niedrige Rate genügt. */
function atemPuffer() {
  const rate = 8000;
  const b = k.ctx.createBuffer(1, rate * ZYKLUS, rate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = ATEM_TIEFE * huelle(i / rate);
  return b;
}

/** Stiller Rechen-Kontext: liest und baut die Schleife, ohne etwas abzuspielen. */
function dekoder() {
  if (k.dekoder) return k.dekoder;
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!Offline) return null;
  try {
    k.dekoder = new Offline(2, 1, 48000);
  } catch {
    return null;
  }
  return k.dekoder;
}

/** decodeAudioData mit Versprechen – ältere Safari-Versionen kennen nur die Rückruf-Form. */
function dekodiere(bytes) {
  return new Promise((fertig, fehler) => {
    const r = k.dekoder.decodeAudioData(bytes, fertig, fehler);
    if (r?.then) r.then(fertig, fehler);
  });
}

/**
 * Macht aus dem Ausschnitt eine nahtlose Schleife, ohne ihn zu kopieren (schont Speicher und
 * hält das Öffnen schnell – der Notfallknopf darf nie warten):
 *   - Geschleift wird der Bereich [v, v + laenge). Hinter ihm liegen noch UEBERBLENDEN Sekunden.
 *   - Diese letzten Sekunden werden mit gleicher Leistung in den Anfang des Bereichs geblendet.
 *     Springt die Schleife vom Ende zum Anfang, geht es also genau mit dem Klang weiter, der
 *     am Ende folgen würde. Umgerechnet werden nur diese 4 s.
 * Dazu der Angleich-Faktor auf −30 dBFS (gemessen an jedem 16. Wert – genau genug).
 */
function baueSchleife(b) {
  const rate = b.sampleRate;
  const v = Math.round(VORLAUF * rate);
  const x = Math.round(UEBERBLENDEN * rate);
  const ende = b.length - Math.round(NACHLAUF * rate);
  const laenge = ende - v - x;
  let summe = 0;
  let anzahl = 0;
  let spitze = 0;
  for (let c = 0; c < b.numberOfChannels; c++) {
    const q = b.getChannelData(c);
    for (let i = 0; i < x; i++) {
      const a = (Math.PI / 2) * (i / x);
      q[v + i] = q[v + i] * Math.sin(a) + q[v + laenge + i] * Math.cos(a);
    }
    for (let i = v; i < v + laenge; i += 16) {
      summe += q[i] * q[i];
      anzahl += 1;
      spitze = Math.max(spitze, Math.abs(q[i]));
    }
  }
  const mittel = Math.sqrt(summe / anzahl) || 1;
  k.angleich = Math.min(ZIEL_PEGEL / mittel, SPITZE / (spitze || 1));
  return { puffer: b, von: v / rate, bis: (v + laenge) / rate };
}

/** Einmal beim Öffnen der App: Tonweg bauen und den eingestellten Klang vorbereiten. */
export function bereiteVor() {
  if (k.laden || !dekoder()) return k.laden;
  const art = gewaehlterKlang();
  k.laden = fetch(KLAENGE[art].datei)
    .then((antwort) => {
      if (!antwort.ok) throw new Error(`Klang ${art}: ${antwort.status}`);
      return antwort.arrayBuffer();
    })
    .then(dekodiere)
    .then((roh) => {
      k.schleife = baueSchleife(roh);
      if (k.laeuft && k.ctx) starteKlang(); // Tipp kam vor dem Lesen: jetzt sanft einsetzen
      return true;
    })
    .catch(() => {
      k.laden = null; // beim nächsten Start neu versuchen; der Ablauf läuft ohne Klang weiter
      return false;
    });
  return k.laden;
}

/* ---------------- Lautstärke ---------------- */

/** Laufende Rampen je Regler: Daraus lässt sich der Wert jederzeit genau berechnen (Codex R8 Nr. 3). */
const rampen = new WeakMap();

function wertJetzt(param, t) {
  const r = rampen.get(param);
  if (!r) return param.value;
  if (t >= r.t1) return r.nach;
  if (t <= r.t0) return r.von;
  return r.von + (r.nach - r.von) * ((t - r.t0) / (r.t1 - r.t0));
}

/** Gleitend zum Ziel – ausgehend vom Wert, den der Regler genau jetzt hat (kein Sprung beim Umkehren). */
function gleite(param, ziel, sekunden) {
  const t = k.ctx.currentTime;
  const jetzt = wertJetzt(param, t);
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
  else param.cancelScheduledValues(t);
  param.setValueAtTime(jetzt, t);
  param.linearRampToValueAtTime(ziel, t + sekunden);
  rampen.set(param, { von: jetzt, nach: ziel, t0: t, t1: t + sekunden });
}

/** Sofort auf einen Wert (nur, wenn ohnehin nichts zu hören ist). */
function setze(param, wert) {
  const t = k.ctx.currentTime;
  param.cancelScheduledValues(t);
  param.setValueAtTime(wert, t);
  rampen.set(param, { von: wert, nach: wert, t0: t, t1: t });
}

/* ---------------- Quellen ---------------- */

function starteKlang() {
  if (!k.schleife || k.quelle) return;
  const q = k.ctx.createBufferSource();
  q.buffer = k.schleife.puffer;
  q.loop = true;
  q.loopStart = k.schleife.von;
  q.loopEnd = k.schleife.bis;
  q.connect(k.klangGain);
  q.start(0, k.schleife.von);
  k.quelle = q;
  gleite(k.klangGain.gain, k.angleich, EINBLENDEN); // setzt immer weich ein, auch wenn er später kommt
}

/**
 * Atem-Steuersignal (neu) starten. phase = an welcher Stelle des 10-s-Zyklus es beginnen soll –
 * nach einer Unterbrechung die Stelle, an der der Kreis gerade steht (kein Sprung).
 */
function starteAtem(phase = 0) {
  try {
    k.atemQuelle?.stop();
  } catch {
    // schon angehalten
  }
  const q = k.ctx.createBufferSource();
  q.buffer = (k.atemDaten ??= atemPuffer());
  q.loop = true;
  q.connect(k.atemGain.gain);
  const t = k.ctx.currentTime;
  const p = ((phase % ZYKLUS) + ZYKLUS) % ZYKLUS;
  k.anker = t - p;
  q.start(t, p);
  k.atemQuelle = q;
}

/**
 * Wecker auf der Uhr des Tons (Codex R8 Nr. 4): Eine stille Quelle endet nach `sekunden`
 * Tonzeit. Hält das System den Ton an, steht auch der Wecker – Blende und Ende bleiben gleich lang.
 */
function stelleWecker(sekunden, aktion) {
  const q = k.ctx.createBufferSource();
  q.buffer = k.ctx.createBuffer(1, 1, k.ctx.sampleRate);
  q.loop = true;
  const stumm = k.ctx.createGain();
  stumm.gain.value = 0;
  q.connect(stumm).connect(k.ctx.destination);
  q.onended = () => {
    q.disconnect();
    stumm.disconnect();
    aktion();
  };
  const t = k.ctx.currentTime;
  q.start(t);
  q.stop(t + sekunden);
  k.wecker = q;
}

function stoppeWecker() {
  const w = k.wecker;
  k.wecker = null;
  if (!w) return;
  w.onended = null;
  try {
    w.stop();
    w.disconnect();
  } catch {
    // schon beendet
  }
}

/** Ganz anhalten: Quellen aus, Kontext ruhen lassen. */
function halteAn() {
  k.nr += 1; // offene Rückmeldungen gelten nicht mehr
  k.laeuft = false;
  k.ausklingend = false;
  k.pausiert = false;
  stoppeWecker();
  try {
    k.quelle?.stop();
    k.atemQuelle?.stop();
  } catch {
    // schon angehalten
  }
  k.quelle = null;
  k.atemQuelle = null;
  if (k.ctx) {
    setze(k.klangGain.gain, 0);
    setze(k.master.gain, 0);
    k.ctx.suspend().catch(() => {});
  }
}

function laeuftWirklich() {
  return k.ctx?.state === "running";
}

function meldeZustand() {
  document.dispatchEvent(new CustomEvent("ruhepol-ton", { detail: laeuftWirklich() && k.laeuft && !k.pausiert }));
}

/**
 * Nach einer Unterbrechung wieder einblenden – nur, wenn es noch derselbe Ablauf ist, er
 * sichtbar ist und nicht gerade ausklingt (Codex R8 Nr. 2).
 */
function blendeWiederEin(nr) {
  if (nr !== k.nr || !k.laeuft || !k.pausiert || k.ausklingend) return false;
  if (document.visibilityState === "hidden" || !laeuftWirklich()) return false;
  k.pausiert = false;
  starteAtem(k.uhr?.() ?? 0);
  gleite(k.master.gain, LAUT, WIEDER_EIN);
  meldeZustand();
  return true;
}

/**
 * Der Kontext wechselt seinen Zustand – auch ohne unser Zutun, etwa durch einen Anruf
 * (iOS: "interrupted") oder wenn das System ihn später doch wieder laufen lässt (Codex R8 Nr. 1).
 */
function zustandGeaendert() {
  if (k.laeuft && !k.ausklingend) {
    if (laeuftWirklich()) {
      blendeWiederEin(k.nr);
    } else if (!k.pausiert) {
      k.pausiert = true; // vom System angehalten: beim nächsten Laufen mit neuem Atemzug einblenden
      setze(k.master.gain, 0);
    }
  }
  meldeZustand();
}

/* ---------------- Steuerung von außen ---------------- */

/**
 * Beim Berühren des Notfallknopfs (pointerdown), noch vor dem Loslassen: den Ton-Kontext schon
 * anlegen. Das kostet im Browser bis zu 80 ms – so fällt es in die Zeit, in der der Finger noch
 * auf dem Knopf liegt, und die Akuthilfe erscheint beim Loslassen ohne Verzögerung.
 */
export function waermeVor() {
  kontext();
}

/** Uhr des Atemkreises (js/akut.js): nach einer Unterbrechung setzt der Klang dort wieder an. */
export function folgeUhr(stelle) {
  k.uhr = stelle;
}

/**
 * Startet den Klang. Muss direkt im Tipp-Ereignis aufgerufen werden – sonst blockiert iOS ihn.
 * Klingt er gerade aus („Noch eine Runde“), wird er ohne Sprung wieder lauter.
 * Ergebnis: true = Ton läuft, false = blockiert (der Ablauf läuft trotzdem, ohne Ton).
 */
export function starte() {
  setzeSitzung();
  if (!kontext()) return Promise.resolve(false); // beim ersten Tipp entsteht der Kontext – im Tipp
  const freigabe = k.ctx.resume();
  bereiteVor();
  k.nr += 1;
  k.pausiert = false;
  if (k.ausklingend) {
    k.ausklingend = false; // „Noch eine Runde“: Quellen laufen weiter, nur wieder lauter
    stoppeWecker();
  }
  if (!k.laeuft) {
    k.laeuft = true;
    starteAtem(0);
    starteKlang();
  }
  gleite(k.master.gain, LAUT, EINBLENDEN);
  return Promise.resolve(freigabe).then(laeuftWirklich, () => false);
}

/** Wo im Atemzyklus steht der Ton gerade? (Sekunden 0–10) – null, wenn er nicht läuft. */
export function zeitImZyklus() {
  if (!k.laeuft || k.pausiert || !laeuftWirklich()) return null;
  return (((k.ctx.currentTime - k.anker) % ZYKLUS) + ZYKLUS) % ZYKLUS;
}

/** Solange die Stimme spricht, ist der Klang leiser. */
export function unterStimme(an) {
  k.unterStimme = an;
  if (!k.ctx) return;
  gleite(k.stimmeGain.gain, an ? UNTER_STIMME : 1, 1.5);
}

/** Sanft beenden: in 5 s ausklingen, dann anhalten – beides auf der Uhr des Tons. */
export function stoppeSanft() {
  if (!k.laeuft || k.ausklingend) return;
  k.nr += 1;
  if (!laeuftWirklich() || k.pausiert) {
    halteAn();
    return;
  }
  k.ausklingend = true;
  gleite(k.master.gain, 0, AUSKLINGEN);
  const nr = k.nr;
  stelleWecker(AUSKLINGEN + 0.05, () => {
    if (k.nr === nr && k.ausklingend) halteAn();
  });
}

/** App im Hintergrund: Ton anhalten. Klingt er gerade aus, ganz beenden (Codex R8 Nr. 4). */
export function pausiere() {
  if (!k.ctx || !k.laeuft) return;
  k.nr += 1;
  if (k.ausklingend) {
    halteAn();
    return;
  }
  k.pausiert = true;
  setze(k.master.gain, 0);
  k.ctx.suspend().catch(() => {});
}

/**
 * Nach dem Zurückkehren in die App oder auf Tippen im Ablauf: Ton wieder freigeben und mit dem
 * Atemkreis weiter, sanft eingeblendet. Ohne Tipp kann iOS das ablehnen – dann folgt der Kreis
 * der Uhr, und der Ton kommt, sobald das System ihn wieder laufen lässt (zustandGeaendert) oder
 * jemand in den Ablauf tippt.
 */
export function setzeFort() {
  if (!k.laeuft || !k.ctx || k.ausklingend) return Promise.resolve(false);
  setzeSitzung();
  k.pausiert = true;
  const nr = ++k.nr;
  return Promise.resolve(k.ctx.resume()).then(
    () => blendeWiederEin(nr) || (nr === k.nr && laeuftWirklich() && !k.pausiert),
    () => false,
  );
}
