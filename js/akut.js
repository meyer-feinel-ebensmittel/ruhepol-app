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
  Später (Bauschritt 6): Klang, Dauer und Rhythmus aus dem Koffer.
*/

import * as ton from "./ton.js";
import * as stimme from "./stimme.js";

const PHASEN = [
  {
    name: "ankommen",
    wort: "Ankommen",
    dauer: 20,
    satz: "Du musst gerade nichts leisten. Spür, wie deine Füße den Boden berühren.",
  },
  {
    name: "atmen",
    wort: "Atmen",
    dauer: 120,
    satz: "Atme mit dem Kreis. Das Ausatmen darf länger sein als das Einatmen.",
  },
  {
    name: "erden",
    wort: "Erden",
    dauer: 60,
    satz: "Schau dich in Ruhe um und zähl leise mit. Wenn dir nichts einfällt, lass es einfach aus.",
  },
  {
    name: "halten",
    wort: "Halten",
    dauer: Infinity,
    satz: "Bleib hier, so lange du magst. Du kannst jederzeit sanft beenden.",
  },
];
const ABSCHLUSS = { wort: "Abschluss" };
const RUHE_NACH_STIMME = 3; // Sekunden Stille nach der Aufnahme, bevor das Atmen beginnt
const STIMM_LABEL = {
  eigene: "Deine vertraute Stimme spricht",
  frau: "Eine ruhige Stimme spricht",
  mann: "Eine ruhige Stimme spricht",
};
const SCHRITTE = PHASEN.length + 1; // fünf Punkte

const ERDEN = [
  { zahl: "5", text: "Dinge, die du sehen kannst" },
  { zahl: "4", text: "Dinge, die du hören kannst" },
  { zahl: "3", text: "Dinge, die du spüren kannst" },
  { zahl: "2", text: "Dinge, die du riechen kannst" },
  { zahl: "1", text: "Sache, die du schmecken kannst" },
];
const TAKT_TEXT = "4 Sekunden ein · 6 Sekunden aus";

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
  document.querySelectorAll("#akut-punkte li").forEach((punkt, i) => {
    punkt.dataset.zustand = i < index ? "fertig" : i === index ? "aktiv" : "offen";
  });
  const wort = index < PHASEN.length ? PHASEN[index].wort : ABSCHLUSS.wort;
  $("#phase-wort").textContent = wort;
  return `Schritt ${index + 1} von ${SCHRITTE}: ${wort}.`;
}

function zeigePhase(index) {
  const phase = PHASEN[index];
  zustand.phase = index;
  zustand.erdenSchritt = -1;
  zustand.atemWort = "";
  const schritt = zeigePunkte(index);
  $("#akut-satz").textContent = phase.satz;
  $("#akut").dataset.phase = phase.name;
  sage("#phase-vorlesen", `${schritt} ${phase.satz}`);
  if (phase.name !== "ankommen") {
    stimme.stoppe(); // Stimme gehört nur zum Ankommen
    ton.unterStimme(false);
  }
  if (phase.name === "ankommen") {
    $("#atem-wort").textContent = "Du bist da.";
    $("#atem-takt").textContent = "Atme einfach mit, wenn du magst.";
  } else if (phase.name !== "erden") {
    $("#atem-takt").textContent = TAKT_TEXT;
  }
}

/** Weiche Kurve 0 → 1 (langsam los, langsam an). */
const weich = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(Math.max(x, 0), 1));

function zeigeAtem(t) {
  // t = Sekunden im 10-s-Zyklus. Einatmen 0–4 s: Kreis wächst, Ausatmen 4–10 s: Kreis wird kleiner.
  const einatmen = t < ton.EIN;
  const anteil = einatmen ? weich(t / ton.EIN) : 1 - weich((t - ton.EIN) / (ton.ZYKLUS - ton.EIN));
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
    const wort = einatmen ? "Atme ein …" : "Atme aus …";
    if (wort !== zustand.atemWort) {
      zustand.atemWort = wort;
      $("#atem-wort").textContent = wort;
      sage("#takt-vorlesen", einatmen ? "Einatmen" : "Ausatmen");
    }
  }
}

function zeigeErden(sekundeInPhase) {
  const schritt = Math.min(Math.floor(sekundeInPhase / 12), ERDEN.length - 1);
  if (schritt === zustand.erdenSchritt) return;
  zustand.erdenSchritt = schritt;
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
  if (s < zustand.dauern[0] && stimme.spricht() && s > zustand.dauern[0] - RUHE_NACH_STIMME) {
    zustand.dauern[0] = s + RUHE_NACH_STIMME;
  }
  const { index, inPhase } = phaseZu(s);
  if (index !== zustand.phase) zeigePhase(index);
  if (PHASEN[index].name === "erden") zeigeErden(inPhase);
  // Atemkreis folgt dem Ton, wenn er läuft – sonst der Uhr. Solange der Ton läuft, wird die Uhr
  // an ihm ausgerichtet: Fällt er aus, geht der Kreis an derselben Stelle weiter (Codex R9 Nr. 1).
  const tonZeit = ton.zeitImZyklus();
  if (tonZeit !== null) zustand.atemAnker = performance.now() - tonZeit * 1000;
  const t = tonZeit ?? ((performance.now() - zustand.atemAnker) / 1000) % ton.ZYKLUS;
  zeigeAtem(t);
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
 */
export function starte(ab = "ankommen") {
  zustand.lauf += 1; // vor der Tonmeldung, damit sie zu diesem Ablauf gehört (Codex R10)
  meldeTon(ton.starte()); // weiterhin direkt im Tipp
  // Die Stimme spricht nur, wenn der Ablauf mit dem Ankommen beginnt und eine Aufnahme da ist.
  zustand.dauern = PHASEN.map((p) => p.dauer);
  delete $("#akut").dataset.mitStimme;
  if (ab === "ankommen") {
    const art = stimme.spieleImAblauf(); // "spielt" | "wartet" | "aus"
    ton.unterStimme(art === "spielt");
    if (art === "spielt") {
      zeigeStimmLabel();
      zustand.dauern[0] = Math.max(PHASEN[0].dauer, Math.ceil(stimme.dauer()) + RUHE_NACH_STIMME);
      $("#akut").dataset.mitStimme = "ja";
    }
  } else {
    stimme.stoppe();
    ton.unterStimme(false);
  }
  document.documentElement.dataset.ablauf = "laeuft"; // hält App-Updates zurück (app.js)
  const jetzt = performance.now();
  zustand.laeuft = true;
  zustand.pausiert = false;
  zustand.angesammelt = 0;
  zustand.aktivSeit = jetzt;
  zustand.atemAnker = jetzt;
  zustand.versatz = 0;
  for (let i = 0; i < PHASEN.length && PHASEN[i].name !== ab; i++) {
    zustand.versatz += zustand.dauern[i];
  }
  zustand.phase = -1;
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
  gibWachSperreFrei();
  sage("#phase-vorlesen", zeigePunkte(PHASEN.length));
  $("#akut").dataset.phase = "abschluss";
  $("#akut-ablauf").hidden = true;
  $("#akut-unten").hidden = true;
  $("#abschluss").hidden = false;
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
  stimme.bereiteVor();
  $("#sanft-beenden").addEventListener("click", zeigeAbschluss);
  $("#abschluss-ruhiger").addEventListener("click", () => {
    location.hash = "#start";
  });
  $("#abschluss-nochmal").addEventListener("click", () => {
    starte("atmen");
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
  ton.folgeUhr(() => ((performance.now() - zustand.atemAnker) / 1000) % ton.ZYKLUS);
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
