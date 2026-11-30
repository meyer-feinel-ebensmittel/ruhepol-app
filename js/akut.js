/*
  Ruhepol – Akuthilfe-Ablauf (Bauschritte 3 und 4)

  Ein Tippen auf „Ich brauche jetzt Ruhe“ startet sofort, ohne jede Auswahl:
    1. Ankommen   20 s
    2. Atmen      2 min   Atemkreis im Takt 4 s ein / 6 s aus (Standard „Ruhig 4–6“)
    3. Erden      1 min   5-4-3-2-1: sehen, hören, spüren, riechen, schmecken (je 12 s)
    4. Halten     so lange du magst (Atemkreis läuft weiter)
    5. Abschluss  eine Frage, drei Knöpfe
  „Sanft beenden“ führt jederzeit zum Abschluss. Der Hilfe-Knopf bleibt immer sichtbar.

  Unterbrechungen (Befund Codex Runde 3, Nr. 3):
    Geht die App in den Hintergrund (Sperrtaste, anderer App, Anruf), pausiert der Ablauf.
    Beim Zurückkommen geht es an derselben Stelle weiter, mit einem neuen Atemzug.

  Feste Regeln:
    - Keine frei formulierende KI: Alle Sätze stehen fest in dieser Datei.
    - Kein Heilungs- oder Behandlungsversprechen in den Sätzen.
    - Kein langes Luftanhalten (Standard-Rhythmus ohne Halten).
  Die vertraute Stimme (Bauschritt 4):
    Beim Ankommen spricht die im Koffer gewählte Stimme: die eigene Aufnahme oder eine
    mitgelieferte ruhige Frauen- bzw. Männerstimme (feste Tondateien, keine KI im Ablauf).
    Sie startet im selben Tipp wie der Ablauf (sonst blockiert iOS den Ton) und pausiert
    im Hintergrund mit. Das Label sagt, wer spricht.
    Das Ankommen richtet sich nach der tatsächlichen Wiedergabe (Befund Codex Runde 4, Nr. 1+2):
      - geplant: Länge der Aufnahme plus 3 Sekunden Ruhe, mindestens 20 s,
      - spricht sie noch (später Start, Ruckeln), verlängert sich das Ankommen mit,
      - nach dem Ende der Aufnahme folgen 3 Sekunden Ruhe, dann das Atmen,
      - kann sie nicht abspielen, geht es mit den festen Sätzen weiter (Label weg, 20 s).
    Hält das System die Stimme an, läuft das Ankommen weiter – es bleibt nie hängen.
    „Noch eine Runde atmen“ beginnt ohne Stimme.
  Der Klang (Bauschritt 5, js/ton.js): Regen, Meer oder Wald läuft leise durch den ganzen Ablauf,
    atmet dezent mit dem Kreis, wird unter der Stimme leiser und klingt beim Beenden sanft aus.
    Der Atemkreis folgt der Uhr des Klangs. Im Hintergrund hält er mit an.
  Bauschritt 6 (Koffer, js/einstellungen.js): Gilt jeweils ab dem Start eines Ablaufs.
    - Reihenfolge und Dauer: Atmen (1/2/3/5 min) und Erden (1/2 min) tauschbar, einzeln
      abschaltbar (nie beide). Ankommen bleibt vorn, Halten hinten. Die Punkte oben passen sich an.
    - Atemrhythmus: Ruhig 4–6 (Standard), Box 4-4-4-4, Tief 4-7-8. Beim Halten steht der Kreis still.
    - Stimm-Begleitung (js/begleitung.js): Begleitend (Standard), Dezent oder Aus.
      Mit eigener Aufnahme spricht sie das Ankommen, danach begleitet die Frauenstimme.
  Bauschritt 8 (Vorbeugen & Trainieren, js/ueben.js): Derselbe Bildschirm dient für Übungen.
    - „atmen“: nur Atmen, 3 min, im Rhythmus der Übung (geliehen, der Koffer bleibt, wie er ist),
    - „erden“: nur Erden, 1 min,
    - „ablauf“: der ganze Ablauf, wie im Koffer eingestellt.
    Oben steht klein „Übung“. Die kurzen Übungen enden von selbst (Atmen am Ende eines Atemzugs)
    mit „Übung beendet.“; ohne Ankommen spricht auch keine eigene Aufnahme.
*/

