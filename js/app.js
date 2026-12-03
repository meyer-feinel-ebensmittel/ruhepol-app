/*
  Ruhepol – Steuerung der App (Bauschritte 2 bis 4)

  Was diese Datei tut:
    1. Ansichten:   zeigt Start, Akuthilfe, Mein Koffer, Einstellungen oder Hilfe – je nach #… in der Adresse.
                    Mein Koffer (js/koffer.js): Stimme wählen, aufnehmen, anhören, löschen.
                    Der große Knopf startet die Akuthilfe sofort (Ablauf: js/akut.js).
                    Wer die Akuthilfe verlässt (Hilfe, Zurück-Geste), beendet sie sanft.
    2. Farbwelt:    Nachtblau (Standard), Sand, Waldgrün; die Wahl bleibt im Gerät gespeichert.
    3. Speicher:    bittet das System um dauerhaften Speicher (navigator.storage.persist).
                    Im iPhone-Test (Schritt 1) wurde er noch nicht gewährt. Safari entscheidet
                    selbst, ohne Rückfrage, nach Nutzung der App – darum fragt Ruhepol bei
                    jedem Start und nach der ersten Bedienung erneut, bis er gewährt ist.
                    Der Kasten „Speicher“ zeigt getrennt: Konnte Ruhepol speichern? Hat das
                    Gerät die dauerhafte Zusage gegeben?
    4. Offline:     richtet die Offline-Kopie ein (sw.js). „Startet sofort. Auch ohne Internet.“ steht erst
                    da, wenn die Kopie vollständig im Gerät liegt und die Seite steuert.
                    Neue Versionen werden nur beim Öffnen übernommen, bevor jemand tippt –
                    nie während der Benutzung (siehe Abschnitt 4).
    5. Hilfe-Knopf: Platz unter dem Inhalt richtet sich nach seiner echten Höhe
                    (große Schrift → Knopf bricht um → mehr Platz, nichts wird verdeckt).
    6. Vibration (Bauschritt 11): Schalter in den Einstellungen, nur wo das Gerät vibrieren kann.
  Doppeltippen (Bauschritt 11): kein allgemeiner Klickschutz – er kann gewollte Tipps nie sicher von
  versehentlichen unterscheiden (Codex R31/R32 Nr. 1). Stattdessen gezielt in js/akut.js: Die Knöpfe
  des Abschlusses liegen nie dort, wo danach der Notfallknopf erscheint, und die Stopp-Fläche des
  Fahrmodus hat eine kurze Anlaufzeit.

  Ton: Vor jedem Abspielen  navigator.audioSession.type = "playback"  (Ergebnis iPhone-Test
  Bauschritt 1) – das erledigt js/ton.js.

  Feste Regeln: keine Verbindung nach außen, Text nur über textContent (nie innerHTML).
*/
import * as akut from "./akut.js";
import * as koffer from "./koffer.js";
import * as kofferWahl from "./koffer-wahl.js";
import * as erststart from "./erststart.js";
import * as ueben from "./ueben.js";
import * as fahrt from "./fahrt.js";
import * as einschlafen from "./einschlafen.js";
import * as sicherung from "./sicherung.js";
import { waermeVor } from "./ton.js";
import * as einst from "./einstellungen.js";

// Muss zu VERSION in sw.js passen. Hochzählen, wenn sich eine Datei ändert.
const BUILD = "s13-v1";

const ANSICHTEN = ["start", "ueben", "fahrt", "einschlafen", "akut", "koffer", "einstellungen", "hilfe"];
const FARBWELTEN = {
  nachtblau: { name: "Ruhiges Nachtblau", statusleiste: "#0D1522" },
  sand: { name: "Warme Sandtöne", statusleiste: "#F7F0E4" },
  wald: { name: "Gedecktes Waldgrün", statusleiste: "#12201A" },
};
const SCHLUESSEL_FARBWELT = "ruhepol-farbwelt";
// Diese Markierung legt sw.js erst ab, wenn ALLE Dateien in der Offline-Kopie liegen.
const OFFLINE_MARKE = "./offline-bereit";
const ABLAGE = `ruhepol-${BUILD}`; // Name der Ablage in sw.js (PRAEFIX + VERSION) – beide zusammen erhöhen

const $ = (sel) => document.querySelector(sel);

