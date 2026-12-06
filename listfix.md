# Listen-Fix im Branch `unfinished`

Stand: 6. Dezember 2026, verglichen mit `main` (`32dc93d`).

## Kurzfassung

Nach einem Unterpunkt kam man nicht mehr aus der Liste heraus: Der Cursor blieb eingerückt, und normaler Text ganz links war nur mit einer Leerzeile möglich.

Die Hauptursache ist eine Regel von Markdown selbst. Text direkt unter einem Listenpunkt gehört dort noch zu diesem Punkt. ViewLive behandelt solchen Text jetzt als eigenen Absatz, ohne dass in der Datei eine Leerzeile steht.

Gedauert hat es vor allem, weil zuerst nur die Tasten (Enter, Backspace, Tab) angepasst wurden. Die Ursache lag aber im Parsen, dazu kamen eigene Fehler in der Darstellung und beim Cursor.

## So verhalten sich Listen jetzt

Das gilt für `-`, `*`, `+` und für Nummern wie `1.`. Im Beispiel steht `|` für den Cursor:

```text
- a
  - b|        Start
  - |         Enter: neuer Punkt auf derselben Höhe
  |           Backspace: der Marker ist weg, die Einrückung bleibt
|             Backspace: ganz links, der Text gehört nicht mehr zur Liste
```

Tab schiebt einen Punkt eine Ebene tiefer, Umschalt+Tab eine Ebene zurück. Nummern passen sich an: Aus `2. b` unter `1. a` wird mit Tab der Unterpunkt `1. b` und mit Umschalt+Tab wieder `2. b`.

Enter in einem leeren Punkt macht einen weiteren Punkt. Die Liste verlässt man mit Backspace.

## Die Fehler und ihre Lösungen

Die Links führen zu den genauen Zeilen auf GitHub. „Fehlerhafte Zeilen“ zeigen den letzten Commit mit dem Fehler (`4303b73` oder `a2dee92`), „Neue Zeilen“ den Commit `12a14d4`.

### 1. Text unter einem Punkt gehörte zum Punkt

```markdown
- a
text
- b
```

**Ursache:** Nach den Markdown-Regeln setzt `text` hier den Punkt `a` fort. Der Parser (tree-sitter) liefert beides als einen Absatz, deshalb wurde der Text eingerückt als Teil des Punkts angezeigt.

