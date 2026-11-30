/*
  Ruhepol – die Stimme beim Ankommen: Ablage, Wahl und Abspielen im Ablauf (Bauschritt 4)

  Was diese Datei tut:
    1. Ablage:   Eine Aufnahme liegt in der Gerätedatenbank (IndexedDB "ruhepol",
                 Bereich "aufnahmen", Eintrag "stimme"). Sie verlässt das Gerät nie.
                 Gespeichert werden die rohen Bytes (ArrayBuffer), kein Blob – ältere
                 Safari-Versionen hatten Fehler mit Blobs in IndexedDB (wie im Technik-Test).
    2. Ablauf:   Beim Öffnen der App wird die Aufnahme schon in einen Spieler geladen.
                 So kann sie im selben Tipp starten wie der Ablauf – nur dann gibt iOS
                 den Ton frei. Wird schneller getippt, als die Ablage lesen kann, gibt
                 der Tipp den Spieler mit einem stillen Ton frei; die Stimme beginnt dann,
                 sobald sie gelesen ist (Befund Codex Runde 4, Nr. 1).
    3. Mehrere Fenster: Speichern und Löschen werden anderen offenen Fenstern der App
                 gemeldet (BroadcastChannel – bleibt im Gerät, keine Verbindung nach außen).
    4. Wahl:     Im Koffer wird gewählt, wer beim Ankommen spricht (Änderungswunsch Marco):
                   eigene  die eigene Aufnahme (erste Wahl, sobald eine gespeichert ist)
                   frau    mitgelieferte ruhige Frauenstimme (Standard ohne eigene Aufnahme)
                   mann    mitgelieferte ruhige Männerstimme
                 Die mitgelieferten Stimmen sind feste, vorher erzeugte und geprüfte Tondateien
                 (ElevenLabs, Nachweis: nachweise/stimmen/QUELLE-UND-LIZENZ.md). Sie liegen in
                 der App und in der Offline-Kopie – im Ablauf spricht keine KI.
                 Sie werden vorab gelesen und wie die eigene Aufnahme aus dem Speicher gespielt:
                 Ein Tonspieler fragt Dateien sonst stückweise an, und das beantwortet die
                 Offline-Kopie nicht zuverlässig (Safari).
                 Die Wahl liegt nur im Gerät (localStorage "ruhepol-stimme").
    Aufnehmen, Anhören, Löschen und Wählen auf der Seite „Mein Koffer“: js/koffer.js.

  Meldungen an den Ablauf (js/akut.js), als Ereignis "ruhepol-stimme" am document:
    "start"  die Stimme ist wirklich zu hören
    "ende"   die Aufnahme ist zu Ende gespielt
    "fehler" die Stimme konnte nicht abspielen (der Ablauf geht mit den festen Sätzen weiter)
*/

import { setzeSitzung } from "./ton.js";

const DB_NAME = "ruhepol";
const DB_VERSION = 1;
const BEREICH = "aufnahmen";
const STIMME_ID = "stimme";

/* ---------------- 1. Ablage ---------------- */

let dbVersprechen = null;

function oeffneDb() {
  if (!dbVersprechen) {
    dbVersprechen = new Promise((fertig, fehler) => {
      if (!("indexedDB" in window)) {
        fehler(new Error("kein IndexedDB"));
        return;
      }
      let aufgegeben = false;
      const anfrage = indexedDB.open(DB_NAME, DB_VERSION);
      anfrage.onupgradeneeded = () => {
        if (!anfrage.result.objectStoreNames.contains(BEREICH)) {
          anfrage.result.createObjectStore(BEREICH, { keyPath: "id" });
        }
      };
      anfrage.onsuccess = () => {
        const db = anfrage.result;
        // Kam die Öffnung erst nach dem Aufgeben (blockiert), Verbindung gleich schließen (Nr. 9).
        if (aufgegeben) {
          db.close();
          return;
        }
        // Öffnet eine neuere Version der App die Datenbank, diese Verbindung freigeben.
        db.onversionchange = () => {
          db.close();
          dbVersprechen = null;
        };
        fertig(db);
      };
      anfrage.onerror = () => fehler(anfrage.error);
      anfrage.onblocked = () => {
        aufgegeben = true;
        fehler(new Error("Datenbank blockiert"));
      };
    }).catch((f) => {
      dbVersprechen = null; // beim nächsten Mal neu versuchen
      throw f;
    });
  }
  return dbVersprechen;
}