/* ---------------- 1. Ansichten ---------------- */

/** Zeigt die Ansicht aus der Adresse (#start, #einstellungen, #hilfe). */
function zeigeAnsicht({ fokus }) {
  const gewuenscht = location.hash.replace("#", "");
  let name = ANSICHTEN.includes(gewuenscht) ? gewuenscht : "start";

  // Akuthilfe nur über den großen Knopf. Wer per Zurück/Vor oder Neuladen auf #akut landet,
  // ohne dass ein Ablauf läuft, kommt zum Start (dort ist der Knopf).
  if (name === "akut" && document.documentElement.dataset.ablauf !== "laeuft") {
    history.replaceState(null, "", "#start");
    name = "start";
  }
  if (name !== "akut") akut.verlasse();
  if (name !== "einschlafen") einschlafen.verlasse(name); // Hilfe, Zurück-Geste: sofort still
  if (name !== "einstellungen") sicherung.verlasse(); // offene Rückfrage ungültig (Codex R25 Nr. 2)
  if (name !== "koffer") {
    koffer.verlasse(); // laufende Aufnahme beenden, Anhören stoppen
    kofferWahl.verlasse(); // Klang-Probe beenden
  }

  for (const el of document.querySelectorAll("[data-ansicht]")) {
    el.hidden = el.dataset.ansicht !== name;
    el.classList.toggle("wechsel", fokus); // Einblenden nur bei Wechsel, nicht beim Öffnen
  }
  window.scrollTo(0, 0);

  // Für Vorlesen (VoiceOver): nach einem Wechsel die Überschrift ansagen.
  if (fokus) {
    // Fahrmodus: Fokus direkt auf die Stopp-Fläche, damit VoiceOver sie sofort ansagt (Codex R20 Nr. 5)
    const ziel = name === "akut" && document.documentElement.dataset.fahrt === "an" ? $("#fahrt-stopp") : $(`#${name} h1`);
    ziel?.focus({ preventScroll: true });
  }

  if (name === "koffer") {
    koffer.zeigeSeite();
    kofferWahl.zeigeSeite();
  }
  if (name === "ueben") ueben.zeigeSeite();
  if (name === "fahrt") fahrt.zeigeSeite();
  if (name === "einschlafen") einschlafen.zeigeSeite();
  if (name === "einstellungen") {
    zeigeFarbwahl();
    zeigeVibration();
    pruefeSpeicher();
    sicherung.zeigeSeite(); // Sicherungsdatei schon vor dem Tipp bereitlegen (Bauschritt 10)
  }
}

/** Hilfe-Knopf auf der Hilfe-Ansicht selbst: zurück nach oben zu den Rufnummern. */
function hilfeKnopfGetippt(ereignis) {
  if (location.hash !== "#hilfe") return; // normaler Wechsel zur Hilfe
  ereignis.preventDefault();
  window.scrollTo(0, 0);
  $("#hilfe-titel").focus({ preventScroll: true });
}

/** Der große Knopf: Ablauf sofort starten – im selben Tipp, damit iOS den Ton freigibt. */
function ruheKnopfGetippt() {
  if (akut.laeuft()) return; // zweites schnelles Tippen startet nicht neu (Befund Codex Runde 3, Nr. 8)
  akut.starte();
  location.hash = "#akut";
}

/* ---------------- 2. Farbwelt ---------------- */

function aktuelleFarbwelt() {
  const wert = document.documentElement.dataset.farbwelt;
  return Object.hasOwn(FARBWELTEN, wert) ? wert : "nachtblau";
}

function setzeFarbwelt(wert) {
  if (!Object.hasOwn(FARBWELTEN, wert)) return; // nur bekannte Werte
  document.documentElement.dataset.farbwelt = wert;
  $('meta[name="theme-color"]')?.setAttribute("content", FARBWELTEN[wert].statusleiste);
  try {
    localStorage.setItem(SCHLUESSEL_FARBWELT, wert);
    speicher.ablageOk = true;
  } catch {
    speicher.ablageOk = false; // Farbwelt gilt dann nur bis zum Schließen
  }
  zeigeSpeicher();
}

function zeigeFarbwahl() {
  const aktiv = aktuelleFarbwelt();
  for (const feld of document.querySelectorAll('input[name="farbwelt"]')) {
    feld.checked = feld.value === aktiv;
  }
}