import * as ton from "./ton.js";
import * as stimme from "./stimme.js";
import * as begleitung from "./begleitung.js";
import * as einst from "./einstellungen.js";

const ANKOMMEN = {
  name: "ankommen",
  wort: "Ankommen",
  dauer: 20,
  satz: "Du musst gerade nichts leisten. Spür, wie deine Füße den Boden berühren.",
};
const ATMEN_SATZ = {
  ruhig: "Atme mit dem Kreis. Das Ausatmen darf länger sein als das Einatmen.",
  box: "Atme mit dem Kreis. Beim Halten bleibt er ruhig stehen.",
  tief: "Atme mit dem Kreis. Halte nur so lange, wie es angenehm ist.",
};
const TAKT_TEXTE = {
  ruhig: "4 Sekunden ein · 6 Sekunden aus",
  box: "4 ein · 4 halten · 4 aus · 4 halten",
  tief: "4 ein · 7 halten · 8 aus",
};
const ERDEN_PHASE = {
  name: "erden",
  wort: "Erden",
  satz: "Schau dich in Ruhe um und zähl leise mit. Wenn dir nichts einfällt, lass es einfach aus.",
};
const HALTEN = {
  name: "halten",
  wort: "Halten",
  dauer: Infinity,
  satz: "Bleib hier, so lange du magst. Du kannst jederzeit sanft beenden.",
};

/** Übungen (Bauschritt 8): Dauer der kurzen Übungen in Sekunden und Titel zum Vorlesen. */
const UEBUNG_DAUER = { atmen: 180, erden: 60 };
const UEBUNG_TITEL = { atmen: "Atemrhythmus lernen", erden: "Erdung üben", ablauf: "Ablauf durchspielen" };

/** Die Phasen dieses Ablaufs, aus dem Koffer zusammengestellt (oder die eine Übung). */
function bauePhasen(art = null) {
  const a = einst.ablauf();
  const r = einst.rhythmusName();
  const mitte = {
    atmen: { name: "atmen", wort: "Atmen", dauer: a.atmen.minuten * 60, satz: ATMEN_SATZ[r] },
    erden: { ...ERDEN_PHASE, dauer: a.erden.minuten * 60 },
  };
  // Kurze Übungen: nur dieser eine Baustein, mit fester Dauer (Bauschritt 8)
  if (Object.hasOwn(UEBUNG_DAUER, art ?? "")) return [{ ...mitte[art], dauer: UEBUNG_DAUER[art] }];
  return [ANKOMMEN, ...a.reihenfolge.filter((n) => a[n].an).map((n) => mitte[n]), HALTEN];
}

let PHASEN = bauePhasen();
let TAKT_TEXT = TAKT_TEXTE[einst.rhythmusName()];
const ABSCHLUSS = { wort: "Abschluss" };
const RUHE_NACH_STIMME = 3; // Sekunden Stille nach der Aufnahme, bevor das Atmen beginnt
const HOECHSTENS_LAENGER = 20; // s: so viel darf sich das Ankommen höchstens verlängern (Codex R12 Nr. 1)
const STIMM_LABEL = {
  eigene: "Deine vertraute Stimme spricht",
  frau: "Eine ruhige Stimme spricht",
  mann: "Eine ruhige Stimme spricht",
};
const ERDEN = [
  { zahl: "5", text: "Dinge, die du sehen kannst" },
  { zahl: "4", text: "Dinge, die du hören kannst" },
  { zahl: "3", text: "Dinge, die du spüren kannst" },
  { zahl: "2", text: "Dinge, die du riechen kannst" },
  { zahl: "1", text: "Sache, die du schmecken kannst" },
];
const ATEM_ANZEIGE = { ein: "Atme ein …", halten: "Halten …", aus: "Atme aus …", pause: "Halten …" };
const ATEM_VORLESEN = { ein: "Einatmen", halten: "Halten", aus: "Ausatmen", pause: "Halten" };

const $ = (sel) => document.querySelector(sel);
const wenigerBewegung = matchMedia("(prefers-reduced-motion: reduce)");

