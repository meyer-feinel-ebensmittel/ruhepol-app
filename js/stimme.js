/*
  Ruhepol – die vertraute Stimme: Ablage im Gerät und Abspielen im Ablauf (Bauschritt 4)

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
    Aufnehmen, Anhören und Löschen auf der Seite „Mein Koffer“: js/koffer.js.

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

/** Speichert die Aufnahme (ersetzt eine frühere), lädt sie für den Ablauf und meldet es anderen Fenstern. */
export async function speichere({ typ, dauer, bytes }) {
  const eintrag = { id: STIMME_ID, typ, dauer, erstellt: Date.now(), bytes };
  await imBereich("readwrite", (b) => b.put(eintrag));
  stelleBereit(eintrag);
  meldeFenster("gespeichert");
  return eintrag;
}

/** Löscht die Aufnahme. Der Ablauf läuft danach wieder mit den festen Sätzen. */
export async function loesche() {
  await imBereich("readwrite", (b) => b.delete(STIMME_ID));
  stelleBereit(null);
  meldeFenster("geloescht");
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
  if (e.data?.stimme !== "gespeichert" && e.data?.stimme !== "geloescht") return;
  bereiteVor().then(() => document.dispatchEvent(new CustomEvent("ruhepol-stimme-geaendert")));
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

function stelleBereit(eintrag) {
  const warteteNoch = ablauf.wartet;
  const warAktiv = ablauf.aktiv; // z. B. in einem anderen Fenster ersetzt oder gelöscht
  stoppe();
  if (warAktiv) meldeAblauf("fehler");
  if (ablauf.url) URL.revokeObjectURL(ablauf.url);
  ablauf.url = null;
  ablauf.bereit = false;
  ablauf.echt = false;
  ablauf.dauer = 0;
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
  ablauf.bereit = true;
  if (warteteNoch) {
    // Der Tipp kam vor dem Lesen und der Ablauf ist noch beim Ankommen: jetzt sprechen.
    ablauf.aktiv = true;
    weiter();
  }
}

/** Beim Öffnen der App (und nach Änderungen in einem anderen Fenster): Aufnahme bereitlegen. */
export async function bereiteVor() {
  spieler();
  try {
    stelleBereit(await lade());
  } catch {
    stelleBereit(null); // ohne Ablage: Ablauf mit festen Sätzen
  } finally {
    ablauf.geladen = true;
  }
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
  if (ablauf.geladen) return "aus";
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
  if (ablauf.aktiv) ablauf.spieler.pause();
}

/** Vordergrund: dort weiter, wo die Stimme stand. */
export function setzeFort() {
  if (!ablauf.aktiv || !ablauf.spieler.paused) return;
  weiter();
}

/** Ende des Ankommens oder des Ablaufs: Stimme anhalten. */
export function stoppe() {
  ablauf.aktiv = false;
  ablauf.wartet = false;
  ablauf.spieler?.pause();
  delete document.documentElement.dataset.stimme;
}
