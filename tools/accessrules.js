// Test pravidel RTDB pro přístup do kanálů a vláken (čtení, psaní, výjimky pro osoby, mazání, vlastní role).
// Spuštění: node tools/accessrules.js [cesta/k/database.rules.json]
const fs = require("fs")
const rules = JSON.parse(fs.readFileSync(process.argv[2] || __dirname + "/../database.rules.chat.json", "utf8")).rules
const { apply, authorize } = require("./rulesim.js")
const SV = { ".sv": "timestamp" }
const room = (o) => ({ type: "channel", cid: "x", name: "K", createdBy: "adm", ...o })
const root = {
  membersByUid: { me: "m1", jan: "m2", host: "m3", adm: "m4", art: "m5" },
  rolesByUid: { me: "MEMBER", jan: "MEMBER", host: "GUEST", adm: "ADMIN", art: "ART" },
  chat: {
    rooms: {
      ch1: room({ cid: "ch1", roles: { MEMBER: "w", GUEST: "r", ART: true } }),
      ch2: room({ cid: "ch2", roles: { ADMIN: true }, acc: { jan: "w" } }),
      ch3: room({ cid: "ch3", roles: { MEMBER: "r" } }),
      ch4: room({ cid: "ch4", roles: { MEMBER: "w" }, acc: { me: "x" } }),
      ch5: room({ cid: "ch5", roles: { MEMBER: "r" }, acc: { me: "w" } }),
      th1: room({ type: "thread", cid: "ch1", createdBy: "me" }),
      th2: room({ type: "thread", cid: "ch1", createdBy: "me", own: true, roles: { MEMBER: "r" }, acc: { host: "x", jan: "w" } })
    },
    messages: { ch1: { m1: { uid: "me", text: "x", ts: 1 } }, th1: { m1: { uid: "me", text: "x", ts: 1 } } },
    reactions: { th1: { m1: { "👍": { jan: true } } } }
  }
}
const em = { me: "me@x.cz", jan: "jan@x.cz", host: "h@x.cz", adm: "a@x.cz", art: "r@x.cz" }
let fails = 0
const ok = (name, got, want) => { const g = got === want; console.log((g ? "OK   " : "FAIL ") + name); if (!g) fails++ }
const rd = (uid, rid) => authorize(rules, root, { uid, token: { email: em[uid] } }, `chat/messages/${rid}`, null, "read")
const wr = (uid, rid) => apply(rules, root, uid, em[uid], { op: "set", path: `chat/messages/${rid}/mNEW`, value: { uid, text: "Ahoj", ts: SV } }).ok
const t = (name, uid, op, want, tree = root) => { const r = apply(rules, tree, uid, em[uid], op); ok(name + (r.ok === want ? "" : "  → " + (r.why || "povoleno")), r.ok, want); }

ok("člen čte kanál s rolí MEMBER = w", rd("me", "ch1"), true)
ok("člen píše do kanálu s rolí MEMBER = w", wr("me", "ch1"), true)
ok("host čte kanál s GUEST = r", rd("host", "ch1"), true)
ok("host do kanálu s GUEST = r nepíše", wr("host", "ch1"), false)
ok("umělecký vedoucí (starší zápis true) píše", wr("art", "ch1"), true)
ok("člen nevidí kanál jen pro správce", rd("me", "ch2"), false)
ok("člen s výjimkou acc = w kanál vidí", rd("jan", "ch2"), true)
ok("člen s výjimkou acc = w do něj píše", wr("jan", "ch2"), true)
ok("správce vidí kanál jen pro správce", rd("adm", "ch2"), true)
ok("role MEMBER = r: čtení", rd("me", "ch3"), true)
ok("role MEMBER = r: bez psaní", wr("me", "ch3"), false)
ok("výjimka acc = w přebije roli r a dovolí psát", wr("me", "ch5"), true)
ok("výjimka acc = x skryje kanál, který role dovoluje", rd("me", "ch4"), false)
ok("výjimka acc = x nedovolí psát", wr("me", "ch4"), false)
ok("správce vidí i kanál, ze kterého je skrytý člen", rd("adm", "ch4"), true)
ok("vlákno bez vlastního přístupu zdědí kanál (čtení)", rd("host", "th1"), true)
ok("vlákno bez vlastního přístupu zdědí kanál (psaní)", wr("me", "th1"), true)
ok("vlákno s vlastním přístupem: člen jen čte", rd("me", "th2") && !wr("me", "th2"), true)
ok("vlákno s vlastním přístupem: host je skrytý", rd("host", "th2"), false)
ok("vlákno s vlastním přístupem: výjimka dovolí psát", wr("jan", "th2"), true)