/* ---------------- 3. Speicher ---------------- */

const speicher = {
  ablageOk: true,        // konnte Ruhepol zuletzt etwas ablegen?
  zusage: "pruefung",    // "pruefung" | "dauerhaft" | "offen" | "unbekannt" | "nicht-verfuegbar"
  laeuft: false,         // läuft gerade eine Anfrage?
  nochmal: false,        // während der Anfrage kam ein weiterer Anlass (z. B. erstes Tippen)
};

/** Prüft beim Start, ob überhaupt etwas abgelegt werden kann (privater Modus, gesperrt …). */
function pruefeAblage() {
  try {
    localStorage.setItem("ruhepol-probe", "1");
    localStorage.removeItem("ruhepol-probe");
    speicher.ablageOk = true;
  } catch {
    speicher.ablageOk = false;
  }
}

/**
 * Fragt beim Gerät nach der dauerhaften Zusage und bittet sonst erneut darum.
 * Kommt während einer laufenden Anfrage ein neuer Anlass, wird danach noch einmal
 * gefragt – das erste Tippen geht so nicht verloren.
 */
async function pruefeSpeicher() {
  if (!navigator.storage?.persisted) {
    speicher.zusage = "nicht-verfuegbar";
    zeigeSpeicher();
    return;
  }
  if (speicher.laeuft) {
    speicher.nochmal = true;
    return;
  }
  speicher.laeuft = true;
  try {
    let dauerhaft = await navigator.storage.persisted();
    if (!dauerhaft && navigator.storage.persist) dauerhaft = await navigator.storage.persist();
    speicher.zusage = dauerhaft ? "dauerhaft" : "offen";
  } catch {
    speicher.zusage = "unbekannt";
  } finally {
    speicher.laeuft = false;
    zeigeSpeicher();
    if (speicher.nochmal) {
      speicher.nochmal = false;
      if (speicher.zusage !== "dauerhaft") pruefeSpeicher();
    }
  }
}

/**
 * Schreibt den echten Zustand in den Kasten „Speicher“. Ruhig, ohne Alarm.
 * Reihenfolge: Erst ob Speichern überhaupt klappt, dann die Zusage des Geräts.
 */
function zeigeSpeicher() {
  const texte = {
    "ablage-fehler": [
      "Speichern gerade nicht möglich",
      "Deine Wahl gilt, bis du Ruhepol schließt. Beim nächsten Start versucht Ruhepol es erneut.",
    ],
    dauerhaft: [
      "Dauerhaft gesichert",
      "Deine Daten sind auf diesem Gerät gespeichert. Das Gerät hat zugesagt, sie nicht von selbst zu löschen.",
    ],
    offen: [
      "Auf diesem Gerät gespeichert",
      "Die dauerhafte Zusage des Geräts steht noch aus. Ruhepol fragt beim nächsten Start erneut danach.",
    ],
    unbekannt: [
      "Auf diesem Gerät gespeichert",
      "Ob das Gerät die dauerhafte Zusage gibt, ließ sich gerade nicht abfragen. Ruhepol fragt beim nächsten Start erneut.",
    ],
    "nicht-verfuegbar": [
      "Auf diesem Gerät gespeichert",
      "Dieses Gerät gibt keine dauerhafte Zusage. Später kannst du alles zusätzlich als Datei sichern.",
    ],
    pruefung: ["Wird geprüft …", ""],
  };
  const zustand = speicher.ablageOk ? speicher.zusage : "ablage-fehler";
  const [titel, hinweis] = texte[zustand];
  $("#speicher-status").textContent = titel;
  $("#speicher-hinweis").textContent = hinweis;
  $("#speicher-kasten").dataset.zustand = zustand;
}

/** Erste echte Bedienung (Tippen, Tastatur, VoiceOver) – danach erneut um die Zusage bitten. */
function beobachteErsteBedienung() {
  const arten = ["pointerdown", "keydown", "click"];
  const einmal = () => {
    for (const art of arten) document.removeEventListener(art, einmal, true);
    pruefeSpeicher();
  };
  for (const art of arten) document.addEventListener(art, einmal, true);
}

/* ---------------- 4. Offline-Kopie ---------------- */

/**
 * Liegt eine vollständige Offline-Kopie vor, und steuert sie diese Seite?
 * Gezählt wird nur die Ablage genau dieser Version, nicht irgendeine (Codex R36 Nr. 1).
 */
