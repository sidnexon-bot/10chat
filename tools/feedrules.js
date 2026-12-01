// Test pravidel RTDB pro Feed (zeď akce: příspěvky, komentáře, odpovědi, reakce). Spuštění: node tools/feedrules.js [cesta/k/database.rules.json]
const fs = require("fs")
const rules = JSON.parse(fs.readFileSync(process.argv[2] || __dirname + "/../database.rules.chat.json", "utf8")).rules
const { apply, authorize, NOW } = require("./rulesim.js")
const SV = { ".sv": "timestamp" }
const FILE = "https://firebasestorage.googleapis.com/v0/b/base-39f52.firebasestorage.app/o/chat-files%2Ffeed-a1%2Fabc%2Ffoto.jpg?alt=media&token=t"
const GIF = "https://media3.giphy.com/media/abc/giphy.gif"
const root = {
  membersByUid: { me: "m1", jan: "m2", host: "m3", adm: "m4", adm2: "m5", out: null },
  rolesByUid: { me: "MEMBER", jan: "MEMBER", host: "GUEST", adm: "ADMIN", adm2: "MEMBER" },
  akce: { a1: { name: "Vánoční koncert", date: "2026-12-04" } },
  chat: { feed: {
    posts: { a1: { p1: { uid: "me", text: "Kdo jede?", ts: 1 } } },
    comments: { a1: { p1: { c1: { uid: "jan", text: "Já", ts: 2 }, c2: { uid: "me", text: "Super", ts: 3, parent: "c1", ru: "jan" } } } }
  } }
}
const em = { me: "me@x.cz", jan: "jan@x.cz", host: "h@x.cz", adm: "a@x.cz", adm2: "b@x.cz", out: "o@x.cz" }
let fails = 0
const t = (name, uid, op, want, tree = root) => {
  const r = apply(rules, tree, uid, em[uid], op)
  const ok = r.ok === want
  console.log((ok ? "OK   " : "FAIL ") + name + (ok ? "" : "  → " + (r.why || "povoleno")))
  if (!ok) fails++
}
const post = (extra, id = "p2", base = { uid: "me", text: "Ahoj", ts: SV }) => ({ op: "set", path: `chat/feed/posts/a1/${id}`, value: { ...base, ...extra } })
const com = (extra, pid = "p1", cid = "c3", base = { uid: "me", text: "Díky", ts: SV }) => ({ op: "set", path: `chat/feed/comments/a1/${pid}/${cid}`, value: { ...base, ...extra } })
const att = { u: FILE, n: "foto.jpg", m: "image/jpeg", s: 1200, w: 800, h: 600 }

t("příspěvek s textem", "me", post({}), true)
t("příspěvek jen s přílohou", "me", post({ text: "", att: [att] }), true)
t("příspěvek jen s GIFem", "me", post({ text: "", gif: { u: GIF, p: GIF, w: 200, h: 100 } }), true)
t("příspěvek se zmínkou", "me", post({ text: "ahoj <@jan>", mentions: { jan: true } }), true)
t("prázdný příspěvek", "me", post({ text: "" }), false)
t("příspěvek na neexistující akci", "me", { op: "set", path: "chat/feed/posts/zzz/p2", value: { uid: "me", text: "x", ts: SV } }, false)
t("příspěvek pod cizím uid", "me", post({ uid: "jan" }), false)
t("host nepíše", "host", post({ uid: "host" }), false)
t("příspěvek s cizí přílohou", "me", post({ att: [{ ...att, u: "https://evil.example/x.jpg" }] }), false)
t("sedm příloh", "me", post({ att: Array.from({ length: 7 }, () => att) }), false)
t("šest příloh", "me", post({ att: Array.from({ length: 6 }, () => att) }), true)
t("neznámé pole", "me", post({ x: 1 }), false)
t("příliš dlouhý text", "me", post({ text: "a".repeat(4001) }), false)
t("autor upraví svůj příspěvek", "me", { op: "update", path: "chat/feed/posts/a1/p1", value: { text: "Kdo jede v sobotu?", edited: SV } }, true)
t("cizí člen neupraví", "jan", { op: "update", path: "chat/feed/posts/a1/p1", value: { text: "hacked" } }, false)
t("autor smaže", "me", { op: "set", path: "chat/feed/posts/a1/p1", value: null }, true)
t("cizí člen nesmaže", "jan", { op: "set", path: "chat/feed/posts/a1/p1", value: null }, false)
t("správce smaže cizí", "adm", { op: "set", path: "chat/feed/posts/a1/p1", value: null }, true)