**Fehlerhafte Zeilen** in `4303b73`: Der Parser bekam die Datei unverändert, [`markdown.ts:210-211`](https://github.com/Suptimio/ViewLive-dev/blob/4303b73470ca8219aaa2d4e96056b148a8c8899f/webview/src/editor/markdown.ts#L210-L211).

```ts
source = nextSource;
const nextBlockTree = blockParser.parse(terminated(source), blockTree);
```

Um das zu umgehen, schrieb der Editor beim Tippen unter einer Liste eine Leerzeile in die Datei, [`editor.ts:226-229`](https://github.com/Suptimio/ViewLive-dev/blob/4303b73470ca8219aaa2d4e96056b148a8c8899f/webview/src/editor/editor.ts#L226-L229). Das `\n` vor `${text}` ist diese Leerzeile:

```ts
if (lineStart > 0 && lineStart === lineEnd && listItem.test(above)) {
  replaceText(caret, caret, `\n${text}`);
  return;
}
```

**Neue Zeilen:**

1. `listExits()` sucht Zeilen direkt unter einem Punkt, die nicht weiter eingerückt sind als dessen Marker, [`markdown.ts:206-240`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/editor/markdown.ts#L206-L240). Die Entscheidung fällt hier, [`markdown.ts:226-229`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/editor/markdown.ts#L226-L229):

   ```ts
   } else if (column <= (open.at(-1)?.column ?? -1)) {
     exits.push({ at, text: "\n" });
     open = open.filter((level) => level.content <= column);
   }
   ```

2. Nur der Parser bekommt dort eine Leerzeile, [`markdown.ts:304-316`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/editor/markdown.ts#L304-L316). Geht eine verschachtelte Liste nach dem Text weiter, bekommt er auch die offenen Ebenen noch einmal, damit die folgenden Punkte ihre Höhe behalten, [`markdown.ts:231-236`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/editor/markdown.ts#L231-L236).
3. `removeAdded()` nimmt diese Zusätze aus dem Ergebnis wieder heraus, [`markdown.ts:243-264`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/editor/markdown.ts#L243-L264), aufgerufen in [`markdown.ts:983`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/editor/markdown.ts#L983).

Die Datei selbst bleibt unverändert. Die Funktion mit der eingefügten Leerzeile (`typeText`) gibt es nicht mehr.

### 2. Backspace und Tab passten nicht zu den Ebenen

**Ursache:** Backspace löschte hinter dem Marker zuerst nur das Leerzeichen. Aus `- ` wurde `-`, und weitergetippter Text ergab `-x`. Tab kannte nur feste zwei Leerzeichen und keine nummerierten Listen.

**Fehlerhafte Zeilen** in `4303b73`: `leaveList()` griff nur, wenn direkt vor dem Cursor das Markerzeichen stand, [`editor.ts:250-256`](https://github.com/Suptimio/ViewLive-dev/blob/4303b73470ca8219aaa2d4e96056b148a8c8899f/webview/src/editor/editor.ts#L250-L256). Hinter `- ` steht dort aber ein Leerzeichen.

```ts
if (
  !/^[-+*\d]$/.test(currentSource.charAt(caret - 1)) ||
  currentSource.slice(caret, lineEnd).trim() ||
  !listItem.test(above)
) {
  return false;
}
```

Tab prüfte nur auf `-`, `+` und `*` und rückte immer um zwei Leerzeichen ein, [`editor.ts:710-720`](https://github.com/Suptimio/ViewLive-dev/blob/4303b73470ca8219aaa2d4e96056b148a8c8899f/webview/src/editor/editor.ts#L710-L720):

```ts
if (!/^([ \t]*)([-+*])[ \t]+/.test(line)) return;
// ...
replaceText(lineStart, lineStart, "  ", offset + 2);
```

**Neue Zeilen:** `leaveList()` entfernt erst den Marker und dann die Einrückung, [`editor.ts:280-307`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/editor/editor.ts#L280-L307):

```ts
if (!outer) {
  replaceText(lineStart, caret, indent);
  return true;
}
// ...
if (!before || before.trim()) return false;
replaceText(lineStart, caret, "");
return true;
```

`levelsAbove()` liest aus den Zeilen darüber, welche Ebenen offen sind, [`editor.ts:55-76`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/editor/editor.ts#L55-L76). Tab und Umschalt+Tab gehen damit genau eine Ebene weiter, [`editor.ts:751-791`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/editor/editor.ts#L751-L791).

### 3. Die Liste sprang zwischen Bearbeiten und Anzeige

**Ursache:** Beim Bearbeiten stand der Marker als Text in der Zeile, in der fertigen Anzeige ein Aufzählungszeichen aus dem CSS. Beide waren unterschiedlich breit und wurden unterschiedlich eingerückt, in jedem Profil anders.

**Fehlerhafte Zeilen** in `4303b73`: Die Einrückung hing an der Liste, das Aufzählungszeichen war normaler Text davor, und auf der Zeile des Cursors kamen die Leerzeichen aus der Datei noch dazu, [`syntax.css:125-127`](https://github.com/Suptimio/ViewLive-dev/blob/4303b73470ca8219aaa2d4e96056b148a8c8899f/webview/src/paper/syntax.css#L125-L127), [`syntax.css:161-164`](https://github.com/Suptimio/ViewLive-dev/blob/4303b73470ca8219aaa2d4e96056b148a8c8899f/webview/src/paper/syntax.css#L161-L164) und [`syntax.css:296-298`](https://github.com/Suptimio/ViewLive-dev/blob/4303b73470ca8219aaa2d4e96056b148a8c8899f/webview/src/paper/syntax.css#L296-L298):

```css
[data-syntax="list"] [data-syntax="list"] {
  padding-left: 1.5em;
}
/* ... */
[data-syntax="list_item"]::before {
  content: "• ";
  color: var(--muted);
}
/* ... */
[data-active][data-syntax="indent"] {
  display: inline;
}
```

Die Profile setzten zusätzlich eigene Werte, zum Beispiel [`github.css:201`](https://github.com/Suptimio/ViewLive-dev/blob/4303b73470ca8219aaa2d4e96056b148a8c8899f/webview/src/paper/profiles/github.css#L201).

**Neue Zeilen:** Marker und Aufzählungszeichen nutzen dieselbe Box links vom Text, [`syntax.css:126-141`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/paper/syntax.css#L126-L141):

```css
[data-syntax="list_item"] {
  display: block;
  padding-left: var(--list-indent);
  counter-increment: markdown-list;
}
/* ... */
[data-syntax="list_item"]::before,
[data-active][data-syntax^="list_marker_"] {
  display: inline-block;
  min-width: var(--list-indent);
  margin-left: calc(-1 * var(--list-indent));
  text-align: var(--list-marker-align);
  white-space: pre;
}
```

Die Breite steht als `--list-indent` in [`style.css:30-31`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/paper/style.css#L30-L31) und in den Profilen, zum Beispiel [`github.css:19-20`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/paper/profiles/github.css#L19-L20). Die Leerzeichen aus der Datei werden nicht mehr angezeigt, [`syntax.css:343-345`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/paper/syntax.css#L343-L345).

### 4. Der Cursor stand auf Leerzeilen zu weit rechts

Das waren zwei Fehler nacheinander.

**Ursache, dauerhaft eingerückt:** Leerzeilen unter einer Liste gehören im Aufbau der Seite noch zum letzten Punkt. `4303b73` wollte den Cursor deshalb mit einem Abstand nach links schieben. Chromium zeichnet einen Cursor aber nicht außerhalb des Blocks, in dem er steht, und so blieb er eingerückt.

**Fehlerhafte Zeilen** in `4303b73`, [`editor.ts:94-98`](https://github.com/Suptimio/ViewLive-dev/blob/4303b73470ca8219aaa2d4e96056b148a8c8899f/webview/src/editor/editor.ts#L94-L98):

```ts
if (list) placeholder.style.marginLeft = `${list.getBoundingClientRect().left - placeholder.getBoundingClientRect().left}px`;
```

**Neue Zeilen** (seit `a2dee92`): Der Platzhalter für den Cursor ist eine eigene, 2 Pixel breite Box und wird an die richtige Ebene gesetzt, [`editor.ts:145-159`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/editor/editor.ts#L145-L159):

```ts
const indent = listLevel(levels, columns(source.slice(lineStart, position))) * parseFloat(getComputedStyle(list.firstElementChild).paddingLeft);
placeholder.style.display = "inline-block";
placeholder.style.width = "2px";
placeholder.style.marginLeft = `${list.getBoundingClientRect().left + indent - placeholder.getBoundingClientRect().left}px`;
```

**Ursache, kurzes Springen:** Bei Pfeiltasten und Klicks setzt der Browser den Cursor zuerst selbst, und zwar eingerückt. ViewLive korrigierte das erst beim Ereignis `selectionchange`, und da war schon ein Bild mit der falschen Position gezeichnet.

**Fehlerhafte Zeile** in `a2dee92`, [`editor.ts:717`](https://github.com/Suptimio/ViewLive-dev/blob/a2dee92f1e90a8a2bf7c04eec37995d2f3fa27a1/webview/src/editor/editor.ts#L717). Sie ist nicht falsch, kam aber als einzige Korrektur zu spät:

```ts
document.addEventListener("selectionchange", syncActiveLine);
```

**Neue Zeilen:** Nach `keydown` und `mousedown` läuft dieselbe Korrektur zusätzlich, bevor das nächste Bild gezeichnet wird, [`editor.ts:718-722`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/editor/editor.ts#L718-L722):

```ts
for (const type of ["keydown", "mousedown"]) {
  editor.addEventListener(type, () => requestAnimationFrame(syncActiveLine));
}
```

### 5. Unter einem leeren Unterpunkt fehlte eine Zeile

```markdown
- a
  -

text
```

**Ursache:** Der Parser hängt für Leerzeilen unter einem leeren Punkt Knoten ohne Inhalt an. Der Renderer hielt so einen Knoten für den letzten Block und ließ den Zeilenumbruch weg. In der Anzeige fehlte eine Zeile, und der Cursor lag dahinter um ein Zeichen daneben.

**Fehlerhafte Zeile** in `a2dee92`, [`markdown.ts:373`](https://github.com/Suptimio/ViewLive-dev/blob/a2dee92f1e90a8a2bf7c04eec37995d2f3fa27a1/webview/src/editor/markdown.ts#L373):

```ts
const lastListItemChild = child.type === "list_item" ? child.namedChildren.at(-1) : undefined;
```

In seltenen Fällen gab es den Fehler schon in `4303b73`, [`markdown.ts:259`](https://github.com/Suptimio/ViewLive-dev/blob/4303b73470ca8219aaa2d4e96056b148a8c8899f/webview/src/editor/markdown.ts#L259). Durch die Zusätze aus Fehler 1 trat er ab `a2dee92` öfter auf.

**Neue Zeilen:** Knoten ohne Inhalt zählen nicht mehr, [`markdown.ts:373-375`](https://github.com/Suptimio/ViewLive-dev/blob/12a14d471b3f9eeddb3ff13f62b15b61a6c7cb23/webview/src/editor/markdown.ts#L373-L375):

```ts
const lastListItemChild =
  child.type === "list_item" ? child.namedChildren.filter((part) => part.endIndex > part.startIndex).at(-1) : undefined;
```

## Warum es so lange gedauert hat

- **Zuerst an der falschen Stelle gesucht.** `059ca99` und `4303b73` änderten vor allem, was die Tasten tun. Beide Commits nennen danach noch das Cursor-Problem nach einem Unterpunkt als offen. Erst `a2dee92` änderte, was der Parser bekommt.
- **Ein Symptom, mehrere Ursachen.** „Der Cursor ist zu weit rechts“ kam vom Parser, vom CSS und vom Browser. War eine Ursache behoben, wurde die nächste sichtbar.
- **Das gewünschte Verhalten widerspricht Markdown.** Der Parser hat dafür keine Einstellung. Die Datei sollte trotzdem unverändert bleiben, und jede Cursorposition muss weiter genau zur Datei passen.
- **Der Browser schränkt die Lösungen ein.** Chromium zeichnet keinen Cursor außerhalb des Blocks, in dem er steht, und keinen in einer Box ohne Breite. Frei positionierte Marker (`float`, `absolute`) störten die Pfeiltasten. Mehrere naheliegende Lösungen fielen dadurch weg.
- **Vier Profile.** `basic`, `github`, `gitlab` und `vscode` hatten eigene Abstände für Listen. Jede Änderung musste in allen vier stimmen.
- **Der Cursor-Sprung war sehr kurz.** Die Tests prüften nur die Endposition, und die war richtig. Sichtbar wurde der Fehler erst, als die Position Bild für Bild gemessen wurde.
- **Keine automatischen Tests für den Editor.** Im Repo gibt es keine Tests für Listen, die Prüfungen mussten erst gebaut werden. Fehler 5 fiel deshalb erst nach dem Push von `a2dee92` auf, durch zufällig erzeugte Eingaben.

## Alle Änderungen im Branch

### Commits

| Commit | Inhalt |
| --- | --- |
| `059ca99` | Listen beim Tippen, dazu Theme, Export, Klicks und Abstände (siehe unten) |
| `4303b73` | Backspace und Umschalt+Tab bei mehreren Markern in einer Zeile (`- - b`) |
| `a2dee92` | Fehler 1 bis 3 und der dauerhaft eingerückte Cursor aus Fehler 4 |
| `12a14d4` | das kurze Springen aus Fehler 4 und Fehler 5 |

### Weitere Änderungen an Listen

- Marker sind auf der Zeile des Cursors sichtbar, auch bei einem gerade erst getippten `- `.
- `- - b` wird wie auf GitHub als zwei Ebenen in einer Zeile angezeigt.
- Ein einzelnes `-` unter einer Textzeile macht sie beim Tippen nicht mehr zur Überschrift.
- Ein leerer Punkt bleibt stehen, wenn der Cursor ihn verlässt. Vorher wurde ein mit Enter erzeugter leerer Punkt wieder gelöscht.
- `- [ ] ` ohne Text wird schon als Kästchen angezeigt, und der Text von Aufgaben beginnt auf derselben Höhe wie bei anderen Punkten.
- Verschachtelte Listen haben in `github`, `gitlab` und `vscode` unten keinen zusätzlichen Abstand mehr.
- Die Listen-Werkzeuge im Menü zählen nicht eingerückten Text unter einer Liste nicht mehr zur Liste (`webview/src/actions/list.ts`).

### Änderungen außerhalb der Listen (alle in `059ca99`)

- **Theme:** Ein Wechsel kommt in allen offenen Tabs gleichzeitig an (`src/extension.ts`, `preferences.ts`, `toolbar.ts`, `main.ts`, `delays.ts`).
- **Export:** Der Cursor wird vorher entfernt, damit keine Zeile als Markdown-Quelltext im Export landet (`exporter.ts`).
- **Klicks:** Ein Klick in den Abstand über einem Block landet auf der nächstgelegenen Zeile. Ein Klick auf ein Bild versetzt den Cursor danach nicht noch einmal (`editor.ts`).
- **Enter und Backspace:** Enter behält die Einrückung der Zeile. Backspace auf einer Leerzeile löscht zuverlässig den Zeilenumbruch davor (`editor.ts`).
- **Überschriften:** Die Leerzeichen nach `#` verschieben den Text nicht mehr (`markdown.ts`).
- **Trennlinien:** Beim Bearbeiten von `---` bewegt sich der Text darunter nicht mehr (Profile `github`, `gitlab`, `vscode`).
- **Dunkles Theme:** Das Papier hat keinen hellen Rahmen mehr (`style.css`).
- **Code im Profil `vscode`:** Die Zeilenhöhe richtet sich nach der Schriftgröße des jeweiligen Textes (`vscode.css`).
- **`todo.md`:** Ein erledigter Punkt ist durch einen neuen zum Export in der README ersetzt.

## Geprüft

Gemessen in Edge, in allen vier Profilen (die zufälligen Bearbeitungsfolgen nur in `github`):

| Prüfung | Ergebnis |
| --- | --- |
| Tastenfolgen in Listen | 216 von 216 richtig |
| Cursor steht waagerecht dort, wo der getippte Text erscheint | 184 von 184 |
| Cursorbewegungen ohne Zwischensprung | 100 von 100, vor `12a14d4` waren es 9 |
| Pfeiltasten und Klicks wie in `a2dee92` | 120 von 120 |
| Zufällige Bearbeitungsfolgen, Anzeige entspricht der Datei | 900 von 900 |

In VS Code selbst wurde das nicht automatisch geprüft. Die Prüfskripte liegen nicht im Repo.

## Was man wissen sollte

- **Andere Programme zeigen die Datei anders an.** Text direkt unter einem Punkt gehört auf GitHub und in anderen Markdown-Programmen weiter zum Punkt. Wer dort dasselbe Bild wie in ViewLive braucht, setzt eine Leerzeile dazwischen.
- **Senkrechter Versatz beim Lostippen.** In `github`, `gitlab` und `vscode` kann der Text auf einer Leerzeile an einer Liste um etwa 16 Pixel nach oben oder unten rücken, sobald man tippt. Das ist der Absatzabstand dieser Profile. In `basic` passiert das nicht.
- **Pfeil nach oben überspringt eine Leerzeile direkt über einer Liste.** Das war schon in `4303b73` so und ist nicht behoben.
- **Nummern, die nicht zur Position passen,** verschieben die Zeile beim Bearbeiten um bis zu 5 Pixel.
