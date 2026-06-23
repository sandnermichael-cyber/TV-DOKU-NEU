import { useState, useRef, useEffect, useCallback } from "react";
import { Camera, X, CheckCircle2, AlertCircle, Loader2, Info, PenLine } from "lucide-react";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";

/* ---- design tokens (high contrast for sunlight) ---- */
const NAVY = "#1b3a8f";
const NAVY_DARK = "#11286b";
const INK = "#0f172a";
const MUTE = "#475569";
const LINE = "#64748b";
const GREEN = "#15803d";
const RED = "#c1121f";

const ABTEILUNGEN = [
  "American Football", "Badminton", "Balance", "Basketball", "Chili Rockers",
  "Fechten", "Freestyle Mountainbike", "Fußball", "Handball", "Kegeln",
  "Leichtathletik", "Schwimmen", "Sport & Natur", "Tennis", "Tischtennis", "Turnen",
];

/* ---- image compression (max 400px, jpeg 0.4) ---- */
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (e) => {
      const img = new Image();
      img.src = e.target.result;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX = 400;
        let w = img.width, h = img.height;
        if (w > h) { if (w > MAX) { h *= MAX / w; w = MAX; } }
        else { if (h > MAX) { w *= MAX / h; h = MAX; } }
        canvas.width = w; canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.4));
      };
      img.onerror = reject;
    };
    reader.onerror = reject;
  });
}

/* ---- Signature pad ---- */
function SignaturePad({ inputRef, onChange }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  const last = useRef({ x: 0, y: 0 });

  const setup = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const prev = canvas.toDataURL();
    const had = dirty.current;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#000";
    if (had) { const im = new Image(); im.onload = () => ctx.drawImage(im, 0, 0, rect.width, rect.height); im.src = prev; }
  }, []);

  useEffect(() => {
    setup();
    const onR = () => setup();
    window.addEventListener("resize", onR);
    return () => window.removeEventListener("resize", onR);
  }, [setup]);

  const pos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  const start = (e) => { e.preventDefault(); drawing.current = true; last.current = pos(e); canvasRef.current.setPointerCapture?.(e.pointerId); };
  const move = (e) => {
    if (!drawing.current) return; e.preventDefault();
    const ctx = canvasRef.current.getContext("2d");
    const p = pos(e);
    ctx.beginPath(); ctx.moveTo(last.current.x, last.current.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last.current = p;
    if (!dirty.current) { dirty.current = true; onChange?.(true); }
  };
  const end = () => { drawing.current = false; };

  useEffect(() => {
    inputRef.current = {
      isEmpty: () => !dirty.current,
      clear: () => {
        const c = canvasRef.current; if (!c) return;
        c.getContext("2d").clearRect(0, 0, c.width, c.height);
        dirty.current = false; onChange?.(false);
      },
      toDataURL: () => canvasRef.current.toDataURL("image/png"),
    };
  }, [inputRef, onChange]);

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerLeave={end}
      style={{ width: "100%", height: "100%", touchAction: "none", display: "block", cursor: "crosshair" }}
    />
  );
}

const today = () => new Date().toISOString().split("T")[0];

/* ---- small UI atoms ---- */
function Label({ children }) {
  return (
    <label className="block mb-1.5 text-sm font-bold uppercase" style={{ color: INK, letterSpacing: "0.04em" }}>
      {children}
    </label>
  );
}
function Field({ children, focused }) {
  return (
    <div className="rounded-xl transition-all"
      style={{
        border: `2.5px solid ${focused ? NAVY : LINE}`,
        background: "#fff",
        boxShadow: focused ? `0 0 0 4px rgba(27,58,143,0.22)` : "none",
      }}>
      {children}
    </div>
  );
}
const bareInput = "w-full bg-transparent px-3.5 py-3 text-base font-medium focus:outline-none";

