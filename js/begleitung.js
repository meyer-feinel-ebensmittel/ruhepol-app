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

  Fahrmodus (Bauschritt 9, Sätze F1–F5 freigegeben von Marco am 30.11.2026):
    Immer Ruhig 4–6. Statt R1 spricht F2 (ohne Blick auf den Kreis). Nach dem Ankommen und danach
    alle 5 Minuten die feste Ansage F1 „Wenn es stärker wird, fahr sicher rechts ran und halte an.“ –
    auch bei Stufe „Aus“. Begleitend: Sätze mit offenen Augen (F5, F3, A7, F4, A3) etwa alle 40 s,
    danach im Wechsel etwa alle 2 min. Dezent: F5 einmal nach 90 s. Keine Sätze, die zum Kreis schauen lassen.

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

// F1 (Ansage zum Anhalten) ist im Fahrmodus Pflicht (Codex R20 Nr. 2). Sie wird getrennt und
// gleichzeitig geladen, damit sie die übrigen Sätze nie aufhält – und umgekehrt (Codex R23 Nr. 2).
const NUMMERN = ["F1", "K1", "K2", "K3", "K4", "R1", "R2", "R3", "T1", "T2", "T3", "T4", "T5", "T6",
  "A3", "A5", "A6", "A7", "A8", "E1", "E2", "E3", "E4", "E5", "E6", "E7", "H1", "H2", "H3", "S1",
  "F2", "F3", "F4", "F5"];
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
// Fahrmodus (Bauschritt 9)
const FAHRT_ANHALTEN = 300;                              // s: F1 alle 5 Minuten (Marco, 30.11.2026)
const FAHRT_SAETZE = ["F5", "F3", "A7", "F4", "A3"];    // Begleitend, erster Durchgang
const FAHRT_WECHSEL = ["F3", "A7", "F4", "F5"];          // danach im Wechsel
const FAHRT_ABSTAND = 120;
const FAHRT_DEZENT_AB = 90;
const ANHALTEN_SPIELRAUM = 45; // s: so lange darf der Start von F1 nach Fälligkeit dauern (Stille 15 s + Luft)
const ANHALTEN_RESERVE = 10;   // s: Reserve über die Länge von F1 hinaus, solange sie spielt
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
  fahrt: false,       // Fahrmodus (Bauschritt 9)
  anhaltenAb: Infinity, // Sekunde der Phase Atmen, ab der F1 (wieder) fällig ist
  anhaltenLaeuft: false, // F1 wird gerade gespielt
  anhaltenSeit: 0,    // Sekunde der Phase, in der die laufende F1 begann
  ersteAnsage: false, // Fahrmodus: die erste F1 ist vollständig gespielt (vorher nichts anderes)
  wechsel: false,     // Fahrmodus: erster Durchgang der Sätze vorbei, jetzt im Wechsel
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
    const f1 = ton.lesePuffer(datei(art, "F1")).then(
      (p) => {
        if (b.laden === laden) b.puffer.F1 = p;
      },
      () => {}, // fehlt F1, unterbricht der Fahrmodus mit Grund
    );
    for (const nr of NUMMERN) {
      if (nr === "F1") continue;
      try {
        const p = await ton.lesePuffer(datei(art, nr));
        if (b.laden !== laden) return; // inzwischen andere Stimme
        b.puffer[nr] = p;
      } catch {
        // fehlt ein Satz, entfällt nur er
      }
    }
    await f1;
  })();
  b.laden = laden;
  return laden;
}