async function offlineBereit() {
  if (!navigator.serviceWorker?.controller) return false;
  try {
    // Steuert noch eine ältere Version die Seite (die neue wartet), gilt deren Ablage – dann noch nicht „startklar“
    if ((await steuerndeVersion()) !== ABLAGE) return false;
    if (!(await caches.has(ABLAGE))) return false;
    const ablage = await caches.open(ABLAGE);
    const marke = await ablage.match(OFFLINE_MARKE);
    if (!marke) return false;
    // Die Marke nennt alle Dateien der Ablage – fehlt eine, gilt die Kopie nicht als startklar (Codex R37 Nr. 1)
    const liste = await marke.json();
    if (!Array.isArray(liste) || liste.length === 0) return false;
    const fehlt = await fehlendeDateien(ablage, liste);
    if (fehlt === null) return false;
    if (fehlt.length === 0) return true;
    // Beschädigt: bei Internet die fehlenden Dateien wieder ablegen (Codex R38 Nr. 1)
    if (!(await repariere(ablage, fehlt))) return false;
    const rest = await fehlendeDateien(ablage, liste);
    return rest !== null && rest.length === 0;
  } catch {
    return false;
  }
}

/** Fragt den steuernden Service Worker nach seiner Version (ältere antworten nicht → null). */
function steuerndeVersion() {
  return new Promise((fertig) => {
    const sw = navigator.serviceWorker.controller;
    if (!sw) return fertig(null);
    const kanal = new MessageChannel();
    const frist = setTimeout(() => fertig(null), 1500);
    kanal.port1.onmessage = (e) => { clearTimeout(frist); fertig(typeof e.data === "string" ? e.data : null); };
    sw.postMessage("version", [kanal.port2]);
  });
}

async function fehlendeDateien(ablage, liste) {
  if (!liste.every((d) => typeof d === "string")) return null;
  const da = await Promise.all(liste.map((d) => ablage.match(d)));
  return liste.filter((_, i) => !da[i]);
}

/**
 * Legt fehlende Dateien neu ab – nur, wenn der Server noch genau diese Version ausliefert, sonst
 * kämen Dateien zweier Versionen zusammen. Hat der Server schon eine neuere, richtet der
 * Service Worker sie ohnehin vollständig ein (Update-Suche).
 */
async function repariere(ablage, fehlt) {
  if (!navigator.onLine) return false;
  try {
    if (!(await serverHatDieseVersion())) {
      (await navigator.serviceWorker.getRegistration())?.update().catch(() => {});
      return false;
    }
    const antworten = await Promise.all(fehlt.map((d) => fetch(new Request(d, { cache: "reload" }))));
    // Nur echte Dateien: Status 200 und – außer bei der Startseite – keine HTML-Ersatzseite (Codex R44 Nr. 1)
    const echt = (a, d) => a.status === 200 && !a.redirected
      && (/(^\.\/$|\.html$)/.test(d) || !(a.headers.get("content-type") ?? "").includes("text/html"));
    if (!antworten.every((a, i) => echt(a, fehlt[i]))) return false;
    // Erst ablegen, wenn der Server auch nach dem Laden noch diese Version hat – sonst könnten die
    // Dateien schon zu einer neueren gehören (Codex R39 Nr. 2)
    if (!(await serverHatDieseVersion())) return false;
    await Promise.all(fehlt.map((d, i) => ablage.put(d, antworten[i])));
    return true;
  } catch {
    return false;
  }
}

async function serverHatDieseVersion() {
  const sw = await fetch("sw.js", { cache: "no-store" });
  return sw.ok && (await sw.text()).includes("`${PRAEFIX}" + BUILD + "`");
}

let statusNr = 0; // nur die jüngste Prüfung darf die Anzeige setzen (Codex R43 Nr. 1)

async function zeigeOfflineStatus() {
  const el = $("#offline-status");
  const nr = ++statusNr;
  if (!("serviceWorker" in navigator)) {
    el.textContent = "Dieses Gerät kann keine Offline-Kopie anlegen. Ruhepol braucht hier Internet.";
    el.dataset.zustand = "nicht-moeglich";
    return;
  }
  const steuernd = navigator.serviceWorker.controller;
  const bereit = await offlineBereit();
  if (nr !== statusNr) return; // inzwischen neuere Prüfung
  if (bereit && navigator.serviceWorker.controller === steuernd) {
    el.textContent = "Startet sofort. Auch ohne Internet.";
    el.dataset.zustand = "bereit";
  } else {
    el.textContent = "Die Offline-Kopie wird vorbereitet. Lass Ruhepol dafür einmal kurz mit Internet geöffnet.";
    el.dataset.zustand = "vorbereitung";
  }
}

