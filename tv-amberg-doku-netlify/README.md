# TV Amberg Doku

Trainingsdokumentation / Hallenbegehung des TV 1861 Amberg. Trainer und Übungsleiter
dokumentieren nach dem Training den Zustand von Halle bzw. Platz – inklusive Foto,
Unterschrift und Speicherung in **Firestore** sowie einer **Google Tabelle**.

React + Vite, fertig zum Veröffentlichen auf **Netlify**.

---

## Schnellstart lokal

```bash
npm install
cp .env.example .env      # Werte sind bereits vorbelegt
npm run dev
```

Öffnet die App unter `http://localhost:5173`.
Hinweis: Der Endpoint `/api/save-entry` (Google Tabelle) läuft nur über Netlify.
Lokal mit der Function testen: `npx netlify dev`.

---

## Auf Netlify veröffentlichen

### Variante A – über Git (empfohlen)
1. Projekt in ein GitHub/GitLab-Repo pushen.
2. In Netlify: **Add new site → Import an existing project** und das Repo auswählen.
3. Build-Einstellungen werden automatisch aus `netlify.toml` übernommen:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Functions directory: `netlify/functions`
4. **Environment variables** setzen (Site settings → Environment variables) –
   siehe Abschnitt unten.
5. **Deploy** auslösen. Fertig.

### Variante B – ohne Git (Drag & Drop des Builds)
```bash
npm install
npm run build
```
Den Ordner `dist` auf https://app.netlify.com/drop ziehen.
**Achtung:** Bei Drag & Drop werden die Netlify Functions nicht mitgenommen –
die Google-Tabellen-Anbindung funktioniert dann nicht. Für die Function-Variante
nutze Variante A oder `netlify deploy` mit der CLI.

---

## Environment Variables (Netlify)

| Variable | Zweck |
|---|---|
| `VITE_FIREBASE_API_KEY` | Firebase Web-Config (öffentlich) |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase |
| `VITE_FIREBASE_PROJECT_ID` | Firebase |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase |
| `VITE_FIREBASE_APP_ID` | Firebase |
| `SHEETS_WEBHOOK_URL` | URL der Google Apps Script Web App (kein `VITE_`-Prefix!) |

Die `VITE_FIREBASE_*`-Werte sind in `.env.example` mit deinem bestehenden Projekt
`mad-bulldogs-trainingsdoku` vorbelegt – die App schreibt damit in dieselbe
Firestore-Collection `belegungen` wie bisher.

`SHEETS_WEBHOOK_URL` ist anfangs leer. Solange nichts gesetzt ist, wird der
Tabellen-Schritt übersprungen (die App meldet trotzdem Erfolg, der Eintrag liegt
in Firestore). Sobald die URL gesetzt ist, landet jede Doku zusätzlich in der Tabelle.

---

## Google Tabelle anbinden (Apps Script)

1. Google Tabelle öffnen → **Erweiterungen → Apps Script**.
2. Folgenden Code einfügen und speichern:

```javascript
function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  sheet.appendRow([
    new Date(),
    data.abteilung || "",
    data.date || "",
    data.location || "",
    data.trainer || "",
    data.remarks || "",
  ]);
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}
```

3. **Bereitstellen → Neue Bereitstellung → Web-App**
   - Ausführen als: *Ich selbst*
   - Zugriff: *Jeder*
4. Die erzeugte `/exec`-URL kopieren und in Netlify als `SHEETS_WEBHOOK_URL` setzen.

> Foto und Unterschrift kommen als Base64-Strings mit (`data.photoBase64`,
> `data.signature`). Für eine reine Tabelle reichen die Textspalten oben; wer die
> Bilder ablegen möchte, kann sie im Apps Script in Google Drive speichern und den
> Link in die Tabelle schreiben.

---

## Firestore Security Rules

Aktuell nimmt die Collection `belegungen` Schreibzugriffe an. Prüfe in der
Firebase Console (Firestore → Regeln), dass nur das erlaubt ist, was du willst.
Beispiel für „nur anlegen, kein Lesen/Ändern von außen":

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /belegungen/{doc} {
      allow create: if true;
      allow read, update, delete: if false;
    }
  }
}
```

---

## Projektstruktur

```
.
├── index.html
├── netlify.toml                 # Build + Redirects (/api/* -> Functions, SPA)
├── package.json
├── vite.config.js
├── tailwind.config.js
├── postcss.config.js
├── .env.example
├── public/
│   └── logo.png                 # TV-Amberg-Wappen
├── netlify/
│   └── functions/
│       └── save-entry.js        # /api/save-entry -> Google Tabelle
└── src/
    ├── main.jsx
    ├── index.css
    ├── firebase.js
    └── App.jsx
```