/** Führt eine Aktion aus und wartet, bis die Datenbank sie wirklich abgeschlossen hat. */
async function imBereich(modus, aktion) {
  const db = await oeffneDb();
  return new Promise((fertig, fehler) => {
    const tx = db.transaction(BEREICH, modus);
    const anfrage = aktion(tx.objectStore(BEREICH));
    tx.oncomplete = () => fertig(anfrage.result);
    tx.onerror = () => fehler(tx.error);
    tx.onabort = () => fehler(tx.error ?? new Error("abgebrochen"));
  });
}

/** Liest die Aufnahme: { id, typ, dauer, erstellt, bytes } oder undefined. */
export function lade() {
  return imBereich("readonly", (b) => b.get(STIMME_ID));
}

/**
 * Speichert die Aufnahme (ersetzt eine frühere) und wählt sie – die eigene Stimme ist erste Wahl.
 * Lädt sie für den Ablauf und meldet es anderen Fenstern.
 */
export async function speichere({ typ, dauer, bytes }) {
  const eintrag = { id: STIMME_ID, nr: neueNr(), typ, dauer, erstellt: Date.now(), bytes };
  await imBereich("readwrite", (b) => b.put(eintrag));
  eigeneDa = true;
  const wahlGemerkt = merkeWahl("eigene");
  meldeFenster("gespeichert");
  if (wirksam() === "eigene") {
    ablauf.vorbereitung += 1; // eine noch laufende Vorbereitung gilt nicht mehr
    ablauf.laedt = false;
    stelleBereit({ ...eintrag, quelle: "eigene" });
    ablauf.geladen = true;
  } else {
    await bereiteVor(); // Wahl ließ sich nicht ändern: die bisherige Stimme bleibt (Codex R5 Nr. 3)
  }
  return { ...eintrag, wahlGemerkt }; // ob die Wahl gemerkt wurde, meldet der Koffer (Codex R6 Nr. 4)
}

/** Kennzeichen einer Aufnahme für die Sicherung: null (keine) oder „erstellt:Größe“. */
export function kennzeichen(eintrag) {
  if (!eintrag?.bytes) return null;
  // Eindeutige Nummer je gespeicherter Aufnahme (Codex R27 Nr. 3); ältere Einträge ohne Nummer:
  // Zeitstempel und Größe wie bisher
  return eintrag.nr ?? `${eintrag.erstellt}:${eintrag.bytes.byteLength}`;
}

/** Neue, zufällige Nummer für eine gespeicherte Aufnahme. */
function neueNr() {
  const z = new Uint8Array(16);
  crypto.getRandomValues(z);
  return Array.from(z, (x) => x.toString(16).padStart(2, "0")).join("");
}

/**
 * Sicherung einlesen (js/sicherung.js, Codex R26 Nr. 1 und 4): Aufnahme ersetzen oder löschen –
 * nur, wenn im Gerät noch dieselbe Aufnahme liegt wie bei der Rückfrage. Prüfen und Ändern
 * geschehen in EINEM Schreibvorgang; ein anderes Fenster kann nicht dazwischen speichern.
 * Danach wird die endgültige Stimmwahl einmal gesetzt (kein Zwischenstand „eigene“).
 * Ergebnis: "geaendert" oder { wahlGemerkt }.
 */
export async function ersetzeAusSicherung(erwartet, aufnahme, wahl) {
  const db = await oeffneDb();
  const status = await new Promise((fertig, fehler) => {
    const tx = db.transaction(BEREICH, "readwrite");
    const bereich = tx.objectStore(BEREICH);
    let ergebnis = "ok";
    const lesen = bereich.get(STIMME_ID);
    lesen.onsuccess = () => {
      if (kennzeichen(lesen.result) !== erwartet) {
        ergebnis = "geaendert"; // nichts schreiben
        return;
      }
      if (aufnahme) {
        bereich.put({ id: STIMME_ID, nr: neueNr(), typ: aufnahme.typ, dauer: aufnahme.dauer, erstellt: Date.now(), bytes: aufnahme.bytes });
      } else if (lesen.result) {
        bereich.delete(STIMME_ID);
      }
    };
    tx.oncomplete = () => fertig(ergebnis);
    tx.onerror = () => fehler(tx.error);
    tx.onabort = () => fehler(tx.error ?? new Error("abgebrochen"));
  });
  if (status === "geaendert") return "geaendert";
  eigeneDa = Boolean(aufnahme);
  // Endgültige Wahl: aus der Sicherung; ohne Angabe wie bei einer neuen Aufnahme „eigene“.
  let ziel = WAHLEN.includes(wahl) ? wahl : aufnahme ? "eigene" : null;
  if (ziel === "eigene" && !aufnahme) ziel = null;
  const wahlGemerkt = merkeWahl(ziel);
  meldeFenster(aufnahme ? "gespeichert" : "geloescht");
  // Die Wiedergabe wird im Hintergrund vorbereitet – die Übernahme wartet nicht darauf (Codex R27 Nr. 1)
  bereiteVor().catch(() => {});
  return { wahlGemerkt };
}