/** Liegt ein Satz abspielbereit vor? (Fahrmodus: ohne F1 wird er unterbrochen, js/akut.js) */
export function hat(nr) {
  return Boolean(b.puffer[nr]);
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
export function beginne(stufe, { mitAnkommen, fahrt = false }) {
  stoppe();
  b.lauf += 1;
  b.stufe = stufe;
  b.fahrt = fahrt;
  b.anhaltenAb = Infinity;
  b.anhaltenLaeuft = false;
  b.ersteAnsage = false;
  b.wechsel = false;
  b.aktiv = stufe !== "aus" || fahrt; // im Fahrmodus spricht F1 auch bei „Aus“
  b.mitAnkommen = mitAnkommen;
  // Box atmet gleich lang ein und aus: dort kein „Ausatmen länger werden lassen“ (A3), damit die
  // Stimme dem Kreis nicht widerspricht (Codex R15 Nr. 2). Dezent spricht dann A5 statt A3.
  b.rhythmus = einst.rhythmusName();
  const box = b.rhythmus === "box";
  b.saetze = b.stufe === "dezent" ? [box ? "A5" : "A3"] : ATMEN_SAETZE.filter((nr) => !(box && nr === "A3"));
  if (fahrt) b.saetze = { begleitend: [...FAHRT_SAETZE], dezent: ["F5"] }[stufe] ?? [];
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
  } else if (name === "atmen" && b.fahrt) {
    // Fahrmodus: zuerst die Ansage zum Anhalten, dann der Rhythmus ohne Blick auf den Kreis
    // F1 steht nicht in der Warteschlange: Sie kommt über den Vorrang in zeit() – sofort fällig.
    b.schlange = b.stufe === "aus" ? [] : ["F2"];
    b.anhaltenAb = 0;
    if (b.stufe === "dezent") b.naechsterAb = FAHRT_DEZENT_AB;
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
  if (b.fahrt && !b.ersteAnsage) return; // Fahrmodus: erst die Ansage zum Anhalten (Codex R21 Nr. 1)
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
  // Fahrmodus: die Ansage zum Anhalten geht allen anderen Sätzen vor (nach der Stille des letzten
  // Satzes). Erledigt ist sie erst nach der Wiedergabe; war der Ton lange weg, kommt sie nur einmal
  // und der nächste Termin zählt ab dann (Codex R20 Nr. 2 und 4).
  // Erledigt ist sie nur, wenn sie wirklich zu Ende gespielt wurde; sonst bleibt sie fällig
  // (Codex R21 Nr. 3). Vor der ersten vollständigen F1 spricht nichts anderes (Codex R21 Nr. 1).
  if (b.fahrt && b.phase === "atmen") {
    // Nach Ablauf der Startfrist beginnt F1 nicht mehr – dann unterbricht js/akut.js (Codex R23 Nr. 3)
    if (!b.anhaltenLaeuft && inPhase >= b.anhaltenAb && inPhase >= b.frei && !anhaltenUeberfaellig(inPhase)) {
      const gestartet = sprich("F1", b.schlange.length ? PAUSE : STILLE, (ganz) => {
        b.anhaltenLaeuft = false;
        if (!ganz) return; // abgebrochen: bleibt fällig
        b.ersteAnsage = true;
        b.anhaltenAb = b.letzteZeit + FAHRT_ANHALTEN;
      });
      if (gestartet) {
        b.anhaltenLaeuft = true;
        b.anhaltenSeit = inPhase;
        if (b.naechsterAb < inPhase + STILLE) b.naechsterAb = inPhase + STILLE; // danach erst Stille
        return;
      }
    }
    if (!b.ersteAnsage) return;
  }
  if (b.schlange.length) {
    if (inPhase >= b.frei) sprich(b.schlange.shift(), b.schlange.length ? PAUSE : STILLE);
    return;
  }
  if (inPhase < b.naechsterAb) return;
  if (b.phase === "atmen") {
    let nr = b.saetze[b.naechster];
    if (!nr && b.fahrt && b.stufe === "begleitend") {
      // Fahrmodus läuft ohne Ende: danach im Wechsel, mit größerem Abstand
      b.saetze = [...FAHRT_WECHSEL];
      b.wechsel = true;
      b.naechster = 0;
      nr = b.saetze[0];
    }
    if (!nr) {
      b.naechsterAb = Infinity;
      return;
    }
    if (passt(nr, inPhase)) sprich(nr, STILLE);
    b.naechster += 1;
    // Fahrmodus: nach dem letzten Satz des ersten Durchgangs gilt schon der größere Abstand (Codex R20 Nr. 4)
    const langsam = b.wechsel || (b.fahrt && b.naechster >= b.saetze.length);
    b.naechsterAb = b.stufe === "dezent" ? Infinity : inPhase + (langsam ? FAHRT_ABSTAND : ATMEN_ABSTAND);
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

/** Spielt einen Satz. Ergebnis: true, wenn er wirklich beginnt. fertig() folgt nach der Wiedergabe. */
function sprich(nr, dannStille, fertig = null) {
  const puffer = b.puffer[nr];
  if (!puffer || !ton.hoerbar()) return false;
  if (b.phase !== "atmen" || !ATEM_WORT_NR.has(nr)) {
    if (b.phase !== "ankommen" && !passt(nr, b.letzteZeit)) return false;
  }
  const lauf = b.lauf;
  b.spricht = true;
  ton.unterStimme(true);
  ton.spieleSatz(puffer).then((ganz) => {
    if (lauf !== b.lauf) return; // Phase gewechselt oder Ablauf beendet
    b.spricht = false;
    b.frei = b.letzteZeit + dannStille;
    if (!b.schlange.length) ton.unterStimme(false);
    fertig?.(ganz);
  });
  return true;
}

/**
 * Fahrmodus: Ist die Ansage zum Anhalten überfällig (nicht gespielt oder hängt sie)?
 * Dann unterbricht js/akut.js den Fahrmodus (Codex R21 Nr. 3).
 */
export function anhaltenUeberfaellig(inPhase = b.letzteZeit) {
  if (!b.fahrt || !b.aktiv || b.phase !== "atmen") return false;
  // Zwei Fristen (Codex R22 Nr. 3): bis zum Start der Ansage – und für die laufende Wiedergabe
  // die Satzlänge plus Reserve, damit eine spät begonnene F1 nie abgeschnitten wird.
  // Geprüft mit der aktuellen Phasenzeit, nicht der des vorigen Bildes (Codex R23 Nr. 3).
  if (b.anhaltenLaeuft) return inPhase > b.anhaltenSeit + laenge("F1") + ANHALTEN_RESERVE;
  return inPhase > b.anhaltenAb + ANHALTEN_SPIELRAUM;
}

/** Fehlende Sätze erneut laden (Fahrmodus: vor jedem Start, falls F1 beim ersten Mal fehlte). */
export function ergaenze() {
  const art = b.art;
  const laden = b.laden;
  if (!art || !laden) return;
  // F1 sofort und unabhängig von den übrigen Sätzen (hängt eine andere Datei, wartet F1 nicht mit).
  // Übernommen wird ein Puffer nur, wenn danach noch dieselbe Stimme gilt (Codex R22 Nr. 4).
  const lade = (nr) => {
    if (b.puffer[nr]) return Promise.resolve();
    return ton.lesePuffer(datei(art, nr)).then(
      (p) => {
        if (b.art === art && b.laden === laden && !b.puffer[nr]) b.puffer[nr] = p;
      },
      () => {}, // bleibt fehlend – der Fahrmodus unterbricht dann mit Grund
    );
  };
  lade("F1");
  laden.then(async () => {
    for (const nr of NUMMERN) {
      if (b.art !== art || b.laden !== laden) return;
      await lade(nr);
    }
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