const ex = { type: "thread", cid: "ch1", name: "T", createdBy: "me", createdAt: SV, lastAt: SV, count: 0 }
t("člen založí vlákno v kanálu, kam smí psát", "me", { op: "set", path: "chat/rooms/thNEW", value: ex }, true)
t("člen založí vlákno s vlastním přístupem", "me", { op: "set", path: "chat/rooms/thNEW", value: { ...ex, own: true, roles: { MEMBER: "r" }, acc: { me: "w", jan: "x" }, uacc: { me: "w", jan: "x" } } }, true)
t("vlákno v kanálu, který je jen ke čtení, nejde založit", "me", { op: "set", path: "chat/rooms/thNEW", value: { ...ex, cid: "ch3" } }, false)
t("host vlákno nezaloží", "host", { op: "set", path: "chat/rooms/thNEW", value: { ...ex, createdBy: "host" } }, false)
t("neplatná úroveň přístupu", "me", { op: "set", path: "chat/rooms/thNEW", value: { ...ex, own: true, acc: { me: "z" } } }, false)
t("člen nezaloží kanál", "me", { op: "set", path: "chat/rooms/chNEW", value: { type: "channel", cid: "chNEW", name: "N", roles: { MEMBER: "w" } } }, false)
t("správce založí kanál s přístupem po rolích", "adm", { op: "set", path: "chat/rooms/chNEW", value: { type: "channel", cid: "chNEW", name: "N", roles: { MEMBER: "w", GUEST: "r" }, croles: { abc: "w" }, acc: { jan: "w" }, uacc: { jan: "x" } } }, true)
t("správce změní přístup kanálu", "adm", { op: "update", path: "chat/rooms/ch1", value: { roles: { MEMBER: "r" }, acc: { jan: "x" } } }, true)
t("člen nezmění přístup cizího kanálu", "me", { op: "update", path: "chat/rooms/ch1", value: { roles: { MEMBER: "w", GUEST: "w" } } }, false)
t("autor vlákna změní jeho přístup", "me", { op: "update", path: "chat/rooms/th2", value: { acc: { host: "r" } } }, true)

const delTh = { op: "update", path: "", value: { "chat/rooms/th1": null, "chat/messages/th1": null, "chat/reactions/th1": null, "chat/pins/th1": null, "chat/followers/th1": null } }
t("autor smaže vlákno se vším", "me", delTh, true)
t("cizí člen vlákno nesmaže", "jan", delTh, false)
t("správce smaže vlákno se vším", "adm", delTh, true)
const delCh = { op: "update", path: "", value: { "chat/rooms/ch1": null, "chat/rooms/th1": null, "chat/rooms/th2": null, "chat/messages/ch1": null, "chat/messages/th1": null, "chat/reactions/th1": null } }
t("správce smaže kanál i s vlákny", "adm", delCh, true)
t("člen nesmaže kanál", "me", { op: "update", path: "", value: { "chat/rooms/ch1": null, "chat/messages/ch1": null } }, false)

t("správce vytvoří roli", "adm", { op: "set", path: "chat/roles/r1", value: { name: "Doprava", color: "#3b82f6", createdAt: SV } }, true)
t("role bez názvu", "adm", { op: "set", path: "chat/roles/r1", value: { createdAt: SV } }, false)
t("role se špatnou barvou", "adm", { op: "set", path: "chat/roles/r1", value: { name: "X", color: "červená" } }, false)
t("člen roli nevytvoří", "me", { op: "set", path: "chat/roles/r1", value: { name: "Doprava" } }, false)
t("správce přidá člena do role", "adm", { op: "set", path: "chat/roleUsers/r1/jan", value: true }, true)
t("člen se do role nepřidá", "me", { op: "set", path: "chat/roleUsers/r1/me", value: true }, false)
ok("člen čte seznam rolí", authorize(rules, root, { uid: "me", token: { email: em.me } }, "chat/roles", null, "read"), true)

