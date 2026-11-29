// 10chat: push oznámení při zmínce, odpovědi nebo zprávě ve sledovaném vlákně.
// Klient při odeslání zprávy zapíše oznámení do /chat/inbox/{uid}/{id}; tato funkce na ně reaguje a pošle Web Push na zařízení člena (/chat/push/{uid}).
// Klíče VAPID jsou v functions/.env (CHAT_VAPID_PUBLIC, CHAT_VAPID_PRIVATE, CHAT_VAPID_SUBJECT); veřejný klíč je i v 10chat/app.js.
const { onValueCreated } = require("firebase-functions/v2/database");
const { getDatabase } = require("firebase-admin/database");
const webpush = require("web-push");

const KIND = { mention: "vás zmínil/a", reply: "odpověděl/a na vaši zprávu", thread: "napsal/a ve vlákně, které sledujete" };
const clip = (s, n) => String(s || "").slice(0, n);

async function senderName(db, from) {
  try {
    const email = (await db.ref(`/chat/users/${from}/email`).get()).val();
    if (!email) return "Někdo";
    const all = (await db.ref("/members").get()).val() || {};
    const m = Object.values(all).find((x) => String(x.email || "").toLowerCase() === String(email).toLowerCase());
    return m?.name || "Někdo";
  } catch { return "Někdo"; }
}

exports.chatPush = onValueCreated(
  { ref: "/chat/inbox/{uid}/{nid}", region: "europe-west1" },
  async (event) => {
    const n = event.data.val();
    const { uid, nid } = event.params;
    if (!n || n.read || n.from === uid) return;
    const pub = process.env.CHAT_VAPID_PUBLIC, priv = process.env.CHAT_VAPID_PRIVATE;
    if (!pub || !priv) { console.warn("chatPush: chybí klíče VAPID"); return; }
    const db = getDatabase();
    const [subsSnap, prefsSnap] = await Promise.all([db.ref(`/chat/push/${uid}`).get(), db.ref(`/chat/prefs/${uid}`).get()]);
    const prefs = prefsSnap.val() || {};
    if (!prefs.push || prefs.muted?.[n.rid]) return;
    const subs = subsSnap.val() || {};
    if (!Object.keys(subs).length) return;
    webpush.setVapidDetails(process.env.CHAT_VAPID_SUBJECT || "mailto:admin@10men.cz", pub, priv);
    const who = await senderName(db, n.from);
    const payload = JSON.stringify({
      title: clip(`${who} · ${n.rn || "10chat"}`, 90),
      body: clip(n.s ? `${KIND[n.kind] ? KIND[n.kind] + ": " : ""}${n.s}` : (KIND[n.kind] || "nová zpráva"), 160),
      tag: nid,
      hash: `#/${n.rid}${n.mid ? "/" + n.mid : ""}`,
    });
    await Promise.all(Object.entries(subs).map(async ([id, s]) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24 });
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) await db.ref(`/chat/push/${uid}/${id}`).remove();   // zařízení se odhlásilo
        else console.error("chatPush:", e.statusCode || e.message);
      }
    }));
  }
);