t("komentář", "me", com({}), true)
t("komentář jen s GIFem", "me", com({ text: "", gif: { u: GIF, w: 5, h: 5 } }), true)
t("komentář s jednou přílohou", "me", com({ att: [att] }), true)
t("komentář se dvěma přílohami", "me", com({ att: [att, att] }), false)
t("komentář k neexistujícímu příspěvku", "me", com({}, "nic"), false)
t("odpověď na komentář", "me", com({ parent: "c1", ru: "jan" }), true)
t("odpověď na odpověď (třetí úroveň)", "me", com({ parent: "c2", ru: "me" }), true)
const deep = { ...root, chat: { ...root.chat, feed: { ...root.chat.feed, comments: { a1: { p1: { ...root.chat.feed.comments.a1.p1, c3: { uid: "adm2", text: "Třetí", ts: 4, parent: "c2", ru: "me" } } } } } } }
t("čtvrtá úroveň se nepřijme", "me", com({ parent: "c3" }, "p1", "c4"), false, deep)
t("autor původního komentáře smaže odpověď o dvě úrovně níž", "jan", { op: "set", path: "chat/feed/comments/a1/p1/c3", value: null }, true, deep)
t("autor prostřední odpovědi smaže odpověď pod ní", "me", { op: "set", path: "chat/feed/comments/a1/p1/c3", value: null }, true, deep)
t("autor původního komentáře smaže odpověď pod ním i s třetí úrovní", "jan", { op: "set", path: "chat/feed/comments/a1/p1/c2", value: null }, true, deep)
t("nesouvisející člen nesmaže třetí úroveň", "host", { op: "set", path: "chat/feed/comments/a1/p1/c3", value: null }, false, deep)
t("autor smaže své vlákno se všemi úrovněmi", "jan", { op: "update", path: "", value: { "chat/feed/comments/a1/p1/c1": null, "chat/feed/comments/a1/p1/c2": null, "chat/feed/comments/a1/p1/c3": null } }, true, deep)
t("odpověď na neexistující komentář", "me", com({ parent: "nic" }), false)
t("komentář pod cizím uid", "me", com({ uid: "jan" }), false)
t("host nekomentuje", "host", com({ uid: "host" }), false)
t("autor upraví komentář", "jan", { op: "update", path: "chat/feed/comments/a1/p1/c1", value: { text: "Já taky", edited: SV } }, true)
t("cizí člen neupraví komentář", "me", { op: "update", path: "chat/feed/comments/a1/p1/c1", value: { text: "x" } }, false)
t("správce smaže komentář", "adm", { op: "set", path: "chat/feed/comments/a1/p1/c1", value: null }, true)
t("smazání celého vlákna komentářů člen nesmí", "jan", { op: "set", path: "chat/feed/comments/a1/p1", value: null }, false)

t("reakce vlastním jménem", "me", { op: "set", path: "chat/feed/reactions/a1/p1/p1/👍/me", value: true }, true)
t("reakce pod cizím jménem", "me", { op: "set", path: "chat/feed/reactions/a1/p1/p1/👍/jan", value: true }, false)
t("host nereaguje", "host", { op: "set", path: "chat/feed/reactions/a1/p1/p1/👍/host", value: true }, false)
t("zrušit svou reakci", "me", { op: "set", path: "chat/feed/reactions/a1/p1/p1/👍/me", value: null }, true)

const meta = { lastAt: SV, lastBy: "me", lastS: "Ahoj", posts: 3 }
t("přehled akce", "me", { op: "set", path: "chat/feed/meta/a1", value: meta }, true)
t("přehled s cizím autorem", "me", { op: "set", path: "chat/feed/meta/a1", value: { ...meta, lastBy: "jan" } }, false)
t("host nemění přehled", "host", { op: "set", path: "chat/feed/meta/a1", value: { ...meta, lastBy: "host" } }, false)
t("záporný počet", "me", { op: "set", path: "chat/feed/meta/a1", value: { ...meta, posts: -1 } }, false)
t("přečteno vlastní", "me", { op: "set", path: "chat/feed/reads/me/a1", value: SV }, true)
t("přečteno cizí", "me", { op: "set", path: "chat/feed/reads/jan/a1", value: SV }, false)