const zustand = {
  laeuft: false,      // Ablauf aktiv (Phasen 1–4)
  lauf: 0,            // Nummer des aktuellen Ablaufs (gegen verspätete Antworten)
  tonVersuch: 0,      // Nummer des letzten Ton-Freigabeversuchs (nur der neueste meldet)
  angesammelt: 0,     // ms Ablaufzeit vor der letzten Pause
  aktivSeit: 0,       // Zeitpunkt (ms), seit dem der Ablauf ohne Pause läuft
  pausiert: false,
  atemAnker: 0,       // Zeitpunkt (ms) eines Atemzug-Anfangs, falls der Ton nicht läuft
  versatz: 0,         // Sekunden, die übersprungen werden („Noch eine Runde“ beginnt bei Atmen)
  dauern: PHASEN.map((p) => p.dauer), // Dauer je Phase in diesem Ablauf (Ankommen ggf. länger)
  phase: -1,
  erdenSchritt: -1,
  atemWort: "",
  atemTeil: "",       // zuletzt gemeldeter Teil des Atemzugs (für die Begleitung)
  kette: false,       // spricht die Begleitung das Ankommen (statt js/stimme.js)?
  ankommenBis: 0,     // längste erlaubte Dauer des Ankommens
  uebung: null,       // null (Akuthilfe) oder { art: "atmen"|"erden"|"ablauf", rhythmus } (Bauschritt 8)
  ende: Infinity,     // Sekunden: hier endet eine kurze Übung von selbst
  letztesT: 0,        // Zeit im Atemzyklus beim letzten Bild (erkennt den Beginn eines Atemzugs)
  bild: 0,            // requestAnimationFrame-Nummer
  wachSperre: null,
  wachAnfrage: false,
};

/* ---------------- Bildschirm wach halten ---------------- */

/** Nur eine Anfrage zugleich. Kommt die Zusage erst nach dem Ende des Ablaufs, sofort zurückgeben. */
async function holeWachSperre() {
  if (!("wakeLock" in navigator) || zustand.wachSperre || zustand.wachAnfrage) return;
  const lauf = zustand.lauf;
  zustand.wachAnfrage = true;
  try {
    const sperre = await navigator.wakeLock.request("screen");
    if (!zustand.laeuft || zustand.lauf !== lauf || zustand.pausiert) {
      sperre.release().catch(() => {});
      return;
    }
    zustand.wachSperre = sperre;
    sperre.addEventListener("release", () => {
      if (zustand.wachSperre === sperre) zustand.wachSperre = null;
    });
  } catch {
    // z. B. Stromsparmodus: Ablauf läuft trotzdem
  } finally {
    zustand.wachAnfrage = false;
  }
}

function gibWachSperreFrei() {
  zustand.wachSperre?.release().catch(() => {});
  zustand.wachSperre = null;
}

/* ---------------- Anzeige und Ansagen ---------------- */

/** Für VoiceOver: kurze Ansage, ohne dass sich auf dem Bildschirm etwas verschiebt. */
function sage(wo, text) {
  $(wo).textContent = text;
}

function zeigePunkte(index) {
  const schritte = PHASEN.length + 1; // mit Abschluss: vier oder fünf Punkte
  document.querySelectorAll("#akut-punkte li").forEach((punkt, i) => {
    punkt.hidden = i >= schritte;
    punkt.dataset.zustand = i < index ? "fertig" : i === index ? "aktiv" : "offen";
  });
  const wort = index < PHASEN.length ? PHASEN[index].wort : ABSCHLUSS.wort;
  $("#phase-wort").textContent = wort;
  return `Schritt ${index + 1} von ${schritte}: ${wort}.`;
}

function zeigePhase(index) {
  const phase = PHASEN[index];
  zustand.phase = index;
  zustand.erdenSchritt = -1;
  zustand.atemWort = "";
  zustand.atemTeil = "";
  const schritt = zeigePunkte(index);
  $("#akut-satz").textContent = phase.satz;
  $("#akut").dataset.phase = phase.name;
  sage("#phase-vorlesen", `${schritt} ${phase.satz}`);
  if (phase.name !== "ankommen") {
    stimme.stoppe(); // Stimme gehört nur zum Ankommen
    ton.unterStimme(false);
  }
  begleitung.phase(phase.name, zustand.dauern[index]);
  if (phase.name === "ankommen") {
    $("#atem-wort").textContent = "Du bist da.";
    $("#atem-takt").textContent = "Atme einfach mit, wenn du magst.";
  } else if (phase.name !== "erden") {
    $("#atem-takt").textContent = TAKT_TEXT;
  }
}

