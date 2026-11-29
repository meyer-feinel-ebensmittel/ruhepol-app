/*
  Ruhepol – Stimm-Begleitung im Ablauf (Bauschritt 6)

  Feste, vorher aufgenommene Sätze – keine KI. Freigegeben von Marco am 29.11.2026
  (pruefung/RECHERCHE-Schritt6-Stimme.md; der 112-Satz H4 wird bewusst nicht gesprochen).
  Gesprochen von der im Koffer gewählten Stimme: Frauenstimme (Lana) oder Männerstimme
  (William). Ist die eigene Aufnahme gewählt, spricht sie beim Ankommen (js/stimme.js),
  die Begleitsätze danach spricht die Frauenstimme (Entscheidung Marco, 29.11.2026).

  Stufen (Koffer):
    begleitend  Ankommen K1–K4 · Atmen: Rhythmus-Ansage R1–R3, Atemworte mit Sekunden (T1–T6) für
                3 Atemzüge, dann etwa alle 40 s ein Satz
                · Erden E1 und je Zahl ein Hinweis · Halten H1, danach etwa alle 2 min · Abschluss S1
    dezent      Ankommen K1 · Atmen: R1–R3, Atemworte mit Sekunden für 2 Atemzüge, A3 in der Mitte
                · Erden E1 · Halten H1

  Rhythmus-Ansage und Atemworte mit Sekunden: Wunsch aus dem iPhone-Test, Sätze freigegeben von
  Marco am 29.11.2026. Die Ansage ersetzt A0 („Atme einfach mit …“), die Atemworte ersetzen
  „Ein …“, „Aus …“ und „Halten …“ (A1, A2, A4).
    aus         keine Stimme (auch keine eigene Aufnahme)

  Regeln:
    - Nach jedem Satz mindestens 15 s Stille (Ausnahmen: die kurzen Atemworte und Sätze, die
      direkt zusammengehören, mit 1,4 s Pause – wie bisher beim Ankommen).
    - Kein Satz läuft über einen Phasenwechsel: Beginnt eine neue Phase, verstummt der alte Satz weich.
    - Ein Satz beginnt nur, wenn er vor dem Ende der Phase fertig wird.
    - Die Zeit zählt mit dem Ablauf: Im Hintergrund steht alles still.
    - Ist der Ton blockiert, entfallen die Sätze – der Text auf dem Bildschirm bleibt.
*/

import * as ton from "./ton.js";
import * as einst from "./einstellungen.js";

const NUMMERN = ["K1", "K2", "K3", "K4", "R1", "R2", "R3", "T1", "T2", "T3", "T4", "T5", "T6",
  "A3", "A5", "A6", "A7", "A8", "E1", "E2", "E3", "E4", "E5", "E6", "E7", "H1", "H2", "H3", "S1"];
const AUS_ANKOMMEN = new Set(["K1", "K2"]); // aus den Ankommen-Aufnahmen geschnitten (WAV)

/** Pfad einer Satzdatei (auch für die Offline-Kopie in sw.js). */
export function datei(art, nr) {
  return `./stimmen/begleitung/${art}/${nr}.${AUS_ANKOMMEN.has(nr) ? "wav" : "mp3"}`;
}
export const ALLE_DATEIEN = ["frau", "mann"].flatMap((art) => NUMMERN.map((nr) => datei(art, nr)));

const PAUSE = 1.4;         // s zwischen zusammengehörenden Sätzen
const STILLE = 15;         // s mindestens nach einem Satz
const VORLAUF = 0.6;       // s Stille, bevor das Ankommen spricht
const ATEM_ZUEGE = { begleitend: 3, dezent: 2 };
const ATMEN_SAETZE = ["A3", "A5", "A6", "A7", "A8"]; // A8 („Du machst das gut“) nur einmal, zuletzt
const ATMEN_ABSTAND = 40;
const HALTEN_ABSTAND = 120;
// Rhythmus-Ansage und Atemworte mit Sekunden je Rhythmus (Ruhig 4–6, Box 4-4-4-4, 4-7-8)
const ANSAGE = { ruhig: "R1", box: "R2", tief: "R3" };
const ATEM_WORTE = {
  ruhig: { ein: "T1", aus: "T2" },
  box: { ein: "T1", halten: "T5", aus: "T3", pause: "T5" },
  tief: { ein: "T1", halten: "T6", aus: "T4" },
};