// potvrzení o doručení a zobrazení
root.chat.messages.ch1.m2 = { uid: "jan", text: "od Jana", ts: 2 }
t("příjemce potvrdí doručení a zobrazení cizí zprávy", "me", { op: "set", path: "chat/receipts/ch1/m2/me", value: { d: SV, r: SV } }, true)
t("příjemce potvrdí jen doručení", "me", { op: "set", path: "chat/receipts/ch1/m2/me", value: { d: SV } }, true)
t("potvrzení pod cizím jménem", "me", { op: "set", path: "chat/receipts/ch1/m2/jan", value: { d: SV } }, false)
t("autor si nepotvrdí vlastní zprávu", "jan", { op: "set", path: "chat/receipts/ch1/m2/jan", value: { d: SV } }, false)
t("potvrzení s vymyšleným časem", "me", { op: "set", path: "chat/receipts/ch1/m2/me", value: { d: 5 } }, false)
t("potvrzení neexistující zprávy", "me", { op: "set", path: "chat/receipts/ch1/zzz/me", value: { d: SV } }, false)
t("host potvrdí zprávu v kanálu, který čte", "host", { op: "set", path: "chat/receipts/ch1/m2/host", value: { d: SV, r: SV } }, true)
t("nikdo nepotvrdí zprávu v kanálu, kam nevidí", "me", { op: "set", path: "chat/receipts/ch2/m2/me", value: { d: SV } }, false)
const withR = { ...root, chat: { ...root.chat, receipts: { ch1: { m2: { me: { d: 5 } } } } } }
t("doručení nejde přepsat", "me", { op: "set", path: "chat/receipts/ch1/m2/me", value: { d: SV } }, false, withR)
t("zobrazení jde doplnit k doručení", "me", { op: "update", path: "chat/receipts/ch1/m2/me", value: { r: SV } }, true, withR)
t("autor zprávy smaže potvrzení při mazání zprávy", "jan", { op: "update", path: "", value: { "chat/messages/ch1/m2": null, "chat/receipts/ch1/m2": null } }, true, withR)
t("cizí člen nesmaže potvrzení", "me", { op: "set", path: "chat/receipts/ch1/m2", value: null }, false, withR)
ok("člen čte potvrzení v kanálu", authorize(rules, root, { uid: "me", token: { email: em.me } }, "chat/receipts/ch1", null, "read"), true)
ok("člen nečte potvrzení v kanálu, kam nevidí", authorize(rules, root, { uid: "me", token: { email: em.me } }, "chat/receipts/ch2", null, "read"), false)
t("člen zapíše pointer doručení", "me", { op: "set", path: "chat/delivered/ch1/me", value: SV }, true)
t("pointer pod cizím jménem", "me", { op: "set", path: "chat/delivered/ch1/jan", value: SV }, false)
t("pointer v kanálu, kam nevidí", "me", { op: "set", path: "chat/delivered/ch2/me", value: SV }, false)
// oznámení z 10base: čtou členové kromě hostů, nikdo z klienta nezapisuje
const nr = uid => authorize(rules, root, { uid, token: { email: em[uid] } }, "chat/notices", null, "read")
ok("člen čte oznámení z 10base", nr("me"), true)
ok("správce čte oznámení z 10base", nr("adm"), true)
ok("host oznámení z 10base nečte", nr("host"), false)
ok("nepřihlášený oznámení z 10base nečte", authorize(rules, root, null, "chat/notices", null, "read"), false)
for (const u of ["me", "adm"]) t(`${u} oznámení nezapíše (jen server)`, u, { op: "set", path: "chat/notices/n1", value: { ts: SV, kind: "info", title: "x", text: "x", src: "10base" } }, false)
t("člen nesmaže oznámení", "me", { op: "set", path: "chat/notices/n1", value: null }, false, { ...root, chat: { ...root.chat, notices: { n1: { ts: 1, kind: "info", title: "x", text: "x", src: "10base" } } } })
console.log(fails ? `\n${fails} selhalo` : "\nVše v pořádku"); process.exit(fails ? 1 : 0)