/*
  Neue Versionen (Befund Codex Runde 3, Nr. 1 und 2):
    - Übernommen wird nur beim Öffnen der App, solange noch niemand etwas angetippt hat.
    - Kommt der Wechsel trotzdem erst nach der ersten Bedienung an, lädt die Seite NICHT neu.
      Sie hat alle ihre Dateien schon geladen und läuft unverändert weiter; die neue Version
      gilt ab dem nächsten Öffnen. So kann ein Update nie eine laufende Akuthilfe unterbrechen –
      auch nicht, wenn ein zweites Fenster der App das Update freigibt.
    - Während die App offen ist, wird nach Updates gesucht und vollständig abgelegt.
*/
let bedient = Boolean(window.__ruhepolFruehBedient); // auch ein Tipp vor dem Laden zählt (Codex R47 Nr. 1)

function merkeBedienung() {
  // "click" dazu: VoiceOver und Schaltersteuerung lösen oft nur ein click aus (Befund Codex Runde 4, Nr. 6).
  const arten = ["pointerdown", "keydown", "click"];
  const einmal = () => {
    bedient = true;
    for (const art of arten) document.removeEventListener(art, einmal, true);
  };
  for (const art of arten) document.addEventListener(art, einmal, true);
}

/** Beim Öffnen: Wartet eine neue Version und hat noch niemand getippt, jetzt übernehmen. */
function uebernimmBeimOeffnen(reg) {
  if (!bedient && reg.waiting && navigator.serviceWorker.controller) {
    reg.waiting.postMessage("uebernehmen");
  }
}

async function richteOfflineKopieEin() {
  if (!("serviceWorker" in navigator)) {
    zeigeOfflineStatus();
    return;
  }
  merkeBedienung();
  const hatteSteuerung = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hatteSteuerung) {
      zeigeOfflineStatus(); // erste Einrichtung fertig: nichts neu laden
      return;
    }
    // Schutz direkt vor dem Neuladen: nie, wenn schon getippt wurde oder ein Ablauf läuft.
    // Die Seite bleibt dann offen – aber die Offline-Meldung muss zum neuen Worker passen (Codex R42 Nr. 3).
    if (bedient || document.documentElement.dataset.ablauf === "laeuft") {
      zeigeOfflineStatus();
      return;
    }
    try {
      if (sessionStorage.getItem("ruhepol-neu-geladen") === BUILD) return; // Schleifenschutz
      sessionStorage.setItem("ruhepol-neu-geladen", BUILD);
    } catch {
      // Ohne sessionStorage trotzdem einmal neu laden – danach steuert die neue Version.
    }
    location.reload();
  });

  try {
    const reg = await navigator.serviceWorker.register("sw.js");
    reg.addEventListener("updatefound", () => {
      const neu = reg.installing;
      neu?.addEventListener("statechange", () => {
        if (neu.state === "activated") zeigeOfflineStatus();
      });
    });
    uebernimmBeimOeffnen(reg);
    reg.update().catch(() => {}); // ohne Internet schlägt das still fehl – gewollt
  } catch {
    // Ohne Offline-Kopie läuft die App trotzdem; beim nächsten Start wird es erneut versucht.
  }
  zeigeOfflineStatus();
}

/* ---------------- 5. Platz für den Hilfe-Knopf ---------------- */

function beobachteHilfeKnopf() {
  const knopf = $("#hilfe-pill");
  const setze = () =>
    document.documentElement.style.setProperty(
      "--hilfe-hoehe",
      `${Math.ceil(knopf.getBoundingClientRect().height)}px`,
    );
  setze();
  if ("ResizeObserver" in window) new ResizeObserver(setze).observe(knopf);
}

/* ---------------- 6. Vibration (Bauschritt 11) ---------------- */

