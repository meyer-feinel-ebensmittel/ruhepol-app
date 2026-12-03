/*
  Ruhepol – Einschlafen (Baustein nach Schritt 12, Plan: pruefung/PLAN-Einschlafen.md, Freigabe Marco 03.12.2026)

  Ruhige Klänge zum Einschlafen, ohne Wirkversprechen:
    - Klang wählen (Regen, Meer, Wald, Bergbach, Bach-Aria, Satie) und Dauer 15, 30 oder 45 Minuten.
      Die letzte Wahl bleibt im Gerät (localStorage). Der Koffer bleibt, wie er ist.
    - Start nur mit einem Tipp (iOS gibt Ton erst dann frei). Der Bildschirm wird weich dunkel
      wie im Fahrmodus und bleibt an (Bildschirm-Sperre), solange der Klang spielt.
    - Lana (oder William, je nach Stimmwahl im Koffer) spricht am Anfang die Sätze N1–N5, mit
      mindestens 15 s Stille dazwischen. Steht die Begleitung im Koffer auf „Aus“, spricht niemand.
      Die eigene Aufnahme spricht hier nicht (nur feste, freigegebene Sätze).
    - In den letzten 2 Minuten wird der Klang leiser, dann Stille (js/ton.js). Danach gibt Ruhepol
      den Bildschirm frei; die dunkle Fläche bleibt, ein Tipp führt zum Start.
    - Ein Tipp auf die Fläche beendet vorher: 5 s ausblenden, dann zum Start.
    - Ruhepol im Hintergrund, Ansicht verlassen (z. B. Hilfe): sofort still beenden.
  Keine Schlafmessung, keine Auswertung, nichts verlässt das Gerät.
*/

import * as ton from "./ton.js";
import * as begleitung from "./begleitung.js";
import * as stimme from "./stimme.js";
import * as einst from "./einstellungen.js";

const $ = (sel) => document.querySelector(sel);

const S_KLANG = "ruhepol-schlaf-klang";
const S_DAUER = "ruhepol-schlaf-dauer";
const DAUERN = [15, 30, 45];
const SAETZE = ["N1", "N2", "N3", "N4", "N5"];
const ERSTER_SATZ = 4;     // s nach dem Start
const STILLE = 15;         // s mindestens zwischen zwei Sätzen (wie in der Begleitung)
const ANLAUF = 800;        // ms: so lange zählt ein Tipp auf die Fläche nach dem Start nicht (Doppeltipp)
const AUSBLENDEN_FLAECHE = 1600; // ms (CSS: 1,5 s)
const LADE_FRIST = 15000;  // ms: so lange darf das Lesen des Klangs dauern

const z = {
  laeuft: false,
  lauf: 0,
  seit: 0,
  puffer: new Map(),   // "frau/N1" → AudioBuffer
  weckerSatz: 0,
  weckerFlaeche: 0,
  sperre: null,
  ausgeklungen: false, // Klang von selbst zu Ende: Fläche bleibt dunkel, ein Tipp führt zum Start
};

/* ---------------- Gespeicherte Wahl ---------------- */

function lies(schluessel) {
  try {
    return localStorage.getItem(schluessel);
  } catch {
    return null;
  }
}
function schreibe(schluessel, wert) {
  try {
    localStorage.setItem(schluessel, wert);
  } catch {
    // Gerät lässt nichts speichern: gilt bis zum Schließen
  }
}
function klangWahl() {
  const w = lies(S_KLANG);
  return Object.hasOwn(ton.SCHLAF_KLAENGE, w ?? "") ? w : ton.gewaehlterKlang();
}
function dauerWahl() {
  const d = Number(lies(S_DAUER));
  return DAUERN.includes(d) ? d : 30;
}

/* ---------------- Sätze ---------------- */

function stimmArt() {
  return stimme.wirksam() === "mann" ? "mann" : "frau";
}