function zeigeAtem(t) {
  // t = Sekunden im Atemzug. Einatmen: Kreis wächst, Halten: er steht, Ausatmen: er wird kleiner.
  const teil = ton.atemTeil(t);
  const anteil = ton.atemAnteil(t);
  const kreis = $("#atem-kreis");
  const phase = PHASEN[zustand.phase]?.name;
  if (wenigerBewegung.matches) {
    // Ohne Bewegung: feste Größe. Beim Atmen zeigt nur die Helligkeit den Takt, beim Erden ruht alles.
    kreis.style.transform = "scale(0.86)";
    kreis.style.opacity = phase === "erden" ? "0.75" : String(0.45 + 0.55 * anteil);
  } else {
    kreis.style.transform = `scale(${0.72 + 0.28 * anteil})`;
    kreis.style.opacity = "1";
  }
  if (phase === "atmen" || phase === "halten") {
    const wort = ATEM_ANZEIGE[teil];
    if (wort !== zustand.atemWort) {
      zustand.atemWort = wort;
      $("#atem-wort").textContent = wort;
      sage("#takt-vorlesen", ATEM_VORLESEN[teil]);
    }
  }
  if (teil !== zustand.atemTeil) {
    zustand.atemTeil = teil;
    begleitung.atem(teil);
  }
}

function zeigeErden(sekundeInPhase, dauer) {
  const schritt = Math.min(Math.floor(sekundeInPhase / (dauer / ERDEN.length)), ERDEN.length - 1);
  if (schritt === zustand.erdenSchritt) return;
  zustand.erdenSchritt = schritt;
  begleitung.erden(schritt);
  $("#atem-wort").textContent = ERDEN[schritt].zahl;
  $("#atem-takt").textContent = ERDEN[schritt].text;
  // Ruhige Anzeige: Zahl und Text blenden weich ein, statt hart zu wechseln.
  for (const el of [$("#atem-wort"), $("#atem-takt")]) {
    el.classList.remove("sanft-ein");
    void el.offsetWidth; // Animation neu beginnen
    el.classList.add("sanft-ein");
  }
  sage("#takt-vorlesen", `${ERDEN[schritt].zahl} ${ERDEN[schritt].text}`);
}

/* ---------------- Takt ---------------- */

function vergangeneSekunden() {
  const ms = zustand.angesammelt + (zustand.pausiert ? 0 : performance.now() - zustand.aktivSeit);
  return ms / 1000;
}

function phaseZu(sekunden) {
  let rest = sekunden;
  for (let i = 0; i < PHASEN.length; i++) {
    if (rest < zustand.dauern[i]) return { index: i, inPhase: rest };
    rest -= zustand.dauern[i];
  }
  return { index: PHASEN.length - 1, inPhase: rest };
}

/** Sekunden seit Beginn des Ankommens (nur sinnvoll, solange der Ablauf beim Ankommen ist). */
function sekundenImAblauf() {
  return vergangeneSekunden() + zustand.versatz;
}

function bild() {
  if (!zustand.laeuft || zustand.pausiert) return;
  const s = sekundenImAblauf();
  // Spricht die Stimme noch kurz vor Ende des Ankommens, verlängert es sich mit (nie abschneiden).
  // Nur solange der Ton wirklich läuft, und höchstens bis ankommenBis: Bleibt der Ton blockiert
  // oder hängt ein Satz, geht der Ablauf mit dem Text weiter (Codex R12 Nr. 1).
  const sprichtNoch = stimme.spricht() || (zustand.kette && ton.hoerbar() && begleitung.beschaeftigt());
  if (s < zustand.dauern[0] && sprichtNoch && s > zustand.dauern[0] - RUHE_NACH_STIMME) {
    zustand.dauern[0] = Math.min(s + RUHE_NACH_STIMME, zustand.ankommenBis);
  }
  const { index, inPhase } = phaseZu(s);
  // Atemkreis folgt dem Ton, wenn er läuft – sonst der Uhr. Solange der Ton läuft, wird die Uhr
  // an ihm ausgerichtet: Fällt er aus, geht der Kreis an derselben Stelle weiter (Codex R9 Nr. 1).
  const tonZeit = ton.zeitImZyklus();
  if (tonZeit !== null) zustand.atemAnker = performance.now() - tonZeit * 1000;
  const t = tonZeit ?? ((performance.now() - zustand.atemAnker) / 1000) % ton.zyklus();
  // Ein neuer Atemzug beginnt, wenn die Zeit im Zyklus wieder kleiner wird – auch nach einer Pause,
  // die mit einem neuen Einatmen fortsetzt (Codex R19 Nr. 1).
  const neuerZug = t < zustand.letztesT;
  zustand.letztesT = t;
  if (s >= zustand.ende) {
    // Kurze Übung vorbei – geprüft vor jeder Anzeige, damit nichts mehr angesagt wird (Codex R19 Nr. 2).
    // Atmen endet an der Grenze zum nächsten Atemzug (kein halber Atemzug), Erden sofort.
    // Notbremse: spätestens nach zwei weiteren Zyklen.
    if (PHASEN[index].name !== "atmen" || neuerZug || s >= zustand.ende + 2 * ton.zyklus()) {
      zeigeAbschluss();
      return;
    }
  }
  if (index !== zustand.phase) zeigePhase(index);
  if (zustand.kette && index === 0) {
    // Label „Eine ruhige Stimme spricht“, solange die Begleitung das Ankommen spricht
    document.documentElement.dataset.stimme = begleitung.beschaeftigt() && ton.hoerbar() ? "spricht" : "fertig";
  }
  if (PHASEN[index].name === "erden") zeigeErden(inPhase, zustand.dauern[index]);
  zeigeAtem(t);
  begleitung.zeit(inPhase);
  zustand.bild = requestAnimationFrame(bild);
}

