/*
  Ruhepol – „Mein Koffer“, Abschnitt Stimme (Bauschritt 4)

  Wählen, wer beim Ankommen spricht: die eigene Aufnahme, eine ruhige Frauen- oder
  Männerstimme (mitgeliefert, feste Tondateien). Jede mitgelieferte Stimme hat „Probe hören“.
  Ohne eigene Aufnahme ist die Frauenstimme gewählt; eine neu behaltene Aufnahme wird gewählt.
  Aufnehmen, anhören, behalten oder verwerfen, löschen. Ablage und Wahl: js/stimme.js.
  Atmung, Klang und Ablauf folgen in den Bauschritten 5 und 6.

  Zustände des Abschnitts (data-zustand am Abschnitt):
    leer        noch keine Aufnahme
    aufnahme    das Mikrofon nimmt auf (höchstens 1 Minute, dann endet es von selbst)
    entwurf     neue Aufnahme zum Anhören – erst „Behalten“ ersetzt die alte
    gespeichert eine Aufnahme liegt im Gerät
    rueckfrage  „Aufnahme löschen?“ wartet auf Antwort

  Feste Regeln:
    - Das Mikrofon läuft nur nach Tippen auf „Neue Aufnahme einsprechen“ und wird beim
      Beenden sofort geschlossen (nicht erst, wenn der Rekorder fertig ist). Die Aufnahme bleibt im Gerät – keine Verbindung nach außen.
    - Verlässt man die Seite oder geht die App in den Hintergrund, endet eine laufende
      Aufnahme und wird zum Entwurf (nichts wird ohne „Behalten“ ersetzt).
    - Audio-Sitzung: "play-and-record" nur während der Aufnahme, danach wieder "playback".
      Zurückstellen darf sie nur die Anfrage, die sie umgestellt hat.
    - Während Speichern oder Löschen sind alle anderen Knöpfe gesperrt.
    - Text nur über textContent.
*/

import * as stimme from "./stimme.js";
import { setzeSitzung, sperreProben } from "./ton.js";

const MAX_SEKUNDEN = 60;
const $ = (sel) => document.querySelector(sel);

const k = {
  zustand: "leer",
  gespeichert: null,   // { typ, dauer, erstellt, bytes } aus der Ablage
  entwurf: null,       // { blob, typ, dauer }
  rekorder: null,
  strom: null,
  beginn: 0,
  takt: 0,
  anfrage: 0,          // Nummer der Mikrofon-Anfrage (gegen späte Antworten)
  startet: false,      // Mikrofon wird gerade angefragt (zweites Tippen startet nichts Neues)
  sitzungFuer: 0,      // welche Anfrage die Audio-Sitzung auf "play-and-record" gestellt hat
  aufnahmeAnfrage: 0,  // Anfrage, zu der die laufende Aufnahme gehört
  grenze: 0,           // Zeitgrenze (1 Minute)
  ende: 0,             // Zeitpunkt, an dem „beenden“ kam
  beschaeftigt: false, // Speichern oder Löschen läuft – andere Aktionen warten
  ansageOffen: "",     // Ansage für VoiceOver, falls der Entwurf im Hintergrund entstand
  probe: null,         // Spieler zum Anhören
  probeUrl: null,
  probeKnopf: null,    // welcher Knopf gerade abspielt
  mitgeliefert: {},    // gelesene Bytes der mitgelieferten Stimmen (für „Probe hören“ im Tipp)
  ladeFehler: {},      // mitgelieferte Stimme ließ sich nicht lesen
  probeHinweis: null,  // zu welcher Probe der Lade- oder Fehlerhinweis gehört (Codex R6 Nr. 5)
  probeVersuch: 0,     // Nummer des letzten Abspielversuchs (gegen verspätete Fehler, Codex R5 Nr. 6)
};

/* ---------------- Anzeige ---------------- */

