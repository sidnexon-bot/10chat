// Test pravidel RTDB pro přílohy, GIFy a samolepky (simulátor rulesim). Spuštění: node tools/mediarules.js [cesta/k/database.rules.json]
const fs = require("fs")
const rules = JSON.parse(fs.readFileSync(process.argv[2] || __dirname + "/../database.rules.chat.json", "utf8")).rules
const { apply, NOW } = require("./rulesim.js")
const root = {
  membersByUid: { me: "m1", jan: "m2", host: "m3", adm: "m4" },
  rolesByUid: { me: "MEMBER", jan: "MEMBER", host: "GUEST", adm: "ADMIN" },
  chat: { rooms: { gen: { type: "channel", cid: "gen", name: "Obecné", roles: { MEMBER: true, GUEST: true, ADMIN: true } } } }
}
const em = { me: "me@x.cz", jan: "jan@x.cz", host: "h@x.cz", adm: "a@x.cz" }
const FILE = "https://firebasestorage.googleapis.com/v0/b/base-39f52.firebasestorage.app/o/chat-files%2Fgen%2Fabc%2Ffoto.jpg?alt=media&token=t"
const STK = "https://firebasestorage.googleapis.com/v0/b/base-39f52.firebasestorage.app/o/chat-stickers%2Fme%2Fabc%2Fs.png?alt=media&token=t"
const GIF = "https://media3.giphy.com/media/abc/giphy.gif"
let fails = 0
const t = (name, uid, op, want) => {
  const r = apply(rules, root, uid, em[uid], op)
  const ok = r.ok === want
  console.log((ok ? "OK   " : "FAIL ") + name + (ok ? "" : "  → " + (r.why || "povoleno")))
  if (!ok) fails++
  return r
}
const msg = (extra, base = { uid: "me", text: "", ts: { ".sv": "timestamp" } }) => ({ op: "set", path: "chat/messages/gen/m1", value: { ...base, ...extra } })
const att = { u: FILE, n: "foto.jpg", m: "image/jpeg", s: 1234, w: 800, h: 600 }

t("zpráva jen s přílohou", "me", msg({ att: [att] }), true)
t("zpráva s textem a přílohou", "me", msg({ text: "koukni", att: [att, { ...att, n: "b.jpg" }] }), true)
t("příloha bez rozměrů (PDF)", "me", msg({ att: [{ u: FILE, n: "noty.pdf", m: "application/pdf", s: 5000 }] }), true)
t("prázdná zpráva bez ničeho", "me", msg({}), false)
t("příloha na cizí server", "me", msg({ att: [{ ...att, u: "https://evil.example/x.jpg" }] }), false)
t("příloha na cizí bucket", "me", msg({ att: [{ ...att, u: FILE.replace("base-39f52", "jiny-projekt") }] }), false)
t("příloha mimo chat- cestu", "me", msg({ att: [{ ...att, u: FILE.replace("chat-files", "marek-uploads") }] }), false)
t("sedm příloh", "me", msg({ att: Array.from({ length: 7 }, () => att) }), false)
t("neznámé pole v příloze", "me", msg({ att: [{ ...att, x: 1 }] }), false)
t("příloha bez názvu", "me", msg({ att: [{ u: FILE, s: 5 }] }), false)
t("GIF z Giphy", "me", msg({ gif: { u: GIF, p: GIF, w: 200, h: 150, t: "kočka" } }), true)
t("GIF z cizího serveru", "me", msg({ gif: { u: "https://evil.example/t.gif", w: 200, h: 150 } }), false)
t("GIF bez rozměrů", "me", msg({ gif: { u: GIF } }), false)
t("samolepka emoji", "me", msg({ st: { e: "🎸" } }), true)
t("samolepka obrázek", "me", msg({ st: { u: STK, w: 512, h: 512 } }), true)
t("samolepka emoji i obrázek zároveň", "me", msg({ st: { e: "🎸", u: STK, w: 5, h: 5 } }), false)
t("samolepka prázdná", "me", msg({ st: {} }), false)
t("samolepka s cizím obrázkem", "me", msg({ st: { u: "https://evil.example/s.png", w: 5, h: 5 } }), false)
t("host nesmí posílat přílohy", "host", msg({ uid: "host", att: [att] }), false)
t("cizí uid ve zprávě", "me", msg({ uid: "jan", att: [att] }), false)
t("rozměr nesmyslný", "me", msg({ att: [{ ...att, w: 99999 }] }), false)

const sticker = { uid: "me", u: STK, w: 512, h: 512, ts: { ".sv": "timestamp" }, n: "logo" }
const withSt = { ...root, chat: { ...root.chat, stickers: { s1: { ...sticker, ts: NOW } } } }
t("přidat vlastní samolepku", "me", { op: "set", path: "chat/stickers/s1", value: sticker }, true)
t("samolepka pod cizím uid", "jan", { op: "set", path: "chat/stickers/s1", value: sticker }, false)
t("host nepřidá samolepku", "host", { op: "set", path: "chat/stickers/s1", value: { ...sticker, uid: "host" } }, false)
t("samolepka s cizím URL", "me", { op: "set", path: "chat/stickers/s1", value: { ...sticker, u: "https://evil.example/s.png" } }, false)
const del = (uid, tree) => { const r = apply(rules, tree, uid, em[uid], { op: "set", path: "chat/stickers/s1", value: null }); return r.ok }
for (const [name, uid, want] of [["autor smaže svou samolepku", "me", true], ["cizí člen nesmaže", "jan", false], ["správce smaže cizí", "adm", true]]) {
  const ok = del(uid, withSt) === want; console.log((ok ? "OK   " : "FAIL ") + name); if (!ok) fails++
}
console.log(fails ? `\n${fails} selhalo` : "\nVše v pořádku"); process.exit(fails ? 1 : 0)
