/*
  Ruhepol – Klang im Ablauf (Bauschritt 5; ersetzt den Platzhalter-Ton aus Bauschritt 3)

  Was zu hören ist:
    - ein Naturklang (Regen, Meer oder Wald – voreingestellt Regen, Auswahl im Koffer),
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

  Bauschritt 6 (Koffer):
    - Atemrhythmus wählbar (Ruhig 4–6, Box 4-4-4-4, Tief 4-7-8). Beim Halten bleibt die
      Lautstärke stehen, wie der Kreis. Der Rhythmus gilt ab dem Start eines Ablaufs.
    - Klangwahl und Lautstärke (−6 … +6 dB um den Grundwert 0,4) aus js/einstellungen.js.
    - Probe im Koffer: der gewählte Klang 8 s, weich ein- und ausgeblendet.
    - Begleitsätze (js/begleitung.js) laufen über denselben Ton-Kontext, aber an Klang und
      Ausblenden vorbei: So spielen sie auf dem iPhone auch mitten im Ablauf, ohne neuen Tipp,
      setzen weich ein, und der Abschluss-Satz klingt noch, während der Klang ausklingt.
*/

import * as einst from "./einstellungen.js";

/** Aktueller Atemrhythmus in Sekunden (ein, halten, aus, halten) – gesetzt bei jedem Start. */
let muster = einst.rhythmus();
const laenge = (m) => m.ein + m.halten + m.aus + m.pause;

/** Länge eines Atemzugs in Sekunden. */
export function zyklus() {
  return laenge(muster);
}

/** Welcher Teil des Atemzugs ist bei t Sekunden? "ein" | "halten" | "aus" | "pause". */
export function atemTeil(t, m = muster) {
  if (t < m.ein) return "ein";
  if (t < m.ein + m.halten) return "halten";
  if (t < m.ein + m.halten + m.aus) return "aus";
  return "pause";
}

/** Wie weit ist der Atem geöffnet (0 … 1)? Weich beim Ein- und Ausatmen, ruhig beim Halten. */
export function atemAnteil(t, m = muster) {
  const weich = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(Math.max(x, 0), 1));
  const teil = atemTeil(t, m);
  if (teil === "ein") return weich(t / m.ein);
  if (teil === "halten") return 1;
  if (teil === "aus") return 1 - weich((t - m.ein - m.halten) / m.aus);
  return 0;
}

/** Mitgelieferte Klänge (Ausschnitte von 94 s, MP3). */
export const KLAENGE = {
  regen: { datei: "./klaenge/regen.mp3" },
  meer: { datei: "./klaenge/meer.mp3" },
  wald: { datei: "./klaenge/wald.mp3" },
};
// Lautstärke der Musik, eingemessen am 03.12.2026 (Nachweis: nachweise/klaenge/QUELLE-UND-LIZENZ.md)
const PEGEL_ARIA = 1.14;  // −26,6 LUFS → −25,4 LUFS wie die Naturklänge im Mittel
const PEGEL_SATIE = 1.06; // −26,0 LUFS → −25,4 LUFS
/**
 * Nur beim Einschlafen (Wahl Marco 03.12.2026): zusätzlich Bergbach und zwei Klavierstücke.
 * Musik wird als ganzes Stück wiederholt (ohne Überblendung); `pegel` ist fest eingemessen,
 * damit sie so laut klingt wie die Naturklänge (gleiche Lautheit nach dem Rundfunk-Verfahren).
 */
export const SCHLAF_KLAENGE = {
  ...KLAENGE,
  bergbach: { datei: "./klaenge/bergbach.mp3" },
  goldberg: { datei: "./klaenge/aria.mp3", musik: true, pegel: PEGEL_ARIA },
  gymnopedie: { datei: "./klaenge/satie.mp3", musik: true, pegel: PEGEL_SATIE },
};
const STANDARD = "regen";
const SCHLUESSEL = "ruhepol-klang"; // die Wahl im Koffer (js/koffer-wahl.js)