const inb = { kind: "comment", from: "me", rid: "feed", aid: "a1", pid: "p1", ts: SV, s: "Díky", rn: "Vánoční koncert", read: false }
t("oznámení o komentáři", "me", { op: "set", path: "chat/inbox/jan/n1", value: inb }, true)
t("oznámení o zmínce na zdi", "me", { op: "set", path: "chat/inbox/jan/n1", value: { ...inb, kind: "mention" } }, true)
t("oznámení s cizím odesílatelem", "me", { op: "set", path: "chat/inbox/jan/n1", value: { ...inb, from: "adm" } }, false)

// smazání celého příspěvku v jedné dávce (příspěvek, komentáře, reakce na příspěvek i komentáře)
const rx = { "👍": { jan: true } }
const rootRx = { ...root, chat: { ...root.chat, feed: { ...root.chat.feed, reactions: { a1: { p1: { p1: rx, c1: rx } } } } } }
const delPost = { op: "update", path: "", value: { "chat/feed/posts/a1/p1": null, "chat/feed/comments/a1/p1": null, "chat/feed/reactions/a1/p1": null, "chat/feed/meta/a1/posts": { ".sv": { increment: -1 } } } }
const withMeta = { ...rootRx, chat: { ...rootRx.chat, feed: { ...rootRx.chat.feed, meta: { a1: { lastAt: 1, lastBy: "me", lastS: "x", posts: 1 } } } } }
t("autor smaže příspěvek se vším", "me", delPost, true, withMeta)
t("správce smaže cizí příspěvek se vším", "adm", delPost, true, withMeta)
t("cizí člen nesmaže cizí příspěvek", "jan", delPost, false, withMeta)
t("autor komentáře smaže reakce na něj", "jan", { op: "set", path: "chat/feed/reactions/a1/p1/c1", value: null }, true, rootRx)
t("cizí člen nesmaže reakce na komentář", "host", { op: "set", path: "chat/feed/reactions/a1/p1/c1", value: null }, false, rootRx)
t("autor komentáře smaže odpověď pod ním", "jan", { op: "set", path: "chat/feed/comments/a1/p1/c2", value: null }, true)
t("autor odpovědi smaže svou odpověď", "me", { op: "set", path: "chat/feed/comments/a1/p1/c2", value: null }, true)
t("cizí člen nesmaže odpověď", "adm2", { op: "set", path: "chat/feed/comments/a1/p1/c2", value: null }, false)
t("autor komentáře smaže reakce na odpověď", "jan", { op: "set", path: "chat/feed/reactions/a1/p1/c2", value: null }, true, { ...rootRx, chat: { ...rootRx.chat, feed: { ...rootRx.chat.feed, reactions: { a1: { p1: { c2: rx } } } } } })
t("autor smaže celou skupinu komentářů", "me", { op: "set", path: "chat/feed/comments/a1/p1", value: null }, true)

// stávající chat: smazání zprávy včetně reakcí a připnutí (dávka, kterou posílá aplikace)
const chatRoot = { membersByUid: { me: "m1", jan: "m2" }, rolesByUid: { me: "MEMBER", jan: "MEMBER" }, chat: { rooms: { gen: { type: "channel", cid: "gen", name: "G", roles: { MEMBER: true }, count: 3 } }, messages: { gen: { m1: { uid: "me", text: "x", ts: 1 } } }, reactions: { gen: { m1: { "👍": { jan: true } } } }, pins: { gen: { m1: 5 } } } }
const delMsg = { op: "update", path: "", value: { "chat/messages/gen/m1": null, "chat/reactions/gen/m1": null, "chat/pins/gen/m1": null, "chat/rooms/gen/count": { ".sv": { increment: -1 } } } }
t("chat: autor smaže zprávu s reakcemi a připnutím", "me", delMsg, true, chatRoot)
t("chat: cizí člen zprávu nesmaže", "jan", delMsg, false, chatRoot)