/** Gemeinsame Grenze für eine gespeicherte Aufnahme – Koffer und Sicherung (Codex R27 Nr. 5, R28 Nr. 3). */
export const MAX_AUFNAHME_BYTES = 6 * 1024 * 1024;

/**
 * Löscht die Aufnahme. Danach spricht beim Ankommen die gewählte mitgelieferte Stimme.
 * erwartet (Kennzeichen aus der Rückfrage): nur löschen, wenn noch genau diese Aufnahme liegt –
 * geprüft im selben Schreibvorgang (Codex R28 Nr. 1). Ergebnis dann "geaendert" oder undefined.
 */
export async function loesche(erwartet) {
  if (erwartet !== undefined) {
    const db = await oeffneDb();
    const status = await new Promise((fertig, fehler) => {
      const tx = db.transaction(BEREICH, "readwrite");
      const bereich = tx.objectStore(BEREICH);
      let ergebnis = "ok";
      const lesen = bereich.get(STIMME_ID);
      lesen.onsuccess = () => {
        if (kennzeichen(lesen.result) !== erwartet) ergebnis = "geaendert";
        else bereich.delete(STIMME_ID);
      };
      tx.oncomplete = () => fertig(ergebnis);
      tx.onerror = () => fehler(tx.error);
      tx.onabort = () => fehler(tx.error ?? new Error("abgebrochen"));
    });
    if (status === "geaendert") return "geaendert";
  } else {
    await imBereich("readwrite", (b) => b.delete(STIMME_ID));
  }
  eigeneDa = false;
  if (gewaehlt() === "eigene") merkeWahl(null);
  meldeFenster("geloescht");
  await bereiteVor();
}

/* ---------------- Wahl der Stimme ---------------- */

const SCHLUESSEL_WAHL = "ruhepol-stimme";
const WAHLEN = ["eigene", "frau", "mann"];

/** Mitgelieferte Stimmen: feste Tondateien der drei Ankommen-Sätze (Dauer in Sekunden). */
export const MITGELIEFERT = {
  frau: { datei: "./stimmen/ankommen-frau.wav", typ: "audio/wav", dauer: 15.4 },
  mann: { datei: "./stimmen/ankommen-mann.wav", typ: "audio/wav", dauer: 13.7 },
};

let eigeneDa = false; // liegt eine eigene Aufnahme im Gerät (Stand beim letzten Lesen)?

/** Die ausdrücklich gewählte Stimme oder null (noch nie gewählt). */
export function gewaehlt() {
  try {
    const wert = localStorage.getItem(SCHLUESSEL_WAHL);
    return WAHLEN.includes(wert) ? wert : null;
  } catch {
    return null;
  }
}

/** Merkt die Wahl. false, wenn das Gerät sie nicht speichern lässt (dann gilt die bisherige). */
function merkeWahl(wert) {
  try {
    if (wert) localStorage.setItem(SCHLUESSEL_WAHL, wert);
    else localStorage.removeItem(SCHLUESSEL_WAHL);
    return true;
  } catch {
    return false;
  }
}

/**
 * Wer spricht beim Ankommen? Eine gewählte mitgelieferte Stimme, sonst die eigene Aufnahme,
 * sonst die Frauenstimme. „eigene“ ohne Aufnahme wird zur Frauenstimme.
 */
export function wirksam(hatEigene = eigeneDa) {
  const wahl = gewaehlt();
  if (wahl === "frau" || wahl === "mann") return wahl;
  return hatEigene ? "eigene" : "frau";
}

