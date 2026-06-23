// Netlify Function: /api/save-entry
// Nimmt den Doku-Eintrag entgegen und leitet ihn an eine Google Apps Script Web App weiter,
// die die Zeile in deine Google Tabelle schreibt (URL via Env-Var SHEETS_WEBHOOK_URL).

export async function handler(event) {
  const cors = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: cors, body: "" };
  }
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers: cors, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return { statusCode: 400, headers: cors, body: JSON.stringify({ error: "Ungültiges JSON" }) };
  }

  const webhook = process.env.SHEETS_WEBHOOK_URL;

  // Noch kein Sheets-Webhook hinterlegt -> Eintrag wurde bereits in Firestore gespeichert,
  // daher kein harter Fehler. App zeigt Erfolg, Tabelle wird übersprungen.
  if (!webhook) {
    return {
      statusCode: 200,
      headers: cors,
      body: JSON.stringify({ ok: true, skipped: true, note: "SHEETS_WEBHOOK_URL nicht gesetzt" }),
    };
  }

  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 25000);
    const res = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        abteilung: payload.abteilung,
        date: payload.date,
        location: payload.location,
        trainer: payload.trainer,
        remarks: payload.remarks,
        signature: payload.signature,
        photoBase64: payload.photoBase64,
        timestamp: new Date().toISOString(),
      }),
      signal: controller.signal,
    });
    clearTimeout(t);

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return { statusCode: 502, headers: cors, body: JSON.stringify({ error: `Sheets antwortete ${res.status}: ${text.slice(0, 200)}` }) };
    }

    return { statusCode: 200, headers: cors, body: JSON.stringify({ ok: true }) };
  } catch (err) {
    const msg = err?.name === "AbortError" ? "Zeitüberschreitung (Server antwortet nicht)" : (err?.message || "Verbindung fehlgeschlagen");
    return { statusCode: 504, headers: cors, body: JSON.stringify({ error: msg }) };
  }
}