function zeigeVibration() {
  const abschnitt = $("#vibration-abschnitt");
  const schalter = $("#vibration-an");
  if (!abschnitt || !schalter) return; // ältere Seite aus dem Zwischenspeicher: nie etwas kippen (Codex R31 Nr. 5)
  const moeglich = einst.vibrationMoeglich();
  abschnitt.hidden = !moeglich;
  if (moeglich) schalter.checked = einst.vibration();
}

/* ---------------- Start ---------------- */

function start() {
  // Zuerst der Notfallknopf (Codex R39 Nr. 1) – ab hier reagiert er selbst
  $("#ruhe-knopf").addEventListener("click", ruheKnopfGetippt);
  // Ton-Kontext schon beim Berühren anlegen – der Start beim Loslassen bleibt schnell (Bauschritt 5).
  $("#ruhe-knopf").addEventListener("pointerdown", waermeVor, { passive: true });
  window.__ruhepolBereit = true;
  $("#version-zeile").textContent = `Ruhepol · Einschlafen · ${BUILD}`;

  akut.richteEin();
  koffer.richteEin();
  kofferWahl.richteEin();
  erststart.richteEin();
  ueben.richteEin();
  fahrt.richteEin();
  einschlafen.richteEin();
  // Die Farbwelt liegt hier – die Sicherung bekommt Lesen und Setzen dazu (Bauschritt 10)
  sicherung.richteEin({
    // gespeicherte Farbwelt (auch wenn ein zweites Fenster sie geändert hat, Codex R27 Nr. 4)
    aktuell: () => {
      try {
        const w = localStorage.getItem(SCHLUESSEL_FARBWELT);
        if (Object.hasOwn(FARBWELTEN, w ?? "")) return w;
      } catch {
        // kein Speicher: die angezeigte gilt
      }
      return aktuelleFarbwelt();
    },
    setze: (wert) => {
      setzeFarbwelt(wert);
      zeigeFarbwahl();
      return speicher.ablageOk && aktuelleFarbwelt() === wert; // dauerhaft gespeichert? (Codex R25 Nr. 4)
    },
    namen: Object.fromEntries(Object.entries(FARBWELTEN).map(([k, v]) => [k, v.name])),
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") kofferWahl.verlasse(); // Probe nicht im Hintergrund
  });
  // Nach dem Speichern einer Aufnahme erneut um dauerhaften Speicher bitten.
  document.addEventListener("ruhepol-gespeichert", () => pruefeSpeicher());

  for (const feld of document.querySelectorAll('input[name="farbwelt"]')) {
    feld.addEventListener("change", () => {
      if (feld.checked) {
        setzeFarbwelt(feld.value);
        sicherung.bereite(); // die vorbereitete Sicherung enthält die neue Farbwelt
      }
    });
  }
  $("#hilfe-pill").addEventListener("click", hilfeKnopfGetippt);
  // Optional: fehlt der Schalter (ältere Seite aus dem Zwischenspeicher), läuft alles andere weiter
  $("#vibration-an")?.addEventListener("change", (e) => {
    const ok = einst.setzeVibration(e.target.checked);
    const meldung = $("#vibration-meldung");
    if (meldung) meldung.textContent = ok
      ? ""
      : "Das Gerät lässt gerade nichts speichern. Die Einstellung gilt nur bis zum Schließen.";
  });

  beobachteHilfeKnopf();
  window.addEventListener("hashchange", () => zeigeAnsicht({ fokus: true }));
  zeigeAnsicht({ fokus: false });
  // Wurde der Notfallknopf getippt, bevor die App geladen war: jetzt starten (Codex R39 Nr. 1).
  // Gibt das iPhone den Ton dafür nicht frei, holt ein Tipp in den Ablauf ihn zurück (akut.js).
  // Nur, solange noch die Startansicht gewählt ist – wer inzwischen „Hilfe“ geöffnet hat, bleibt dort (Codex R40 Nr. 2)
  const frueh = window.__ruhepolFrueherTipp;
  window.__ruhepolFrueherTipp = false;
  if (frueh && (location.hash === "" || location.hash === "#start")) ruheKnopfGetippt();

  // Speicher: beim Öffnen und nach der ersten Bedienung erneut um die Zusage bitten
  // (Safari wertet echte Nutzung aus).
  pruefeAblage();
  pruefeSpeicher();
  beobachteErsteBedienung();

  richteOfflineKopieEin();
}

start();