const ZIEL_PEGEL = 10 ** (-30 / 20); // −30 dBFS im Mittel
const SPITZE = 0.9;
const GRUND = 0.4;          // Grundlautstärke nach dem Angleichen (s5-v6: von 0,7 gesenkt, iPhone-Test)
const UNTER_STIMME = 0.25;  // Anteil, solange die Stimme spricht (s5-v6: von 0,35 gesenkt)
const PROBE_DAUER = 8;      // s, Probe im Koffer
const SATZ_BLENDE = 0.06;   // s, weicher Einsatz eines Begleitsatzes

/** Lautstärke des Klangs aus dem Koffer: Grundwert ± 6 dB. */
function laut() {
  return GRUND * 10 ** (einst.lautstaerke() / 20);
}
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
  atemDaten: null,   // Steuersignal zum aktuellen Rhythmus
  atemFuer: null,    // für welchen Rhythmus atemDaten gebaut ist
  geladen: null,     // welcher Klang in k.schleife liegt
  neuLaden: false,   // Klang wurde während eines Ablaufs gewechselt: danach neu lesen
  probe: null,       // { quelle, gain } – Probe im Koffer
  saetze: new Set(), // gerade klingende Begleitsätze
};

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

/** Steuersignal für den Atem: ein Atemzug lang, ATEM_TIEFE × Öffnung. Niedrige Rate genügt. */
function atemPuffer() {
  if (k.atemDaten && k.atemFuer === muster) return k.atemDaten;
  const rate = 8000;
  const b = k.ctx.createBuffer(1, Math.round(rate * zyklus()), rate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = ATEM_TIEFE * atemAnteil(i / rate);
  k.atemDaten = b;
  k.atemFuer = muster;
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
  const angleich = Math.min(ZIEL_PEGEL / mittel, SPITZE / (spitze || 1));
  return { puffer: b, von: v / rate, bis: (v + laenge) / rate, angleich };
}

/**
 * Musik: das ganze Stück wird wiederholt, ohne Überblendung – es endet von selbst leise, dann
 * beginnt es von vorn. Nichts wird umgerechnet oder kopiert; die Lautstärke ist fest eingemessen.
 */
function baueMusik(b, pegel) {
  return { puffer: b, von: 0, bis: b.duration, angleich: pegel }; // ganzes Stück (Codex Einschlafen R3 Nr. 4)
}

/** Einmal beim Öffnen der App: Tonweg bauen und den eingestellten Klang vorbereiten. */
export function bereiteVor() {
  // Ist inzwischen ein anderer Klang gewählt (z. B. durch eine Sicherung in einem zweiten Fenster),
  // den alten nicht weiter verwenden – solange gerade nichts läuft (Codex R29 Nr. 2)
  if (!k.laeuft && k.geladen && k.geladen !== gewaehlterKlang()) {
    k.schleife = null;
    k.geladen = null;
    k.laden = null;
  }
  if (k.laden || !dekoder()) return k.laden;
  const art = gewaehlterKlang();
  const laden = fetch(KLAENGE[art].datei)
    .then((antwort) => {
      if (!antwort.ok) throw new Error(`Klang ${art}: ${antwort.status}`);
      return antwort.arrayBuffer();
    })
    .then(dekodiere)
    .then((roh) => {
      if (k.laden !== laden) return false; // inzwischen anderer Klang gewählt
      k.schleife = baueSchleife(roh);
      k.angleich = k.schleife.angleich;
      k.geladen = art;
      if (k.laeuft && k.ctx) starteKlang(); // Tipp kam vor dem Lesen: jetzt sanft einsetzen
      return true;
    })
    .catch(() => {
      if (k.laden === laden) k.laden = null; // beim nächsten Start neu versuchen; ohne Klang weiter
      return false;
    });
  k.laden = laden;
  return laden;
}

/**
 * Im Koffer einen anderen Klang gewählt: merken und neu lesen. Läuft gerade ein Ablauf
 * (in einem anderen Fenster), gilt der neue Klang ab dem nächsten.
 * Ergebnis: false, wenn das Gerät die Wahl nicht speichern lässt.
 */
export function waehleKlang(art) {
  if (!Object.hasOwn(KLAENGE, art)) return false;
  try {
    localStorage.setItem(SCHLUESSEL, art);
  } catch {
    return false;
  }
  if (k.geladen === art && k.schleife) return true;
  if (k.laeuft) {
    k.neuLaden = true;
    return true;
  }
  stoppeProbe();
  k.schleife = null;
  k.geladen = null;
  k.laden = null;
  bereiteVor();
  return true;
}

/**
 * Sicherung einlesen (js/sicherung.js): Lässt sich die Aufnahme wirklich entschlüsseln?
 * Ergebnis: ihre Länge in Sekunden. Die Bytes selbst bleiben unverändert (Kopie wird gelesen).
 */
export function pruefeAufnahme(bytes) {
  if (!dekoder()) return Promise.reject(new Error("kein Web Audio"));
  return dekodiere(bytes.slice(0)).then((puffer) => puffer.duration);
}

/** Liest eine kurze Tondatei (Begleitsatz) zu einem abspielbaren Puffer. */
export function lesePuffer(datei) {
  if (!dekoder()) return Promise.reject(new Error("kein Web Audio"));
  return fetch(datei)
    .then((antwort) => {
      if (!antwort.ok) throw new Error(`${datei}: ${antwort.status}`);
      return antwort.arrayBuffer();
    })
    .then(dekodiere);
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
  q.buffer = atemPuffer();
  q.loop = true;
  q.connect(k.atemGain.gain);
  const t = k.ctx.currentTime;
  const z = zyklus();
  const p = ((phase % z) + z) % z;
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
  if (k.neuLaden) {
    // Im Koffer wurde während des Ablaufs ein anderer Klang gewählt: jetzt neu lesen.
    k.neuLaden = false;
    k.schleife = null;
    k.geladen = null;
    k.laden = null;
    bereiteVor();
  }
  if (k.ctx) {
    setze(k.klangGain.gain, 0);
    setze(k.master.gain, 0);
    ruheWennStill();
  }
}

/** Kontext ruhen lassen – aber erst, wenn kein Begleitsatz und keine Probe mehr klingt. */
function ruheWennStill() {
  if (!k.ctx || k.laeuft || k.probe || k.saetze.size || schlaf.laeuft) return;
  k.ctx.suspend().catch(() => {});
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
  gleite(k.master.gain, laut(), WIEDER_EIN);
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
  // Klangwahl aus einem zweiten Fenster: vor dem Start den gewählten Klang nachladen (Codex R29 Nr. 2)
  if (!k.laeuft && k.geladen && k.geladen !== gewaehlterKlang()) bereiteVor();
  setzeSitzung();
  // Der Rhythmus gilt für diesen Ablauf – auch für den Kreis, wenn es keinen Ton gibt.
  const neu = einst.rhythmus();
  const anderer = laenge(neu) !== zyklus() || neu.ein !== muster.ein || neu.halten !== muster.halten;
  muster = neu;
  if (!kontext()) return Promise.resolve(false); // beim ersten Tipp entsteht der Kontext – im Tipp
  // Erst aufräumen (kann den Kontext ruhen lassen), dann im selben Tipp freigeben (Codex Einschlafen R1 Nr. 1, R2 Nr. 1)
  schlafSofortAus(); // ein noch ausklingendes Einschlafen nie unter die Akuthilfe legen
  const freigabe = k.ctx.resume();
  stoppeProbe();
  bereiteVor();
  k.nr += 1;
  k.pausiert = false;
  if (k.ausklingend) {
    k.ausklingend = false; // „Noch eine Runde“: Quellen laufen weiter, nur wieder lauter
    stoppeWecker();
    if (anderer) starteAtem(0); // im Koffer inzwischen ein anderer Rhythmus
  }
  if (!k.laeuft) {
    k.laeuft = true;
    starteAtem(0);
    starteKlang();
  }
  gleite(k.master.gain, laut(), EINBLENDEN);
  return Promise.resolve(freigabe).then(laeuftWirklich, () => false);
}

/** Wo im Atemzug steht der Ton gerade? (Sekunden 0 … zyklus) – null, wenn er nicht läuft. */
export function zeitImZyklus() {
  if (!k.laeuft || k.pausiert || !laeuftWirklich()) return null;
  const z = zyklus();
  return (((k.ctx.currentTime - k.anker) % z) + z) % z;
}

/** Kann dieses Gerät überhaupt Töne lesen (Web Audio)? Sonst gibt es keinen Fahrmodus (Codex R23 Nr. 1). */
export function tonMoeglich() {
  // Lesen UND Abspielen müssen gehen (Codex R24 Nr. 4)
  return Boolean(dekoder()) && Boolean(window.AudioContext || window.webkitAudioContext);
}

/**
 * Fahrmodus: Hängt das Lesen des Klangs, den alten Versuch freigeben und neu beginnen.
 * Verspätete Ergebnisse des alten Versuchs verwirft bereiteVor() selbst (k.laden !== laden).
 * (Codex R24 Nr. 1)
 */
export function klangNeuVersuchen() {
  if (klangDa()) return Promise.resolve(true);
  k.laden = null;
  return bereiteVor();
}

/** Liegt der Naturklang fertig gelesen bereit? (Fahrmodus startet erst dann, Codex R22 Nr. 2) */
export function klangDa() {
  return Boolean(k.schleife) && k.geladen === gewaehlterKlang();
}

/** Fahrmodus: Läuft der Ton-Kontext UND ist der Naturklang wirklich gestartet? (Codex R21 Nr. 2) */
export function klangLaeuft() {
  return hoerbar() && Boolean(k.quelle);
}

/** Läuft der Ton-Kontext gerade hörbar? (Begleitsätze spielen nur dann.) */
export function hoerbar() {
  return laeuftWirklich() && !k.pausiert;
}

/* ---------------- Begleitsätze (js/begleitung.js) ---------------- */

/**
 * Spielt einen Begleitsatz – weich eingesetzt, an Klang und Ausblenden vorbei.
 * Ergebnis: Versprechen, das beim Ende erfüllt wird (true = zu Ende gespielt, false = abgebrochen).
 */
export function spieleSatz(puffer) {
  if (!k.ctx || !laeuftWirklich()) return Promise.resolve(false);
  const c = k.ctx;
  const q = c.createBufferSource();
  const g = c.createGain();
  q.buffer = puffer;
  q.connect(g).connect(c.destination);
  const t = c.currentTime;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(1, t + SATZ_BLENDE);
  const eintrag = { q, g, abgebrochen: false, ende: null };
  k.saetze.add(eintrag);
  return new Promise((fertig) => {
    eintrag.ende = () => {
      if (!k.saetze.delete(eintrag)) return; // schon abgeschlossen
      q.onended = null;
      q.disconnect();
      g.disconnect();
      fertig(!eintrag.abgebrochen);
      ruheWennStill();
    };
    q.onended = eintrag.ende;
    q.start(t);
  });
}

/**
 * Alle Begleitsätze sofort beenden und abschließen – vor dem Anhalten des Tonkontexts.
 * Bei angehaltener Tonuhr käme `onended` sonst erst beim nächsten Start (Codex R13 Nr. 2).
 */
function beendeSaetzeSofort() {
  for (const e of [...k.saetze]) {
    e.abgebrochen = true;
    try {
      e.q.stop();
    } catch {
      // schon beendet
    }
    e.ende();
  }
}

/** Alle Begleitsätze leise beenden (Ablauf verlassen, Phase gewechselt). */
export function stoppeSaetze() {
  if (!k.ctx) return;
  if (!laeuftWirklich()) {
    // Steht die Tonuhr, käme eine geplante Ausblende erst beim nächsten Start (Codex R15 Nr. 1).
    beendeSaetzeSofort();
    return;
  }
  const t = k.ctx.currentTime;
  for (const e of k.saetze) {
    e.abgebrochen = true;
    try {
      e.g.gain.cancelScheduledValues(t);
      e.g.gain.setValueAtTime(e.g.gain.value, t);
      e.g.gain.linearRampToValueAtTime(0, t + 0.25);
      e.q.stop(t + 0.3);
    } catch {
      // schon beendet
    }
  }
}

/* ---------------- Koffer: Probe und Lautstärke ---------------- */

/**
 * Probe im Koffer: der gewählte Klang 8 s, weich ein- und ausgeblendet, in der eingestellten
 * Lautstärke. Muss im Tipp aufgerufen werden (iOS). Während eines Ablaufs keine Probe.
 * Ergebnis: true = Probe klingt, false = nicht möglich.
 */
let probeNr = 0;           // jede Probe und jedes Stoppen zählt hoch: wartende Proben verfallen (Codex R46 Nr. 1)
let probenGesperrt = false; // während einer Mikrofonaufnahme keine Probe (Codex R46 Nr. 2)

/** Während der Aufnahme: Naturklang-Proben beenden und sperren. */
export function sperreProben(an) {
  probenGesperrt = Boolean(an);
  if (!probenGesperrt) return;
  // Sofort stumm, nicht weich: das Mikrofon soll den Klang nicht aufnehmen (Codex R47 Nr. 2)
  const p = k.probe;
  if (p && k.ctx) {
    try {
      p.g.gain.cancelScheduledValues(k.ctx.currentTime);
      p.g.gain.setValueAtTime(0, k.ctx.currentTime);
    } catch {
      // schon beendet
    }
  }
  stoppeProbe();
}

export function probeGesperrt() {
  return probenGesperrt;
}

export async function probe() {
  if (probenGesperrt || schlaf.laeuft) return false;
  setzeSitzung();
  if (k.laeuft && k.ausklingend) halteAn(); // Ablauf gerade verlassen: Ausklingen nicht abwarten
  if (k.laeuft || !kontext()) return false;
  const freigabe = k.ctx.resume(); // im Tipp
  stoppeProbe();
  const nr = ++k.nr;
  const pnr = ++probeNr;
  await bereiteVor();
  try {
    await freigabe;
  } catch {
    return false;
  }
  if (nr !== k.nr || pnr !== probeNr || probenGesperrt || k.laeuft || !k.schleife || !laeuftWirklich()) {
    ruheWennStill();
    return false;
  }
  const c = k.ctx;
  const q = c.createBufferSource();
  const g = c.createGain();
  q.buffer = k.schleife.puffer;
  q.loop = true;
  q.loopStart = k.schleife.von;
  q.loopEnd = k.schleife.bis;
  q.connect(g).connect(c.destination);
  const t = c.currentTime;
  const ziel = k.angleich * laut();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(ziel, t + 1);
  g.gain.setValueAtTime(ziel, t + PROBE_DAUER - 1.5);
  g.gain.linearRampToValueAtTime(0, t + PROBE_DAUER);
  const eintrag = { q, g, bis: t + PROBE_DAUER };
  k.probe = eintrag;
  q.onended = () => {
    q.disconnect();
    g.disconnect();
    if (k.probe === eintrag) {
      k.probe = null;
      document.dispatchEvent(new CustomEvent("ruhepol-probe-ende"));
      ruheWennStill();
    }
  };
  q.start(t, k.schleife.von + 20); // nicht ganz vom Anfang: dort liegt die Überblendung
  q.stop(t + PROBE_DAUER + 0.05);
  return true;
}

/** Probe sofort (weich) beenden. */
export function stoppeProbe() {
  probeNr += 1; // auch eine noch wartende Probe (Laden, Tonfreigabe) gilt nicht mehr
  const p = k.probe;
  if (!p || !k.ctx) return;
  k.probe = null;
  const t = k.ctx.currentTime;
  try {
    p.g.gain.cancelScheduledValues(t);
    p.g.gain.setValueAtTime(p.g.gain.value, t);
    p.g.gain.linearRampToValueAtTime(0, t + 0.3);
    p.q.stop(t + 0.35);
  } catch {
    // schon beendet
  }
  document.dispatchEvent(new CustomEvent("ruhepol-probe-ende"));
}

/** Klingt gerade eine Probe? */
export function probeLaeuft() {
  return Boolean(k.probe);
}

/** Lautstärke im Koffer geändert: eine laufende Probe folgt sofort (weich). */
export function lautstaerkeGeaendert() {
  const p = k.probe;
  if (!p || !k.ctx) return;
  const t = k.ctx.currentTime;
  if (t > p.bis - 1.6) return; // blendet schon aus
  const ziel = k.angleich * laut();
  p.g.gain.cancelScheduledValues(t);
  p.g.gain.setValueAtTime(p.g.gain.value, t);
  p.g.gain.linearRampToValueAtTime(ziel, t + 0.3);
  p.g.gain.setValueAtTime(ziel, p.bis - 1.5);
  p.g.gain.linearRampToValueAtTime(0, p.bis);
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
  if (k.ctx && !k.laeuft && k.saetze.size) {
    beendeSaetzeSofort(); // Abschluss-Satz nach dem Ausklingen: im Hintergrund nicht weitersprechen
    k.ctx.suspend().catch(() => {});
  }
  if (!k.ctx || !k.laeuft) return;
  k.nr += 1;
  if (k.ausklingend) {
    halteAn();
    beendeSaetzeSofort(); // auch der Abschluss-Satz verstummt im Hintergrund
    k.ctx.suspend().catch(() => {});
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

/* ---------------- Einschlafen (Baustein nach Schritt 12) ----------------
   Eigener Weg neben dem Ablauf der Akuthilfe: ein Klang (auch Bergbach oder Musik), ohne
   Atem-Schwingung, in der Lautstärke aus dem Koffer. Er setzt in 3 s ein und wird in den letzten
   2 Minuten der gewählten Dauer langsam leiser, dann ist Stille. Geplant auf der Tonuhr: Hält das
   System den Ton an, steht auch das Ende. Der Koffer und der Ablauf der Akuthilfe bleiben unberührt. */

const SCHLAF_AUSBLENDEN = 120; // s am Ende
const SCHLAF_UNTER_STIMME = 0.5; // Anteil, solange ein Satz klingt

const schlaf = {
  laeuft: false,
  nr: 0,
  art: null,
  schleife: null,   // { puffer, von, bis, angleich } des gewählten Klangs
  laden: null,
  quelle: null,
  gain: null,       // Ein- und Ausblenden
  stimme: null,     // leiser unter einem Satz
  ende: null,       // Rückruf, wenn der Klang von selbst ausgeklungen ist
  t0: 0,
  dauer: 0,
};

/** Klang für das Einschlafen lesen (beim Öffnen der Seite und bei jeder Wahl). */
export function bereiteSchlafVor(art) {
  if (!Object.hasOwn(SCHLAF_KLAENGE, art) || !dekoder()) return Promise.resolve(false);
  if (schlaf.art === art && (schlaf.schleife || schlaf.laden)) return schlaf.laden ?? Promise.resolve(true);
  // Derselbe Klang wie im Koffer und schon gelesen: mitbenutzen (spart Speicher)
  if (art === k.geladen && k.schleife) {
    schlaf.art = art;
    schlaf.schleife = k.schleife;
    schlaf.laden = null;
    return Promise.resolve(true);
  }
  schlaf.art = art;
  schlaf.schleife = null;
  const laden = fetch(SCHLAF_KLAENGE[art].datei)
    .then((antwort) => {
      if (!antwort.ok) throw new Error(`Klang ${art}: ${antwort.status}`);
      return antwort.arrayBuffer();
    })
    .then((daten) => {
      // Inzwischen anderes Stück gewählt: gar nicht erst dekodieren (Speicher, Codex Einschlafen R3 Nr. 1)
      if (schlaf.laden !== laden) throw new Error("überholt");
      return dekodiere(daten);
    })
    .then((roh) => {
      if (schlaf.laden !== laden) return false; // inzwischen anderer Klang gewählt
      const eintrag = SCHLAF_KLAENGE[art];
      schlaf.schleife = eintrag.musik ? baueMusik(roh, eintrag.pegel) : baueSchleife(roh);
      schlaf.laden = null;
      if (schlaf.laeuft && !schlaf.quelle) starteSchlafKlang(); // Tipp kam vor dem Lesen
      return true;
    })
    .catch(() => {
      if (schlaf.laden === laden) schlaf.laden = null;
      return false;
    });
  schlaf.laden = laden;
  return laden;
}

/** Hängendes Lesen verwerfen: ein neuer Tipp liest frisch; ein spätes Ergebnis zählt nicht mehr (Codex Einschlafen R2 Nr. 3). */
export function verwirfSchlafLaden() {
  if (!schlaf.schleife) {
    schlaf.laden = null;
    schlaf.art = null;
  }
}

export function schlafKlangDa(art) {
  return schlaf.art === art && Boolean(schlaf.schleife);
}

function starteSchlafKlang() {
  const c = k.ctx;
  if (!c || !schlaf.schleife || schlaf.quelle) return;
  const q = c.createBufferSource();
  q.buffer = schlaf.schleife.puffer;
  q.loop = true;
  q.loopStart = schlaf.schleife.von;
  q.loopEnd = schlaf.schleife.bis;
  q.connect(schlaf.gain);
  const t = c.currentTime;
  const ziel = schlaf.schleife.angleich * laut();
  // Rest der Zeit ab jetzt (kam der Klang später als der Tipp, endet er trotzdem pünktlich)
  const ende = schlaf.t0 + schlaf.dauer;
  const blendeAb = Math.max(t + EINBLENDEN, ende - SCHLAF_AUSBLENDEN);
  const g = schlaf.gain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(ziel, t + EINBLENDEN);
  g.setValueAtTime(ziel, blendeAb);
  g.linearRampToValueAtTime(0, Math.max(blendeAb + 1, ende));
  q.start(t, schlaf.schleife.von);
  q.stop(Math.max(blendeAb + 1, ende) + 0.05);
  const nr = schlaf.nr;
  q.onended = () => {
    q.disconnect();
    if (schlaf.quelle === q) schlaf.quelle = null;
    if (nr === schlaf.nr && schlaf.laeuft) beendeSchlafJetzt(true);
  };
  schlaf.quelle = q;
}

/**
 * Einschlafen starten – MUSS im Tipp aufgerufen werden (iOS gibt Ton nur dann frei).
 * minuten: 15, 30 oder 45. ende: Rückruf, wenn der Klang von selbst ausgeklungen ist.
 * Ergebnis: Versprechen – true, wenn der Ton läuft.
 */
export function starteSchlaf(art, minuten, ende) {
  // Akuthilfe gerade verlassen und klingt noch aus: Ausklingen nicht abwarten (wie bei der Probe)
  if (k.laeuft && k.ausklingend) halteAn();
  if (k.laeuft || !Object.hasOwn(SCHLAF_KLAENGE, art) || ![15, 30, 45].includes(minuten)) {
    return Promise.resolve(false);
  }
  setzeSitzung();
  if (!kontext()) return Promise.resolve(false);
  // Erst aufräumen (das kann den Kontext ruhen lassen), dann im selben Tipp freigeben (Codex Einschlafen Nr. 2)
  stoppeProbe();
  beendeSchlafJetzt(false);
  const freigabe = k.ctx.resume(); // im Tipp
  schlaf.nr += 1;
  schlaf.laeuft = true;
  schlaf.ende = ende ?? null;
  schlaf.dauer = minuten * 60;
  schlaf.t0 = k.ctx.currentTime;
  schlaf.stimme = k.ctx.createGain();
  schlaf.gain = k.ctx.createGain();
  schlaf.gain.gain.value = 0;
  schlaf.gain.connect(schlaf.stimme).connect(k.ctx.destination);
  bereiteSchlafVor(art);
  starteSchlafKlang(); // liegt der Klang noch nicht bereit, setzt er nach dem Lesen ein
  return Promise.resolve(freigabe).then(laeuftWirklich, () => false);
}

/** Läuft das Einschlafen gerade? */
export function schlafLaeuft() {
  return schlaf.laeuft;
}

/** Während ein Satz klingt, den Klang etwas zurücknehmen. */
export function schlafUnterStimme(an) {
  if (!schlaf.laeuft || !k.ctx) return;
  gleite(schlaf.stimme.gain, an ? SCHLAF_UNTER_STIMME : 1, 1.5);
}

/** Vorzeitig beenden (Tipp, Ansicht verlassen, Hintergrund): weich in `sekunden`, dann still. */
export function stoppeSchlaf(sekunden = 5) {
  if (!schlaf.laeuft) return;
  stoppeSaetze(); // ein gerade gesprochener Satz endet sofort leise
  if (!k.ctx || !laeuftWirklich() || sekunden <= 0) {
    beendeSchlafJetzt(false);
    return;
  }
  const t = k.ctx.currentTime;
  const g = schlaf.gain.gain;
  const jetzt = g.value;
  g.cancelScheduledValues(t);
  g.setValueAtTime(jetzt, t);
  g.linearRampToValueAtTime(0, t + sekunden);
  const nr = ++schlaf.nr; // das geplante Ende gilt nicht mehr
  schlaf.ende = null;
  try {
    schlaf.quelle?.stop(t + sekunden + 0.05);
  } catch {
    // schon beendet
  }
  const q = schlaf.quelle;
  if (q) q.onended = () => { q.disconnect(); if (nr === schlaf.nr) beendeSchlafJetzt(false); };
  else beendeSchlafJetzt(false);
}

/** Sofort still, auch mitten im Ausklingen (Akuthilfe, Hilfe, Hintergrund). */
export function schlafSofortAus() {
  if (schlaf.laeuft) beendeSchlafJetzt(false);
}

/** Aufräumen. vonSelbst: der Klang ist planmäßig ausgeklungen – dann den Rückruf melden. */
function beendeSchlafJetzt(vonSelbst) {
  const warAktiv = schlaf.laeuft;
  const rueckruf = schlaf.ende;
  schlaf.laeuft = false;
  schlaf.ende = null;
  schlaf.nr += 1;
  try {
    schlaf.quelle?.stop();
  } catch {
    // schon beendet
  }
  schlaf.quelle?.disconnect();
  schlaf.quelle = null;
  schlaf.gain?.disconnect();
  schlaf.stimme?.disconnect();
  schlaf.gain = null;
  schlaf.stimme = null;
  if (warAktiv) {
    beendeSaetzeSofort();
    ruheWennStill();
    // Musik belegt dekodiert bis rund 115 MB: nach dem Ende freigeben, beim nächsten Start neu lesen
    // (Codex Einschlafen R3 Nr. 1). Die kurzen Naturklänge bleiben bereit.
    if (SCHLAF_KLAENGE[schlaf.art]?.musik) {
      schlaf.schleife = null;
      schlaf.laden = null;
      schlaf.art = null;
    }
  }
  if (warAktiv && vonSelbst && rueckruf) rueckruf();
}
