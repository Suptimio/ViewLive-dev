# Delay-Fix: Schreiben und Tabellenzellen

Stand: 9. Dezember 2026, verglichen mit dem Commit davor (`7d3ac6c`).

## Kurzfassung

Es gab zwei Verzögerungen mit verschiedenen Ursachen:

1. **Beim Schreiben** kamen schnell getippte Buchstaben blockweise an. Nach jedem Buchstaben wurde das ganze Dokument neu verarbeitet, und der Aufwand wuchs mit der Länge. Bei 500 Zeilen sinkt die Rechenzeit pro Buchstabe von etwa 400 ms auf etwa 45 ms.
2. **In Tabellenzellen** wurde `**fett**` erst nach dem Verlassen der Zelle fett. Beim Tippen wurde dort absichtlich nichts neu gezeichnet, weil sonst der Cursor aus der Zelle geflogen wäre. Jetzt wird nur die geänderte Zelle neu gezeichnet, und der Cursor bleibt stehen.

Beides gab es schon in `7d3ac6c`, es kommt nicht vom Umbau der Oberfläche.

## Warum die Buchstaben in Blöcken kamen

Der Browser verarbeitet eine Taste nach der anderen und kann währenddessen nichts anzeigen. Dauert ein Buchstabe 400 ms und kommt alle 70 ms ein neuer, stauen sich die Tasten. Sie erscheinen dann zusammen, sobald der Browser wieder zum Zeichnen kommt.

In einem kurzen Dokument dauerte ein Buchstabe nur etwa 2 ms. Deshalb fiel der Fehler erst bei längeren Dateien auf.

## Die Fehler und ihre Lösungen

„Fehlerhafte Zeilen“ führen zu `7d3ac6c` auf GitHub, „Neue Zeilen“ zu den Dateien im Projekt. Die neuen Zeilennummern gelten für den Stand oben.

### 1. Die Suche nach sichtbaren Markdown-Zeichen

**Ursache:** Auf der Zeile des Cursors sind die Zeichen `**`, `#`, `-` usw. sichtbar. Um sie zu finden, ging `revealSyntax()` alle Zeichen im Dokument durch und zählte für jedes den Text wieder von ganz vorne. Doppelt so langer Text hieß etwa viermal so viel Arbeit. Das war die Hauptursache: rund drei Viertel der Zeit bei 500 Zeilen.

