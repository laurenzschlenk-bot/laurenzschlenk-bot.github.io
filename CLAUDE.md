# Meine Seiten

Öffentliches Repo für GitHub Pages: Jeder Push auf `main` geht sofort live, jede Datei ist für alle lesbar. Kein Build, keine Pakete, reines HTML/CSS/JS. Texte und Kommentare auf Deutsch.

## Harte Regeln

- Keine Schlüssel, keine persönlichen Links (`#k=…`), keine Namen, Fotos, Bestände, Preise oder andere eigene Daten ins Repo, auch nicht in Tests, Commit-Texten oder Beispielen. Hier liegt nur das Programm.
- Alles unter eigener Adresse ausliefern: Schriften und Bibliotheken liegen im Repo, keine CDNs. Einziger fremder Dienst ist Firestore.
- Vor jedem Push die Tests ausführen (unten).

## Aufbau

- `index.html` Startseite mit Links auf die Apps. `dart-zaehler/` ist ein eigenes Repo mit eigener Pages-Seite, nicht Teil von diesem.
- `giessplan/` Gießplan, wird hier gepflegt: alles in `index.html`, die 3D-Ansicht nutzt das mitgelieferte `three/`.
- `karten/` Taschenkartei, wird aus einem anderen Repo gebaut. **Nie von Hand ändern:** Der Build ersetzt `index.html`, `css/`, `js/` und `data/` vollständig. Änderungen im Quell-Repo machen und neu bauen. In `sw.js` trägt er nur `css/` und `js/` in `FILES` ein. Der Rest von `sw.js`, `icon.png` und `fonts/` liegt nur hier.
- `gemeinsam/wolke.js` Speicher für beide Apps. Eine Änderung hier betrifft immer beide.
- `firestore.rules` Zugriffsregeln der Datenbank.
- `tests/`, `.github/workflows/tests.yml` Prüfungen, kein Deploy.

## Speicher: `gemeinsam/wolke.js`

- Stellt `window.claude` (Dokumente, Fotos, Downloads) über die REST-Schnittstelle von Firestore bereit. App, Titel und Projekt kommen aus den `data-`Attributen am `<script>`.
- Zugang gibt ein geheimer Schlüssel im persönlichen Link, je App ein eigener. Er steht hinter `#`, geht also nicht an den Webserver, und wird im Browser gemerkt. Wer den Link hat, kann lesen und schreiben.
- Ohne gültigen Schlüssel erscheint das Fenster „Persönlicher Link“. Die Regeln kennen nur SHA-256-Werte der Schlüssel.
- Gelöschtes wird nur markiert (`d`), Dokumente liegen als JSON-Text im Feld `j`, `u` ist die Serverzeit. Die Regeln prüfen genau diese Felder: Format und Regeln immer zusammen ändern.

## Regeln: `firestore.rules`

- Das Firebase-Projekt wird mit dem Repo `dart-zaehler` geteilt, und es gibt pro Datenbank nur einen Regelsatz. **Diese Datei ist der eine vollständige Satz für alle Apps.**
- Jede Änderung auch in `dart-zaehler/firestore.rules` übernehmen, beide Dateien müssen gleich sein. Bei Abweichung gilt diese hier.
- Ein Push veröffentlicht die Regeln nicht. Sie werden von Hand in der Firebase-Konsole eingefügt, immer die ganze Datei. Ein unvollständiger Satz sperrt die anderen Apps aus.

## Service Worker: `*/sw.js`

- Erst Netz, dann der letzte gespeicherte Stand. Neue Fassungen kommen deshalb ohne Versionsnummer an, `C` muss nicht geändert werden. Angemeldet wird er von `wolke.js`, erst wenn ein Schlüssel da ist.
- `FILES` wird bei der Installation geladen. Braucht eine Seite beim Start eine neue Datei (Skript, Schrift, Bibliothek), dort eintragen; beim Löschen oder Umbenennen austragen. Fehlt nur eine Datei aus der Liste, scheitert die ganze Installation.
- Alles andere wird erst beim Abruf durch den aktiven Service Worker gespeichert.

## Tests

```
node tests/dateien.cjs   # FILES vollständig, Syntax aller Programmdateien
node tests/smoke.cjs     # Seiten in Handygröße ohne Schlüssel, braucht Playwright mit Chromium
```

Ist Playwright global installiert: `NODE_PATH=$(npm root -g)` voranstellen. Die Tests rufen nie die echte Datenbank auf und brauchen keinen Schlüssel.