/** Sätze der gewählten Stimme lesen (beim Öffnen der Seite; fehlt einer, wird er übersprungen). */
function bereiteSaetzeVor() {
  const art = stimmArt();
  for (const nr of SAETZE) {
    const schluessel = `${art}/${nr}`;
    if (z.puffer.has(schluessel)) continue;
    z.puffer.set(schluessel, null); // wird gelesen
    ton.lesePuffer(begleitung.datei(art, nr)).then(
      (p) => z.puffer.set(schluessel, p),
      () => z.puffer.delete(schluessel), // beim nächsten Öffnen erneut versuchen
    );
  }
}

function sprich(i, lauf) {
  if (!z.laeuft || z.lauf !== lauf || i >= SAETZE.length) return;
  const p = z.puffer.get(`${stimmArt()}/${SAETZE[i]}`);
  if (!p || !ton.hoerbar()) {
    // Satz nicht bereit oder Ton gerade nicht hörbar: überspringen, nicht nachholen
    z.weckerSatz = setTimeout(() => sprich(i + 1, lauf), 1000);
    return;
  }
  ton.schlafUnterStimme(true);
  ton.spieleSatz(p).then(() => {
    if (!z.laeuft || z.lauf !== lauf) return;
    ton.schlafUnterStimme(false);
    z.weckerSatz = setTimeout(() => sprich(i + 1, lauf), STILLE * 1000);
  });
}

/* ---------------- Bildschirm ---------------- */

async function holeSperre(lauf) {
  if (!("wakeLock" in navigator) || z.sperre) return;
  try {
    const s = await navigator.wakeLock.request("screen");
    if (!z.laeuft || z.lauf !== lauf) {
      s.release().catch(() => {});
      return;
    }
    z.sperre = s;
    s.addEventListener("release", () => {
      if (z.sperre === s) z.sperre = null;
    });
  } catch {
    // z. B. Stromsparmodus: der Klang spielt trotzdem, solange der Bildschirm an ist
  }
}
function gibSperreFrei() {
  z.sperre?.release().catch(() => {});
  z.sperre = null;
}

function flaeche(an, sofort = false) {
  const html = document.documentElement;
  const f = $("#schlaf-stopp");
  clearTimeout(z.weckerFlaeche);
  if (an) {
    f.removeAttribute("aria-hidden");
    f.tabIndex = 0;
    html.dataset.schlaf = "an";
    return;
  }
  f.setAttribute("aria-hidden", "true");
  f.tabIndex = -1;
  if (sofort || html.dataset.schlaf !== "an") {
    delete html.dataset.schlaf;
    return;
  }
  html.dataset.schlaf = "aus";
  z.weckerFlaeche = setTimeout(() => {
    if (html.dataset.schlaf === "aus") delete html.dataset.schlaf;
  }, AUSBLENDEN_FLAECHE);
}

/* ---------------- Ablauf ---------------- */

function starte() {
  if (z.laeuft) return; // zweiter schneller Tipp startet nicht neu
  $("#schlaf-status").textContent = ""; // alte Meldung gilt nicht mehr
  const art = klangWahl();
  const minuten = dauerWahl();
  z.lauf += 1;
  const lauf = z.lauf;
  // Im Tipp: Ton freigeben und Klang starten (iOS)
  const ton_ = ton.starteSchlaf(art, minuten, () => ausgeklungen(lauf));
  z.laeuft = true;
  z.ausgeklungen = false;
  z.seit = performance.now();
  flaeche(true);
  $("#schlaf-stopp").focus({ preventScroll: true });
  holeSperre(lauf);
  // Ohne Ton oder ohne Klang (Datei fehlt, Lesen hängt) kein Einschlafen: ehrlich beenden und es sagen.
  // Frist 15 s fürs Lesen (Codex Einschlafen Nr. 3).
  // Die Frist gilt für den ganzen Start: Tonfreigabe und Lesen (Codex Einschlafen R2 Nr. 2)
  const frist = new Promise((fertig) => setTimeout(() => fertig(null), LADE_FRIST));
  Promise.race([Promise.all([ton_, ton.bereiteSchlafVor(art)]), frist]).then((ergebnis) => {
    if (z.lauf !== lauf || !z.laeuft) return;
    const [laeuft, klang] = ergebnis ?? [false, false];
    if (!ergebnis) ton.verwirfSchlafLaden();
    if (!laeuft || !klang || !ton.schlafKlangDa(art)) {
      beende(0, true);
      $("#schlaf-status").textContent = laeuft
        ? "Der Klang ließ sich gerade nicht laden. Tippe bitte noch einmal auf „Einschlafen starten“."
        : "Der Ton ließ sich gerade nicht starten. Tippe bitte noch einmal auf „Einschlafen starten“.";
    }
  });
  if (einst.begleitung() !== "aus") z.weckerSatz = setTimeout(() => sprich(0, lauf), ERSTER_SATZ * 1000);
}