**Fehlerhafte Zeilen**, [`selection.ts:127-136`](https://github.com/Suptimio/ViewLive-dev/blob/7d3ac6cab2603a97230a84b8cf40ee3039fb1eef/webview/src/editor/selection.ts#L127-L136):

```ts
for (const marker of editor.querySelectorAll<HTMLElement>(
  '[data-syntax="marker"], [data-syntax^="list_marker_"], [data-syntax^="task_list_marker_"]',
)) {
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.setEndBefore(marker);
  const start = range.toString().length;
  // ...
}
```

**Neue Zeilen:** Eine Schleife geht einmal durch den Text, zählt mit und hört nach der Zeile des Cursors auf, [`selection.ts:129-144`](webview/src/editor/selection.ts#L129-L144):

```ts
let start = 0;
for (let node = walker.nextNode(); node && start < lineEnd; node = walker.nextNode()) {
  if (isCaretPlaceholder(node)) continue;
  const end = start + (node.textContent?.length ?? 0);
  if (end > lineStart && end > start) {
    // die Markdown-Zeichen um diesen Text merken
  }
  start = end;
}
```

### 2. Jeder Absatz wurde neu gelesen

**Ursache:** Der Parser (tree-sitter) liest den Text jedes Absatzes, jeder Überschrift und jeder Tabellenzelle einzeln. Das passierte bei jedem Buchstaben für alle, auch wenn sich nur einer geändert hatte.

**Fehlerhafte Zeilen**, [`markdown.ts:491-493`](https://github.com/Suptimio/ViewLive-dev/blob/7d3ac6cab2603a97230a84b8cf40ee3039fb1eef/webview/src/editor/markdown.ts#L491-L493):

```ts
const tree = inlineParser.parse(source, inlineTrees[nextInlineTrees.length], {
  includedRanges: ranges,
});
```

**Neue Zeilen:** Hat die Änderung einen Text nicht berührt, gilt sein altes Ergebnis weiter, [`markdown.ts:479-498`](webview/src/editor/markdown.ts#L479-L498):

```ts
const untouched = !edit || edit.startIndex > endIndex || edit.newEndIndex < startIndex;
// ...
const tree =
  previous && unchanged
    ? previous.copy()
    : inlineParser.parse((index) => source.slice(index), null, { /* ... */ });
```

**Dabei mit behoben:** `**fett**` wurde beim Bearbeiten manchmal falsch dargestellt. Der Parser macht Fehler, wenn er einen geänderten Absatz aus dem alten Ergebnis weiterliest. Geänderte Absätze werden jetzt ganz neu gelesen (das `null` oben).

### 3. Tabellen unter dem Cursor wurden neu gebaut

**Ursache:** Eine Tabelle wird nur neu gebaut, wenn sich ihr Inhalt geändert hat. In diesen Vergleich ging aber auch ihre Position in der Datei ein. Jeder Buchstabe darüber verschob die Position, und alle Tabellen darunter wurden neu gebaut und vermessen.

**Fehlerhafte Zeile**, [`preview.ts:96`](https://github.com/Suptimio/ViewLive-dev/blob/7d3ac6cab2603a97230a84b8cf40ee3039fb1eef/webview/src/editor/preview.ts#L96):

```ts
const key = JSON.stringify(preview);
```

**Neue Zeilen:** Die Position zählt im Vergleich nicht mehr mit, [`preview.ts:156-159`](webview/src/editor/preview.ts#L156-L159). Sie wird nur noch in den Zellen aktualisiert, durch `updateCells()` in [`preview.ts:118`](webview/src/editor/preview.ts#L118).

```ts
const key = JSON.stringify(preview, (name, value: unknown) =>
  preview.kind === "table" && (name === "sourceRange" || name === "start" || name === "end") ? undefined : value,
);
```

### 4. Text lesen und Cursor setzen

**Ursache:** Drei kleinere Funktionen machten bei jedem Buchstaben mehr als nötig.

| Funktion | Vorher (`7d3ac6c`) | Jetzt |
| --- | --- | --- |
| `readEditorText()`, [`selection.ts:16`](webview/src/editor/selection.ts#L16) | las jedes Textstück einzeln | nimmt den Text direkt vom Browser, wenn kein Platzhalter für den Cursor da ist |
| `sourceOffset()`, [`selection.ts:33`](webview/src/editor/selection.ts#L33) | kopierte alles vor dem Cursor, um es zu zählen | zählt ohne Kopie |
| `restoreSelection()`, [`selection.ts:68-76`](webview/src/editor/selection.ts#L68-L76) und [`:97`](webview/src/editor/selection.ts#L97) | suchte von jedem Textstück aus nach Platzhaltern und berechnete Anfang und Ende der Auswahl immer getrennt | sucht die Platzhalter einmal und rechnet ohne Auswahl nur einmal |

### 5. Fett in der Tabelle erst nach dem Verlassen

**Ursache:** Neu zeichnen hieß, die ganze Tabelle wegzuwerfen und neu zu bauen. Die Zelle mit dem Cursor wäre dabei verschwunden. Deshalb änderte der Editor beim Tippen nur den Quelltext und verschob die Positionen der Zellen dahinter. Gezeichnet wurde erst beim Verlassen.

**Fehlerhafte Zeilen**, [`editor.ts:388-389`](https://github.com/Suptimio/ViewLive-dev/blob/7d3ac6cab2603a97230a84b8cf40ee3039fb1eef/webview/src/editor/editor.ts#L388-L389) und [`editor.ts:424-444`](https://github.com/Suptimio/ViewLive-dev/blob/7d3ac6cab2603a97230a84b8cf40ee3039fb1eef/webview/src/editor/editor.ts#L424-L444):

```ts
// Typing in a cell replaces that cell's source range. The table is not re-rendered (the caret
// would leave the cell); instead the source ranges behind the cell are shifted.
```

**Neue Zeilen:**

1. Nach jeder Eingabe in einer Zelle wird gezeichnet, [`editor.ts:424`](webview/src/editor/editor.ts#L424). `updateAroundCell()` lässt den Cursor dabei in der Zelle, [`editor.ts:187-195`](webview/src/editor/editor.ts#L187-L195).
2. Sind Zeilen, Spalten und Ausrichtung gleich geblieben, bleibt die Tabelle stehen, und nur geänderte Zellen werden gezeichnet, [`preview.ts:168-178`](webview/src/editor/preview.ts#L168-L178):

   ```ts
   if (preview.kind === "table" && host.shadowRoot && tableShapes.get(host) === shape) {
     updateCells(host.shadowRoot, preview.rows, patch);
     if (!unchanged) tableFits.get(host)?.fit();
     previews.set(host, key);
     return;
   }
   ```

3. `fillCell()` merkt sich die Cursorposition, zeichnet die Zelle und setzt den Cursor zurück, [`preview.ts:93-115`](webview/src/editor/preview.ts#L93-L115). Leerzeichen am Rand, die gerade getippt wurden, bleiben stehen.

**Was sich in Zellen dadurch noch ändert:**

- **Strg+Z und Strg+Y** gehen an VS Code, wie im restlichen Text, [`preview.ts:203`](webview/src/editor/preview.ts#L203). Das eingebaute Undo des Browsers passt nicht zu neu gezeichneten Zellen.
- **Bilder, HTML und Fußnoten** zeigen ihren Quelltext, solange der Cursor in der Zelle ist, `revealCell()` in [`preview.ts:86`](webview/src/editor/preview.ts#L86).
- **`|`** erscheint beim Tippen sofort als `\|`. In der Datei stand es schon vorher so.
- **Akzente und Eingabehilfen** (zum Beispiel `´` + `e`): Die Zelle wird erst gezeichnet, wenn das Zeichen fertig ist, [`preview.ts:322-326`](webview/src/editor/preview.ts#L322-L326).

## Messung

Rechenzeit pro Buchstabe (Skript, Stil und Layout), 30 schnell getippte Buchstaben in Edge, beide Stände direkt nacheinander auf demselben Rechner:

| Dokument | `7d3ac6c` | jetzt |
| --- | --- | --- |
| kurzes Dokument | 2 ms | 2 ms |
| 500 Zeilen Text | ca. 400 ms | ca. 45 ms |
| `feature-test.md`, oben getippt | ca. 150 ms | ca. 20 ms |
| `feature-test.md`, unten getippt | ca. 75 ms | ca. 23 ms |

Die Werte hängen vom Rechner und seiner Auslastung ab. Aussagekräftig ist das Verhältnis.

## Geprüft

| Prüfung | Ergebnis |
| --- | --- |
| Zufällige Änderungen, Darstellung wie bei komplett neuem Einlesen | über 7000 von 7000; `7d3ac6c` lag in einem der drei Testdokumente 154 von 3000 Mal falsch |
| Sichtbare Markdown-Zeichen wie mit der alten Suche | 86.770 von 86.770 |
| Fett beim Tippen in der Zelle, Zeichen nach dem Verlassen versteckt | in allen vier Profilen |
| Zufällige Tasten in einer Zelle, Text und Cursor stimmen | 900 von 900 |
| `\|`, Leerzeichen, Bild, HTML, Fußnote, Link, Auswahl ersetzen, Akzent, Undo, alle Zellen leeren | alles richtig |
| Tabellenwerkzeuge, Sortieren und Export | alles richtig |
| `pnpm test` | 3 von 3 |

Das Tippen in VS Code selbst wurde nicht automatisch geprüft, Strg+Z in einer Zelle nur im Browser nachgestellt. Die Prüfskripte liegen nicht im Repo.

## Was man wissen sollte

- **Sehr lange Dokumente können weiter haken.** Ein Teil der Arbeit wächst noch mit der Länge, jetzt aber viel langsamer. Dokumente mit mehreren tausend Zeilen wurden nicht gemessen.
- **Eine neue Zeile kostet mehr als ein Buchstabe.** Alte Ergebnisse werden der Reihe nach zugeordnet. Kommt ein Absatz dazu oder fällt einer weg, werden alle dahinter einmal neu gelesen.
- **Tippen in einer Zelle kostet jetzt so viel wie Tippen im Text.** Vorher war es billiger, weil nichts gezeichnet wurde.