function meldeTon(versuch) {
  const lauf = zustand.lauf;
  const nr = ++zustand.tonVersuch;
  versuch.then((laeuft) => {
    // nur der neueste Versuch dieses Ablaufs darf die Anzeige setzen
    if (zustand.lauf === lauf && zustand.tonVersuch === nr) {
      document.documentElement.dataset.ton = laeuft ? "an" : "blockiert";
    }
  });
}

/* ---------------- Ablauf steuern ---------------- */

/**
 * Startet den Ablauf. MUSS direkt im Tipp-Ereignis aufgerufen werden (iOS gibt Ton nur dann frei).
 * @param {"ankommen"|"atmen"} ab  Ab welcher Phase („Noch eine Runde“ beginnt bei Atmen).
 * @param {null|{art: string, rhythmus?: string}} uebung  null = Akuthilfe, sonst eine Übung (Bauschritt 8).
 */
export function starte(ab = "ankommen", uebung = null) {
  zustand.uebung = uebung && Object.hasOwn(UEBUNG_TITEL, uebung.art) ? uebung : null;
  // Der Rhythmus einer Übung gilt nur für diesen Start (Ton, Begleitung, Anzeige) – nie im Koffer.
  einst.mitRhythmus(zustand.uebung?.rhythmus ?? null, () => starteJetzt(ab));
}