function zeit(sekunden) {
  const s = Math.max(0, Math.round(sekunden));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function melde(text) {
  $("#stimme-meldung").textContent = text;
}

/** Kurze Ansage nur für VoiceOver (Zustandswechsel, Befund Codex Runde 4, Nr. 10). */
function sageAn(text) {
  $("#stimme-ansage").textContent = "";
  setTimeout(() => {
    $("#stimme-ansage").textContent = text;
  }, 60);
}

function zeige(zustand, fokus) {
  k.zustand = zustand;
  const abschnitt = $("#stimme-abschnitt");
  abschnitt.dataset.zustand = zustand;
  $("#stimme-leer").hidden = zustand !== "leer";
  $("#stimme-gespeichert").hidden = !(zustand === "gespeichert" || zustand === "rueckfrage");
  $("#stimme-rueckfrage").hidden = zustand !== "rueckfrage";
  $("#stimme-aufnahme").hidden = zustand !== "aufnahme";
  $("#stimme-entwurf").hidden = zustand !== "entwurf";
  $("#neue-aufnahme").hidden = !(zustand === "leer" || zustand === "gespeichert");
  $("#neue-aufnahme-text").textContent =
    zustand === "gespeichert" ? "Neu einsprechen" : "Neue Aufnahme einsprechen";
  $("#neue-aufnahme").classList.toggle("pill-akzent", zustand === "leer");
  $("#neue-aufnahme").classList.toggle("pill-rand", zustand !== "leer");

  if (k.gespeichert) {
    // Aus der Stimme, die wirklich bereitliegt (Codex R6 Nr. 3)
    $("#stimme-info").textContent = stimme.quelle() === "eigene"
      ? `${zeit(k.gespeichert.dauer)} · spricht beim Ankommen`
      : `${zeit(k.gespeichert.dauer)} · spricht gerade nicht beim Ankommen`;
  }
  zeigeWahl();
  if (k.entwurf) $("#entwurf-info").textContent = zeit(k.entwurf.dauer);
  $("#entwurf-hinweis").textContent = k.gespeichert
    ? "Hör sie dir in Ruhe an. Behältst du sie, ersetzt sie deine bisherige Aufnahme."
    : "Hör sie dir in Ruhe an. Behältst du sie, spricht sie ab jetzt beim Ankommen.";
  if (fokus) $(fokus)?.focus({ preventScroll: false });
}

/* ---------------- Wahl der Stimme ---------------- */

const NAMEN = { eigene: "deine Aufnahme", frau: "die ruhige Frauenstimme", mann: "die ruhige Männerstimme" };

/** Häkchen auf die Stimme, die wirklich spricht. „Deine Aufnahme“ ist erst mit Aufnahme wählbar. */
function zeigeWahl() {
  const hatEigene = Boolean(k.gespeichert);
  const wirksam = stimme.wirksam(hatEigene);
  for (const feld of document.querySelectorAll('input[name="stimme-wahl"]')) {
    feld.checked = feld.value === wirksam;
    if (feld.value === "eigene") feld.disabled = !hatEigene || k.beschaeftigt;
  }
  $("#wahl-eigene-info").textContent = hatEigene
    ? `${zeit(k.gespeichert.dauer)} · im Gerät gespeichert`
    : "Noch keine Aufnahme · unten einsprechen";
}

async function waehle(e) {
  const wert = e.currentTarget.value;
  if (k.beschaeftigt || !e.currentTarget.checked) return;
  melde("");
  const gemerkt = await stimme.waehle(wert);
  zeige(k.zustand);
  if (!gemerkt) {
    melde("Die Wahl ließ sich auf diesem Gerät gerade nicht speichern.");
    return;
  }
  pruefeStimme();
}

/** Text: wer beim Ankommen wirklich spricht (nur was bereitliegt). */
function werSpricht() {
  const quelle = stimme.quelle();
  return quelle ? `spricht ${NAMEN[quelle]}` : "stehen nur die festen Sätze";
}

/** Häkchen und Wirklichkeit vergleichen: Liegt die gewählte Stimme nicht bereit, sagen wir es (Codex R5 Nr. 3). */
async function pruefeStimme() {
  await stimme.fertigVorbereitet();
  zeige(k.zustand); // Zeile „Deine Aufnahme“ nach dem echten Stand beschriften
  const alt = $("#stimme-meldung").textContent;
  if (stimme.quelle() !== stimme.wirksam(Boolean(k.gespeichert))) {
    melde(`${STIMM_FEHLER} Beim Ankommen ${werSpricht()}.`);
  } else if (alt.startsWith(STIMM_FEHLER)) {
    melde(""); // früherer Ladefehler ist erledigt
  }
}
const STIMM_FEHLER = "Die gewählte Stimme ließ sich gerade nicht laden.";

/** Mitgelieferte Stimmen vorab lesen, damit „Probe hören“ direkt im Tipp spielen kann (iOS). */
function leseMitgelieferte() {
  for (const art of Object.keys(stimme.MITGELIEFERT)) {
    if (k.mitgeliefert[art]) continue;
    stimme.ladeMitgeliefert(art).then(
      (bytes) => {
        k.mitgeliefert[art] = bytes;
        delete k.ladeFehler[art];
        if (k.probeHinweis === art) {
          k.probeHinweis = null;
          melde(""); // Hinweis dieser Probe erledigt
        }
      },
      () => {
        k.ladeFehler[art] = true;
        if (k.probeHinweis === art) melde(PROBE_FEHLER);
      },
    );
  }
}

const LADE_HINWEIS = "Die Stimme wird noch geladen. Tippe gleich noch einmal.";
const PROBE_FEHLER = "Die Probe ließ sich gerade nicht laden. Versuch es bitte gleich noch einmal.";

function probeMitgeliefert(knopf) {
  const art = knopf.dataset.probe;
  const bytes = k.mitgeliefert[art];
  if (!bytes && k.probeKnopf !== knopf) {
    const fehlte = k.ladeFehler[art];
    k.probeHinweis = art;
    melde(fehlte ? PROBE_FEHLER : LADE_HINWEIS);
    leseMitgelieferte(); // erneut versuchen
    return;
  }
  if (k.probeHinweis) {
    k.probeHinweis = null;
    melde("");
  }
  schalteProbe(knopf, stimme.MITGELIEFERT[art].typ, bytes);
}

/* ---------------- Anhören ---------------- */

function stoppeProbe() {
  if (k.probe) k.probe.pause();
  if (k.probeKnopf) setzeKnopf(k.probeKnopf, false);
  k.probeKnopf = null;
}

/** Hörprobe ganz lösen: anhalten, Quelle trennen, Speicher freigeben (Nr. 8). */
function leereProbe() {
  k.probeVersuch += 1; // ein noch offener Abspielversuch gilt nicht mehr
  stoppeProbe();
  if (k.probe) {
    k.probe.removeAttribute("src");
    k.probe.load();
  }
  if (k.probeUrl) URL.revokeObjectURL(k.probeUrl);
  k.probeUrl = null;
}

function setzeKnopf(knopf, spielt) {
  knopf.dataset.spielt = spielt ? "ja" : "nein";
  knopf.setAttribute("aria-label", spielt ? "Anhören beenden" : knopf.dataset.titel);
}

/** Spielt eine Aufnahme ab oder hält sie an (gleicher Knopf). */
function schalteProbe(knopf, typ, daten) {
  if (k.beschaeftigt) return;
  if (k.zustand === "aufnahme" || k.startet) return; // nicht während der Aufnahme (Codex R46 Nr. 2)
  if (k.probeKnopf === knopf) {
    stoppeProbe();
    return;
  }
  leereProbe();
  const versuch = ++k.probeVersuch;
  if (!k.probe) {
    k.probe = new Audio();
    k.probe.addEventListener("ended", stoppeProbe);
  }
  k.probeUrl = URL.createObjectURL(daten instanceof Blob ? daten : new Blob([daten], { type: typ }));
  k.probe.src = k.probeUrl;
  k.probeKnopf = knopf;
  setzeKnopf(knopf, true);
  setzeSitzung("playback");
  Promise.resolve(k.probe.play()).catch(() => {
    if (versuch !== k.probeVersuch || k.probeKnopf !== knopf) return; // inzwischen anderer Versuch
    stoppeProbe();
    melde("Abspielen ging gerade nicht. Versuch es bitte noch einmal.");
  });
}

/* ---------------- Audio-Sitzung je Anfrage (Nr. 4) ---------------- */

function sitzungFuerAufnahme(anfrage) {
  k.sitzungFuer = anfrage;
  sperreProben(true); // Naturklang-Probe aus und gesperrt, damit nichts in die Aufnahme klingt (Codex R46 Nr. 2)
  setzeSitzung("play-and-record");
}

/** Nur die Anfrage, die die Sitzung umgestellt hat, darf sie zurückstellen. */
function sitzungFrei(anfrage) {
  if (k.sitzungFuer !== anfrage) return;
  k.sitzungFuer = 0;
  sperreProben(false);
  setzeSitzung("playback");
}

/* ---------------- Aufnehmen ---------------- */

/** Ein Format, das das Gerät aufnehmen kann. iPhone: meist audio/mp4 (AAC). */
function waehleFormat() {
  const kandidaten = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"];
  return kandidaten.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "";
}

/** Mikrofon sofort schließen – nicht erst, wenn der Rekorder fertig ist (Nr. 3). */
function gibMikrofonFrei() {
  k.strom?.getTracks().forEach((spur) => spur.stop());
  k.strom = null;
  clearInterval(k.takt);
  clearTimeout(k.grenze);
  sitzungFrei(k.aufnahmeAnfrage);
}

async function starteAufnahme() {
  if (k.zustand === "aufnahme" || k.startet || k.beschaeftigt) return;
  leereProbe();
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    melde("Auf diesem Gerät kann Ruhepol nicht aufnehmen.");
    return;
  }
  const anfrage = ++k.anfrage;
  // Beim ersten Mal fragt das Gerät nach dem Mikrofon – bis dahin ein ruhiger Hinweis.
  melde("Das Mikrofon wird gestartet …");
  k.startet = true;
  sitzungFuerAufnahme(anfrage);
  let strom;
  try {
    strom = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (fehler) {
    sitzungFrei(anfrage);
    if (anfrage !== k.anfrage) return; // veraltete Anfrage: nichts mehr anzeigen
    k.startet = false;
    melde(
      fehler?.name === "NotAllowedError"
        ? "Ruhepol darf das Mikrofon gerade nicht nutzen. Du kannst es in den Einstellungen deines Geräts erlauben."
        : fehler?.name === "NotFoundError"
          ? "Es wurde kein Mikrofon gefunden."
          : "Das Mikrofon ließ sich gerade nicht starten. Versuch es bitte noch einmal.",
    );
    return;
  }
  // Inzwischen Seite verlassen oder abgebrochen? Dann nur die eigenen Spuren schließen.
  if (anfrage !== k.anfrage || location.hash !== "#koffer" || document.visibilityState === "hidden") {
    strom.getTracks().forEach((spur) => spur.stop());
    sitzungFrei(anfrage);
    if (anfrage === k.anfrage) {
      k.startet = false;
      melde("");
    }
    return;
  }
  k.startet = false;
  k.strom = strom;
  k.aufnahmeAnfrage = anfrage;
  melde("");

  const format = waehleFormat();
  let rekorder;
  try {
    rekorder = new MediaRecorder(strom, format ? { mimeType: format } : undefined);
  } catch {
    gibMikrofonFrei();
    melde("Die Aufnahme ließ sich nicht starten.");
    return;
  }
  const stuecke = [];
  let fehlgeschlagen = false;
  rekorder.ondataavailable = (e) => {
    if (e.data?.size > 0) stuecke.push(e.data);
  };
  rekorder.onerror = () => {
    fehlgeschlagen = true;
    if (rekorder.state === "recording") {
      k.ende = performance.now();
      rekorder.stop();
    }
    gibMikrofonFrei(); // sofort, nicht erst im stop-Ereignis
  };
  rekorder.onstop = () => {
    const dauer = ((k.ende || performance.now()) - k.beginn) / 1000;
    gibMikrofonFrei();
    k.rekorder = null;
    const typ = rekorder.mimeType || format || "audio/mp4";
    const blob = new Blob(stuecke, { type: typ });
    if (fehlgeschlagen || blob.size === 0) {
      melde("Die Aufnahme ging leider nicht. Versuch es bitte noch einmal.");
      zeige(k.gespeichert ? "gespeichert" : "leer", "#neue-aufnahme");
      return;
    }
    if (dauer < 1) {
      melde("Die Aufnahme war sehr kurz. Versuch es gern noch einmal.");
      zeige(k.gespeichert ? "gespeichert" : "leer", "#neue-aufnahme");
      return;
    }
    k.entwurf = { blob, typ, dauer: Math.round(Math.min(dauer, MAX_SEKUNDEN) * 10) / 10 };
    const ansage = "Aufnahme beendet. Du kannst sie jetzt anhören, behalten oder verwerfen.";
    if (location.hash === "#koffer" && document.visibilityState === "visible") {
      zeige("entwurf", "#entwurf-anhoeren");
      sageAn(ansage);
    } else {
      zeige("entwurf");
      k.ansageOffen = ansage; // beim Zurückkommen ansagen
    }
  };

  try {
    rekorder.start();
  } catch {
    gibMikrofonFrei();
    melde("Die Aufnahme ließ sich nicht starten.");
    return;
  }
  k.rekorder = rekorder;
  k.beginn = performance.now();
  k.ende = 0;
  $("#aufnahme-beenden").disabled = false;
  $("#aufnahme-zeit").textContent = `0:00 von ${zeit(MAX_SEKUNDEN)}`;
  k.takt = setInterval(() => {
    const sek = Math.min((performance.now() - k.beginn) / 1000, MAX_SEKUNDEN);
    $("#aufnahme-zeit").textContent = `${zeit(Math.floor(sek))} von ${zeit(MAX_SEKUNDEN)}`;
  }, 250);
  // Genaue Zeitgrenze (unabhängig vom Anzeige-Takt)
  k.grenze = setTimeout(beendeAufnahme, MAX_SEKUNDEN * 1000);
  zeige("aufnahme", "#aufnahme-beenden");
  sageAn("Die Aufnahme läuft. Tippe auf „Aufnahme beenden“, wenn du fertig bist.");
}

function beendeAufnahme() {
  $("#aufnahme-beenden").disabled = true; // kein zweites Beenden
  const rekorder = k.rekorder;
  if (rekorder?.state === "recording") {
    k.ende = performance.now();
    rekorder.stop(); // → onstop: Entwurf (die letzten Daten kommen noch)
  }
  gibMikrofonFrei(); // Mikrofon sofort zu
}

/* ---------------- Behalten, verwerfen, löschen ---------------- */

/** Während Speichern oder Löschen: alle anderen Aktionen sperren (Nr. 5). */
function setzeBeschaeftigt(an) {
  k.beschaeftigt = an;
  for (const id of ["#entwurf-behalten", "#entwurf-verwerfen", "#entwurf-anhoeren", "#loeschen-ja",
    "#loeschen-nein", "#stimme-anhoeren", "#stimme-loeschen", "#neue-aufnahme"]) {
    $(id).disabled = an;
  }
  for (const el of document.querySelectorAll('#stimm-wahl input, #stimm-wahl [data-probe]')) {
    el.disabled = an || (el.value === "eigene" && !k.gespeichert);
  }
  $("#stimme-abschnitt").setAttribute("aria-busy", an ? "true" : "false");
}

async function behalten() {
  const entwurf = k.entwurf; // fester Verweis auf genau diesen Entwurf
  if (!entwurf || k.beschaeftigt) return;
  leereProbe();
  setzeBeschaeftigt(true);
  try {
    const bytes = await entwurf.blob.arrayBuffer();
    if (bytes.byteLength > stimme.MAX_AUFNAHME_BYTES) {
      // Nie eine Aufnahme speichern, die sich nicht sichern ließe – die bisherige bleibt (Codex R28 Nr. 3)
      setzeBeschaeftigt(false);
      melde("Diese Aufnahme ist zu groß zum Speichern. Nimm bitte eine kürzere auf. Deine bisherige Aufnahme bleibt.");
      return;
    }
    k.gespeichert = await stimme.speichere({ typ: entwurf.typ, dauer: entwurf.dauer, bytes });
    if (k.entwurf === entwurf) k.entwurf = null;
    setzeBeschaeftigt(false);
    zeige("gespeichert", "#stimme-anhoeren");
    // Speichern, Merken der Wahl und bereitliegende Stimme getrennt melden (Codex R6 Nr. 4)
    if (!k.gespeichert.wahlGemerkt) {
      melde(`Gespeichert. Die Wahl ließ sich auf diesem Gerät nicht speichern – beim Ankommen ${werSpricht()}.`);
    } else if (stimme.quelle() === "eigene") {
      melde("Gespeichert. Deine Stimme spricht ab jetzt beim Ankommen.");
    } else {
      melde(`Gespeichert. Beim Ankommen ${werSpricht()}.`);
    }
    document.dispatchEvent(new CustomEvent("ruhepol-gespeichert")); // app.js fragt erneut um dauerhaften Speicher
  } catch (fehler) {
    setzeBeschaeftigt(false);
    melde(
      fehler?.name === "QuotaExceededError"
        ? "Auf dem Gerät ist gerade nicht genug Platz. Die Aufnahme ist noch nicht gespeichert."
        : "Speichern ging gerade nicht. Die Aufnahme ist noch nicht gespeichert – versuch es bitte noch einmal.",
    );
  }
}

function verwerfen() {
  if (k.beschaeftigt) return;
  leereProbe();
  k.entwurf = null;
  zeige(k.gespeichert ? "gespeichert" : "leer", "#neue-aufnahme");
  melde(k.gespeichert ? "Verworfen. Deine bisherige Aufnahme bleibt." : "Verworfen.");
}

function frageLoeschen() {
  if (k.beschaeftigt) return;
  leereProbe();
  melde("");
  k.frageNr = (k.frageNr ?? 0) + 1; // diese Löschfrage (Codex R30 Nr. 3)
  // Welche Aufnahme soll gelöscht werden? Beim Bestätigen nur genau diese (Codex R28 Nr. 1)
  k.loeschKennzeichen = stimme.kennzeichen(k.gespeichert);
  zeige("rueckfrage", "#rueckfrage-text");
}

async function loeschen() {
  if (k.beschaeftigt) return;
  k.frageNr = (k.frageNr ?? 0) + 1; // die Frage ist beantwortet
  setzeBeschaeftigt(true);
  try {
    if ((await stimme.loesche(k.loeschKennzeichen ?? null)) === "geaendert") {
      // Inzwischen eine andere Aufnahme (z. B. aus einer Sicherung in einem zweiten Fenster): nicht löschen
      k.gespeichert = (await stimme.lade()) ?? null;
      setzeBeschaeftigt(false);
      zeige(k.gespeichert ? "gespeichert" : "leer", k.gespeichert ? "#stimme-loeschen" : "#neue-aufnahme");
      melde("Deine Aufnahme hat sich inzwischen geändert. Sie wurde nicht gelöscht.");
      return;
    }
    setzeBeschaeftigt(false);
    melde(`Gelöscht. Beim Ankommen ${werSpricht()}.`);
    // Den echten Stand aus der Ablage zeigen – ein zweites Fenster kann inzwischen neu gespeichert
    // haben; seine Meldung kam während des Löschens (Codex R29 Nr. 1)
    try {
      k.gespeichert = (await stimme.lade()) ?? null;
    } catch {
      k.gespeichert = null;
    }
    zeige(k.gespeichert ? "gespeichert" : "leer", k.gespeichert ? "#stimme-loeschen" : "#neue-aufnahme");
    pruefeStimme();
  } catch {
    setzeBeschaeftigt(false);
    zeige("gespeichert", "#stimme-loeschen");
    melde("Löschen ging gerade nicht. Versuch es bitte noch einmal.");
  }
}

/* ---------------- Seite öffnen und verlassen ---------------- */

/** Beim Öffnen der Seite: Stand aus der Ablage zeigen. */
export async function zeigeSeite() {
  leseMitgelieferte();
  try {
    k.gespeichert = (await stimme.lade()) ?? null;
  } catch {
    k.gespeichert = null;
    melde("Die Ablage im Gerät ließ sich gerade nicht lesen.");
  }
  if (k.zustand === "aufnahme" || k.zustand === "entwurf" || k.beschaeftigt) {
    zeige(k.zustand);
  } else {
    zeige(k.gespeichert ? "gespeichert" : "leer");
  }
  if (k.ansageOffen) {
    sageAn(k.ansageOffen);
    k.ansageOffen = "";
  }
  pruefeStimme();
}

/** Seite verlassen oder App im Hintergrund: Anhören stoppen, laufende Aufnahme beenden. */
export function verlasse() {
  const offen = k.anfrage;
  k.anfrage += 1; // eine noch offene Mikrofon-Anfrage gilt nicht mehr
  if (k.startet) {
    k.startet = false;
    sitzungFrei(offen); // Sitzung der abgebrochenen Anfrage gleich zurückstellen
    melde("");
  }
  leereProbe();
  if (k.zustand === "aufnahme") beendeAufnahme();
  if (k.zustand === "rueckfrage" && !k.beschaeftigt) zeige("gespeichert");
}

export function richteEin() {
  $("#neue-aufnahme").addEventListener("click", starteAufnahme);
  $("#aufnahme-beenden").addEventListener("click", beendeAufnahme);
  $("#entwurf-behalten").addEventListener("click", behalten);
  $("#entwurf-verwerfen").addEventListener("click", verwerfen);
  $("#stimme-loeschen").addEventListener("click", frageLoeschen);
  $("#loeschen-ja").addEventListener("click", loeschen);
  $("#loeschen-nein").addEventListener("click", () => {
    k.frageNr = (k.frageNr ?? 0) + 1; // die Frage ist beantwortet (Codex R30 Nr. 3)
    if (!k.beschaeftigt) zeige("gespeichert", "#stimme-loeschen");
  });
  for (const feld of document.querySelectorAll('input[name="stimme-wahl"]')) {
    feld.addEventListener("change", waehle);
  }
  for (const knopf of document.querySelectorAll("#stimm-wahl [data-probe]")) {
    knopf.addEventListener("click", (e) => probeMitgeliefert(e.currentTarget));
  }
  $("#stimme-anhoeren").addEventListener("click", (e) => {
    if (k.gespeichert) schalteProbe(e.currentTarget, k.gespeichert.typ, k.gespeichert.bytes);
  });
  $("#entwurf-anhoeren").addEventListener("click", (e) => {
    if (k.entwurf) schalteProbe(e.currentTarget, k.entwurf.typ, k.entwurf.blob);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && location.hash === "#koffer") verlasse();
  });
  // In einem anderen Fenster gespeichert oder gelöscht (Nr. 7): Anzeige erneuern.
  document.addEventListener("ruhepol-stimme-geaendert", async () => {
    if (location.hash === "#koffer" && !k.beschaeftigt) {
      const frage = k.zustand === "rueckfrage" ? k.frageNr : null;
      leereProbe();
      await zeigeSeite();
      // Nur wenn genau diese Löschfrage noch offen war und jetzt geschlossen wurde (Codex R30 Nr. 3)
      if (frage !== null && frage === k.frageNr) {
        // Die Löschfrage schließt sich – Fokus nicht im Nichts lassen, kurz sagen warum (Codex R29 Nr. 3)
        $(k.gespeichert ? "#stimme-loeschen" : "#neue-aufnahme").focus();
        melde("Deine Aufnahme wurde inzwischen geändert. Es wurde nichts gelöscht.");
      }
    }
  });
}