export default function App() {
  const [abteilung, setAbteilung] = useState("");
  const [date, setDate] = useState(today());
  const [location, setLocation] = useState("");
  const [trainer, setTrainer] = useState("");
  const [remarks, setRemarks] = useState("");
  const [photo, setPhoto] = useState(null);
  const [status, setStatus] = useState({ type: null, message: "" });
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [focus, setFocus] = useState("");
  const [sigEmpty, setSigEmpty] = useState(true);

  const sigRef = useRef(null);

  const handlePhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { setPhoto(await compressImage(file)); }
    catch { setStatus({ type: "error", message: "Fehler beim Verarbeiten des Fotos." }); }
  };

  const resetForm = () => {
    setAbteilung(""); setDate(today()); setLocation(""); setTrainer("");
    setRemarks(""); setPhoto(null); sigRef.current?.clear();
  };

  const validateAndAsk = () => {
    if (!abteilung || !date || !location || !trainer || sigRef.current?.isEmpty()) {
      setStatus({ type: "error", message: "Bitte alle Felder ausfüllen und unterschreiben!" });
      return;
    }
    setStatus({ type: null, message: "" });
    setConfirm(true);
  };

  const submit = async () => {
    setConfirm(false);
    setSaving(true);
    const signature = sigRef.current?.toDataURL();
    const data = { abteilung, date, location, trainer, remarks, signature, photoBase64: photo };

    try {
      // Schritt 1/2: Firestore (best effort, mit Timeout)
      setStatus({ type: "loading", message: "Schritt 1/2: Datenbank wird aktualisiert..." });
      try {
        const write = addDoc(collection(db, "belegungen"), { ...data, timestamp: serverTimestamp() });
        const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("Datenbank-Timeout (Verbindung prüfen)")), 15000));
        await Promise.race([write, timeout]);
      } catch (err) {
        console.error("Firestore Error:", err);
      }

      // Schritt 2/2: Google Tabelle (via Netlify Function)
      setStatus({ type: "loading", message: "Schritt 2/2: Google Tabelle wird aktualisiert..." });
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 30000);
      let res;
      try {
        res = await fetch("/api/save-entry", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
          signal: controller.signal,
        });
      } catch (err) {
        throw err?.name === "AbortError"
          ? new Error("Tabellen-Fehler: Zeitüberschreitung (Server antwortet nicht)")
          : new Error(`Tabellen-Fehler: ${err?.message || "Verbindung fehlgeschlagen"}`);
      } finally {
        clearTimeout(t);
      }
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(`Tabellen-Fehler: ${j.error || res.statusText || "Unbekannter Fehler"}`);
      }

      setStatus({ type: "success", message: "Erfolgreich gespeichert und an die Tabelle gesendet!" });
      resetForm();
    } catch (err) {
      console.error("Submit Error:", err);
      setStatus({ type: "error", message: err.message || "Ein unbekannter Fehler ist aufgetreten." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: "#cdd6e2" }} className="p-4 font-sans flex items-start justify-center">
      <div className="w-full" style={{ maxWidth: 520 }}>
        <div className="bg-white overflow-hidden" style={{ borderRadius: 22, boxShadow: "0 18px 44px -12px rgba(15,23,42,0.45)", border: `1px solid ${NAVY_DARK}` }}>
          {/* Header */}
          <div style={{ background: NAVY }} className="px-6 pt-7 pb-6">
            <div className="flex items-center gap-4">
              <div className="shrink-0 flex items-center justify-center" style={{ width: 66, height: 66, background: "#fff", borderRadius: 16, boxShadow: "0 6px 16px rgba(0,0,0,0.25)" }}>
                <img src="/logo.png" alt="TV Amberg 1861" style={{ height: 52, width: "auto", objectFit: "contain" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
              </div>
              <div className="min-w-0">
                <div className="text-white font-extrabold leading-tight" style={{ fontSize: 23, letterSpacing: "0.01em" }}>TV Amberg Doku</div>
                <div className="text-white text-sm font-semibold" style={{ opacity: 0.92 }}>Begehung &amp; Hallenkontrolle</div>
              </div>
            </div>
          </div>

          <div className="p-6">
            {/* Info */}
            <div className="mb-6 p-4 rounded-xl flex gap-3" style={{ background: "#fff", border: `2px solid ${NAVY}`, borderLeft: `7px solid ${NAVY}` }}>
              <Info className="w-6 h-6 shrink-0 mt-0.5" style={{ color: NAVY }} />
              <p className="text-sm leading-relaxed font-medium" style={{ color: INK }}>
                Bitte dokumentiere alle Schäden, Verschmutzungen und andere Probleme mit den Sportgeräten in der Halle
                oder dem Trainingsplatz. Bei Hallen ist grundsätzlich die ganze Halle zu kontrollieren (inkl. Böden, fest
                installierte Geräte, Beleuchtung und Kabinen).
              </p>
            </div>

            {/* Abteilung */}
            <div className="mb-4">
              <Label>Abteilung</Label>
              <Field focused={focus === "abt"}>
                <select value={abteilung} onChange={(e) => setAbteilung(e.target.value)}
                  onFocus={() => setFocus("abt")} onBlur={() => setFocus("")}
                  className={bareInput} style={{ color: abteilung ? INK : MUTE, fontWeight: abteilung ? 600 : 500, appearance: "none" }}>
                  <option value="" disabled>Bitte wählen...</option>
                  {ABTEILUNGEN.map((a) => <option key={a} value={a} style={{ color: INK }}>{a}</option>)}
                </select>
              </Field>
            </div>

            {/* Datum + Halle */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
              <div>
                <Label>Datum</Label>
                <Field focused={focus === "date"}>
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
                    onFocus={() => setFocus("date")} onBlur={() => setFocus("")} className={bareInput} style={{ color: INK }} />
                </Field>
              </div>
              <div>
                <Label>Halle / Platz</Label>
                <Field focused={focus === "loc"}>
                  <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="z.B. Trainingshalle 1"
                    onFocus={() => setFocus("loc")} onBlur={() => setFocus("")} className={bareInput} style={{ color: INK }} />
                </Field>
              </div>
            </div>

            {/* Trainer */}
            <div className="mb-4">
              <Label>Trainer / ÜL</Label>
              <Field focused={focus === "tr"}>
                <input type="text" value={trainer} onChange={(e) => setTrainer(e.target.value)} placeholder="Dein Name"
                  onFocus={() => setFocus("tr")} onBlur={() => setFocus("")} className={bareInput} style={{ color: INK }} />
              </Field>
            </div>

            {/* Bemerkungen */}
            <div className="mb-4">
              <Label>Begehung / Bemerkungen</Label>
              <Field focused={focus === "rem"}>
                <textarea rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Zustand der Geräte..."
                  onFocus={() => setFocus("rem")} onBlur={() => setFocus("")} className={bareInput + " resize-y"} style={{ color: INK }} />
              </Field>
            </div>

            {/* Foto */}
            <div className="mb-4">
              <Label>Foto (Schäden / Verschmutzung)</Label>
              {photo ? (
                <div className="relative w-full rounded-xl overflow-hidden" style={{ border: `2.5px solid ${LINE}` }}>
                  <img src={photo} alt="Vorschau" className="w-full h-auto object-contain" style={{ maxHeight: 200, background: "#000" }} />
                  <button onClick={() => setPhoto(null)} className="absolute top-2 right-2 text-white p-2 rounded-full shadow-lg" style={{ background: RED }} title="Foto entfernen">
                    <X className="w-5 h-5" />
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center w-full cursor-pointer rounded-xl"
                  style={{ height: 132, border: `3px dashed ${NAVY}`, background: "#eef2fb" }}>
                  <div className="flex items-center justify-center mb-2 rounded-full" style={{ width: 46, height: 46, background: NAVY }}>
                    <Camera className="w-6 h-6 text-white" />
                  </div>
                  <p className="text-sm font-bold" style={{ color: NAVY }}>Foto aufnehmen / auswählen</p>
                  <input type="file" accept="image/*" className="hidden" onChange={handlePhoto} />
                </label>
              )}
            </div>

            {/* Unterschrift */}
            <div className="mb-5">
              <div className="flex items-center justify-between mb-1.5">
                <Label>Unterschrift</Label>
                {!sigEmpty && (
                  <button onClick={() => sigRef.current?.clear()} className="text-sm font-bold" style={{ color: NAVY }}>
                    Neu zeichnen
                  </button>
                )}
              </div>
              <div className="relative w-full rounded-xl overflow-hidden" style={{ border: `2.5px solid ${INK}`, background: "#fff", height: 200, touchAction: "none" }}>
                {sigEmpty && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none" style={{ color: "#94a3b8" }}>
                    <PenLine className="w-6 h-6 mb-1" />
                    <span className="text-sm font-semibold">Hier unterschreiben</span>
                  </div>
                )}
                <SignaturePad inputRef={sigRef} onChange={(dirty) => setSigEmpty(!dirty)} />
              </div>
            </div>

            {/* Submit */}
            <button onClick={validateAndAsk} disabled={saving}
              className="w-full flex items-center justify-center gap-2 text-white font-extrabold rounded-xl transition-transform active:scale-[0.99] disabled:opacity-60"
              style={{ padding: "17px", fontSize: 18, background: NAVY, border: `2px solid ${NAVY_DARK}`, boxShadow: "0 8px 18px -6px rgba(17,40,107,0.6)", letterSpacing: "0.02em" }}>
              {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
              {saving ? "Speichern..." : "Speichern"}
            </button>

            {/* Status */}
            {status.type && (
              <div className="mt-4 flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-bold text-base text-white text-center"
                style={{ background: status.type === "success" ? GREEN : status.type === "error" ? RED : NAVY }}>
                {status.type === "success" && <CheckCircle2 className="w-6 h-6 shrink-0" />}
                {status.type === "error" && <AlertCircle className="w-6 h-6 shrink-0" />}
                {status.type === "loading" && <Loader2 className="w-6 h-6 shrink-0 animate-spin" />}
                {status.message}
              </div>
            )}
          </div>
        </div>
        <p className="text-center text-xs mt-3 font-semibold" style={{ color: "#334155" }}>TV 1861 Amberg · Trainingsdokumentation</p>
      </div>

      {/* Confirm modal */}
      {confirm && (
        <div className="fixed inset-0 flex items-center justify-center p-4 z-50" style={{ background: "rgba(15,23,42,0.7)" }}>
          <div className="bg-white w-full p-6" style={{ maxWidth: 380, borderRadius: 20, boxShadow: "0 25px 50px -12px rgba(0,0,0,0.6)", border: `2px solid ${NAVY_DARK}` }}>
            <div className="flex items-center justify-center mb-4 rounded-full mx-auto" style={{ width: 54, height: 54, background: NAVY }}>
              <CheckCircle2 className="w-7 h-7 text-white" />
            </div>
            <h3 className="text-xl font-extrabold mb-2 text-center" style={{ color: INK }}>Wirklich speichern?</h3>
            <p className="text-center mb-6 font-medium" style={{ color: MUTE }}>Möchtest du diese Trainingsdokumentation wirklich absenden?</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirm(false)} className="flex-1 py-3 rounded-xl font-bold" style={{ background: "#fff", color: INK, border: `2.5px solid ${LINE}` }}>Abbrechen</button>
              <button onClick={submit} className="flex-1 py-3 rounded-xl font-bold text-white" style={{ background: NAVY, border: `2px solid ${NAVY_DARK}` }}>Ja, speichern</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