function starteJetzt(ab) {
  const art = zustand.uebung?.art ?? null;
  if (ab !== "ankommen") {
    // „Noch eine Runde“: Atmen oder – wenn aus – Erden (Codex R12 Nr. 8); eine kurze Übung von vorn
    const p = bauePhasen(art);
    ab = (p[1] ?? p[0]).name;
  }
  zustand.lauf += 1; // vor der Tonmeldung, damit sie zu diesem Ablauf gehört (Codex R10)
  meldeTon(ton.starte()); // weiterhin direkt im Tipp
  // Der Koffer gilt ab diesem Start: Phasen, Dauer, Rhythmus, Begleitung.
  PHASEN = bauePhasen(art);
  TAKT_TEXT = TAKT_TEXTE[einst.rhythmusName()];
  zustand.dauern = PHASEN.map((p) => p.dauer);
  zustand.kette = false;
  delete $("#akut").dataset.mitStimme;
  const stufe = einst.begleitung();
  const eigene = stimme.wirksam() === "eigene";
  // Gesprochen wird das Ankommen nur, wenn es diese Phase gibt (nicht bei den kurzen Übungen).
  const mitAnkommen = ab === "ankommen" && PHASEN[0].name === "ankommen";
  begleitung.bereiteVor(stimme.wirksam()); // falls die Stimmwahl inzwischen gewechselt hat
  if (mitAnkommen && stufe !== "aus" && eigene) {
    // Die eigene Aufnahme spricht das Ankommen (js/stimme.js), danach begleitet die Frauenstimme.
    begleitung.beginne(stufe, { mitAnkommen: false });
    const art = stimme.spieleImAblauf(); // "spielt" | "wartet" | "aus"
    ton.unterStimme(art === "spielt");
    if (art === "spielt") {
      zeigeStimmLabel();
      zustand.dauern[0] = Math.max(ANKOMMEN.dauer, Math.ceil(stimme.dauer()) + RUHE_NACH_STIMME);
      $("#akut").dataset.mitStimme = "ja";
    }
  } else {
    stimme.stoppe();
    ton.unterStimme(false);
    begleitung.beginne(stufe, { mitAnkommen });
    if (ab !== "ankommen") begleitung.schweige(); // „Noch eine Runde“ beginnt ohne Stimme
    const gesprochen = mitAnkommen ? begleitung.ankommenDauer() : 0;
    if (gesprochen > 0) {
      zustand.kette = true;
      zustand.dauern[0] = Math.max(ANKOMMEN.dauer, Math.ceil(gesprochen) + RUHE_NACH_STIMME);
      $("#stimme-label").textContent = STIMM_LABEL.frau;
      $("#akut").dataset.mitStimme = "ja";
    }
  }
  zustand.ankommenBis = zustand.dauern[0] + HOECHSTENS_LAENGER;
  document.documentElement.dataset.ablauf = "laeuft"; // hält App-Updates zurück (app.js)
  const jetzt = performance.now();
  zustand.laeuft = true;
  zustand.pausiert = false;
  zustand.angesammelt = 0;
  zustand.aktivSeit = jetzt;
  zustand.atemAnker = jetzt;
  zustand.versatz = 0;
  const ziel = ab === "ankommen" ? PHASEN[0].name : ab;
  for (let i = 0; i < PHASEN.length && PHASEN[i].name !== ziel; i++) {
    zustand.versatz += zustand.dauern[i];
  }
  zustand.phase = -1;
  // Kurze Übung: endet nach ihrer Dauer. Akuthilfe und „Ablauf durchspielen“ enden mit Halten nie von selbst.
  zustand.ende = zustand.dauern.reduce((summe, d) => summe + d, 0);
  zustand.letztesT = 0;
  $("#uebung-label").hidden = !zustand.uebung;
  $("#akut-titel").textContent = zustand.uebung ? `Übung: ${UEBUNG_TITEL[zustand.uebung.art]}` : "Ruhe-Ablauf";
  $("#akut-ablauf").hidden = false;
  $("#akut-unten").hidden = false;
  $("#abschluss").hidden = true;
  cancelAnimationFrame(zustand.bild);
  zustand.bild = requestAnimationFrame(bild);
  holeWachSperre();
}

/** „Sanft beenden“: Ton läuft bis zur nächsten Stille aus, dann die Abschluss-Frage. */
function zeigeAbschluss() {
  zustand.laeuft = false;
  cancelAnimationFrame(zustand.bild);
  ton.stoppeSanft();
  stimme.stoppe();
  begleitung.abschluss(); // Begleitend: ein letzter Satz, während der Klang ausklingt
  gibWachSperreFrei();
  sage("#phase-vorlesen", zeigePunkte(PHASEN.length));
  $("#akut").dataset.phase = "abschluss";
  $("#akut-ablauf").hidden = true;
  $("#akut-unten").hidden = true;
  $("#abschluss").hidden = false;
  const kurz = zustand.ende < Infinity; // kurze Übung (Bauschritt 8)
  $("#abschluss-frage").textContent = kurz ? "Übung beendet." : "Wie geht es dir jetzt?";
  $("#abschluss-ruhiger").textContent = kurz ? "Zurück zu den Übungen" : "Etwas ruhiger";
  $("#abschluss-nochmal").textContent = kurz
    ? "Noch einmal"
    : PHASEN[1].name === "atmen" ? "Noch eine Runde atmen" : "Noch eine Runde";
  $("#abschluss-hilfe").hidden = kurz;
  $("#abschluss-frage").focus({ preventScroll: true });
}

/** Hintergrund: Ablauf anhalten. */
function pausiere() {
  if (!zustand.laeuft || zustand.pausiert) return;
  zustand.angesammelt += performance.now() - zustand.aktivSeit;
  zustand.pausiert = true;
  cancelAnimationFrame(zustand.bild);
  stimme.pausiere();
}

/** Vordergrund: an derselben Stelle weiter, mit einem neuen Atemzug. */
function setzeFort() {
  if (!zustand.laeuft || !zustand.pausiert) return;
  const jetzt = performance.now();
  zustand.pausiert = false;
  zustand.aktivSeit = jetzt;
  zustand.atemAnker = jetzt;
  zustand.atemWort = "";
  meldeTon(ton.setzeFort());
  stimme.setzeFort();
  holeWachSperre();
  zustand.bild = requestAnimationFrame(bild);
}