const b = {
  art: null,          // "frau" | "mann": wessen Sätze geladen sind
  puffer: {},
  laden: null,
  stufe: "aus",
  aktiv: false,       // gehört zu einem laufenden Ablauf
  lauf: 0,            // gegen verspätete Rückmeldungen
  phase: "",
  schlange: [],       // noch zu sprechen (diese Phase)
  frei: 0,            // ab dieser Sekunde der Phase darf das Nächste beginnen
  spricht: false,
  letzteZeit: 0,      // zuletzt gemeldete Sekunde der Phase
  dauer: Infinity,    // Länge der Phase
  zuege: -1,          // gezählte Atemzüge mit Atemworten (-1 = noch nicht begonnen)
  atemFertig: null,   // Sekunde, ab der die Atemworte vorbei sind
  naechster: 0,       // Index in ATMEN_SAETZE bzw. Zähler fürs Halten
  naechsterAb: Infinity,
  mitAnkommen: true,
  schluss: false,     // spricht gerade der Abschluss-Satz S1?
  saetze: [],         // Zwischensätze beim Atmen für diesen Ablauf
  rhythmus: "ruhig",  // Atemrhythmus dieses Ablaufs
};

/** Wessen Sätze? Männerstimme nur, wenn sie gewählt ist – sonst Lana. */
function artFuer(wirksam) {
  return wirksam === "mann" ? "mann" : "frau";
}

/** Sätze der Stimme lesen (beim Öffnen der App und nach einer neuen Stimmwahl). */
export function bereiteVor(wirksam) {
  const art = artFuer(wirksam);
  if (b.art === art && b.laden) return b.laden;
  b.art = art;
  b.puffer = {};
  const laden = (async () => {
    for (const nr of NUMMERN) {
      try {
        const p = await ton.lesePuffer(datei(art, nr));
        if (b.laden !== laden) return; // inzwischen andere Stimme
        b.puffer[nr] = p;
      } catch {
        // fehlt ein Satz, entfällt nur er
      }
    }
  })();
  b.laden = laden;
  return laden;
}

/** Länge eines Satzes in Sekunden (0, wenn er nicht bereitliegt). */
function laenge(nr) {
  return b.puffer[nr]?.duration ?? 0;
}

/** Wie lange dauert das gesprochene Ankommen (mit Pausen)? 0, wenn es nicht bereitliegt. */
export function ankommenDauer() {
  const liste = ankommenSaetze();
  if (!liste.length || liste.some((nr) => !b.puffer[nr])) return 0;
  return VORLAUF + liste.reduce((s, nr) => s + laenge(nr), 0) + PAUSE * (liste.length - 1);
}

function ankommenSaetze() {
  if (!b.mitAnkommen) return [];
  if (b.stufe === "begleitend") return ["K1", "K2", "K3", "K4"];
  if (b.stufe === "dezent") return ["K1"];
  return [];
}

/**
 * Neuer Ablauf. stufe: "begleitend" | "dezent" | "aus". mitAnkommen: false, wenn die eigene
 * Aufnahme das Ankommen spricht oder der Ablauf erst beim Atmen beginnt.
 */
export function beginne(stufe, { mitAnkommen }) {
  stoppe();
  b.lauf += 1;
  b.stufe = stufe;
  b.aktiv = stufe !== "aus";
  b.mitAnkommen = mitAnkommen;
  // Box atmet gleich lang ein und aus: dort kein „Ausatmen länger werden lassen“ (A3), damit die
  // Stimme dem Kreis nicht widerspricht (Codex R15 Nr. 2). Dezent spricht dann A5 statt A3.
  b.rhythmus = einst.rhythmusName();
  const box = b.rhythmus === "box";
  b.saetze = b.stufe === "dezent" ? [box ? "A5" : "A3"] : ATMEN_SAETZE.filter((nr) => !(box && nr === "A3"));
}

/** Spricht gerade ein Satz oder wartet noch einer in dieser Phase? */
export function beschaeftigt() {
  return b.aktiv && (b.spricht || b.schlange.length > 0);
}

/** Eine neue Phase beginnt. */
export function phase(name, dauer) {
  if (!b.aktiv) return;
  if (b.spricht) ton.stoppeSaetze(); // nie über einen Phasenwechsel sprechen
  b.lauf += 1;
  b.spricht = false;
  b.phase = name;
  b.dauer = dauer;
  b.schlange = [];
  b.frei = 0;
  b.letzteZeit = 0; // die Zeit zählt ab dem Beginn dieser Phase
  b.zuege = -1;
  b.atemFertig = null;
  b.naechster = 0;
  b.naechsterAb = Infinity;
  if (name === "ankommen") {
    b.schlange = ankommenSaetze();
    b.frei = VORLAUF;
  } else if (name === "atmen") {
    b.schlange = [ANSAGE[b.rhythmus] ?? "R1"];
    if (b.stufe === "dezent") b.naechsterAb = dauer / 2;
  } else if (name === "halten") {
    b.schlange = ["H1"];
    if (b.stufe === "begleitend") b.naechsterAb = HALTEN_ABSTAND;
  }
}

/** Ablauf ohne Begleitung weiter („Noch eine Runde“ beginnt still). */
export function schweige() {
  if (b.spricht) ton.stoppeSaetze();
  b.aktiv = false;
  b.spricht = false;
  b.schlange = [];
}