/** Im Koffer gewählt: merken, Spieler neu bereitlegen, andere Fenster benachrichtigen. false = nicht gemerkt. */
export async function waehle(wert) {
  if (!WAHLEN.includes(wert)) return false;
  const gemerkt = merkeWahl(wert);
  if (gemerkt) meldeFenster("gewaehlt");
  await bereiteVor();
  return gemerkt;
}

/** Hat das Gerät eine eigene Aufnahme (Stand der letzten Vorbereitung)? */
export function hatEigene() {
  return eigeneDa;
}

/** Wartet, bis die zuletzt angestoßene Vorbereitung fertig ist. */
export async function fertigVorbereitet() {
  while (ablauf.laedt) await ablauf.letzte;
}

const dateien = {};

/** Liest eine mitgelieferte Stimme (aus der Offline-Kopie) als Bytes. */
export function ladeMitgeliefert(art) {
  dateien[art] ??= fetch(MITGELIEFERT[art].datei)
    .then((antwort) => {
      if (!antwort.ok) throw new Error(`Stimme ${art}: ${antwort.status}`);
      return antwort.arrayBuffer();
    })
    .catch((fehler) => {
      delete dateien[art]; // beim nächsten Mal neu versuchen
      throw fehler;
    });
  return dateien[art];
}

/* ---------------- 2. Mehrere Fenster ---------------- */

const KANAL_NAME = "ruhepol";
let kanal = null;
try {
  kanal = "BroadcastChannel" in window ? new BroadcastChannel(KANAL_NAME) : null;
} catch {
  kanal = null;
}

function meldeFenster(art) {
  try {
    kanal?.postMessage({ stimme: art });
  } catch {
    // ohne Kanal: andere Fenster lesen die Ablage beim nächsten Öffnen neu
  }
}

/** Ein anderes Fenster hat gespeichert oder gelöscht: eigene Kopie erneuern, Koffer benachrichtigen. */
kanal?.addEventListener("message", (e) => {
  const art = e.data?.stimme;
  if (!["gespeichert", "geloescht", "gewaehlt"].includes(art)) return;
  // Sofort melden, noch vor dem Laden – eine vorbereitete Sicherung ist jetzt veraltet (Codex R27 Nr. 4)
  document.dispatchEvent(new CustomEvent("ruhepol-aufnahme-anders"));
  const meldeKoffer = () => document.dispatchEvent(new CustomEvent("ruhepol-stimme-geaendert"));
  // Gelöscht, während hier die eigene Aufnahme spricht: sofort anhalten, nicht erst nach dem Laden
  // der Ersatzstimme (Codex R6 Nr. 1). Das Ankommen geht mit den festen Sätzen weiter.
  if (art === "geloescht" && ablauf.aktiv && ablauf.quelle === "eigene") {
    halte();
    meldeAblauf("fehler");
    gibQuelleFrei();
  } else if (ablauf.aktiv && ablauf.echt) {
    // Spricht hier gerade eine Stimme, gilt die Änderung erst für den nächsten Ablauf (Codex R5 Nr. 1).
    // Wartet der Ablauf noch auf seine Stimme, ersetzt die neue Wahl sie direkt (Codex R6 Nr. 2).
    ablauf.spaeter = true;
    meldeKoffer();
    return;
  }
  bereiteVor().then(meldeKoffer);
});

/* ---------------- 3. Abspielen im Ablauf ---------------- */

const ablauf = {
  spieler: null,
  url: null,
  dauer: 0,        // Sekunden der Aufnahme
  bereit: false,   // liegt eine Aufnahme im Spieler?
  geladen: false,  // wurde die Ablage beim Öffnen schon gelesen?
  echt: false,     // spielt gerade die Aufnahme (nicht der stille Freigabe-Ton)?
  aktiv: false,    // soll sie in diesem Ablauf gerade spielen?
  wartet: false,   // Tipp kam vor dem Lesen: Stimme beginnt, sobald sie gelesen ist
  quelle: null,    // "eigene" | "frau" | "mann": wer im Spieler liegt
  vorbereitung: 0, // Nummer der letzten Vorbereitung (gegen verspätete Ergebnisse)
  laedt: false,    // eine Vorbereitung läuft – neue Abläufe nehmen den Wartepfad
  letzte: null,    // Versprechen der letzten Vorbereitung
  spaeter: false,  // Änderung aus anderem Fenster, sobald die Stimme fertig ist
};