// anketa
const DAY = 864e5, nowMs = NOW
const poll = (extra = {}) => ({ options: { o0: { t: "Ano" }, o1: { t: "Ne" } }, deadline: nowMs + 3 * DAY, ...extra })
t("anketa", "me", post({ text: "Jedeme?", poll: poll() }), true)
t("anketa se šesti možnostmi", "me", post({ text: "Kam?", poll: poll({ options: Object.fromEntries(Array.from({ length: 6 }, (_, i) => ["o" + i, { t: "M" + i }])) }) }), true)
t("anketa s jednou možností", "me", post({ text: "x", poll: poll({ options: { o0: { t: "Ano" } } }) }), false)
t("anketa se sedmou možností", "me", post({ text: "x", poll: poll({ options: Object.fromEntries(Array.from({ length: 7 }, (_, i) => ["o" + i, { t: "M" + i }])) }) }), false)
t("anketa s uzávěrkou v minulosti", "me", post({ text: "x", poll: poll({ deadline: nowMs - 1000 }) }), false)
t("anketa s uzávěrkou za dva roky", "me", post({ text: "x", poll: poll({ deadline: nowMs + 800 * DAY }) }), false)
t("možnost s dlouhým textem", "me", post({ text: "x", poll: poll({ options: { o0: { t: "a".repeat(81) }, o1: { t: "Ne" } } }) }), false)
t("neznámé pole v anketě", "me", post({ text: "x", poll: poll({ x: 1 }) }), false)
const withPoll = { ...root, chat: { ...root.chat, feed: { ...root.chat.feed, posts: { a1: { p1: { uid: "me", text: "Jedeme?", ts: 1, poll: poll() }, p9: { uid: "me", text: "Stará", ts: 1, poll: poll({ deadline: nowMs - DAY }) } } } } } }
t("autor nemůže prodloužit uzávěrku", "me", { op: "update", path: "chat/feed/posts/a1/p1/poll", value: { deadline: nowMs + 30 * DAY } }, false, withPoll)
t("autor upraví text ankety", "me", { op: "update", path: "chat/feed/posts/a1/p1", value: { text: "Jedeme v sobotu?", edited: SV } }, true, withPoll)
t("hlas člena", "jan", { op: "set", path: "chat/feed/votes/a1/p1/jan", value: "o1" }, true, withPoll)
t("změna hlasu", "jan", { op: "set", path: "chat/feed/votes/a1/p1/jan", value: "o0" }, true, withPoll)
t("zrušení hlasu", "jan", { op: "set", path: "chat/feed/votes/a1/p1/jan", value: null }, true, withPoll)
t("hlas pod cizím jménem", "jan", { op: "set", path: "chat/feed/votes/a1/p1/me", value: "o0" }, false, withPoll)
t("hlas pro neexistující možnost", "jan", { op: "set", path: "chat/feed/votes/a1/p1/jan", value: "o5" }, false, withPoll)
t("host nehlasuje", "host", { op: "set", path: "chat/feed/votes/a1/p1/host", value: "o0" }, false, withPoll)
t("po uzávěrce nejde hlasovat", "jan", { op: "set", path: "chat/feed/votes/a1/p9/jan", value: "o0" }, false, withPoll)
t("hlas v příspěvku bez ankety", "jan", { op: "set", path: "chat/feed/votes/a1/p1b/jan", value: "o0" }, false, withPoll)
const withVotes = { ...withPoll, chat: { ...withPoll.chat, feed: { ...withPoll.chat.feed, votes: { a1: { p1: { jan: "o0", adm2: "o1" } } } } } }
t("autor smaže hlasy spolu s příspěvkem", "me", { op: "update", path: "", value: { "chat/feed/posts/a1/p1": null, "chat/feed/votes/a1/p1": null, "chat/feed/comments/a1/p1": null, "chat/feed/reactions/a1/p1": null, "chat/feed/meta/a1/posts": null } }, true, withVotes)
t("cizí člen nesmaže hlasy ostatních", "host", { op: "set", path: "chat/feed/votes/a1/p1", value: null }, false, withVotes)

// čtení
const rd = (name, uid, path, want) => { const ok = authorize(rules, root, { uid, token: { email: em[uid] } }, path, null, "read") === want; console.log((ok ? "OK   " : "FAIL ") + name); if (!ok) fails++ }
rd("člen čte zeď", "me", "chat/feed/posts/a1", true)
rd("host čte zeď", "host", "chat/feed/posts/a1", true)
rd("host čte komentáře", "host", "chat/feed/comments/a1", true)
rd("cizí (nečlen) nečte", "out", "chat/feed/posts/a1", false)
rd("cizí oznámení nečtu", "me", "chat/inbox/jan", false)
console.log(fails ? `\n${fails} selhalo` : "\nVše v pořádku"); process.exit(fails ? 1 : 0)