/** Der Atem wechselt (ein, halten, aus, pause) – nur während der Phase Atmen. */
export function atem(teil) {
  if (!b.aktiv || b.phase !== "atmen") return;
  const anzahl = ATEM_ZUEGE[b.stufe] ?? 0;
  if (b.zuege < 0) {
    // Atemworte beginnen mit dem ersten Einatmen nach der Rhythmus-Ansage
    if (teil !== "ein" || b.spricht || b.schlange.length) return;
    b.zuege = 0;
  }
  if (b.atemFertig !== null) return;
  if (teil === "ein") {
    // Fertig nach der Zahl der Atemzüge – oder wenn kein ganzer Atemzug mehr in die Phase passt
    // (z. B. eine Minute 4-7-8: kein angeschnittenes „Ein …“ kurz vor dem Wechsel, Codex R16 Nr. 1).
    if (b.zuege >= anzahl || b.letzteZeit + ton.zyklus() > b.dauer) {
      b.atemFertig = b.letzteZeit;
      if (b.stufe === "begleitend") b.naechsterAb = b.letzteZeit + STILLE - 5;
      return;
    }
    b.zuege += 1;
  }
  const wort = ATEM_WORTE[b.rhythmus]?.[teil];
  if (wort && !b.spricht) sprich(wort, 0);
}

/** Erden: Schritt 0 … 4 (sehen, hören, spüren, riechen, schmecken). */
export function erden(schritt) {
  if (!b.aktiv || b.phase !== "erden") return;
  if (b.stufe === "dezent") {
    if (schritt === 0) b.schlange = ["E1"];
    return;
  }
  const plan = [["E1", "E2"], ["E3", "E7"], ["E4"], ["E5"], ["E6"]][schritt] ?? [];
  if (b.spricht) ton.stoppeSaetze(); // neue Zahl: der alte Hinweis endet weich
  b.spricht = false;
  b.lauf += 1;
  b.schlange = [...plan];
  b.frei = b.letzteZeit;
}

/**
 * Jedes Bild: Sekunde der Phase. Startet den nächsten Satz, wenn es Zeit ist.
 */
export function zeit(inPhase) {
  if (!b.aktiv) return;
  b.letzteZeit = inPhase;
  if (b.spricht || !ton.hoerbar()) return;
  if (b.schlange.length) {
    if (inPhase >= b.frei) sprich(b.schlange.shift(), b.schlange.length ? PAUSE : STILLE);
    return;
  }
  if (inPhase < b.naechsterAb) return;
  if (b.phase === "atmen") {
    const nr = b.saetze[b.naechster];
    if (!nr) {
      b.naechsterAb = Infinity;
      return;
    }
    if (passt(nr, inPhase)) sprich(nr, STILLE);
    b.naechster += 1;
    b.naechsterAb = b.stufe === "dezent" ? Infinity : inPhase + ATMEN_ABSTAND;
  } else if (b.phase === "halten") {
    const nr = b.naechster % 2 === 0 ? "H2" : "H3";
    sprich(nr, STILLE);
    b.naechster += 1;
    b.naechsterAb = inPhase + HALTEN_ABSTAND;
  }
}

/** Wird der Satz vor dem Ende der Phase fertig (mit 3 s Luft)? */
function passt(nr, inPhase) {
  return inPhase + laenge(nr) + 3 <= b.dauer;
}

function sprich(nr, dannStille) {
  const puffer = b.puffer[nr];
  if (!puffer || !ton.hoerbar()) return;
  if (b.phase !== "atmen" || !ATEM_WORT_NR.has(nr)) {
    if (b.phase !== "ankommen" && !passt(nr, b.letzteZeit)) return;
  }
  const lauf = b.lauf;
  b.spricht = true;
  ton.unterStimme(true);
  ton.spieleSatz(puffer).then(() => {
    if (lauf !== b.lauf) return; // Phase gewechselt oder Ablauf beendet
    b.spricht = false;
    b.frei = b.letzteZeit + dannStille;
    if (!b.schlange.length) ton.unterStimme(false);
  });
}
const ATEM_WORT_NR = new Set(["T1", "T2", "T3", "T4", "T5", "T6"]);

/** Abschluss: ein letzter Satz (nur Begleitend). */
export function abschluss() {
  const war = b.aktiv && b.stufe === "begleitend";
  stoppe();
  if (!war || !b.puffer.S1 || !ton.hoerbar()) return;
  // S1 gehört zum Ablauf: Verlassen oder eine neue Runde beendet ihn weich (Codex R12 Nr. 4).
  const lauf = b.lauf;
  b.schluss = true;
  ton.spieleSatz(b.puffer.S1).then(() => {
    if (lauf === b.lauf) b.schluss = false;
  });
}

/** Ablauf verlassen: sofort (weich) still. */
export function stoppe() {
  if (b.spricht || b.aktiv || b.schluss) ton.stoppeSaetze();
  b.schluss = false;
  b.lauf += 1;
  b.aktiv = false;
  b.spricht = false;
  b.schlange = [];
  b.phase = "";
}