function meldeAblauf(art) {
  document.dispatchEvent(new CustomEvent("ruhepol-stimme", { detail: art }));
}

/** 0,1 s Stille als WAV – gibt den Spieler im Tipp frei, wenn die Aufnahme noch nicht gelesen ist. */
function stilleUrl() {
  const anzahl = 800;
  const puffer = new ArrayBuffer(44 + anzahl * 2);
  const d = new DataView(puffer);
  const text = (pos, s) => [...s].forEach((c, i) => d.setUint8(pos + i, c.charCodeAt(0)));
  text(0, "RIFF");
  d.setUint32(4, 36 + anzahl * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  d.setUint32(16, 16, true);
  d.setUint16(20, 1, true);
  d.setUint16(22, 1, true);
  d.setUint32(24, 8000, true);
  d.setUint32(28, 16000, true);
  d.setUint16(32, 2, true);
  d.setUint16(34, 16, true);
  text(36, "data");
  d.setUint32(40, anzahl * 2, true);
  return URL.createObjectURL(new Blob([puffer], { type: "audio/wav" }));
}

function spieler() {
  if (ablauf.spieler) return ablauf.spieler;
  const s = new Audio();
  s.preload = "auto";
  s.addEventListener("playing", () => {
    if (ablauf.echt && ablauf.aktiv) {
      document.documentElement.dataset.stimme = "spricht";
      meldeAblauf("start");
    }
  });
  // Angehalten (vom System oder im Hintergrund): Label ausblenden, bis sie wieder spricht.
  s.addEventListener("pause", () => {
    if (ablauf.echt && ablauf.aktiv && !s.ended) document.documentElement.dataset.stimme = "angehalten";
  });
  s.addEventListener("ended", () => {
    if (!ablauf.echt || !ablauf.aktiv) return; // Ende des stillen Freigabe-Tons zählt nicht
    ablauf.aktiv = false;
    document.documentElement.dataset.stimme = "fertig";
    meldeAblauf("ende");
  });
  s.addEventListener("error", () => {
    if (!ablauf.echt || !ablauf.aktiv) return;
    ablauf.aktiv = false;
    document.documentElement.dataset.stimme = "fertig";
    meldeAblauf("fehler");
  });
  // Echte Länge der Datei, wenn das Gerät sie kennt (genauer als die Aufnahme-Uhr, Nr. 2).
  s.addEventListener("loadedmetadata", () => {
    if (ablauf.echt && Number.isFinite(s.duration) && s.duration > 0) ablauf.dauer = s.duration;
  });
  ablauf.spieler = s;
  return s;
}

/** Quelle aus dem Spieler nehmen und ihren Speicher freigeben. */
function gibQuelleFrei() {
  if (ablauf.url) URL.revokeObjectURL(ablauf.url);
  ablauf.url = null;
  ablauf.bereit = false;
  ablauf.echt = false;
  ablauf.dauer = 0;
  ablauf.quelle = null;
}

function stelleBereit(eintrag) {
  const warteteNoch = ablauf.wartet;
  const warAktiv = ablauf.aktiv; // z. B. in einem anderen Fenster ersetzt oder gelöscht
  halte(); // ohne zurückgestellte Vorbereitung auszulösen (Codex R6 Nr. 2)
  if (warAktiv) meldeAblauf("fehler");
  gibQuelleFrei();
  const s = spieler();
  if (!eintrag?.bytes) {
    s.removeAttribute("src");
    s.load();
    return;
  }
  ablauf.url = URL.createObjectURL(new Blob([eintrag.bytes], { type: eintrag.typ }));
  s.src = ablauf.url;
  ablauf.echt = true;
  ablauf.dauer = eintrag.dauer;
  ablauf.quelle = eintrag.quelle;
  ablauf.bereit = true;
  if (warteteNoch) {
    // Der Tipp kam vor dem Lesen und der Ablauf ist noch beim Ankommen: jetzt sprechen.
    // Ist die App gerade im Hintergrund, erst beim Zurückkommen (setzeFort, Codex R5 Nr. 4).
    ablauf.aktiv = true;
    if (document.visibilityState !== "hidden") weiter();
  }
}

/**
 * Beim Öffnen der App und nach jeder Änderung: die wirksame Stimme in den Spieler legen.
 * Ohne lesbare Ablage spricht die mitgelieferte Stimme; geht auch das nicht, stehen nur die festen Sätze.
 */
export function bereiteVor() {
  spieler();
  const nr = ++ablauf.vorbereitung;
  // Die alte Quelle gilt für neue Abläufe nicht mehr: ein Start jetzt nimmt den Wartepfad (Codex R5 Nr. 2).
  // Eine gerade sprechende Stimme bleibt unberührt, bis die neue bereitliegt.
  ablauf.laedt = true;
  if (!ablauf.aktiv) ablauf.bereit = false;
  ablauf.letzte = bereite(nr);
  return ablauf.letzte;
}

async function bereite(nr) {
  let eintrag = null;
  try {
    let eigene;
    try {
      eigene = await lade();
    } catch {
      eigene = undefined; // Ablage nicht lesbar
    }
    if (nr !== ablauf.vorbereitung) return; // veraltet: nichts übernehmen
    eigeneDa = Boolean(eigene?.bytes);
    const quelle = wirksam();
    if (quelle === "eigene") {
      eintrag = { ...eigene, quelle };
    } else {
      const { typ, dauer } = MITGELIEFERT[quelle];
      eintrag = { typ, dauer, bytes: await ladeMitgeliefert(quelle), quelle };
    }
  } catch {
    eintrag = null;
  }
  if (nr !== ablauf.vorbereitung) return; // inzwischen neu gewählt oder gespeichert
  ablauf.laedt = false;
  stelleBereit(eintrag);
  ablauf.geladen = true;
}

/** Wer liegt im Spieler bereit: "eigene" | "frau" | "mann" oder null. */
export function quelle() {
  return ablauf.bereit ? ablauf.quelle : null;
}

/** Liegt eine Aufnahme bereit? Dann ihre Dauer in Sekunden, sonst 0. */
export function dauer() {
  return ablauf.bereit ? ablauf.dauer : 0;
}

/** Spricht die Stimme gerade hörbar? */
export function spricht() {
  return ablauf.aktiv && ablauf.echt && !ablauf.spieler.paused && !ablauf.spieler.ended;
}

/**
 * Beginn des Ablaufs mit Ankommen. MUSS im Tipp-Ereignis aufgerufen werden (iOS).
 * Ergebnis: "spielt" (Aufnahme startet), "wartet" (wird noch gelesen) oder "aus" (keine Aufnahme).
 */
export function spieleImAblauf() {
  const s = spieler();
  if (ablauf.bereit) {
    ablauf.aktiv = true;
    s.currentTime = 0;
    weiter();
    return "spielt";
  }
  if (ablauf.geladen && !ablauf.laedt) return "aus";
  // Noch nicht gelesen: Spieler jetzt im Tipp mit Stille freigeben, Stimme folgt.
  ablauf.wartet = true;
  s.src = ablauf.stille ??= stilleUrl();
  setzeSitzung("playback");
  Promise.resolve(s.play()).catch(() => {});
  return "wartet";
}

function weiter() {
  setzeSitzung("playback");
  ablauf.wartet = false;
  return Promise.resolve(ablauf.spieler.play()).then(
    () => true,
    () => {
      if (ablauf.aktiv) {
        ablauf.aktiv = false;
        document.documentElement.dataset.stimme = "fertig";
        meldeAblauf("fehler");
      }
      return false;
    },
  );
}

/** Hintergrund: anhalten, die Stelle bleibt. */
export function pausiere() {
  if (ablauf.aktiv || ablauf.wartet) ablauf.spieler.pause();
}

/** Vordergrund: dort weiter, wo die Stimme stand. */
export function setzeFort() {
  if (!ablauf.aktiv || !ablauf.spieler.paused) return;
  weiter();
}

/** Ende des Ankommens oder des Ablaufs: Stimme anhalten. */
function halte() {
  ablauf.aktiv = false;
  ablauf.wartet = false;
  ablauf.spieler?.pause();
  delete document.documentElement.dataset.stimme;
}

export function stoppe() {
  halte();
  if (ablauf.spaeter) {
    // Änderung aus einem anderen Fenster, die während der Stimme zurückgestellt war
    ablauf.spaeter = false;
    bereiteVor().then(() => document.dispatchEvent(new CustomEvent("ruhepol-stimme-geaendert")));
  }
}
