// Vigilante de avisos de Rumbo: cada minuto revisa los avisos que programaste y manda la notificación push
// a tus teléfonos, aunque la app esté cerrada. Lo dispara un reloj de Cloudflare (cloudflare/reloj-avisos.js).
//
// Qué avisa (hora de Ecuador):
//   - Avisos (pestaña Más → Alertas): una vez, todos los días, de lunes a viernes, cada semana o cada mes, a la hora elegida.
//     Si el aviso de una sola vez tiene "días antes", también avisa esos días antes.
//   - Vencimientos: 30 días antes, 7 días antes y el mismo día, a las 09:00.
//   - "Probar aviso": se manda en el siguiente minuto.
// Cada aviso sale una sola vez por fecha; si el reloj se atrasa, se manda igual hasta 20 minutos después.
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";

const APP_URL = "https://ldguaranguay.github.io/rumbo/";
const TZ = "America/Guayaquil";
const LATE = 20; // minutos de gracia

const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) { console.log("Falta el secreto FIREBASE_SERVICE_ACCOUNT; no se envía nada."); process.exit(0); }
initializeApp({ credential: cert(JSON.parse(raw)) });
const db = getFirestore();
const fcm = getMessaging();

const parts = d => Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" })
  .formatToParts(d).map(x => [x.type, x.value]));
const p = parts(new Date());
const today = `${p.year}-${p.month}-${p.day}`;
const nowMin = +p.hour * 60 + +p.minute;
const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
const shift = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const daysTo = d => Math.round((Date.parse(d + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 864e5);
const toMin = h => { const m = /^(\d{1,2}):(\d{2})/.exec(h || ""); return m ? +m[1] * 60 + +m[2] : null; };
const dueNow = h => { const m = toMin(h); return m !== null && nowMin >= m && nowMin - m <= LATE; };
const fmtDate = d => new Intl.DateTimeFormat("es-EC", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
const AREAS = { foto: "Fotografía", av: "Audiovisual", carn: "Carniceros", casa: "Casa", fin: "Finanzas", salud: "Salud", dep: "Deporte", mas: "Mascotas", per: "Personal" };

// ¿Toca hoy este aviso? Devuelve el texto de cuándo, o null.
function firesToday(a) {
  if (!a || !a.on || !a.h) return null;
  const rep = a.rep || "";
  if (rep === "diario") return "hoy";
  if (rep === "laborables") return dow >= 1 && dow <= 5 ? "hoy" : null;
  if (rep === "domingo") return dow === 0 ? "hoy" : null;
  if (rep === "semanal") { const w = a.dw !== undefined && a.dw !== "" ? +a.dw : (a.d ? new Date(a.d + "T12:00:00Z").getUTCDay() : -1); return w === dow ? "hoy" : null; }
  if (rep === "mensual") { const dd = a.dm ? +a.dm : (a.d ? +a.d.slice(8, 10) : 0); return dd === +p.day ? "hoy" : null; }
  if (a.d === today) return "hoy";
  const pre = +a.antes || 0;
  if (pre > 0 && a.d && daysTo(a.d) === pre) return pre === 1 ? "mañana" : `en ${pre} días (${fmtDate(a.d)})`;
  return null;
}

const tokSnap = await db.collectionGroup("tokens").get();
const byUser = {};
for (const d of tokSnap.docs) { const uid = d.ref.parent.parent.id; (byUser[uid] = byUser[uid] || []).push(d.id); }
console.log(`Hoy ${today} ${p.hour}:${p.minute} (Ecuador). Personas con avisos activos: ${Object.keys(byUser).length}`);

for (const [uid, tokens] of Object.entries(byUser)) {
  const uref = db.collection("users").doc(uid);
  const [stDoc, nDoc, pingSnap] = await Promise.all([uref.collection("app").doc("state").get(), uref.collection("app").doc("notif").get(), uref.collection("pings").where("sent", "==", false).get()]);
  let S = {};
  try { S = stDoc.exists ? JSON.parse(stDoc.data().json || "{}") : {}; } catch (e) { console.log("Datos ilegibles de", uid); }
  const areaName = k => (S.areas && S.areas[k] && S.areas[k].n) || AREAS[k] || "Rumbo";
  const sent = (nDoc.exists && nDoc.data().sent) || {};
  const out = [];

  for (const a of S.alerts || []) {
    const when = firesToday(a);
    if (!when || !dueNow(a.h)) continue;
    const key = `a:${a.id}:${today}:${when === "hoy" ? 0 : 1}`;
    if (sent[key]) continue;
    sent[key] = Date.now();
    out.push({ tag: `a:${a.id}`, title: when === "hoy" ? a.t : `${a.t} · ${when}`, body: `${areaName(a.a)} · ${when === "hoy" ? "a las " + a.h : "a las " + a.h + " " + when}`, go: "hoy" });
  }
  for (const [i, x] of (S.docs || []).entries()) {
    if (!x || !x.d) continue;
    const n = daysTo(x.d);
    if (![30, 7, 0].includes(n) || !dueNow("09:00")) continue;
    const key = `v:${x.t}:${x.d}:${n}`;
    if (sent[key]) continue;
    sent[key] = Date.now();
    out.push({ tag: `v:${i}`, title: n ? `${x.t} vence en ${n} días` : `${x.t} vence hoy`, body: `Vence el ${fmtDate(x.d)}.`, go: "vencimientos" });
  }
  for (const d of pingSnap.docs) {
    const x = d.data();
    if (Date.now() - (x.at || 0) < 864e5) out.push({ tag: `p:${d.id}`, title: x.title || "Rumbo", body: x.body || "Así te llegarán los avisos.", go: x.go || "alertas" });
  }

  const dead = [];
  for (const a of out) {
    const res = await fcm.sendEachForMulticast({
      tokens,
      webpush: {
        headers: { Urgency: "high", TTL: "21600" },
        notification: { title: a.title, body: a.body, icon: APP_URL + "icons/icon-192.png", badge: APP_URL + "icons/icon-192.png", tag: a.tag, renotify: true, data: { go: a.go } },
        fcmOptions: { link: APP_URL + "#" + a.go }
      }
    });
    res.responses.forEach((r, j) => {
      const code = r.error && r.error.code;
      if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token" || code === "messaging/invalid-argument") dead.push(tokens[j]);
    });
    console.log(`"${a.title}": ${res.successCount} enviados, ${res.failureCount} fallidos`);
  }
  for (const d of pingSnap.docs) await d.ref.update({ sent: true, sentAt: Date.now() });
  for (const t of new Set(dead)) await uref.collection("tokens").doc(t).delete();
  // Olvidar lo de hace más de 3 días
  const old = shift(today, -3);
  for (const k of Object.keys(sent)) { const m = /:(\d{4}-\d{2}-\d{2})/.exec(k); if (m && m[1] < old) delete sent[k]; }
  if (out.length || !nDoc.exists) await uref.collection("app").doc("notif").set({ sent, updatedAt: Date.now() });
}
