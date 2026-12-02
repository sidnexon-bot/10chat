// Test pravidel RTDB pro hovory (/chat/calls) a oznámení typu call.
// Spuštění: node tools/callrules.js [cesta/k/database.rules.json]
const fs = require("fs")
const rules = JSON.parse(fs.readFileSync(process.argv[2] || __dirname + "/../database.rules.chat.json", "utf8")).rules
const { apply, authorize } = require("./rulesim.js")
const SV = { ".sv": "timestamp" }
const room = (o) => ({ type: "channel", cid: "x", name: "K", createdBy: "adm", ...o })
const root = {
  membersByUid: { me: "m1", jan: "m2", host: "m3", adm: "m4", out: "m5" },
  rolesByUid: { me: "MEMBER", jan: "MEMBER", host: "GUEST", adm: "ADMIN", out: "MEMBER" },
  chat: {
    rooms: {
      ch1: room({ cid: "ch1", roles: { MEMBER: "w", GUEST: "r" } }),
      ch2: room({ cid: "ch2", roles: { MEMBER: "r" } }),
      ch3: room({ cid: "ch3", roles: { MEMBER: "w" }, acc: { out: "x" } }),
      th1: room({ type: "thread", cid: "ch1" })
    },
    calls: { ch1: { p: { jan: { ts: 1, n: "Jan" } } } }
  }
}
const em = { me: "me@x.cz", jan: "jan@x.cz", host: "h@x.cz", adm: "a@x.cz", out: "o@x.cz" }
let fails = 0
const ok = (name, got, want) => { const g = got === want; console.log((g ? "OK   " : "FAIL ") + name); if (!g) fails++ }
const t = (name, uid, op, want) => { const r = apply(rules, root, uid, em[uid], op); ok(name + (r.ok === want ? "" : "  → " + (r.why || "povoleno")), r.ok, want) }
const join = (rid, uid, value = { ts: SV, n: "X" }) => ({ op: "set", path: `chat/calls/${rid}/p/${uid}`, value })
const rd = (uid, rid) => authorize(rules, root, { uid, token: { email: em[uid] } }, `chat/calls/${rid}`, null, "read")
t("člen s právem psát se připojí k hovoru kanálu", "me", join("ch1", "me"), true)
t("připojení k hovoru vlákna (přístup z kanálu)", "me", join("th1", "me"), true)
t("člen nemůže zapsat jiného člověka", "me", join("ch1", "jan"), false)
t("host se nepřipojí, ani když kanál čte", "host", join("ch1", "host"), false)
t("člen s přístupem jen ke čtení se nepřipojí", "me", join("ch2", "me"), false)
t("člen, kterému je kanál skrytý, se nepřipojí", "out", join("ch3", "out"), false)
t("správce se připojí", "adm", join("ch1", "adm"), true)
t("čas musí být čas serveru", "me", join("ch1", "me", { ts: 5, n: "X" }), false)
t("cizí pole se zamítnou", "me", join("ch1", "me", { ts: SV, n: "X", admin: true }), false)
t("jméno do 60 znaků", "me", join("ch1", "me", { ts: SV, n: "x".repeat(61) }), false)
t("člen se z hovoru odepíše", "jan", { op: "set", path: "chat/calls/ch1/p/jan", value: null }, true)
t("člen nemůže odepsat jiného", "me", { op: "set", path: "chat/calls/ch1/p/jan", value: null }, false)
t("správce uklidí cizí zbytek", "adm", { op: "set", path: "chat/calls/ch1/p/jan", value: null }, true)
t("na uzel p/{uid} nejde zapsat cokoli přes celý hovor", "me", { op: "set", path: "chat/calls/ch1", value: { p: { me: { ts: SV } } } }, false)
ok("hovor místnosti čte člen s přístupem", rd("me", "ch1"), true)
ok("hovor místnosti nečte člen bez přístupu", rd("out", "ch3"), false)
t("oznámení o hovoru lze založit", "me", { op: "set", path: "chat/inbox/jan/n1", value: { kind: "call", from: "me", rid: "ch1", ts: SV, s: "", rn: "# K", read: false } }, true)
t("neznámý typ oznámení se zamítne", "me", { op: "set", path: "chat/inbox/jan/n2", value: { kind: "ring", from: "me", rid: "ch1", ts: SV, s: "", rn: "# K", read: false } }, false)
const sys = (rid, uid, k, over = {}) => ({ op: "set", path: `chat/messages/${rid}/m${Math.random().toString(36).slice(2, 8)}`, value: { uid, text: "", ts: SV, sys: k, ...over } })
for (const k of ["start", "end", "join", "leave"]) t(`záznam o hovoru „${k}“ člen s právem psát zapíše`, "me", sys("ch1", "me", k), true)
t("záznam o hovoru v kanálu jen pro čtení se zamítne", "me", sys("ch2", "me", "join"), false)
t("záznam o hovoru za jiného člověka se zamítne", "me", sys("ch1", "jan", "join"), false)
t("neznámý druh záznamu o hovoru se zamítne", "me", sys("ch1", "me", "kick"), false)
t("záznam o hovoru musí mít čas serveru", "me", sys("ch1", "me", "join", { ts: 5 }), false)
t("prázdná zpráva bez záznamu o hovoru se dál zamítá", "me", sys("ch1", "me", "join", { sys: null }), false)
root.chat.plan = { ch1: { p1: { name: "Porada", date: "2026-12-10", start: "18:00", uid: "me", ts: 1 }, p2: { name: "Jiná", date: "2026-12-10", start: "19:00", uid: "jan", ts: 1 } } }
t("plán hovoru čte člen s přístupem (zápis klientem se ale zamítne)", "me", { op: "set", path: "chat/plan/ch1/p9", value: { name: "X", date: "2026-12-10", start: "18:00", uid: "me", ts: 1 } }, false)
t("autor plán zruší", "me", { op: "set", path: "chat/plan/ch1/p1", value: null }, true)
t("cizí plán člen nezruší", "me", { op: "set", path: "chat/plan/ch1/p2", value: null }, false)
t("správce zruší cizí plán", "adm", { op: "set", path: "chat/plan/ch1/p2", value: null }, true)
t("plán nelze přepsat jinou hodnotou", "me", { op: "set", path: "chat/plan/ch1/p1", value: { name: "Hacknuto", uid: "me" } }, false)
ok("plán hovoru čte člen s přístupem", authorize(rules, root, { uid: "me", token: { email: em.me } }, "chat/plan/ch1", null, "read"), true)
ok("plán hovoru nečte člen bez přístupu", authorize(rules, root, { uid: "out", token: { email: em.out } }, "chat/plan/ch3", null, "read"), false)
console.log(fails ? `\n${fails} selhalo` : "\nVšechny kontroly prošly"); process.exit(fails ? 1 : 0)