/** Klang ist planmäßig ausgeklungen: Bildschirm freigeben, Fläche bleibt dunkel. */
function ausgeklungen(lauf) {
  if (z.lauf !== lauf || !z.laeuft) return;
  z.laeuft = false;
  z.ausgeklungen = true;
  clearTimeout(z.weckerSatz);
  gibSperreFrei();
}

/** Vorzeitig beenden: Klang in `sekunden` ausblenden, Fläche weg. */
function beende(sekunden = 5, sofort = false) {
  const lief = z.laeuft || z.ausgeklungen;
  z.laeuft = false;
  z.ausgeklungen = false;
  z.lauf += 1;
  clearTimeout(z.weckerSatz);
  ton.stoppeSchlaf(sekunden);
  gibSperreFrei();
  if (lief || document.documentElement.dataset.schlaf) flaeche(false, sofort);
}

/** Die Ansicht wird verlassen (Hilfe, Zurück-Geste, …): sofort still beenden, Fläche sofort weg. */
export function verlasse(ziel = "") {
  if (z.laeuft || z.ausgeklungen) {
    beende(0, true);
    return;
  }
  // Nach einem Tipp auf die Fläche klingt der Klang 5 s aus – nur auf dem Weg zum Start.
  // Überall sonst (Hilfe, Übungen, …) sofort still (Codex Einschlafen Nr. 1).
  if (ziel !== "start") {
    ton.schlafSofortAus();
    flaeche(false, true);
  }
}

export function zeigeSeite() {
  $("#schlaf-status").textContent = "";
  const art = klangWahl();
  const dauer = String(dauerWahl());
  for (const f of document.querySelectorAll('input[name="schlaf-klang"]')) f.checked = f.value === art;
  for (const f of document.querySelectorAll('input[name="schlaf-dauer"]')) f.checked = f.value === dauer;
  ton.bereiteSchlafVor(art);
  bereiteSaetzeVor();
}

export function richteEin() {
  for (const f of document.querySelectorAll('input[name="schlaf-klang"]')) {
    f.addEventListener("change", () => {
      if (!f.checked || !Object.hasOwn(ton.SCHLAF_KLAENGE, f.value)) return;
      schreibe(S_KLANG, f.value);
      ton.bereiteSchlafVor(f.value);
    });
  }
  for (const f of document.querySelectorAll('input[name="schlaf-dauer"]')) {
    f.addEventListener("change", () => {
      if (f.checked && DAUERN.includes(Number(f.value))) schreibe(S_DAUER, f.value);
    });
  }
  const knopf = $("#schlaf-starten");
  knopf.addEventListener("click", starte);
  knopf.addEventListener("pointerdown", ton.waermeVor, { passive: true });
  $("#schlaf-stopp").addEventListener("click", (e) => {
    if (z.ausgeklungen) {
      beende(0, true);
      location.hash = "#start";
      return;
    }
    if (!z.laeuft) return;
    // Anlaufzeit: ein zitternder zweiter Tipp auf „Einschlafen starten“ beendet nicht (wie Fahrmodus)
    if (e.detail > 0 && performance.now() - z.seit < ANLAUF) return;
    beende(5);
    location.hash = "#start";
  });
  document.addEventListener("visibilitychange", () => {
    // Im Hintergrund oder bei gesperrtem Bildschirm: still beenden (keine Meldung nötig)
    if (document.visibilityState !== "hidden") return;
    if (z.laeuft || z.ausgeklungen) beende(0, true);
    else ton.schlafSofortAus(); // auch ein gerade ausklingender Klang (Codex Einschlafen Nr. 1)
  });
}