/** Die Ansicht wird verlassen (Start, Hilfe, Zurück-Geste): alles sanft beenden. */
export function verlasse() {
  if (document.documentElement.dataset.ablauf !== "laeuft") return;
  zustand.laeuft = false;
  zustand.pausiert = false;
  cancelAnimationFrame(zustand.bild);
  ton.stoppeSanft();
  stimme.stoppe();
  begleitung.stoppe();
  gibWachSperreFrei();
  $("#akut-unten").hidden = true;
  delete document.documentElement.dataset.ablauf;
}

/** Läuft gerade ein Ablauf (Phasen 1–4)? */
export function laeuft() {
  return zustand.laeuft;
}

/** Einmal beim Start der App: Knöpfe verbinden, Ton vorbereiten. */
export function richteEin() {
  ton.bereiteVor();
  stimme.bereiteVor().then(() => begleitung.bereiteVor(stimme.wirksam()));
  document.addEventListener("ruhepol-stimme-geaendert", () => begleitung.bereiteVor(stimme.wirksam()));
  $("#sanft-beenden").addEventListener("click", zeigeAbschluss);
  $("#abschluss-ruhiger").addEventListener("click", () => {
    location.hash = zustand.uebung ? "#ueben" : "#start";
  });
  $("#abschluss-nochmal").addEventListener("click", () => {
    // Kurze Übung: noch einmal von vorn (mit Stimme). Sonst „Noch eine Runde“ ab Atmen, still.
    starte(zustand.ende < Infinity ? "ankommen" : "atmen", zustand.uebung);
    // Der gedrückte Knopf verschwindet – Fokus in den Ablauf, damit VoiceOver dort weiterliest.
    $("#akut-titel").focus({ preventScroll: true });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      pausiere();
      ton.pausiere(); // auch auf dem Abschluss-Bildschirm, wenn der Klang noch ausklingt (Codex R8 Nr. 4)
    } else {
      setzeFort();
    }
  });
  // Nach einer Unterbrechung setzt der Klang an der Stelle des Atemkreises wieder an (kein Sprung).
  ton.folgeUhr(() => ((performance.now() - zustand.atemAnker) / 1000) % ton.zyklus());
  // Der Ton meldet, ob er läuft – auch, wenn das System ihn später von selbst wieder freigibt.
  document.addEventListener("ruhepol-ton", (e) => {
    if (zustand.laeuft) document.documentElement.dataset.ton = e.detail ? "an" : "blockiert";
  });
  // Ist der Ton blockiert (z. B. nach einem Anruf), holt ein Tippen in den Ablauf ihn zurück –
  // iOS gibt Ton nur im Tipp frei (Codex R8 Nr. 1).
  $("#akut").addEventListener("click", (e) => {
    if (e.target.closest("button, a")) return; // Knöpfe geben den Ton selbst frei (Codex R9 Nr. 2)
    if (zustand.laeuft && !zustand.pausiert && document.documentElement.dataset.ton !== "an") {
      meldeTon(ton.setzeFort());
    }
  });
  document.addEventListener("ruhepol-stimme", (e) => stimmeMeldet(e.detail));
}

/** Label über dem Satz: wer gerade spricht. */
function zeigeStimmLabel() {
  $("#stimme-label").textContent = STIMM_LABEL[stimme.quelle()] ?? STIMM_LABEL.frau;
}

/** Rückmeldung der Stimme (js/stimme.js): Ankommen an die echte Wiedergabe anpassen. */
function stimmeMeldet(art) {
  if (!zustand.laeuft) return;
  const s = sekundenImAblauf();
  if (s >= zustand.dauern[0]) return; // Ankommen ist schon vorbei
  if (art === "start") {
    zeigeStimmLabel();
    ton.unterStimme(true);
    $("#akut").dataset.mitStimme = "ja";
  } else if (art === "ende" || art === "fehler") {
    ton.unterStimme(false);
    // Nach dem Ende: 3 Sekunden Ruhe (mindestens bis 20 s), dann Atmen.
    zustand.dauern[0] = Math.max(PHASEN[0].dauer, s + RUHE_NACH_STIMME);
    if (art === "fehler") delete $("#akut").dataset.mitStimme;
  }
}
