// 10chat – chat skupiny 10men. Databáze i přihlášení jsou stejné jako v ostatních aplikacích (Firebase base-39f52).
import { syncTabbar } from "./glass.js"
import * as F from "./firebase.js"
import * as M from "./media.js"
import { createFeed } from "./feed.js"
import { createCall } from "./call.js"
import { createSettings } from "./settings.js"
import { embedsHtml, embedOnly, placeholderWidth, esc, $, $$, ic, fmtTime, fmtDay, fmtRel, sameDay, plural, initials, avatarHue, renderText, imageUrls, plainSnippet, debounce, clip, fold } from "./util.js"

const R = p => F.ref(F.db, "chat/" + p)
const OWN_BASE = location.origin + location.pathname
const VAPID_PUBLIC = "BBC6TzyUpovHfpaM-UlfrIuWNURabBucQ0Hjuq_m98HcdTBKyQMG9hRZAHhXFZpnKbTyfn_9VObl9-ef9c1Iczc"
const PAGE = 50
const MAX_TEXT = 4000

const ROLE_CS = { Owner: "Vlastník", ADMIN: "Správce", ART: "Umělecký vedoucí", MEMBER: "Člen", GUEST: "Host" }
const ROLE_KEYS = ["Owner", "ADMIN", "ART", "MEMBER", "GUEST"]
const VOICES = { t1: "1. TENOR", t2: "2. TENOR", b1: "1. BAS", b2: "2. BAS" }
const GROUPS = [
  { key: "all", label: "všichni", lead: true, test: () => true },
  { key: "t1", label: "1. tenor", test: m => m.voice === VOICES.t1 },
  { key: "t2", label: "2. tenor", test: m => m.voice === VOICES.t2 },
  { key: "b1", label: "1. bas", test: m => m.voice === VOICES.b1 },
  { key: "b2", label: "2. bas", test: m => m.voice === VOICES.b2 },
  { key: "sprava", label: "správci", lead: true, test: m => m.role === "ADMIN" || m.role === "Owner" },
  { key: "art", label: "umělecké vedení", test: m => m.role === "ART" }
]
const QUICK_EMOJI = ["👍", "❤️", "😂", "🎉", "🙏", "👀"]
const MORE_EMOJI = ["😀", "😅", "😍", "🤔", "😢", "😮", "😡", "🙌", "👏", "💪", "🔥", "✨", "🎶", "🎵", "🎤", "🎼", "🍺", "🍻", "☕", "🍕", "✅", "❌", "❓", "❗", "💯", "🚗", "📍", "📅", "👌", "👎", "🤝", "🙈", "😴", "🤯", "🥳", "😎", "🤣", "💙", "🫡", "🎸"]

// ── Stav ────────────────────────────────────────────────────────────
const S = {
  user: null, uid: null, email: "", roleRaw: "MEMBER", role: "MEMBER",
  members: [], byEmail: {}, photos: {}, users: {}, rooms: {}, roles: {}, roleUsers: {}, receipts: {}, dlvPtr: {}, dlvSent: {}, reads: {}, inbox: {}, notices: {}, inboxFilter: "all", prefs: {}, follows: {}, presence: {},
  ready: { rooms: false }, panel: "rooms", rid: null, jump: null, tab: "messages",
  msgs: new Map(), reactions: {}, pins: {}, typing: {}, followers: {}, hasMore: false, oldest: null,
  replyTo: null, editing: null, lastReadOpen: 0, draft: {}, labels: new Map(), bootTs: Date.now(), newBelow: 0,
  unsubs: [], token: 0, themePref: "auto", showArchive: false, pend: {}, stickers: {}
}
const lsGet = (k, d = null) => { try { return localStorage.getItem(k) ?? d } catch { return d } }
const lsSet = (k, v) => { try { localStorage.setItem(k, v) } catch {} }

const isMod = () => S.role === "ADMIN" || S.role === "Owner"
const canWriteFeed = () => S.role !== "GUEST"   // zeď akcí: píší všichni členové kromě hostů
const emailKey = e => String(e || "").toLowerCase().replace(/\./g, "_").replace(/@/g, "_")
const normRole = r => /^owner$/i.test(r || "") ? "Owner" : String(r || "MEMBER").toUpperCase()
const isDesktop = () => matchMedia("(min-width: 769px)").matches
const isTouch = () => matchMedia("(pointer: coarse)").matches

// ── Členové a vzhled lidí ───────────────────────────────────────────
const memberOfUid = uid => { const e = S.users[uid]?.email; return e ? S.byEmail[e] : null }
const nameOf = uid => memberOfUid(uid)?.name || (S.users[uid] ? S.users[uid].email : "Člen")
const firstName = uid => nameOf(uid).split(" ")[0]
const roleOf = uid => normRole(memberOfUid(uid)?.role)
const photoOf = uid => {
  if (uid === S.uid && S.myPhoto !== undefined) return S.myPhoto || S.photos[emailKey(S.email)] || ""
  if (uid === S.uid && S.user?.photoURL) return S.user.photoURL
  const e = S.users[uid]?.email
  return e ? S.photos[emailKey(e)] || "" : ""
}
// Výchozí avatar Google (písmeno na barevném pozadí, malé PNG) se za fotku nepovažuje (stejně jako v 10space); při chybě sítě se fotka ponechá
async function realPhoto(url) {
  if (!url) return ""
  try { const b = await (await fetch(url)).blob(); return b.type === "image/png" && b.size < 3000 ? "" : url } catch { return url }
}
const isOnline = uid => S.presence[uid]?.on === true
function avatar(uid, size = "") {
  const name = nameOf(uid), url = photoOf(uid)
  return `<span class="av ${size}" style="--h:${avatarHue(uid)}" aria-hidden="true">${url ? `<img src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}<b>${esc(initials(name))}</b></span>`
}
const groupDef = k => GROUPS.find(g => g.key === k)
const textCtx = () => ({
  meUid: S.uid, ownBase: OWN_BASE,
  userName: nameOf, roomName: rid => S.rooms[rid]?.name, groupLabel: k => groupDef(k)?.label,
  meInGroup: k => { const g = groupDef(k), m = S.byEmail[S.email]; return !!(g && m && g.test({ ...m, role: S.role })) }
})
const snippet = (t, n) => plainSnippet(t, textCtx(), n)
const msgPreview = (m, n = 100) => snippet(m.text, n) || M.mediaLabel(m)

// ── Místnosti: kanály a vlákna ──────────────────────────────────────
const roomsArr = () => Object.entries(S.rooms).map(([id, r]) => ({ id, ...r }))
const roleKey = () => ROLE_KEYS.includes(S.role) ? S.role : "MEMBER"   // neznámá nebo jinak psaná role se bere jako člen (stejně to dělají pravidla databáze)
// Přístup do místnosti (stejná logika jako v pravidlech databáze): 'w' čtení i psaní, 'r' jen čtení, null nevidí.
// Přístup nese kanál, nebo vlákno s vlastním nastavením (own); acc/{uid} je výjimka pro osobu ('x' = nevidí).
const accNode = r => r ? (r.own === true ? r : S.rooms[r.cid]) : null
const levelFor = (uid, role, r) => {
  const ch = accNode(r); if (!ch) return null
  if (role === "ADMIN" || role === "Owner") return "w"
  const U = ch.acc?.[uid]
  if (U === "x") return null
  if (U === "w" || U === "r") return U
  const v = ch.roles?.[ROLE_KEYS.includes(role) ? role : "MEMBER"]
  return v === "w" ? "w" : v === "r" ? "r" : v === true ? (role === "GUEST" ? "r" : "w") : null
}
const levelOf = r => levelFor(S.uid, S.role, r)
const canRead = r => !!levelOf(r)
const canWrite = (r = S.rooms[S.rid]) => levelOf(r) === "w"
const channels = () => roomsArr().filter(r => r.type === "channel" && canRead(r)).sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.name).localeCompare(String(b.name), "cs"))
const threadsOf = cid => roomsArr().filter(r => r.type === "thread" && r.cid === cid && canRead(r)).sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0))
const roomTitle = r => (r.type === "channel" ? "# " : "") + r.name
const muted = rid => !!S.prefs.muted?.[rid]
const feedMuteKey = aid => "f_" + aid   // ztlumení zdi akce; stejný klíč čte i server (functions/chat.js)
const notifMuted = n => muted(n.aid ? feedMuteKey(n.aid) : n.rid)
const NOTIF_KIND = { mention: "vás zmínil/a", reply: "odpověděl/a na vaši zprávu", thread: "napsal/a ve vlákně, které sledujete", comment: "okomentoval/a váš příspěvek", call: "zahájil/a hovor v" }
const readOf = rid => S.reads[rid] ?? S.users[S.uid]?.joinedAt ?? S.bootTs
const unreadRoom = r => !muted(r.id) && (r.lastAt || 0) > readOf(r.id) && r.lastBy !== S.uid && !(S.rid === r.id && document.visibilityState === "visible")
// oznámení o hovoru platí, jen dokud hovor běží (potom už nemá smysl a nezvyšuje počet nepřečtených)
const inboxArr = () => Object.entries(S.inbox).map(([id, n]) => ({ id, ...n })).filter(n => n.kind !== "call" || Call.live(n.rid)).sort((a, b) => (b.ts || 0) - (a.ts || 0))
// oznámení z 10base (zprávy, které 10base posílá do Discordu; ukládá je server do /chat/notices)
const NOTICE_IC = { event_new: "calendar", event_update: "edit", event_cancel: "close", program: "file", recurring: "threads", transport: "car", reminder_today: "calendar", reminder_tomorrow: "calendar", reminder_program: "file", reminder_attendance: "check", reminder_missing: "bell", weekly: "feed", info: "bell" }
const noticeArr = () => Object.entries(S.notices).map(([id, n]) => ({ id, ...n })).filter(n => n.text).sort((a, b) => (b.ts || 0) - (a.ts || 0))
const mentionCount = rid => inboxArr().filter(n => !n.read && n.rid === rid && n.kind === "mention").length
const unreadInbox = () => inboxArr().filter(n => !n.read).length
// oznámení z 10base nemají příznak přečtení: nepřečtená jsou novější než poslední otevření záložky (reads/{uid}/notices); zpětně složená se nepočítají
const noticeReadAt = () => S.reads.notices ?? S.users[S.uid]?.joinedAt ?? S.bootTs
const isFreshNotice = (n, since) => n.src !== "backfill" && (n.ts || 0) > since
const unreadNotices = () => { const t = noticeReadAt(); return noticeArr().filter(n => isFreshNotice(n, t)).length }
const unreadAll = () => unreadInbox() + unreadNotices()

// ── Pomocné ─────────────────────────────────────────────────────────
function toast(msg, ms = 2800) {
  const t = $("#toast")
  t.textContent = msg; t.classList.add("show")
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), ms)
}
const fail = (e, what = "Akce se nepodařila") => { console.error(e); toast(what + (e?.code === "PERMISSION_DENIED" || /permission/i.test(e?.message || "") ? " (nemáte oprávnění)" : "")) }
const setHash = h => { if (location.hash !== h) location.hash = h }
function copyText(t) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(t).then(() => true).catch(() => false)
  const ta = document.createElement("textarea"); ta.value = t; document.body.appendChild(ta); ta.select()
  const ok = document.execCommand("copy"); ta.remove(); return Promise.resolve(ok)
}
const roomLink = (rid, mid) => `${OWN_BASE}#/${rid}${mid ? "/" + mid : ""}`
const show = (el, on) => el.classList.toggle("hidden", !on)

// ═══════════════════════════════════════════════════════════════════
// Přihlášení (stejný Firebase Auth jako 10base, 10space, 10korun, Marek)
// ═══════════════════════════════════════════════════════════════════
// Úvodní obrazovka (splash) zůstane aspoň 0,8 s, aby se logo stihlo objevit, a pak odezní
function showScreen(name) {
  for (const id of ["login", "denied", "app"]) show($("#" + id), id === name)
  const boot = $("#boot")
  if (name !== "boot" && !boot.classList.contains("hidden") && !boot.classList.contains("out")) {
    setTimeout(() => { boot.classList.add("out"); setTimeout(() => boot.classList.add("hidden"), 420) }, Math.max(0, 800 - performance.now()))
  } else if (name === "boot") { boot.classList.remove("out", "hidden") }
}

async function login() {
  const err = $("#login-error"); show(err, false)
  const provider = new F.GoogleAuthProvider()
  try {
    await F.signInWithPopup(F.auth, provider)
  } catch (e) {
    if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") {
      try { await F.signInWithRedirect(F.auth, provider); return } catch (e2) { e = e2 }
    }
    if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") return
    err.textContent = "Přihlášení se nepodařilo: " + (e.message || e.code); show(err, true)
  }
}
async function logout() {
  try { await F.set(R("presence/" + S.uid), { on: false, ts: F.serverTimestamp() }) } catch {}
  try { await F.signOut(F.auth) } catch {}
  location.hash = ""; location.reload()
}

F.getRedirectResult(F.auth).catch(() => {})
F.onAuthStateChanged(F.auth, async u => {
  if (!u) { S.user = null; showScreen("login"); return }
  if (S.uid === u.uid && S.ready.all) return
  let member = false
  try { member = (await F.get(F.ref(F.db, "membersByUid/" + u.uid))).exists() } catch { member = false }
  if (!member) { S.user = u; showScreen("denied"); return }
  try { await bootstrap(u) } catch (e) {
    console.error(e)
    $("#denied-text").textContent = "Chat se nepodařilo načíst: " + (e.message || e.code) + ". Zkuste stránku obnovit."
    showScreen("denied")
  }
})

async function bootstrap(u) {
  S.user = u; S.uid = u.uid; S.email = String(u.email || "").toLowerCase()
  const [roleSnap, membersSnap, photosSnap, meSnap] = await Promise.all([
    F.get(F.ref(F.db, "rolesByUid/" + u.uid)).catch(() => null),
    F.get(F.ref(F.db, "members")).catch(() => null),
    F.get(F.ref(F.db, "memberPhotos")).catch(() => null),
    F.get(R("users/" + u.uid)).catch(() => null)
  ])
  S.roleRaw = roleSnap?.val() || "MEMBER"
  S.role = normRole(S.roleRaw)
  S.members = Object.values(membersSnap?.val() || {}).map(m => ({ ...m, email: String(m.email || "").toLowerCase(), role: normRole(m.role) }))
  S.byEmail = Object.fromEntries(S.members.map(m => [m.email, m]))
  S.photos = photosSnap?.val() || {}
  S.myPhoto = await realPhoto(u.photoURL)
  const mine = meSnap?.val()
  const patch = { email: S.email, seen: F.serverTimestamp() }
  if (!mine?.joinedAt) patch.joinedAt = F.serverTimestamp()
  await F.update(R("users/" + u.uid), patch)

  S.themePref = lsGet("10chat_theme", "auto")
  applyTheme()
  listen()
  setupRouter()
  showScreen("app")
  renderChrome()
  registerSw().then(syncDevicePush)
  Call.init()
  startVersionCheck()
  S.ready.all = true
}

// ═══════════════════════════════════════════════════════════════════
// Odběry dat
// ═══════════════════════════════════════════════════════════════════
function listen() {
  F.onValue(R("rooms"), s => { S.rooms = s.val() || {}; S.ready.rooms = true; renderRooms(); renderHead(); renderTabbar(); route(true); trackDelivered(); Call.watch() })
  F.onValue(R("roles"), s => { S.roles = s.val() || {}; if (S.rid) renderChrome() })
  F.onValue(R("roleUsers"), s => { S.roleUsers = s.val() || {} })
  F.onValue(R("users"), s => { S.users = s.val() || {}; renderRooms(); renderMembers(); renderMe(); if (S.rid) renderMessages(true) })
  F.onValue(R("reads/" + S.uid), s => { S.reads = s.val() || {}; renderRooms(); renderTabbar(); renderHead(); updateTitle() })
  F.onValue(R("prefs/" + S.uid), s => { S.prefs = s.val() || {}; renderRooms(); renderHead(); Feed.renderHead() })
  F.onValue(R("follows/" + S.uid), s => { S.follows = s.val() || {}; renderRooms(); renderHead() })
  F.onValue(R("presence"), s => { S.presence = s.val() || {}; renderMembers() })
  F.onValue(R("stickers"), s => { S.stickers = s.val() || {}; refreshPicker() }, () => {})
  Feed.listen()
  F.onValue(F.ref(F.db, ".info/connected"), s => {
    if (s.val() !== true) return
    const p = R("presence/" + S.uid)
    F.onDisconnect(p).set({ on: false, ts: F.serverTimestamp() })
    F.set(p, { on: true, ts: F.serverTimestamp() })
  })
  const inboxQ = F.query(R("inbox/" + S.uid), F.orderByKey(), F.limitToLast(100))
  F.onValue(inboxQ, s => {
    const before = new Set(Object.keys(S.inbox))
    S.inbox = s.val() || {}
    renderInbox(); renderRooms(); renderTabbar(); renderHead(); updateTitle()
    for (const n of inboxArr()) if (!before.has(n.id) && !n.read && (n.ts || 0) >= S.bootTs - 2000 && n.from !== S.uid) localNotify(n)
  })
  F.onValue(F.query(R("notices"), F.orderByKey(), F.limitToLast(200)), s => { S.notices = s.val() || {}; renderInbox(); renderTabbar(); renderHead(); updateTitle() }, () => { S.notices = {}; renderInbox() })   // bez oprávnění (host) zůstane jen osobní proud
}

// ═══════════════════════════════════════════════════════════════════
// Směrování: #/místnost/zpráva
// ═══════════════════════════════════════════════════════════════════
let prevHash = ""
function setupRouter() {
  addEventListener("hashchange", e => { try { prevHash = new URL(e.oldURL).hash } catch { prevHash = "" }; route() })
  matchMedia("(min-width: 769px)").addEventListener?.("change", renderChrome)
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { markRead(); Feed.markRead(); markNotices(); renderRooms(); updateTitle() } })
}
function route(fromRooms) {
  if (!S.ready.rooms) return
  const sm = location.hash.match(/^#\/settings(?:\/([\w-]+))?\/?$/)
  if (sm) {
    if (S.rid) closeRoom()
    if (Feed.active) Feed.close()
    S.panel = "rooms"
    const r = Settings.open(sm[1], prevHash); renderChrome()
    if (r.changed) Settings.render(true)
    return
  }
  if (Settings.active) Settings.close()
  const fm = location.hash.match(/^#\/feed(?:\/([\w-]+))?(?:\/([\w-]+))?(?:\/([\w-]+))?\/?$/)
  if (fm) { if (S.rid) closeRoom(); S.panel = "rooms"; Feed.open(fm[1], fm[2], fm[3]); renderChrome(); return }
  if (Feed.active) Feed.close()
  if (/^#\/inbox\/?$/.test(location.hash)) { if (S.rid) closeRoom(); S.panel = "inbox"; history.replaceState(null, "", "#/"); renderChrome(); return }   // odkaz z push oznámení z 10base
  const cm = location.hash.match(/^#\/call\/([\w-]+)\/?$/)   // odkaz na naplánovaný hovor z 10base
  if (cm) { history.replaceState(null, "", "#/" + cm[1]); if (S.rooms[cm[1]]) Call.joinLink(cm[1]) }
  const [, rid, mid] = location.hash.match(/^#\/([\w-]+)(?:\/([\w-]+))?/) || []
  if (!rid) {
    if (S.rid) closeRoom()
    if (isDesktop() && !S.rid) { autoOpen(); if (S.rid) return }
    renderChrome(); return
  }
  if (rid === S.rid) { if (fromRooms) return; if (mid) jumpTo(mid); else renderChrome(); return }
  openRoom(rid, mid)
}
function autoOpen() {
  const first = S.prefs.last && S.rooms[S.prefs.last] && canRead(S.rooms[S.prefs.last]) ? S.prefs.last : channels()[0]?.id
  if (first) history.replaceState(null, "", "#/" + first), openRoom(first)
}

// ═══════════════════════════════════════════════════════════════════
// Otevření místnosti a načtení zpráv
// ═══════════════════════════════════════════════════════════════════
function closeRoom() {
  S.unsubs.forEach(u => { try { u() } catch {} }); S.unsubs = []
  S.token++
  stopTyping()
  S.rid = null; S.msgs = new Map(); S.reactions = {}; S.pins = {}; S.typing = {}; S.followers = {}; S.receipts = {}; S.dlvPtr = {}
  S.replyTo = null; S.editing = null
  renderChrome()
}

async function openRoom(rid, mid) {
  if (S.rid) { saveDraft(); S.unsubs.forEach(u => { try { u() } catch {} }); S.unsubs = [] }
  stopTyping()
  const token = ++S.token
  S.rid = rid; S.jump = mid || null; S.tab = "messages"
  S.msgs = new Map(); S.reactions = {}; S.pins = {}; S.typing = {}; S.followers = {}; S.receipts = {}; S.dlvPtr = {}
  S.replyTo = null; S.editing = null; S.newBelow = 0; S.loaded = false
  const room = S.rooms[rid]
  S.lastReadOpen = readOf(rid)
  renderChrome()
  if (!room || !canRead(room)) return
  if (room.type === "channel") F.update(R("prefs/" + S.uid), { last: rid }).catch(() => {})

  try {
    const base = R("messages/" + rid)
    const snap = await F.get(F.query(base, F.orderByKey(), F.limitToLast(PAGE)))
    if (token !== S.token) return
    snap.forEach(c => { S.msgs.set(c.key, { id: c.key, ...c.val() }) })
    S.hasMore = snap.size >= PAGE
    S.oldest = S.msgs.size ? [...S.msgs.keys()][0] : null
    if (mid && !S.msgs.has(mid)) await loadUntil(mid, token)
    if (token !== S.token) return

    const live = F.query(base, F.orderByKey(), ...(S.oldest ? [F.startAt(S.oldest)] : []))
    S.unsubs.push(
      F.onChildAdded(live, c => { if (token !== S.token) return; const had = S.msgs.has(c.key); S.msgs.set(c.key, { id: c.key, ...c.val() }); if (!had) onNewMessage(S.msgs.get(c.key)) }),
      F.onChildChanged(live, c => { if (token !== S.token) return; S.msgs.set(c.key, { id: c.key, ...c.val() }); renderMessages() }),
      F.onChildRemoved(live, c => { if (token !== S.token) return; S.msgs.delete(c.key); renderMessages() }),
      F.onValue(R("reactions/" + rid), s => { if (token !== S.token) return; S.reactions = s.val() || {}; renderMessages() }),
      F.onValue(R("pins/" + rid), s => { if (token !== S.token) return; S.pins = s.val() || {}; renderHead(); renderMessages() }),
      F.onValue(R("typing/" + rid), s => { if (token !== S.token) return; S.typing = s.val() || {}; renderTyping() }),
      F.onValue(R("followers/" + rid), s => { if (token !== S.token) return; S.followers = s.val() || {} }),
      F.onValue(F.query(R("receipts/" + rid), F.orderByKey(), ...(S.oldest ? [F.startAt(S.oldest)] : [])), s => { if (token !== S.token) return; S.receipts = s.val() || {}; renderMessages(); ackSoon() }),
      F.onValue(R("delivered/" + rid), s => { if (token !== S.token) return; S.dlvPtr = s.val() || {}; renderMessages() })
    )
    S.loaded = true
    renderMessages(false, true)
    renderComposer(true)
    markRead(); ackSoon()
  } catch (e) { fail(e, "Zprávy se nepodařilo načíst") }
}

async function loadUntil(mid, token) {
  for (let i = 0; i < 30 && S.hasMore && !S.msgs.has(mid); i++) {
    await loadOlder(true)
    if (token !== S.token) return
  }
}
async function loadOlder(silent) {
  if (!S.hasMore || !S.oldest) return
  const snap = await F.get(F.query(R("messages/" + S.rid), F.orderByKey(), F.endBefore(S.oldest), F.limitToLast(PAGE)))
  const add = []
  snap.forEach(c => { add.push([c.key, { id: c.key, ...c.val() }]) })
  S.msgs = new Map([...add, ...S.msgs])
  S.hasMore = snap.size >= PAGE
  S.oldest = add.length ? add[0][0] : S.oldest
  if (!silent) renderMessages(false, false, true)
}

function onNewMessage(m) {
  const box = $("#list")
  const mine = m.uid === S.uid
  const stick = atBottom()
  if (!mine && !stick && !m.sys) { S.newBelow++; renderJump() }
  renderMessages(false, false, false, mine || stick)
  ackSoon()
  if (stick && document.visibilityState === "visible") markRead()
  if (!stick && !mine && document.visibilityState === "visible") renderJump()
}

const atBottom = () => { const l = $("#list"); return !l || l.scrollHeight - l.scrollTop - l.clientHeight < 90 }
function renderJump() {
  const b = $("#jump-bottom")
  const on = !atBottom()
  show(b, on)
  b.innerHTML = ic("down") + (S.newBelow ? `<span>${S.newBelow} ${plural(S.newBelow, "nová zpráva", "nové zprávy", "nových zpráv")}</span>` : "<span>Na konec</span>")
}

// ── Potvrzení o doručení a zobrazení ───────────────────────────────
// receipts/{místnost}/{zpráva}/{uid} = { d, r }; zprávy v místnostech, které nemáme otevřené, potvrzuje pointer delivered/{místnost}/{uid}.
const RECEIPTS_FROM = Date.UTC(2026, 11, 1)   // zprávy z doby před potvrzováním se zpětně nepotvrzují
let ackT
function ackSoon() { clearTimeout(ackT); ackT = setTimeout(ack, 500) }
function ack() {
  if (!S.rid || !S.loaded) return
  const room = S.rooms[S.rid]; if (!room || !canRead(room)) return
  const vis = document.visibilityState === "visible" && atBottom(), since = RECEIPTS_FROM, upd = {}
  for (const m of S.msgs.values()) {
    if (m.uid === S.uid || m.sys || !m.ts || m.ts <= since) continue
    const mine = S.receipts[m.id]?.[S.uid], base = `receipts/${S.rid}/${m.id}/${S.uid}`
    if (!mine) upd[base] = vis ? { d: F.serverTimestamp(), r: F.serverTimestamp() } : { d: F.serverTimestamp() }
    else if (!mine.r && vis) upd[base + "/r"] = F.serverTimestamp()
  }
  if (Object.keys(upd).length) F.update(R(""), upd).catch(() => {})
}
function trackDelivered() {
  if (!S.uid) return
  const upd = {}
  for (const r of roomsArr()) if (r.lastAt && r.lastBy && r.lastBy !== S.uid && canRead(r) && (S.dlvSent[r.id] || 0) < r.lastAt) { S.dlvSent[r.id] = r.lastAt; upd["delivered/" + r.id + "/" + S.uid] = F.serverTimestamp() }
  if (Object.keys(upd).length) F.update(R(""), upd).catch(() => {})
}
// kdo zprávu dostal a kdo ji viděl (příjemci = členové s přístupem do místnosti, kteří chat už otevřeli)
function receiptInfo(m) {
  const room = S.rooms[S.rid], rc = S.receipts[m.id] || {}, out = []
  for (const uid of Object.keys(S.users)) {
    if (uid === m.uid) continue
    const mem = memberOfUid(uid); if (!mem || !levelFor(uid, mem.role, room)) continue
    const r = rc[uid] || {}, ptr = S.dlvPtr[uid] >= (m.ts || 0) ? S.dlvPtr[uid] : 0
    out.push({ uid, d: r.d || r.r || ptr || 0, r: r.r || 0 })
  }
  return out
}
let lastMineId = null
function ticksHtml(m) {
  const l = receiptInfo(m), nr = l.filter(x => x.r).length, nd = l.filter(x => x.d).length
  const st = !l.length || !nd || nd < l.length ? "sent" : nr === l.length ? "read" : "dlv"
  const label = st === "sent" ? "Odesláno" : st === "dlv" ? "Doručeno" : "Zobrazeno"
  return `<button class="ticks ${st}" data-act="msg-info" data-mid="${esc(m.id)}" aria-label="${label}. Informace o zprávě" title="${label}${l.length ? `: doručeno ${nd}/${l.length}, zobrazeno ${nr}/${l.length}` : ""}">${ic(st === "sent" ? "tick" : "ticks")}</button>`
}
function msgInfo(mid) {
  const m = S.msgs.get(mid); if (!m) return
  const l = receiptInfo(m), seen = l.filter(x => x.r).sort((a, b) => a.r - b.r), got = l.filter(x => x.d && !x.r).sort((a, b) => a.d - b.d), none = l.filter(x => !x.d)
  const t = ts => `${fmtDay(ts)}, ${fmtTime(ts)}`
  const row = (x, ts) => `<li class="ul-row">${avatar(x.uid)}<span class="ul-name">${esc(nameOf(x.uid))}</span>${ts ? `<span class="ul-time">${esc(t(ts))}</span>` : ""}</li>`
  openModal({ title: "Informace o zprávě", kind: "small", body: `<div class="mi-sent"><b>${m.uid === S.uid ? "Odesláno" : esc(nameOf(m.uid)) + " odeslal/a"}</b><span>${esc(t(m.ts))}</span></div>
    ${seen.length ? `<h4 class="mi-h">${ic("ticks")} Zobrazili (${seen.length})</h4><ul class="ul">${seen.map(x => row(x, x.r)).join("")}</ul>` : ""}
    ${got.length ? `<h4 class="mi-h">${ic("ticks")} Doručeno (${got.length})</h4><ul class="ul">${got.map(x => row(x, x.d)).join("")}</ul>` : ""}
    ${none.length ? `<h4 class="mi-h">${ic("tick")} Zatím nedoručeno (${none.length})</h4><ul class="ul">${none.map(x => row(x, 0)).join("")}</ul>` : ""}
    ${!l.length ? `<p class="acc-hint">Nikdo další v této místnosti zatím chat neotevřel.</p>` : ""}` })
}

let readT
function markRead() {
  clearTimeout(readT)
  readT = setTimeout(() => {
    if (!S.rid || document.visibilityState !== "visible" || !atBottom()) return
    const room = S.rooms[S.rid]
    if (!room) return
    const upd = {}
    if ((room.lastAt || 0) > (S.reads[S.rid] || 0) || S.reads[S.rid] == null) upd["reads/" + S.uid + "/" + S.rid] = F.serverTimestamp()
    for (const n of inboxArr()) if (!n.read && n.rid === S.rid) upd["inbox/" + S.uid + "/" + n.id + "/read"] = true
    if (Object.keys(upd).length) F.update(R(""), upd).catch(() => {})
    ack()
  }, 400)
}

// ═══════════════════════════════════════════════════════════════════
// Odeslání, úprava, mazání zpráv
// ═══════════════════════════════════════════════════════════════════
function tokenize(text) {
  const labels = [...S.labels.entries()].sort((a, b) => b[0].length - a[0].length)
  let out = text
  for (const [label, token] of labels) if (out.includes(label)) out = out.split(label).join(token)
  return out
}
function detokenize(text) {
  return String(text || "")
    .replace(/<@&(\w+)>/g, (m, k) => { const l = "@" + (groupDef(k)?.label || k); S.labels.set(l, m); return l })
    .replace(/<@([\w-]{6,64})>/g, (m, u) => { const l = "@" + nameOf(u); S.labels.set(l, m); return l })
    .replace(/<#([\w-]{4,64})>/g, (m, r) => { const l = "#" + (S.rooms[r]?.name || "kanál"); S.labels.set(l, m); return l })
}
function parseMentions(text) {
  const out = {}
  for (const m of text.matchAll(/<@&(\w+)>/g)) out["&" + m[1]] = true
  for (const m of text.matchAll(/<@([\w-]{6,64})>/g)) out[m[1]] = true
  return out
}
function recipientsOf(room, mentions, replyAuthor, followers) {
  // kdo má dostat oznámení a proč; jen členové, kteří chat už aspoň jednou otevřeli (mají uid) a mají do místnosti přístup
  const res = new Map()
  const can = uid => { const m = memberOfUid(uid); return !!m && !!levelFor(uid, m.role, room) }
  const add = (uid, kind) => { if (uid && uid !== S.uid && can(uid) && !res.has(uid)) res.set(uid, kind) }
  for (const k of Object.keys(mentions)) {
    if (k[0] === "&") {
      const g = groupDef(k.slice(1)); if (!g) continue
      for (const uid of Object.keys(S.users)) { const m = memberOfUid(uid); if (m && g.test(m)) add(uid, "mention") }
    } else add(k, "mention")
  }
  add(replyAuthor, "reply")
  if (room.type === "thread") for (const uid of Object.keys(followers || {})) add(uid, "thread")
  return res
}

async function sendMessage(text, extra = {}) {
  const rid = extra.rid || S.rid
  const room = S.rooms[rid]
  if (!room || !canWrite(room)) return false
  text = tokenize(String(text || "")).trim()
  const media = !!(extra.att?.length || extra.gif || extra.st)
  if (!text && !extra.ref && !media) return false
  if (text.length > MAX_TEXT) { toast(`Zpráva je příliš dlouhá (nejvýše ${MAX_TEXT} znaků).`); return false }
  const key = F.push(R("messages/" + rid)).key
  const msg = { uid: S.uid, text, ts: F.serverTimestamp() }
  const mentions = parseMentions(text)
  if (Object.keys(mentions).length) msg.mentions = mentions
  const reply = extra.replyTo
  if (reply) { msg.replyTo = reply.id; msg.ru = reply.uid; msg.rs = clip(msgPreview(reply), 100) }
  if (extra.ref) msg.ref = extra.ref
  if (extra.att?.length) msg.att = extra.att.map(a => Object.fromEntries(Object.entries({ u: a.u, n: a.n, m: a.m || "", s: a.s, w: a.w || null, h: a.h || null }).filter(([, v]) => v !== null)))
  if (extra.gif) msg.gif = extra.gif
  if (extra.st) msg.st = extra.st
  const label = text ? "" : M.mediaLabel(msg)
  const upd = {}
  upd["messages/" + rid + "/" + key] = msg
  upd["rooms/" + rid + "/lastAt"] = F.serverTimestamp()
  upd["rooms/" + rid + "/lastBy"] = S.uid
  upd["rooms/" + rid + "/lastS"] = clip(snippet(text || (extra.ref ? "Sdílená zpráva" : label), 90), 90)
  upd["rooms/" + rid + "/count"] = F.increment(1)
  upd["reads/" + S.uid + "/" + rid] = F.serverTimestamp()
  if (room.type === "thread") { upd["followers/" + rid + "/" + S.uid] = true; upd["follows/" + S.uid + "/" + rid] = true }
  const followers = rid === S.rid ? S.followers : (await F.get(R("followers/" + rid)).then(s => s.val() || {}).catch(() => ({})))
  const rec = recipientsOf(room, mentions, reply?.uid, followers)
  const rname = room.type === "thread" ? room.name : "# " + room.name
  for (const [uid, kind] of rec) {
    const nk = F.push(R("inbox/" + uid)).key
    upd["inbox/" + uid + "/" + nk] = { kind, from: S.uid, rid, mid: key, ts: F.serverTimestamp(), s: clip(snippet(text, 120) || label, 120), rn: clip(rname, 60), read: false }
  }
  try {
    await F.update(R(""), upd)
    return key
  } catch (e) { fail(e, "Zprávu se nepodařilo odeslat"); return false }
}

async function submitComposer() {
  const ta = $("#msg-input"); if (!ta) return
  const text = ta.value
  if (S.editing) return submitEdit(text)
  const pend = S.pend[S.rid] || []
  if (pend.some(i => i.status === "up")) return toast("Počkejte, soubory se ještě nahrávají.")
  if (pend.some(i => i.status === "err") && !pend.some(i => i.status === "ok") && !text.trim()) return toast("Nahrání se nezdařilo. Odstraňte soubor a zkuste to znovu.")
  const att = pend.filter(i => i.status === "ok").map(i => i.file)
  if (!text.trim() && !att.length) return
  const room = S.rooms[S.rid]
  if (room?.archived) return toast("Vlákno je uzavřené.")
  const btn = $("#btn-send"); if (btn) btn.disabled = true
  const ok = await sendMessage(text, { replyTo: S.replyTo, att })
  if (btn) btn.disabled = false
  if (!ok) return
  clearPending(S.rid)
  ta.value = ""; delete S.draft[S.rid]; S.replyTo = null; S.labels.clear()
  stopTyping(); autosize(ta); renderComposer(true); stickBottom()
}

async function submitEdit(raw) {
  const m = S.editing; if (!m) return
  const text = tokenize(raw).trim()
  if (!text && !(m.att || m.gif || m.st)) return toast("Zpráva nesmí být prázdná. Chcete-li ji odstranit, použijte Smazat.")
  if (text === m.text) return cancelEdit()
  try {
    const mentions = parseMentions(text), room = S.rooms[S.rid]
    const upd = { ["messages/" + S.rid + "/" + m.id + "/text"]: text, ["messages/" + S.rid + "/" + m.id + "/edited"]: F.serverTimestamp(), ["messages/" + S.rid + "/" + m.id + "/mentions"]: Object.keys(mentions).length ? mentions : null }
    // kdo byl zmíněn až při úpravě, dostane oznámení; kdo už zmíněn byl, ne podruhé
    const added = Object.fromEntries(Object.entries(mentions).filter(([k]) => !m.mentions?.[k]))
    if (room && Object.keys(added).length) {
      const rname = room.type === "thread" ? room.name : "# " + room.name
      for (const [uid, kind] of recipientsOf(room, added, null, {})) {
        upd["inbox/" + uid + "/" + F.push(R("inbox/" + uid)).key] = { kind, from: S.uid, rid: S.rid, mid: m.id, ts: F.serverTimestamp(), s: clip(snippet(text, 120), 120), rn: clip(rname, 60), read: false }
      }
    }
    await F.update(R(""), upd)
    cancelEdit()
  } catch (e) { fail(e, "Úprava se nepodařila") }
}
function startEdit(m) {
  S.editing = m; S.replyTo = null
  renderComposer(true)
  const ta = $("#msg-input"); ta.value = detokenize(m.text); autosize(ta); ta.focus()
}
function cancelEdit() { S.editing = null; S.labels.clear(); const ta = $("#msg-input"); if (ta) ta.value = S.draft[S.rid] || ""; renderComposer(true) }

async function deleteMessage(m) {
  if (!await confirmDialog("Smazat zprávu?", "Zpráva zmizí všem. Vrátit to nejde.", "Smazat", true)) return
  const upd = {}
  upd["messages/" + S.rid + "/" + m.id] = null
  upd["reactions/" + S.rid + "/" + m.id] = null
  upd["pins/" + S.rid + "/" + m.id] = null
  upd["receipts/" + S.rid + "/" + m.id] = null
  upd["rooms/" + S.rid + "/count"] = F.increment(-1)
  try { await F.update(R(""), upd) } catch (e) { fail(e, "Zprávu se nepodařilo smazat") }
}

async function toggleReaction(mid, emoji) {
  const mine = S.reactions[mid]?.[emoji]?.[S.uid]
  try { await F.set(R(`reactions/${S.rid}/${mid}/${emoji}/${S.uid}`), mine ? null : true) } catch (e) { fail(e, "Reakci se nepodařilo uložit") }
}
async function togglePin(m) {
  try { await F.set(R(`pins/${S.rid}/${m.id}`), S.pins[m.id] ? null : F.serverTimestamp()) } catch (e) { fail(e, "Připnutí se nepodařilo") }
}

// ── Vlákna a sdílení ────────────────────────────────────────────────
async function createThread({ cid, title, first, from, access }) {
  const key = F.push(R("rooms")).key
  const room = { type: "thread", cid, name: clip(title, 60), createdBy: S.uid, createdAt: F.serverTimestamp(), lastAt: F.serverTimestamp(), lastBy: S.uid, count: 0 }
  if (access) { room.own = true; for (const [k, v] of Object.entries(accPayload(access))) if (v) room[k] = v }
  if (from) room.starter = { rid: from.rid, mid: from.id, u: from.uid, s: clip(snippet(from.text, 120), 120) }
  try {
    await F.set(R("rooms/" + key), room)
    await F.update(R(""), { ["followers/" + key + "/" + S.uid]: true, ["follows/" + S.uid + "/" + key]: true })
    S.rooms[key] = { ...room, createdAt: Date.now(), lastAt: Date.now() }
    if (first && first.trim()) await sendMessage(first, { rid: key })
    return key
  } catch (e) { fail(e, "Vlákno se nepodařilo vytvořit"); return null }
}

async function shareTo(targetRid, ref, comment) {
  const key = await sendMessage(comment || "", { rid: targetRid, ref })
  if (key) toast("Sdíleno do " + roomTitle({ ...S.rooms[targetRid] }))
  return key
}
const refForMessage = m => ({ t: "msg", rid: S.rid, mid: m.id, u: m.uid, s: clip(msgPreview(m, 160), 160), n: clip(S.rooms[S.rid]?.name || "", 60) })
const refForRoom = rid => ({ t: "room", rid, n: clip(S.rooms[rid]?.name || "", 60) })

async function toggleFollow(rid) {
  const on = !!S.follows[rid]
  try { await F.update(R(""), { ["followers/" + rid + "/" + S.uid]: on ? null : true, ["follows/" + S.uid + "/" + rid]: on ? null : true }) } catch (e) { fail(e) }
}
async function toggleMute(rid) {
  try { await F.set(R(`prefs/${S.uid}/muted/${rid}`), muted(rid) ? null : true) } catch (e) { fail(e) }
}

// ═══════════════════════════════════════════════════════════════════
// Psaní (indikátor)
// ═══════════════════════════════════════════════════════════════════
let typingSent = 0
function sendTyping() {
  if (!S.rid || Date.now() - typingSent < 3000) return
  typingSent = Date.now()
  const p = R(`typing/${S.rid}/${S.uid}`)
  F.set(p, F.serverTimestamp()).catch(() => {})
  F.onDisconnect(p).remove()
}
function stopTyping() {
  if (!S.rid || !typingSent) return
  typingSent = 0
  F.remove(R(`typing/${S.rid}/${S.uid}`)).catch(() => {})
}
function renderTyping() {
  const el = $("#typing"); if (!el) return
  const now = Date.now()
  const who = Object.entries(S.typing).filter(([u, t]) => u !== S.uid && now - (t || 0) < 8000).map(([u]) => firstName(u))
  el.innerHTML = who.length ? `<span class="dots"><i></i><i></i><i></i></span> ${esc(who.slice(0, 3).join(", "))} ${who.length === 1 ? "píše" : "píšou"}…` : ""
  clearTimeout(renderTyping.t)
  if (who.length) renderTyping.t = setTimeout(renderTyping, 2500)
}

// ═══════════════════════════════════════════════════════════════════
// Vykreslení
// ═══════════════════════════════════════════════════════════════════
function renderChrome() {
  const app = $("#app")
  app.dataset.view = Settings.active ? "settings" : S.rid ? "room" : Feed.active ? "feed" : "list"
  app.dataset.panel = S.panel
  $$(".icon-btn[data-act=quick]").forEach(b => b.innerHTML = ic("search"))
  $$(".icon-btn[data-act=settings]").forEach(b => b.innerHTML = ic("sliders"))
  renderRooms(); renderHead(); renderMessages(false, true); renderComposer(); renderInbox(); renderMembers(); renderTabbar(); renderMe(); updateTitle()
  if (Feed.active) Feed.render()
  if (Settings.active) Settings.render()
}

// Hlavička stránek na telefonu jako v ostatních aplikacích 10men: název stránky, pod ním název aplikace a vpravo tlačítko profilu s nabídkou (Nastavení, Odhlášení)
const profileFace = () => { const url = photoOf(S.uid); return url ? `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer" onerror="this.replaceWith(document.createTextNode('${esc(initials(nameOf(S.uid)))}'))">` : esc(initials(nameOf(S.uid))) }
const mHead = (title, search = false) => `<header class="m-head"><div class="m-title"><h1>${esc(title)}</h1><div class="m-sub">10<span>chat</span></div></div>
  <div class="m-btns">${search ? `<button class="icon-btn" data-act="quick" aria-label="Najít kanál nebo vlákno" title="Najít">${ic("search")}</button>` : ""}<button class="m-profile" data-act="profile-menu" aria-label="Profil a nastavení" aria-haspopup="menu" aria-expanded="false">${profileFace()}</button></div></header>`
function renderMobileHead() { const el = $("#mh-rooms"); if (el && S.uid) el.innerHTML = mHead("Kanály", true).replace(/^<header class="m-head">|<\/header>$/g, "") }
function profileMenu(anchor) {
  const root = $("#pop-root"), open = root.classList.contains("on") && root.querySelector(".pop.profile")
  if (open) return closePop()
  const m = S.byEmail[S.email]
  root.innerHTML = `<div class="pop-bg" data-act="close-pop"></div><div class="pop profile" role="menu" aria-label="Profil">
    <div class="pm-info">${avatar(S.uid, "lg")}<div class="pm-id"><b>${esc(nameOf(S.uid))}</b><small>${esc(S.email || "")}</small><span class="pm-role">${esc([ROLE_CS[S.role] || S.role, m?.voice].filter(Boolean).join(" · "))}</span></div></div>
    <div class="pm-group"><button class="pm-item" role="menuitem" data-do="settings"><span class="pm-ic">${ic("sliders")}</span>Nastavení</button></div>
    <div class="pm-group"><button class="pm-item danger" role="menuitem" data-do="logout"><span class="pm-ic">${ic("logout")}</span>Odhlásit se</button></div></div>`
  root.classList.add("on"); anchor.setAttribute("aria-expanded", "true")
  const pop = $(".pop", root), r = anchor.getBoundingClientRect()
  pop.style.top = (r.bottom + 8) + "px"; pop.style.right = Math.max(8, innerWidth - r.right) + "px"
  pop.addEventListener("click", e => { const b = e.target.closest("[data-do]"); if (b) { closePop(); setTimeout(() => (b.dataset.do === "logout" ? logout() : setHash("#/settings")), 100) } })
}

function renderMe() {
  renderMobileHead()
  const me = $("#side-me"); if (!me || !S.uid) return
  me.innerHTML = `${avatar(S.uid)}<span class="side-me-t"><b>${esc(nameOf(S.uid))}</b><small>${esc(ROLE_CS[S.role] || S.role)}</small></span>${ic("sliders")}`
}

function renderRooms() {
  const el = $("#panel-rooms"); if (!el || !S.ready.rooms) return
  const chs = channels()
  const archived = roomsArr().filter(r => r.type === "channel" && r.archived && canRead(r))
  const active = chs.filter(c => !c.archived)
  const nf = Feed.unreadCount()
  let html = `<button class="room feed-row${Feed.active ? " active" : ""}${nf ? " unread" : ""}" data-act="open-feed" ${Feed.active ? 'aria-current="page"' : ""}>${ic("feed")}<span class="room-n">Feed akcí</span>${nf ? `<span class="badge" aria-label="Akce s novými příspěvky">${nf}</span>` : ""}</button>`
  html += `<div class="sec"><span>Kanály</span>${isMod() ? `<button class="icon-btn sm" data-act="new-channel" aria-label="Nový kanál" title="Nový kanál">${ic("plus")}</button>` : ""}</div>`
  if (!active.length) {
    html += `<div class="empty-side"><p>${isMod() ? "Zatím tu nejsou žádné kanály." : "Správce zatím nevytvořil žádné kanály."}</p>${isMod() ? `<button class="btn primary" data-act="seed">Vytvořit základní kanály</button>` : ""}</div>`
  }
  for (const c of active) {
    const ths = threadsOf(c.id).filter(t => !t.archived && (t.id === S.rid || unreadRoom(t) || S.follows[t.id])).slice(0, 6)
    html += roomRow(c)
    if (ths.length) html += `<div class="sub">${ths.map(roomRow).join("")}</div>`
  }
  if (archived.length) {
    html += `<button class="sec sec-btn" data-act="toggle-archive" aria-expanded="${S.showArchive}"><span>Archiv (${archived.length})</span>${ic(S.showArchive ? "down" : "chevron")}</button>`
    if (S.showArchive) html += archived.map(roomRow).join("")
  }
  el.innerHTML = html
}
function roomRow(r) {
  const unread = unreadRoom(r), men = mentionCount(r.id), act = r.id === S.rid
  const icon = r.type === "thread" ? ic("threads") : (isRestricted(r) ? ic("lock") : ic("hash"))
  return `<button class="room${act ? " active" : ""}${unread ? " unread" : ""}${muted(r.id) ? " muted" : ""}" data-act="open-room" data-rid="${esc(r.id)}" ${act ? 'aria-current="page"' : ""}>
    ${icon}<span class="room-n">${esc(r.name)}</span>${Call.live(r.id) ? `<span class="room-call" title="Probíhá hovor" aria-label="Probíhá hovor">${ic("phone")}</span>` : ""}${muted(r.id) ? ic("bellOff", "mute") : ""}${men ? `<span class="badge">${men}</span>` : (unread ? '<span class="dot" aria-label="Nepřečtené"></span>' : "")}</button>`
}
const isRestricted = ch => ch.own === true || Object.keys(ch.acc || {}).length > 0 || ROLE_KEYS.some(k => k !== "GUEST" && !ch.roles?.[k])

function renderTabbar() {
  const el = $("#tabbar"); if (!el) return
  const n = unreadAll()
  const tabs = [["rooms", "chat", "Kanály"], ["feed", "feed", "Feed"], ["inbox", "bell", "Oznámení"], ["members", "users", "Členové"]]
  const nf = Feed.unreadCount(), on = k => k === "feed" ? Feed.active : (S.panel === k && !Feed.active)
  el.innerHTML = tabs.map(([k, i, l]) => `<button class="${on(k) ? "active" : ""}" data-act="tab" data-tab="${k}" ${on(k) ? 'aria-current="page"' : ""}>${ic(i)}<span>${l}</span>${k === "inbox" && n ? `<b class="tb-badge">${n > 99 ? "99+" : n}</b>` : ""}${k === "feed" && nf ? `<b class="tb-badge">${nf > 99 ? "99+" : nf}</b>` : ""}</button>`).join("") +
    ""
  syncTabbar()
}

function renderHead() {
  const el = $("#room-head"); if (!el) return
  const room = S.rooms[S.rid]
  if (!S.rid || !room) {
    el.innerHTML = `<div class="head-main"><div class="head-t"><h1>10chat</h1></div></div>`; return
  }
  const parent = room.type === "thread" ? S.rooms[room.cid] : null
  const nIn = unreadAll()
  const pins = Object.keys(S.pins).length
  const back = `<button class="icon-btn back" data-act="back" aria-label="Zpět">${ic("back")}</button>`
  const title = room.type === "thread"
    ? `<div class="head-t"><button class="crumb" data-act="open-room" data-rid="${esc(room.cid)}">${ic("hash")}${esc(parent?.name || "kanál")}</button><h1>${esc(room.name)}</h1></div>`
    : `<div class="head-t"><h1>${isRestricted(room) ? ic("lock") : ic("hash")}${esc(room.name)}</h1>${room.topic ? `<p class="topic">${esc(room.topic)}</p>` : ""}</div>`
  const tabs = room.type === "channel" ? `<div class="seg" role="tablist"><button role="tab" aria-selected="${S.tab === "messages"}" class="${S.tab === "messages" ? "on" : ""}" data-act="tab-room" data-tab="messages">Zprávy</button><button role="tab" aria-selected="${S.tab === "threads"}" class="${S.tab === "threads" ? "on" : ""}" data-act="tab-room" data-tab="threads">Vlákna</button></div>` : ""
  el.innerHTML = `${back}<div class="head-main">${title}</div>${tabs}
    <div class="head-btns">
      ${room.type === "channel" && canWrite() ? `<button class="icon-btn" data-act="new-thread" aria-label="Nové vlákno" title="Nové vlákno">${ic("threads")}</button>` : ""}
      ${Call.headBtn(S.rid)}
      <button class="icon-btn${pins ? " has" : ""}" data-act="pins" aria-label="Připnuté zprávy" title="Připnuté zprávy">${ic("pin")}</button>
      <button class="icon-btn" data-act="search" aria-label="Hledat ve zprávách" title="Hledat">${ic("search")}</button>
      <button class="icon-btn d-only${S.panel === "inbox" ? " on" : ""}" data-act="panel" data-panel="inbox" aria-label="Oznámení" title="Oznámení">${ic("bell")}${nIn ? `<b class="tb-badge">${nIn > 99 ? "99+" : nIn}</b>` : ""}</button>
      <button class="icon-btn d-only${S.panel === "members" ? " on" : ""}" data-act="panel" data-panel="members" aria-label="Členové" title="Členové">${ic("users")}</button>
      <button class="icon-btn" data-act="room-menu" aria-label="Další možnosti" title="Další možnosti">${ic("more")}</button>
    </div>`
  const cb = $("#call-banner"); if (cb) cb.innerHTML = Call.banner(S.rid)
}

// ── Seznam zpráv ────────────────────────────────────────────────────
let renderQ = 0
function renderMessages(keepScroll, first, older, stick) {
  cancelAnimationFrame(renderQ)
  renderQ = requestAnimationFrame(() => doRenderMessages(keepScroll, first, older, stick))
}
function emptyState(title, text, btn) {
  return `<div class="empty"><div class="empty-ic">${ic("chat")}</div><h2>${esc(title)}</h2><p>${esc(text)}</p>${btn || ""}</div>`
}
function doRenderMessages(keepScroll, first, older, stick) {
  const list = $("#list"); if (!list) return
  const room = S.rooms[S.rid]
  if (!S.rid) {
    list.innerHTML = emptyState("Vyberte kanál", S.ready.rooms && !channels().length ? "Zatím tu nejsou žádné kanály." : "Vlevo vyberte kanál nebo vlákno a můžete psát.")
    show($("#composer"), false); return
  }
  if (!room) { list.innerHTML = emptyState("Místnost nenalezena", "Odkaz může být zastaralý, nebo místnost byla smazána.", `<a class="btn" href="#/">Zpět na kanály</a>`); show($("#composer"), false); return }
  if (!canRead(room)) { list.innerHTML = emptyState("Nemáte přístup", "Do tohoto kanálu nemá vaše role přístup. Požádejte správce.", `<a class="btn" href="#/">Zpět na kanály</a>`); show($("#composer"), false); return }
  show($("#composer"), true)
  show($("#composer"), !(room.type === "channel" && S.tab === "threads"))
  if (room.type === "channel" && S.tab === "threads") { list.innerHTML = threadListHtml(room); return }
  if (!S.loaded) { list.innerHTML = `<div class="loading"><div class="spinner"></div></div>`; return }

  const prevH = list.scrollHeight, prevT = list.scrollTop, wasBottom = atBottom()
  const msgs = [...S.msgs.values()]
  let html = ""
  if (room.type === "thread" && room.starter) html += starterHtml(room)
  if (S.hasMore) html += `<div class="older"><button class="btn" data-act="older">Načíst starší zprávy</button></div>`
  else if (room.type === "channel") html += `<div class="start"><div class="start-ic">${ic("hash")}</div><h2>Začátek kanálu #${esc(room.name)}</h2>${room.topic ? `<p>${esc(room.topic)}</p>` : ""}</div>`
  lastMineId = [...msgs].reverse().find(x => x.uid === S.uid && !x.sys)?.id || null   // fajfky jen u poslední vlastní zprávy
  let prev = null, prevAny = null, dividerDone = !S.lastReadOpen
  for (const [i, m] of msgs.entries()) {
    if (m.sys && m.sys === "end" && prevAny?.sys === "end" && (m.ts || 0) - (prevAny.ts || 0) < 15e3) continue   // dva poslední odchozí zapsali konec hovoru oba
    if (!prevAny || !sameDay(prevAny.ts || 0, m.ts || 0)) html += `<div class="day" role="separator"><span>${esc(fmtDay(m.ts || Date.now()))}</span></div>`
    if (!dividerDone && !m.sys && (m.ts || 0) > S.lastReadOpen && m.uid !== S.uid) { html += `<div class="newline" id="newline" role="separator"><span>Nové zprávy</span></div>`; dividerDone = true; prev = null }
    html += msgHtml(m, prev, msgs[i + 1])
    prev = m.sys ? null : m; prevAny = m
  }
  if (!msgs.length && room.type === "thread") html += `<div class="start"><p>Zatím žádné zprávy. Napište první.</p></div>`
  list.innerHTML = html

  if (older) list.scrollTop = prevT + (list.scrollHeight - prevH)
  else if (first) {
    const target = S.jump && $("#m-" + CSS.escape(S.jump))
    const nl = $("#newline")
    if (target) { target.scrollIntoView({ block: "center" }); flash(target); S.jump = null }
    else if (nl) { nl.scrollIntoView({ block: "start" }); list.scrollTop = Math.max(0, list.scrollTop - 12) }
    else list.scrollTop = list.scrollHeight
  } else if (stick || wasBottom) list.scrollTop = list.scrollHeight
  else list.scrollTop = prevT
  renderJump()
}

function starterHtml(room) {
  const st = room.starter
  return `<button class="starter" data-act="open-ref" data-rid="${esc(st.rid)}" data-mid="${esc(st.mid)}">${ic("threads")}<span><b>Vlákno ke zprávě od ${esc(nameOf(st.u))}</b><small>${esc(st.s)}</small></span>${ic("chevron")}</button>`
}

const isCont = (m, prev) => !!(prev && !m.sys && !prev.sys && prev.uid === m.uid && (m.ts - prev.ts) < 5 * 60e3 && !m.replyTo && !m.ref && !m.mentions?.[S.uid] && sameDay(prev.ts, m.ts))
const SYS_TEXT = { start: () => "Hovor zahájen", end: () => "Hovor ukončen", join: m => `${nameOf(m.uid)} se připojil/a k hovoru`, leave: m => `${nameOf(m.uid)} se odpojil/a` }
const sysHtml = m => `<div class="sys-line" id="m-${esc(m.id)}" role="status">${esc(SYS_TEXT[m.sys]?.(m) || "Hovor")} ${esc(fmtTime(m.ts))}</div>`

function msgHtml(m, prev, next) {
  if (m.sys) return sysHtml(m)
  const mine = m.uid === S.uid
  const compact = isCont(m, prev), contNext = !!next && isCont(next, m)
  const mentioned = !mine && (m.mentions?.[S.uid] || Object.keys(m.mentions || {}).some(k => k[0] === "&" && textCtx().meInGroup(k.slice(1))))
  const rx = S.reactions[m.id] || {}
  const reactions = Object.entries(rx).filter(([, u]) => u && Object.keys(u).length)
    .map(([e, u]) => { const n = Object.keys(u).length, me = !!u[S.uid]; return `<button class="react${me ? " mine" : ""}" data-act="react" data-mid="${esc(m.id)}" data-e="${esc(e)}" aria-pressed="${me}" aria-label="Reakce ${esc(e)}: ${n}" title="${esc(Object.keys(u).map(firstName).join(", "))}"><span>${esc(e)}</span><b>${n}</b></button>` })
  const ths = roomsArr().filter(r => r.type === "thread" && r.starter?.mid === m.id && canRead(r))
  const imgs = imageUrls(m.text).map(u => `<a class="img-prev" href="${esc(u)}" target="_blank" rel="noopener noreferrer"><img src="${esc(u)}" alt="Obrázek z odkazu" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></a>`).join("")
  const bare = embedOnly(m.text) && !m.ref && !m.replyTo && !m.att && !m.gif && !m.st   // jen odkaz na video: samotné video bez bubliny
  const text = m.text && !bare ? `<div class="msg-text">${renderText(m.text, textCtx())}</div>` : ""
  const media = M.attHtml(m.att) + M.gifHtml(m.gif) + M.stickerHtml(m.st)
  const stickerOnly = !!m.st && !m.text && !m.att && !m.gif && !m.ref && !m.replyTo
  // jen obrázky nebo GIF bez textu, citace a odkazu: posílají se bez bubliny, jen se zaoblenými rohy
  const mediaOnly = bare || (!stickerOnly && !m.text && !m.ref && !m.replyTo && !m.st && !imgs && (!!m.gif || (M.attList(m.att).length > 0 && M.attList(m.att).every(a => M.kindOf(a) === "image"))))
  const orig = m.replyTo ? S.msgs.get(m.replyTo) : null
  const toMe = m.ru === S.uid, qName = toMe ? "vám" : nameOf(m.ru)
  const replyLine = m.replyTo ? `<div class="reply-line">${ic("reply")}<span>${mine ? (toMe ? "Odpovídáte sobě" : `Odpověď pro ${esc(nameOf(m.ru))}`) : (toMe ? "Odpověděl(a) vám" : `Odpověď pro ${esc(nameOf(m.ru))}`)}</span></div>` : ""
  const quote = m.replyTo ? `<button class="msg-quote${toMe ? " to-me" : ""}" data-act="jump" data-mid="${esc(m.replyTo)}" aria-label="Odpověď na zprávu od ${esc(nameOf(m.ru))}, přejít na původní zprávu"><span>${esc(orig ? msgPreview(orig, 140) : (m.rs || "Původní zpráva"))}</span></button>` : ""
  const pinned = S.pins[m.id] ? `<span class="pinned" title="Připnuto">${ic("pin")}</span>` : ""
  // pod bublinou: připnutí, „upraveno“ a u poslední vlastní zprávy skupiny fajfky (v bublině je jen zpráva)
  const lastMine = mine && m.id === lastMineId
  const meta = pinned || m.edited || lastMine ? `<div class="msg-meta">${pinned}${m.edited ? `<span class="edited">upraveno</span>` : ""}${lastMine ? ticksHtml(m) : ""}</div>` : ""
  const head = !mine && !compact ? `<div class="msg-head"><button class="msg-name plain" data-act="profile" data-uid="${esc(m.uid)}">${esc(nameOf(m.uid))}</button></div>` : ""
  return `<article class="msg${compact ? " compact cont-prev" : ""}${contNext ? " cont-next" : ""}${mine ? " mine" : ""}${stickerOnly ? " sticker-only" : ""}${mediaOnly ? " media-only" : ""}${mentioned ? " mentioned" : ""}${m.replyTo ? " has-reply" : ""}" id="m-${esc(m.id)}" data-mid="${esc(m.id)}" tabindex="0" aria-label="Zpráva od ${esc(nameOf(m.uid))}" title="${esc(fmtDay(m.ts))}, ${esc(fmtTime(m.ts))}">
    ${mine ? "" : `<div class="msg-av">${contNext ? "" : `<button class="plain" data-act="profile" data-uid="${esc(m.uid)}" aria-label="Profil: ${esc(nameOf(m.uid))}">${avatar(m.uid, "sm")}</button>`}</div>`}
    <div class="msg-main">
      ${head}${replyLine}${quote}
      <div class="bwrap${reactions.length ? " has-rx" : ""}">
        <div class="bubble">${text}${media}${imgs}${embedsHtml(m.text)}${m.ref ? refHtml(m.ref) : ""}</div>
        ${reactions.length ? `<div class="reacts">${reactions.join("")}</div>` : ""}
      </div>
      ${meta}
      ${ths.map(t => `<button class="thread-chip" data-act="open-room" data-rid="${esc(t.id)}">${ic("threads")}<b>${esc(t.name)}</b><span>${t.count || 0} ${plural(t.count || 0, "odpověď", "odpovědi", "odpovědí")}${t.lastAt ? " · " + esc(fmtRel(t.lastAt)) : ""}</span>${ic("chevron")}</button>`).join("")}
    </div>
    <div class="msg-peek" aria-hidden="true"><time>${esc(fmtTime(m.ts))}</time><span class="peek-info">${ic("info")}Info</span></div>
    <div class="msg-tools" role="toolbar" aria-label="Akce se zprávou">
      ${canWrite() ? `<button class="icon-btn sm" data-act="react-pick" data-mid="${esc(m.id)}" aria-label="Přidat reakci" title="Reakce">${ic("smile")}</button><button class="icon-btn sm" data-act="reply" data-mid="${esc(m.id)}" aria-label="Odpovědět" title="Odpovědět">${ic("reply")}</button>` : ""}
      <button class="icon-btn sm" data-act="msg-menu" data-mid="${esc(m.id)}" aria-label="Další akce" title="Další akce">${ic("more")}</button>
    </div>
  </article>`
}

function refHtml(ref) {
  if (ref.t === "room") {
    const r = S.rooms[ref.rid]
    return `<button class="refcard" data-act="open-ref" data-rid="${esc(ref.rid)}">${ic("threads")}<span><b>${esc(r?.name || ref.n || "Vlákno")}</b><small>${r?.type === "thread" ? `Vlákno · ${r.count || 0} ${plural(r.count || 0, "odpověď", "odpovědi", "odpovědí")}` : "Kanál"}</small></span>${ic("chevron")}</button>`
  }
  const room = S.rooms[ref.rid]
  const where = room ? (room.type === "channel" ? "#" + room.name : room.name) : ref.n
  return `<button class="refcard" data-act="open-ref" data-rid="${esc(ref.rid)}" data-mid="${esc(ref.mid || "")}">${ic("share")}<span><b>${esc(nameOf(ref.u))} <em>v ${esc(where || "místnosti")}</em></b><small>${esc(ref.s || "Zpráva")}</small></span>${ic("chevron")}</button>`
}

function threadListHtml(room) {
  const list = threadsOf(S.rid)
  const open = list.filter(t => !t.archived), done = list.filter(t => t.archived)
  const row = t => `<button class="thread-row${unreadRoom(t) ? " unread" : ""}" data-act="open-room" data-rid="${esc(t.id)}">
    <span class="tr-ic">${ic("threads")}</span>
    <span class="tr-main"><b>${esc(t.name)}</b><small>${esc(t.lastBy ? firstName(t.lastBy) + ": " : "")}${esc(t.lastS || "Bez zpráv")}</small></span>
    <span class="tr-meta"><span>${t.count || 0} ${plural(t.count || 0, "odpověď", "odpovědi", "odpovědí")}</span><small>${esc(fmtRel(t.lastAt))}</small></span></button>`
  if (!list.length) return emptyState("Zatím žádná vlákna", "Vlákno je samostatné téma. Založte ho tlačítkem nebo z libovolné zprávy.", canWrite() ? `<button class="btn primary" data-act="new-thread">Nové vlákno</button>` : "")
  return `<div class="tlist">${open.map(row).join("")}${done.length ? `<h3 class="sec2">Uzavřená</h3>${done.map(row).join("")}` : ""}</div>`
}

function flash(el) { el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 2200) }
let pinned = true   // seznam je u dna; načtené obrázky ho pak udrží dole, i když zvětší zprávy
function stickBottom() { const l = $("#list"); if (l) { l.scrollTop = l.scrollHeight; pinned = true } }

async function jumpTo(mid) {
  if (!S.msgs.has(mid)) { try { await loadUntil(mid, S.token) } catch {} ; await new Promise(r => { renderMessages(true); requestAnimationFrame(() => requestAnimationFrame(r)) }) }
  if (S.tab !== "messages") { S.tab = "messages"; renderHead(); doRenderMessages(true) }
  const el = $("#m-" + CSS.escape(mid))
  if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); flash(el) } else toast("Zpráva už neexistuje.")
}

// ── Psací pole ──────────────────────────────────────────────────────
let composedFor = null
function renderComposer(force) {
  const el = $("#composer"); if (!el) return
  const room = S.rooms[S.rid]
  if (!room || !canRead(room)) return
  if (!force && $("#msg-input") && composedFor === S.rid) return
  if ($("#msg-input") && composedFor === S.rid) saveDraft()
  composedFor = S.rid
  let banner = ""
  if (S.editing) banner = `<div class="banner">${ic("edit")}<span>Úprava zprávy</span><button class="icon-btn sm" data-act="cancel-banner" aria-label="Zrušit úpravu">${ic("close")}</button></div>`
  else if (S.replyTo) banner = `<div class="banner reply-banner"><span class="msg-quote"><b>Odpověď pro ${esc(S.replyTo.uid === S.uid ? "sebe" : nameOf(S.replyTo.uid))}</b><span>${esc(msgPreview(S.replyTo))}</span></span><button class="icon-btn sm" data-act="cancel-banner" aria-label="Zrušit odpověď">${ic("close")}</button></div>`
  if (!canWrite()) { el.innerHTML = `<div class="readonly">${ic("lock")}<span>${S.role === "GUEST" ? "Jako host můžete zprávy jen číst." : "Do této místnosti můžete zprávy jen číst."}</span></div>`; return }
  if (room.archived) {
    el.innerHTML = `<div class="readonly">${ic("archive")}<span>${room.type === "thread" ? "Vlákno je uzavřené." : "Kanál je v archivu."}</span>${(isMod() || room.createdBy === S.uid) ? `<button class="btn" data-act="reopen">Znovu otevřít</button>` : ""}</div>`; return
  }
  el.innerHTML = `${banner}<div class="tray hidden" id="tray" aria-live="polite"></div><div class="ac hidden" id="ac" role="listbox" aria-label="Návrhy"></div>
    <form class="comp" id="comp-form" autocomplete="off">
      <div class="fc-write"><textarea id="msg-input" rows="1" maxlength="${MAX_TEXT + 200}" placeholder="Napsat zprávu…" aria-label="${esc(room.type === "thread" ? "Zpráva do vlákna " + room.name : "Zpráva do #" + room.name)}" enterkeyhint="send"></textarea></div>
      <div class="fc-tools">
        ${S.editing ? "" : `<button type="button" class="icon-btn" data-act="camera" aria-label="Vyfotit" title="Vyfotit">${ic("camera")}</button>`}
        <button type="button" class="icon-btn" data-act="comp-emoji" aria-label="Vložit emoji" title="Vložit emoji">${ic("smile")}</button>
        ${S.editing ? "" : `<button type="button" class="icon-btn" data-act="photo" aria-label="Přiložit fotku" title="Přiložit fotku">${ic("image")}</button><button type="button" class="icon-btn" data-act="attach" aria-label="Přiložit soubor" title="Přiložit soubor">${ic("clip")}</button><button type="button" class="icon-btn" data-act="media-pick" aria-label="Samolepky a GIFy" title="Samolepky a GIFy">${ic("sticker")}</button><input type="file" id="file-in" multiple hidden>`}
      </div>
      <button type="submit" class="icon-btn send" id="btn-send" aria-label="Odeslat" title="Odeslat">${ic("send")}</button>
    </form>`
  const ta = $("#msg-input")
  ta.value = S.editing ? detokenize(S.editing.text) : (S.draft[S.rid] ?? "")
  autosize(ta)
  ta.addEventListener("input", onComposerInput)
  ta.addEventListener("keydown", onComposerKey)
  ta.addEventListener("blur", () => { saveDraft(); stopTyping() })
  $("#comp-form").addEventListener("submit", e => { e.preventDefault(); submitComposer() })
  const fin = $("#file-in"); if (fin) fin.addEventListener("change", () => { addFiles([...fin.files]); fin.value = "" })
  ta.addEventListener("paste", e => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length && !S.editing) { e.preventDefault(); addFiles(fs) } })
  renderTray()
  requestAnimationFrame(() => autosize(ta))   // až po rozložení: teprve pak je známa šířka pole
  if (S.editing || S.replyTo) ta.focus()
}
function saveDraft() { const ta = $("#msg-input"); if (ta && S.rid && !S.editing) { S.draft[S.rid] = ta.value } }
function autosize(ta) {
  const fit = () => { ta.style.height = "auto"; const h = ta.scrollHeight; ta.style.height = h ? Math.min(h, 180) + "px" : "" }   // bez rozložení (skryté) je scrollHeight 0: výšku nenastavovat
  fit()
  // pole pro zprávu: tlačítka vedle textu, dokud se text vejde na řádek (a zástupnému textu zbývá místo); jinak pod něj, a to platí, dokud pole není prázdné
  const box = ta.closest(".composer .comp"); if (!box) return
  if (!ta.value) {
    box.classList.remove("multi"); fit()
    if (ta.offsetParent && ta.clientWidth < placeholderWidth(ta) + 6) { box.classList.add("multi"); fit() }
    return
  }
  const cs = getComputedStyle(ta), one = (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3) + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
  if (!box.classList.contains("multi") && (ta.value.includes("\n") || ta.scrollHeight > one * 1.4)) { box.classList.add("multi"); fit() }
}

// ── Přílohy, samolepky a GIFy ───────────────────────────────────────
function addFiles(files) {
  if (!canWrite() || S.editing || !files.length) return
  const rid = S.rid, list = S.pend[rid] || (S.pend[rid] = [])
  for (const f of files) {
    if (list.length >= M.MAX_ATT) { toast(`Najednou lze přiložit nejvýše ${M.MAX_ATT} souborů.`); break }
    const item = { key: Math.random().toString(36).slice(2), name: f.name || "soubor", size: f.size, status: "up", previewUrl: /^image\//.test(f.type) ? URL.createObjectURL(f) : "" }
    list.push(item)
    uploadItem(rid, item, f)
  }
  renderTray()
}
async function uploadItem(rid, item, f) {
  try {
    const p = await M.prepareFile(f)
    item.name = p.name; item.size = p.blob.size
    if (p.blob.size > M.MAX_FILE) throw new Error(`Soubor je větší než ${M.MAX_FILE / 1048576} MB.`)
    const r = await M.upload(S.user, p.blob, { kind: "file", rid, name: p.name })
    item.file = { u: r.url, n: r.name, m: r.mime || "", s: r.size, w: p.w, h: p.h }
    item.status = "ok"
  } catch (e) { console.warn(e); item.status = "err"; item.err = e.message || "Nahrání se nezdařilo" }
  if (rid === S.rid && (S.pend[rid] || []).includes(item)) renderTray()
}
function clearPending(rid) { (S.pend[rid] || []).forEach(i => i.previewUrl && URL.revokeObjectURL(i.previewUrl)); delete S.pend[rid]; renderTray() }
function renderTray() {
  const el = $("#tray"); if (!el) return
  const list = S.pend[S.rid] || []
  show(el, list.length > 0)
  el.innerHTML = list.map(i => `<div class="tray-item ${i.status}">${i.previewUrl ? `<img src="${esc(i.previewUrl)}" alt="">` : `<span class="tray-ic">${ic("file")}</span>`}
    <span class="tray-name"><b>${esc(i.name)}</b><small>${i.status === "up" ? "Nahrávám…" : i.status === "err" ? esc(i.err) : esc(M.fmtSize(i.size))}</small></span>
    <button type="button" class="icon-btn sm" data-act="tray-del" data-k="${esc(i.key)}" aria-label="Odebrat ${esc(i.name)}">${ic("close")}</button></div>`).join("")
}

async function sendMedia(extra) {
  const reply = S.replyTo
  const ok = await sendMessage("", { ...extra, replyTo: reply })
  if (!ok) return
  if (reply) { S.replyTo = null; renderComposer(true) }
  stickBottom()
}

let picker = null
function openMediaPicker(anchor) {
  if (!canWrite() || S.editing) return
  const body = `<div class="mp"><div class="mp-tabs" role="tablist"><button type="button" role="tab" class="mp-tab on" data-tab="st" aria-selected="true">Samolepky</button><button type="button" role="tab" class="mp-tab" data-tab="gif" aria-selected="false">GIF</button></div><div class="mp-body"></div><input type="file" accept="image/*" id="mp-file" hidden></div>`
  let host, close
  if (!isDesktop()) { host = openModal({ title: "Samolepky a GIFy", kind: "sheet-menu mp-sheet", body, onClose: () => { picker = null } }); close = () => closeModal(host) }
  else {
    const root = $("#pop-root"); root.innerHTML = `<div class="pop-bg" data-act="close-pop"></div><div class="pop media" role="dialog" aria-label="Samolepky a GIFy">${body}</div>`; root.classList.add("on")
    host = $(".pop", root); close = closePop
  }
  picker = { host, close, tab: "st", gif: { q: "", items: [], offset: 0, loading: false, err: "", done: false, tok: 0 } }
  renderPicker()
  if (isDesktop()) {   // umístit až po vykreslení obsahu, jinak se výška odhadne špatně a okno přeteče pod okraj
    const r = anchor.getBoundingClientRect(), w = host.offsetWidth, h = host.offsetHeight
    host.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + "px"
    host.style.top = Math.max(8, r.top - h - 6 >= 8 ? r.top - h - 6 : Math.min(r.bottom + 6, innerHeight - h - 8)) + "px"
  }
  host.addEventListener("click", onPickerClick)
  host.addEventListener("input", e => { if (e.target.id === "mp-q") { picker.gif.q = e.target.value; debouncedGif() } })
  $("#mp-file", host).addEventListener("change", e => { const f = e.target.files[0]; e.target.value = ""; if (f) addSticker(f) })
}
const debouncedGif = debounce(() => loadGifs(true), 350)
const pickerAlive = () => picker && document.body.contains(picker.host)
function refreshPicker() { if (pickerAlive() && picker.tab === "st") renderPicker() }

function renderPicker() {
  const body = $(".mp-body", picker.host)
  $$(".mp-tab", picker.host).forEach(b => { const on = b.dataset.tab === picker.tab; b.classList.toggle("on", on); b.setAttribute("aria-selected", on) })
  if (picker.tab === "st") {
    const own = Object.entries(S.stickers).map(([id, v]) => ({ id, ...v })).sort((a, b) => (b.ts || 0) - (a.ts || 0))
    body.innerHTML = `<h3 class="sec2">Naše samolepky</h3><div class="mp-grid st"><button type="button" class="mp-add" data-act="mp-add" aria-label="Přidat vlastní samolepku" title="Přidat vlastní samolepku">${ic("plus")}</button>
      ${own.map(x => `<span class="mp-cell"><button type="button" class="mp-st" data-u="${esc(x.u)}" data-w="${x.w}" data-h="${x.h}" aria-label="Samolepka${x.n ? " " + esc(x.n) : ""}"><img src="${esc(x.u)}" alt="" loading="lazy"></button>${x.uid === S.uid || isMod() ? `<button type="button" class="mp-del icon-btn sm" data-id="${esc(x.id)}" aria-label="Smazat samolepku">${ic("close")}</button>` : ""}</span>`).join("")}</div>
      ${own.length ? "" : `<p class="mp-hint">Zatím tu nic není. Přidejte obrázek tlačítkem +; uvidí ho všichni členové.</p>`}
      ${M.STICKER_PACKS.map(p => `<h3 class="sec2">${esc(p.label)}</h3><div class="mp-grid e">${p.items.map(e => `<button type="button" class="mp-e" data-e="${esc(e)}" aria-label="${esc(e)}">${esc(e)}</button>`).join("")}</div>`).join("")}`
  } else {
    const g = picker.gif
    body.innerHTML = `<label class="fld mp-q"><input id="mp-q" type="search" placeholder="Hledat GIF" value="${esc(g.q)}" aria-label="Hledat GIF" autocomplete="off"></label>
      ${g.err ? `<p class="mp-hint">${esc(g.err)}</p>` : ""}
      <div class="mp-grid g">${g.items.map(x => `<button type="button" class="mp-gif" data-u="${esc(x.u)}" data-p="${esc(x.p)}" data-w="${x.w}" data-h="${x.h}" data-t="${esc(x.t)}" aria-label="${esc(x.t || "GIF")}"><img src="${esc(x.p)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join("")}</div>
      ${g.loading ? `<p class="mp-hint">Načítám…</p>` : ""}
      ${!g.loading && !g.err && !g.items.length ? `<p class="mp-hint">Nic nenalezeno.</p>` : ""}
      ${!g.loading && !g.done && g.items.length ? `<button type="button" class="btn sm mp-more" data-act="mp-more">Další</button>` : ""}
      <p class="mp-credit">Powered by GIPHY. Vlastní GIF můžete poslat i jako přílohu.</p>`
  }
}

async function loadGifs(reset) {
  const g = picker.gif
  if (reset) Object.assign(g, { items: [], offset: 0, done: false, err: "" })
  if (g.loading && !reset) return
  const tok = ++g.tok; g.loading = true
  const q = $("#mp-q", picker.host), had = q && document.activeElement === q
  renderPicker(); if (had) { const n = $("#mp-q", picker.host); n.focus(); n.setSelectionRange(n.value.length, n.value.length) }
  try {
    const items = await M.searchGifs(S.user, g.q.trim(), g.offset)
    if (!pickerAlive() || tok !== g.tok) return
    g.items.push(...items); g.offset += items.length; g.done = items.length < 24
  } catch (e) {
    if (!pickerAlive() || tok !== g.tok) return
    g.err = e.status === 503 ? "GIFy zatím nejsou zapnuté. Správce musí doplnit klíč Giphy." : (e.message || "GIFy se nepodařilo načíst.")
  }
  g.loading = false
  const had2 = $("#mp-q", picker.host) && document.activeElement === $("#mp-q", picker.host)
  renderPicker(); if (had2) { const n = $("#mp-q", picker.host); n.focus(); n.setSelectionRange(n.value.length, n.value.length) }
}

async function addSticker(file) {
  const btn = $(".mp-add", picker?.host); if (btn) btn.disabled = true
  try {
    const p = await M.prepareSticker(file)
    const r = await M.upload(S.user, p.blob, { kind: "sticker", name: p.name })
    await F.set(R("stickers/" + r.id), { uid: S.uid, u: r.url, w: p.w, h: p.h, ts: F.serverTimestamp(), n: clip(p.name.replace(/\.[^.]+$/, ""), 40) })
    toast("Samolepka přidána")
  } catch (e) { toast(e.message || "Samolepku se nepodařilo přidat") }
  if (btn) btn.disabled = false
}

function onPickerClick(e) {
  const t = e.target
  const tab = t.closest(".mp-tab")
  if (tab) { picker.tab = tab.dataset.tab; renderPicker(); if (picker.tab === "gif" && !picker.gif.items.length && !picker.gif.err) loadGifs(true); return }
  const del = t.closest(".mp-del")
  if (del) { confirmDialog("Smazat samolepku?", "Zmizí z knihovny; ve starých zprávách se přestane zobrazovat.", "Smazat", true).then(ok => ok && F.remove(R("stickers/" + del.dataset.id)).catch(err => fail(err, "Smazání se nepodařilo"))); return }
  if (t.closest(".mp-add")) return $("#mp-file", picker.host).click()
  if (t.closest(".mp-more")) return loadGifs(false)
  const e1 = t.closest(".mp-e"), s1 = t.closest(".mp-st"), g1 = t.closest(".mp-gif")
  let extra = null
  if (e1) extra = { st: { e: e1.dataset.e } }
  else if (s1) extra = { st: { u: s1.dataset.u, w: +s1.dataset.w, h: +s1.dataset.h } }
  else if (g1) extra = { gif: { u: g1.dataset.u, p: g1.dataset.p, w: +g1.dataset.w, h: +g1.dataset.h, ...(g1.dataset.t ? { t: g1.dataset.t } : {}) } }
  if (!extra) return
  picker.close(); picker = null
  sendMedia(extra)
}

// Swipe doleva na telefonu ukáže čas a po puštění (přetažení aspoň o SWIPE_OPEN) rovnou otevře informace o zprávě (kdo ji dostal a viděl a kdy)
const PEEK = 96, SWIPE_OPEN = 64
{
  const list = $("#list"); let sw = null, swallow = 0
  list.addEventListener("pointerdown", e => {
    if (e.pointerType !== "touch") return
    const art = e.target.closest(".msg")
    sw = art && !e.target.closest("a, button, textarea, input, audio, video, .msg-peek") ? { art, x0: e.clientX, y0: e.clientY, id: e.pointerId, on: false } : null
  })
  list.addEventListener("pointermove", e => {
    if (!sw || e.pointerId !== sw.id) return
    const dx = e.clientX - sw.x0, dy = e.clientY - sw.y0
    if (!sw.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw = null; return }
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.4) { sw.on = true; sw.art.classList.add("swiping"); try { list.setPointerCapture(e.pointerId) } catch {} } else return
    }
    sw.art.style.setProperty("--sw", Math.max(-PEEK, Math.min(0, dx)) + "px")
  })
  const end = e => {
    if (!sw || e.pointerId !== sw.id) return
    const s = sw; sw = null
    if (!s.on) return
    swallow = Date.now() + 350
    const dx = e.clientX - s.x0
    s.art.classList.remove("swiping"); s.art.style.removeProperty("--sw")
    if (e.type !== "pointercancel" && dx <= -SWIPE_OPEN) msgInfo(s.art.dataset.mid)
  }
  list.addEventListener("pointerup", end); list.addEventListener("pointercancel", end)
  list.addEventListener("click", e => { if (Date.now() < swallow) { e.stopPropagation(); e.preventDefault() } }, true)
}

// přetažení souborů do konverzace
{
  const main = $("#main"), hasFiles = e => [...(e.dataTransfer?.types || [])].includes("Files")
  main.addEventListener("dragover", e => { if (hasFiles(e) && canWrite()) { e.preventDefault(); main.classList.add("drop-on") } })
  main.addEventListener("dragleave", e => { if (!main.contains(e.relatedTarget)) main.classList.remove("drop-on") })
  main.addEventListener("drop", e => { main.classList.remove("drop-on"); if (hasFiles(e)) { e.preventDefault(); addFiles([...e.dataTransfer.files]) } })
}

// ── Návrhy po @ a # ─────────────────────────────────────────────────
let acItems = [], acIdx = 0, acRange = null
function onComposerInput(e) {
  const ta = e.target
  autosize(ta)
  if (ta.value.trim()) sendTyping()
  const upto = ta.value.slice(0, ta.selectionStart)
  const m = upto.match(/(^|\s)([@#])([^\s@#]{0,30})$/)
  if (!m) return closeAc()
  const q = fold(m[3]), kind = m[2]
  acRange = [ta.selectionStart - m[3].length - 1, ta.selectionStart]
  const room = S.rooms[S.rid]
  if (kind === "@") {
    const groups = GROUPS.filter(g => (!g.lead || isMod() || S.role === "ART") && fold(g.label).includes(q)).map(g => ({ label: "@" + g.label, token: `<@&${g.key}>`, sub: g.key === "all" ? "Upozorní všechny s přístupem" : "Skupina", icon: "users" }))
    const people = Object.keys(S.users).filter(u => u !== S.uid && memberOfUid(u) && canSee(u, room) && fold(nameOf(u)).includes(q)).slice(0, 8)
      .map(u => ({ label: "@" + nameOf(u), token: `<@${u}>`, sub: memberOfUid(u).voice || ROLE_CS[roleOf(u)], uid: u }))
    acItems = [...people, ...groups].slice(0, 8)
  } else {
    acItems = channels().concat(roomsArr().filter(r => r.type === "thread" && canRead(r) && !r.archived)).filter(r => fold(r.name).includes(q)).slice(0, 8)
      .map(r => ({ label: "#" + r.name, token: `<#${r.id}>`, sub: r.type === "thread" ? "Vlákno" : "Kanál", icon: r.type === "thread" ? "threads" : "hash" }))
  }
  acIdx = 0
  renderAc()
}
const canSee = (uid, room) => { const m = memberOfUid(uid); return !!m && !!levelFor(uid, m.role, room) }
function renderAc() {
  const el = $("#ac"); if (!el) return
  if (!acItems.length) return closeAc()
  show(el, true)
  el.innerHTML = acItems.map((it, i) => `<button type="button" role="option" class="ac-item${i === acIdx ? " on" : ""}" data-act="ac-pick" data-i="${i}" aria-selected="${i === acIdx}">${it.uid ? avatar(it.uid, "sm") : `<span class="ac-ic">${ic(it.icon)}</span>`}<span><b>${esc(it.label)}</b><small>${esc(it.sub || "")}</small></span></button>`).join("")
}
function closeAc() { acItems = []; const el = $("#ac"); if (el) show(el, false) }
function pickAc(i) {
  const it = acItems[i], ta = $("#msg-input"); if (!it || !ta || !acRange) return
  S.labels.set(it.label, it.token)
  ta.value = ta.value.slice(0, acRange[0]) + it.label + " " + ta.value.slice(acRange[1])
  const pos = acRange[0] + it.label.length + 1
  ta.setSelectionRange(pos, pos); ta.focus(); closeAc(); autosize(ta)
}
function onComposerKey(e) {
  if (acItems.length && !$("#ac").classList.contains("hidden")) {
    if (e.key === "ArrowDown") { e.preventDefault(); acIdx = (acIdx + 1) % acItems.length; return renderAc() }
    if (e.key === "ArrowUp") { e.preventDefault(); acIdx = (acIdx - 1 + acItems.length) % acItems.length; return renderAc() }
    if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); return pickAc(acIdx) }
    if (e.key === "Escape") { e.preventDefault(); return closeAc() }
  }
  if (e.key === "Escape") { if (S.editing) cancelEdit(); else if (S.replyTo) { S.replyTo = null; renderComposer(true) } }
  if (e.key === "ArrowUp" && !e.target.value) { const mine = [...S.msgs.values()].reverse().find(m => m.uid === S.uid && !m.sys); if (mine) { e.preventDefault(); startEdit(mine) } }
  if (e.key === "Enter" && !e.shiftKey && !isTouch()) { e.preventDefault(); submitComposer() }
}

// ── Oznámení a členové ──────────────────────────────────────────────
function noticeHtml(n, fresh) {
  const body = `<span class="nt-ic nt-${esc(n.kind)}">${ic(NOTICE_IC[n.kind] || "bell")}</span><span class="inb-t"><span class="nt-h"><b>${esc(n.title || "Oznámení")}</b><i class="nt-src">10base</i>${n.src === "backfill" ? '<i class="nt-src back" title="Složeno zpětně z dat 10base">zpětně</i>' : ""}</span><span class="nt-text">${renderText(n.text.replace(/^- /gm, "• "), {})}</span><small class="when">${esc([n.by, fmtRel(n.ts)].filter(Boolean).join(" · "))}</small></span>${n.aid ? ic("chevron") : ""}`
  return n.aid ? `<div class="inb nt${fresh ? " unread" : ""}" role="button" tabindex="0" data-act="open-ref" data-aid="${esc(n.aid)}">${body}</div>` : `<div class="inb nt${fresh ? " unread" : ""}">${body}</div>`
}
// otevřená záložka Oznámení označí nová oznámení z 10base za přečtená; v seznamu zůstanou zvýrazněná, dokud záložku neopustíte
function markNotices() {
  if (S.panel !== "inbox" || Feed.active || S.rid && !isDesktop() || document.visibilityState !== "visible" || !unreadNotices()) return
  S.noticeHi = noticeReadAt()
  F.set(R(`reads/${S.uid}/notices`), F.serverTimestamp()).catch(() => {})
}
function renderInbox() {
  const el = $("#panel-inbox"); if (!el) return
  if (S.panel !== "inbox") S.noticeHi = null
  markNotices()
  const hi = S.noticeHi ?? Infinity
  const f = S.inboxFilter, mine = f === "10base" ? [] : inboxArr(), news = f === "me" ? [] : noticeArr()
  const items = [...mine.map(n => ({ ts: n.ts || 0, html: `<button class="inb${n.read ? "" : " unread"}" data-act="open-ref" data-rid="${esc(n.rid)}" data-mid="${esc(n.mid || "")}" data-aid="${esc(n.aid || "")}" data-pid="${esc(n.pid || "")}" data-nid="${esc(n.id)}">
      ${avatar(n.from)}<span class="inb-t"><span><b>${esc(nameOf(n.from))}</b> ${esc(NOTIF_KIND[n.kind] || "vám napsal/a")} <em>${esc(n.rn || "")}</em></span><small>${esc(n.s || "")}</small><small class="when">${esc(fmtRel(n.ts))}</small></span>${n.read ? "" : '<span class="dot"></span>'}</button>` })),
    ...news.map(n => ({ ts: n.ts || 0, html: noticeHtml(n, isFreshNotice(n, hi)) }))].sort((a, b) => b.ts - a.ts)
  const FILTERS = [["all", "Vše"], ["me", "Pro mě"], ["10base", "10base"]]
  el.innerHTML = mHead("Oznámení") + `<header class="panel-head"><h2>Oznámení</h2>${mine.some(n => !n.read) ? `<button class="btn sm" data-act="read-all">Označit vše jako přečtené</button>` : ""}</header>
    <div class="seg wide inbox-seg" role="radiogroup" aria-label="Zobrazit">${FILTERS.map(([k, l]) => `<button role="radio" aria-checked="${f === k}" class="${f === k ? "on" : ""}" data-act="inbox-filter" data-f="${k}">${l}</button>`).join("")}</div>` +
    (items.length ? `<div class="inbox">${items.map(x => x.html).join("")}</div>`
      : emptyState("Žádná oznámení", f === "10base" ? "Tady uvidíte, co 10base oznamuje: nové akce, změny, zrušení, doplněný program a dopravu." : "Tady uvidíte zmínky, odpovědi na vaše zprávy a novinky ve sledovaných vláknech."))
}

function renderMembers() {
  const el = $("#panel-members"); if (!el) return
  const chat = S.members.filter(m => m.name).map(m => ({ m, uid: Object.keys(S.users).find(u => S.users[u].email === m.email) }))
  const group = (title, arr) => arr.length ? `<h3 class="sec2">${esc(title)} (${arr.length})</h3>` + arr.map(({ m, uid }) => `<button class="person${uid ? "" : " off"}" ${uid ? `data-act="profile" data-uid="${esc(uid)}"` : "disabled"}>
      <span class="av-wrap">${uid ? avatar(uid) : `<span class="av" style="--h:${avatarHue(m.email)}"><b>${esc(initials(m.name))}</b></span>`}${uid && isOnline(uid) ? '<i class="on-dot" aria-label="Online"></i>' : ""}</span>
      <span class="p-t"><b>${esc(m.name)}</b><small>${esc([m.voice, ROLE_CS[m.role]].filter(Boolean).join(" · "))}${uid ? "" : " · chat zatím neotevřel/a"}</small></span></button>`).join("") : ""
  const online = chat.filter(x => x.uid && isOnline(x.uid)), rest = chat.filter(x => !(x.uid && isOnline(x.uid))).sort((a, b) => (b.uid ? 1 : 0) - (a.uid ? 1 : 0) || a.m.name.localeCompare(b.m.name, "cs"))
  el.innerHTML = mHead("Členové") + `<header class="panel-head"><h2>Členové</h2></header><div class="people">${group("Online", online)}${group("Offline", rest)}</div>`
}

function updateTitle() {
  const n = unreadAll()
  const un = roomsArr().filter(unreadRoom).length
  document.title = (n ? `(${n}) ` : (un ? "• " : "")) + "10chat"
  if (navigator.setAppBadge) { n ? navigator.setAppBadge(n).catch(() => {}) : navigator.clearAppBadge?.().catch(() => {}) }
}

// ═══════════════════════════════════════════════════════════════════
// Okna, nabídky, potvrzení
// ═══════════════════════════════════════════════════════════════════
let modalStack = []
function openModal({ title, body, actions = "", kind = "", onOpen, onClose }) {
  const root = $("#modal-root")
  const el = document.createElement("div")
  el.className = "modal " + kind
  el.innerHTML = `<div class="modal-backdrop" data-act="close-modal"></div>
    <div class="modal-card" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn close" data-act="close-modal" aria-label="Zavřít">${ic("close")}</button></header>
      <div class="modal-body">${body}</div>${actions ? `<footer class="modal-foot">${actions}</footer>` : ""}
    </div>`
  root.appendChild(el)
  const entry = { el, onClose }
  modalStack.push(entry)
  requestAnimationFrame(() => el.classList.add("in"))
  onOpen?.(el)
  const focus = $("[autofocus], input, textarea", el); focus?.focus()
  return el
}
function closeModal(el) {
  const entry = el ? modalStack.find(m => m.el === el) : modalStack[modalStack.length - 1]
  if (!entry) return
  modalStack = modalStack.filter(m => m !== entry)
  entry.el.classList.remove("in"); entry.el.classList.add("out")
  setTimeout(() => entry.el.remove(), 240)
  entry.onClose?.()
}
function confirmDialog(title, text, ok = "OK", danger = false) {
  return new Promise(res => {
    let done = false
    const el = openModal({ title, kind: "small", body: `<p class="lead">${esc(text)}</p>`, actions: `<button class="btn" data-act="close-modal">Zrušit</button><button class="btn ${danger ? "danger" : "primary"}" data-act="confirm-ok">${esc(ok)}</button>`, onClose: () => { if (!done) res(false) } })
    el.querySelector('[data-act="confirm-ok"]').addEventListener("click", () => { done = true; res(true); closeModal(el) })
  })
}

function closePop() { const r = $("#pop-root"); r.innerHTML = ""; r.classList.remove("on"); $$("[data-act=profile-menu]").forEach(b => b.setAttribute("aria-expanded", "false")) }
function openMenu(anchor, items, { title = "Akce", head = "" } = {}) {
  const html = items.filter(Boolean).map(it => it.sep ? '<hr>' : `<button class="menu-item${it.danger ? " danger" : ""}" data-act="menu-do" data-do="${it.id}">${ic(it.icon)}<span>${esc(it.label)}</span></button>`).join("")
  const run = id => { const it = items.find(i => i && i.id === id); it?.run() }
  if (!isDesktop()) {
    const el = openModal({ title, kind: "sheet-menu", body: `${head}<div class="menu">${html}</div>` })
    el.addEventListener("click", e => { const b = e.target.closest("[data-do]"); if (b) { closeModal(el); setTimeout(() => run(b.dataset.do), 120) } })
    return
  }
  const root = $("#pop-root"); root.innerHTML = `<div class="pop-bg" data-act="close-pop"></div><div class="pop menu" role="menu">${head}${html}</div>`; root.classList.add("on")
  const pop = $(".pop", root), r = anchor.getBoundingClientRect()
  const w = pop.offsetWidth, h = pop.offsetHeight
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + "px"
  pop.style.top = (r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + "px"
  pop.addEventListener("click", e => { const b = e.target.closest("[data-do]"); if (b) { closePop(); run(b.dataset.do) } })
}

function openEmojiPicker(anchor, mid, cb, title = "Reakce") {
  const grid = [...QUICK_EMOJI, ...MORE_EMOJI]
  const html = `<div class="emoji-grid">${grid.map(e => `<button class="emo" data-e="${e}" aria-label="${e}">${e}</button>`).join("")}</div>`
  const done = e => { if (e) (cb || (x => toggleReaction(mid, x)))(e) }
  if (!isDesktop()) {
    const el = openModal({ title, kind: "sheet-menu", body: html })
    el.addEventListener("click", ev => { const b = ev.target.closest(".emo"); if (b) { closeModal(el); done(b.dataset.e) } })
    return
  }
  const root = $("#pop-root"); root.innerHTML = `<div class="pop-bg" data-act="close-pop"></div><div class="pop emoji" role="dialog" aria-label="${title}">${html}</div>`; root.classList.add("on")
  const pop = $(".pop", root), r = anchor.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + "px"
  pop.style.top = (r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + "px"
  pop.addEventListener("click", ev => { const b = ev.target.closest(".emo"); if (b) { closePop(); done(b.dataset.e) } })
}

// ── Nabídky a okna konkrétních věcí ─────────────────────────────────
function msgMenu(anchor, m) {
  const mine = m.uid === S.uid
  const room = S.rooms[S.rid]
  const head = canWrite() ? `<div class="quick-react">${QUICK_EMOJI.map(e => `<button class="emo" data-act="quick-react" data-mid="${esc(m.id)}" data-e="${e}" aria-label="${e}">${e}</button>`).join("")}</div>` : ""
  openMenu(anchor, [
    canWrite() && { id: "reply", icon: "reply", label: "Odpovědět", run: () => startReply(m) },
    canWrite() && room.type === "channel" && { id: "thread", icon: "threads", label: "Vytvořit vlákno z této zprávy", run: () => threadDialog(m) },
    canWrite() && { id: "share", icon: "share", label: "Sdílet do jiného kanálu nebo vlákna…", run: () => shareDialog(refForMessage(m), "Sdílet zprávu") },
    { id: "info", icon: "ticks", label: "Informace o zprávě", run: () => msgInfo(m.id) },
    { id: "link", icon: "link", label: "Kopírovat odkaz na zprávu", run: async () => toast(await copyText(roomLink(S.rid, m.id)) ? "Odkaz zkopírován" : "Kopírování se nepovedlo") },
    { id: "copy", icon: "copy", label: "Kopírovat text", run: async () => toast(await copyText(snippet(m.text, 4000) || M.mediaLabel(m)) ? "Text zkopírován" : "Kopírování se nepovedlo") },
    (isMod() || room.createdBy === S.uid) && { id: "pin", icon: "pin", label: S.pins[m.id] ? "Odepnout" : "Připnout", run: () => togglePin(m) },
    mine && canWrite() && { sep: true },
    mine && canWrite() && !m.st && !m.gif && { id: "edit", icon: "edit", label: "Upravit", run: () => startEdit(m) },
    (mine || isMod()) && { id: "del", icon: "trash", label: "Smazat", danger: true, run: () => deleteMessage(m) }
  ].map(x => x || null), { title: "Zpráva", head })
}
function startReply(m) { S.replyTo = m; S.editing = null; renderComposer(true); $("#msg-input")?.focus() }

function roomMenu(anchor) {
  const room = S.rooms[S.rid]; if (!room) return
  const own = isMod() || room.createdBy === S.uid
  openMenu(anchor, [
    { id: "link", icon: "link", label: "Kopírovat odkaz", run: async () => toast(await copyText(roomLink(S.rid)) ? "Odkaz zkopírován" : "Kopírování se nepovedlo") },
    canWrite() && { id: "share", icon: "share", label: room.type === "thread" ? "Sdílet vlákno do jiného místa…" : "Sdílet kanál…", run: () => shareDialog(refForRoom(S.rid), "Sdílet odkaz") },
    room.type === "thread" && canWrite() && { id: "follow", icon: "bell", label: S.follows[S.rid] ? "Přestat sledovat vlákno" : "Sledovat vlákno", run: () => toggleFollow(S.rid) },
    { id: "mute", icon: muted(S.rid) ? "bell" : "bellOff", label: muted(S.rid) ? "Zrušit ztlumení" : "Ztlumit místnost", run: () => toggleMute(S.rid) },
    Call.canSchedule(room) && { id: "sched", icon: "calendar", label: "Naplánovat hovor…", run: () => Call.schedule(S.rid) },
    own && { sep: true },
    room.type === "channel" && isMod() && { id: "edit", icon: "edit", label: "Upravit kanál a přístup", run: () => channelDialog(room, S.rid) },
    room.type === "thread" && own && { id: "rename", icon: "edit", label: "Přejmenovat vlákno", run: () => renameDialog(S.rid) },
    room.type === "thread" && own && { id: "access", icon: "lock", label: "Přístup k vláknu", run: () => threadAccessDialog(room, S.rid) },
    own && { id: "archive", icon: "archive", label: room.archived ? "Znovu otevřít" : (room.type === "thread" ? "Uzavřít vlákno" : "Archivovat kanál"), run: () => setArchived(S.rid, !room.archived) },
    own && { id: "delete", icon: "trash", label: room.type === "thread" ? "Smazat vlákno" : "Smazat kanál", danger: true, run: () => deleteRoom(S.rid) }
  ].map(x => x || null), { title: roomTitle(room) })
}
async function setArchived(rid, v) { try { await F.set(R(`rooms/${rid}/archived`), v ? true : null); toast(v ? "Uzavřeno" : "Znovu otevřeno") } catch (e) { fail(e) } }

function renameDialog(rid) {
  const room = S.rooms[rid]
  const el = openModal({ title: "Přejmenovat vlákno", kind: "small", body: `<label class="fld"><span>Název</span><input id="f-name" maxlength="60" value="${esc(room.name)}" autofocus></label>`, actions: `<button class="btn" data-act="close-modal">Zrušit</button><button class="btn primary" id="f-ok">Uložit</button>` })
  $("#f-ok", el).onclick = async () => { const v = $("#f-name", el).value.trim(); if (!v) return; try { await F.set(R(`rooms/${rid}/name`), clip(v, 60)); closeModal(el) } catch (e) { fail(e) } }
}

function threadDialog(from) {
  const cid = S.rooms[S.rid].type === "channel" ? S.rid : S.rooms[S.rid].cid
  const el = openModal({
    title: "Nové vlákno", body: `${from ? `<div class="quote-box">${ic("reply")}<span><b>${esc(nameOf(from.uid))}</b> ${esc(snippet(from.text, 140))}</span></div>` : ""}
    <label class="fld"><span>Název vlákna</span><input id="f-title" maxlength="60" placeholder="O čem se budete bavit?" value="${esc(from ? snippet(from.text, 50) : "")}" autofocus></label>
    ${from ? "" : `<label class="fld"><span>První zpráva (nepovinná)</span><textarea id="f-first" rows="3" maxlength="${MAX_TEXT}" placeholder="Napište úvod do tématu"></textarea></label>`}
    <label class="chk"><input type="checkbox" id="f-own"><span>Nastavit, kdo vlákno uvidí a kdo v něm může psát</span></label>
    <fieldset class="fld acc hidden" id="acc-wrap"><legend>Kdo vlákno vidí a píše</legend><div id="acc-box"></div></fieldset>`,
    actions: `<button class="btn" data-act="close-modal">Zrušit</button><button class="btn primary" id="f-ok">Vytvořit vlákno</button>`
  })
  const acc = accState(S.rooms[cid]); acc.uacc[S.uid] = "w"   // zakladatel v nově omezeném vláknu vždy vidí a píše
  mountAccess($("#acc-box", el), acc)
  $("#f-own", el).onchange = () => show($("#acc-wrap", el), $("#f-own", el).checked)
  $("#f-ok", el).onclick = async () => {
    const title = $("#f-title", el).value.trim(); if (!title) return $("#f-title", el).focus()
    $("#f-ok", el).disabled = true
    const key = await createThread({ cid, title, first: $("#f-first", el)?.value || "", from, access: $("#f-own", el).checked ? acc : null })
    if (key) { closeModal(el); setHash("#/" + key) } else $("#f-ok", el).disabled = false
  }
}

function shareDialog(ref, title) {
  const rooms = channels().filter(c => !c.archived).flatMap(c => [c, ...threadsOf(c.id).filter(t => !t.archived)])
  const el = openModal({
    title, body: `<div class="quote-box">${ic("share")}<span>${ref.t === "room" ? `<b>${esc(ref.n)}</b>` : `<b>${esc(nameOf(ref.u))}</b> ${esc(ref.s)}`}</span></div>
    <label class="fld"><span>Kam to poslat</span><input id="f-find" placeholder="Hledat kanál nebo vlákno" autofocus></label>
    <div class="pick" id="f-list" role="listbox"></div>
    <label class="fld"><span>Doprovodná zpráva (nepovinná)</span><input id="f-note" maxlength="500" placeholder="Např. koukněte na tohle"></label>`,
    actions: `<button class="btn" data-act="close-modal">Zrušit</button><button class="btn primary" id="f-ok" disabled>Odeslat</button>`
  })
  let sel = null
  const draw = () => {
    const q = fold($("#f-find", el).value)
    $("#f-list", el).innerHTML = rooms.filter(r => fold(r.name).includes(q)).slice(0, 40).map(r => `<button class="pick-row${sel === r.id ? " on" : ""}" role="option" aria-selected="${sel === r.id}" data-rid="${esc(r.id)}">${ic(r.type === "thread" ? "threads" : "hash")}<span>${esc(r.name)}${r.type === "thread" ? `<small>v #${esc(S.rooms[r.cid]?.name || "")}</small>` : ""}</span>${sel === r.id ? ic("check") : ""}</button>`).join("") || `<p class="muted pad">Nic nenalezeno.</p>`
  }
  draw()
  $("#f-find", el).addEventListener("input", draw)
  $("#f-list", el).addEventListener("click", e => { const b = e.target.closest("[data-rid]"); if (b) { sel = b.dataset.rid; $("#f-ok", el).disabled = false; draw() } })
  $("#f-ok", el).onclick = async () => { $("#f-ok", el).disabled = true; if (await shareTo(sel, ref, $("#f-note", el).value)) closeModal(el); else $("#f-ok", el).disabled = false }
}

// ── Přístup do kanálů a vláken ──────────────────────────────────────
// Role (vestavěné i vlastní) dostávají úroveň "Nevidí" / "Jen čtení" / "Čtení a psaní", osoby mohou mít výjimku (včetně "Nevidí").
// Vlastní role se při uložení rozepíšou do acc/{uid}, protože pravidla databáze vlastní role nečtou; po změně členů role se acc přepočítá.
const ACC_OPTS = [["", "Nevidí"], ["r", "Jen čtení"], ["w", "Čtení a psaní"]]
const USER_OPTS = [["w", "Čtení a psaní"], ["r", "Jen čtení"], ["x", "Nevidí"]]
function accState(room) {
  const src = room?.roles || { Owner: true, ADMIN: true, ART: true, MEMBER: true }, roles = {}
  for (const k of ROLE_KEYS) { const v = src[k]; roles[k] = v === "w" ? "w" : v === "r" ? "r" : v === true ? (k === "GUEST" ? "r" : "w") : "" }
  return { roles, croles: { ...(room?.croles || {}) }, uacc: { ...(room?.uacc || {}) } }
}
function computeAcc(croles, uacc) {
  const acc = {}, rank = { r: 1, w: 2 }
  for (const [id, lv] of Object.entries(croles || {})) for (const uid of Object.keys(S.roleUsers[id] || {})) if (rank[lv] > (rank[acc[uid]] || 0)) acc[uid] = lv
  for (const [uid, lv] of Object.entries(uacc || {})) acc[uid] = lv
  return acc
}
// pole pro uložení (null maže), roles vždy obsahuje Vlastníka a Správce
function accPayload(a) {
  const roles = { Owner: "w", ADMIN: "w" }
  for (const k of ROLE_KEYS) if (k !== "Owner" && k !== "ADMIN" && a.roles[k]) roles[k] = a.roles[k]
  const croles = Object.fromEntries(Object.entries(a.croles).filter(([id, v]) => v && S.roles[id]))
  const uacc = Object.fromEntries(Object.entries(a.uacc).filter(([, v]) => v))
  const acc = computeAcc(croles, uacc)
  const orNull = o => Object.keys(o).length ? o : null
  return { roles, croles: orNull(croles), uacc: orNull(uacc), acc: orNull(acc) }
}
const chatUsers = () => Object.keys(S.users).map(uid => ({ uid, m: memberOfUid(uid) })).filter(x => x.m).sort((a, b) => String(a.m.name).localeCompare(String(b.m.name), "cs"))
function mountAccess(box, a) {
  const sel = (attr, val, opts, label) => `<select ${attr} aria-label="${esc(label)}">${opts.map(([v, l]) => `<option value="${v}" ${v === val ? "selected" : ""}>${l}</option>`).join("")}</select>`
  const draw = () => {
    const customs = Object.entries(S.roles).sort((x, y) => String(x[1].name).localeCompare(String(y[1].name), "cs"))
    const free = chatUsers().filter(x => !a.uacc[x.uid])
    box.innerHTML = `<div class="acc-grp"><h4>Role</h4>
      ${["Owner", "ADMIN"].map(k => `<div class="acc-row"><span class="acc-l">${esc(ROLE_CS[k])}</span><span class="acc-fixed">Vždy čtení a psaní</span></div>`).join("")}
      ${ROLE_KEYS.filter(k => k !== "Owner" && k !== "ADMIN").map(k => `<div class="acc-row"><span class="acc-l">${esc(ROLE_CS[k])}</span>${sel(`data-ar="${k}"`, a.roles[k], ACC_OPTS, ROLE_CS[k])}</div>`).join("")}
      ${customs.map(([id, r]) => `<div class="acc-row"><span class="acc-l"><i class="acc-dot" style="background:${esc(r.color || "var(--accent)")}"></i>${esc(r.name)}<small>${Object.keys(S.roleUsers[id] || {}).length}</small></span>${sel(`data-ac="${esc(id)}"`, a.croles[id] || "", ACC_OPTS, r.name)}</div>`).join("")}</div>
      <div class="acc-grp"><h4>Výjimky pro osoby</h4>
      ${Object.entries(a.uacc).map(([uid, v]) => `<div class="acc-row"><span class="acc-l">${avatar(uid, "sm")}${esc(nameOf(uid))}</span>${sel(`data-au="${esc(uid)}"`, v, USER_OPTS, nameOf(uid))}<button type="button" class="icon-btn sm" data-aud="${esc(uid)}" aria-label="Odebrat výjimku: ${esc(nameOf(uid))}">${ic("close")}</button></div>`).join("") || `<p class="acc-hint">Zatím žádné. Výjimkou jde někomu přidat nebo odebrat přístup bez ohledu na jeho roli.</p>`}
      ${free.length ? `<select class="acc-add" data-aadd aria-label="Přidat výjimku pro osobu"><option value="">Přidat osobu…</option>${free.map(x => `<option value="${esc(x.uid)}">${esc(x.m.name)}</option>`).join("")}</select>` : ""}</div>`
  }
  box.onchange = e => {
    const t = e.target
    if (t.dataset.ar) a.roles[t.dataset.ar] = t.value
    else if (t.dataset.ac) a.croles[t.dataset.ac] = t.value
    else if (t.dataset.au) a.uacc[t.dataset.au] = t.value
    else if (t.dataset.aadd !== undefined && t.value) { a.uacc[t.value] = "w"; draw() }
  }
  box.onclick = e => { const b = e.target.closest("[data-aud]"); if (b) { delete a.uacc[b.dataset.aud]; draw() } }
  draw()
}
async function applyAccess(rid, a, extra = {}) { await F.update(R("rooms/" + rid), { ...accPayload(a), ...extra }) }

function channelDialog(room, rid) {
  const a = accState(room)
  const el = openModal({
    title: room ? "Upravit kanál" : "Nový kanál", body: `
    <label class="fld"><span>Název</span><input id="f-name" maxlength="40" placeholder="např. koncerty" value="${esc(room?.name || "")}" autofocus></label>
    <label class="fld"><span>Popis (nepovinný)</span><input id="f-topic" maxlength="120" placeholder="K čemu kanál slouží" value="${esc(room?.topic || "")}"></label>
    <fieldset class="fld acc"><legend>Kdo kanál vidí a píše</legend><div id="acc-box"></div></fieldset>`,
    actions: `<button class="btn" data-act="close-modal">Zrušit</button><button class="btn primary" id="f-ok">${room ? "Uložit" : "Vytvořit kanál"}</button>`
  })
  mountAccess($("#acc-box", el), a)
  $("#f-ok", el).onclick = async () => {
    const name = $("#f-name", el).value.trim().replace(/^#/, ""); if (!name) return $("#f-name", el).focus()
    const base = { name: clip(name, 40), topic: clip($("#f-topic", el).value.trim(), 120) || null }
    try {
      if (room) await applyAccess(rid, a, base)
      else {
        const key = F.push(R("rooms")).key
        const order = Math.max(0, ...channels().map(c => c.order || 0)) + 1
        const pl = accPayload(a), data = { type: "channel", cid: key, ...base, order, createdBy: S.uid, createdAt: F.serverTimestamp(), lastAt: 0, count: 0 }
        for (const [k, v] of Object.entries(pl)) if (v) data[k] = v
        if (!data.topic) delete data.topic
        await F.set(R("rooms/" + key), data)
        setHash("#/" + key)
      }
      closeModal(el)
    } catch (e) { fail(e, "Kanál se nepodařilo uložit") }
  }
}

// přístup k vláknu: buď platí přístup kanálu, nebo má vlákno vlastní
function threadAccessDialog(room, rid) {
  const parent = S.rooms[room.cid], a = accState(room.own ? room : parent)
  let own = room.own === true
  const el = openModal({
    title: "Přístup k vláknu", body: `<label class="chk"><input type="checkbox" id="f-own" ${own ? "checked" : ""}><span>Nastavit vlastní přístup (jinak platí přístup kanálu)</span></label>
    <fieldset class="fld acc" id="acc-wrap"><legend>Kdo vlákno vidí a píše</legend><div id="acc-box"></div></fieldset>`,
    actions: `<button class="btn" data-act="close-modal">Zrušit</button><button class="btn primary" id="f-ok">Uložit</button>`
  })
  mountAccess($("#acc-box", el), a)
  const sync = () => { own = $("#f-own", el).checked; show($("#acc-wrap", el), own) }
  $("#f-own", el).onchange = sync; sync()
  $("#f-ok", el).onclick = async () => {
    try {
      if (own) await applyAccess(rid, a, { own: true })
      else await F.update(R("rooms/" + rid), { own: null, roles: null, acc: null, uacc: null, croles: null })
      closeModal(el)
    } catch (e) { fail(e, "Přístup se nepodařilo uložit") }
  }
}

// ── Smazání kanálu nebo vlákna ──────────────────────────────────────
async function deleteRoom(rid) {
  const room = S.rooms[rid]; if (!room) return
  const kids = room.type === "channel" ? roomsArr().filter(r => r.type === "thread" && r.cid === rid) : []
  const what = room.type === "channel" ? "kanál" : "vlákno"
  const extra = kids.length ? ` Smažou se i ${kids.length} ${plural(kids.length, "vlákno", "vlákna", "vláken")} v něm.` : ""
  if (!await confirmDialog(`Smazat ${what} „${room.name}“?`, `Zmizí všechny zprávy, reakce a připnutí včetně příloh. Vrátit to nejde.${extra} Pokud chcete zprávy jen schovat, použijte Archivovat.`, "Smazat", true)) return
  const upd = {}
  for (const id of [rid, ...kids.map(k => k.id)]) for (const n of ["rooms", "messages", "reactions", "pins", "followers", "receipts", "delivered"]) upd[`${n}/${id}`] = null
  try {
    await F.update(R(""), upd)
    toast(`${what[0].toUpperCase()}${what.slice(1)} smazán${what === "kanál" ? "" : "o"}`)
    if (S.rid === rid || kids.some(k => k.id === S.rid)) setHash(room.type === "thread" && S.rooms[room.cid] ? "#/" + room.cid : "#/")
  } catch (e) { fail(e, "Smazání se nepodařilo") }
}

// ── Správa vlastních rolí ───────────────────────────────────────────
const ROLE_COLORS = ["#5b52c9", "#2563eb", "#0d9488", "#16a34a", "#d97706", "#dc2626", "#c026d3", "#64748b"]
function rolesDialog() {
  const list = () => Object.entries(S.roles).sort((x, y) => String(x[1].name).localeCompare(String(y[1].name), "cs"))
  const el = openModal({ title: "Správa rolí", body: `<p class="acc-hint">Vlastní role sdružují členy, aby šlo najednou povolit nebo zakázat přístup do kanálů a vláken. Vestavěné role (vlastník, správce, umělecký vedoucí, člen, host) přebírá chat z 10base a nelze je tu měnit.</p><div id="role-list"></div>`, actions: `<button class="btn" data-act="close-modal">Hotovo</button><button class="btn primary" id="role-new">Nová role</button>` })
  const draw = () => {
    $("#role-list", el).innerHTML = list().map(([id, r]) => {
      const n = Object.keys(S.roleUsers[id] || {}).length, used = roomsArr().filter(x => x.croles?.[id]).length
      return `<div class="role-row"><i class="acc-dot lg" style="background:${esc(r.color || "var(--accent)")}"></i><span class="role-t"><b>${esc(r.name)}</b><small>${n} ${plural(n, "člen", "členové", "členů")} · ${used} ${plural(used, "místnost", "místnosti", "místností")}</small></span><button class="icon-btn sm" data-edit="${esc(id)}" aria-label="Upravit roli ${esc(r.name)}" title="Upravit">${ic("edit")}</button><button class="icon-btn sm" data-del="${esc(id)}" aria-label="Smazat roli ${esc(r.name)}" title="Smazat">${ic("trash")}</button></div>`
    }).join("") || `<div class="empty-side"><p>Zatím žádné vlastní role. Vytvořte třeba „Doprava“ nebo „Technika“.</p></div>`
  }
  draw()
  const off = F.onValue(R("roles"), () => draw())
  el.addEventListener("click", async e => {
    const b = e.target.closest("[data-edit],[data-del]"); if (!b) return
    if (b.dataset.edit) roleDialog(b.dataset.edit)
    else await deleteRole(b.dataset.del)
  })
  $("#role-new", el).onclick = () => roleDialog(null)
  new MutationObserver((_, o) => { if (!document.body.contains(el)) { try { off() } catch {} o.disconnect() } }).observe(document.body, { childList: true, subtree: true })
}
function roleDialog(id) {
  const cur = id ? S.roles[id] : null, members = new Set(Object.keys(S.roleUsers[id] || {})); let color = cur?.color || ROLE_COLORS[0]
  const users = chatUsers()
  const el = openModal({ title: cur ? "Upravit roli" : "Nová role", kind: "small", body: `
    <label class="fld"><span>Název role</span><input id="r-name" maxlength="40" placeholder="např. Doprava" value="${esc(cur?.name || "")}" autofocus></label>
    <div class="fld"><span>Barva</span><div class="swatches" id="r-col" role="radiogroup" aria-label="Barva role">${ROLE_COLORS.map(c => `<button type="button" role="radio" class="swatch${c === color ? " on" : ""}" data-c="${c}" aria-checked="${c === color}" aria-label="${c}" style="background:${c}"></button>`).join("")}</div></div>
    <div class="fld"><span>Členové role</span><div class="pick" id="r-users">${users.map(x => `<label class="chk"><input type="checkbox" data-u="${esc(x.uid)}" ${members.has(x.uid) ? "checked" : ""}><span>${esc(x.m.name)}<small>${esc(x.m.voice || ROLE_CS[x.m.role] || "")}</small></span></label>`).join("") || "<p class='acc-hint'>Nikdo zatím chat neotevřel.</p>"}</div><small class="acc-hint">V seznamu jsou jen členové, kteří chat aspoň jednou otevřeli.</small></div>`,
    actions: `<button class="btn" data-act="close-modal">Zrušit</button><button class="btn primary" id="r-ok">Uložit</button>` })
  $("#r-col", el).addEventListener("click", e => { const b = e.target.closest("[data-c]"); if (!b) return; color = b.dataset.c; $$(".swatch", el).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b) }) })
  $("#r-ok", el).onclick = async () => {
    const name = $("#r-name", el).value.trim(); if (!name) return $("#r-name", el).focus()
    if (Object.entries(S.roles).some(([k, r]) => k !== id && fold(r.name) === fold(name))) return toast("Role s tímto názvem už existuje.")
    const rid = id || F.push(R("roles")).key
    const chosen = Object.fromEntries($$("[data-u]:checked", el).map(c => [c.dataset.u, true]))
    try {
      await F.update(R(""), { [`roles/${rid}`]: { name: clip(name, 40), color, createdAt: cur?.createdAt || F.serverTimestamp() }, [`roleUsers/${rid}`]: Object.keys(chosen).length ? chosen : null })
      S.roleUsers = { ...S.roleUsers, [rid]: chosen }
      await recomputeRoleRooms(rid)
      closeModal(el); toast("Role uložena")
    } catch (e) { fail(e, "Roli se nepodařilo uložit") }
  }
}
// po změně členů role se přepočítají výjimky acc ve všech místnostech, které roli používají
async function recomputeRoleRooms(roleId) {
  const upd = {}
  for (const r of roomsArr()) if (r.croles?.[roleId]) { const acc = computeAcc(r.croles, r.uacc); upd[`rooms/${r.id}/acc`] = Object.keys(acc).length ? acc : null }
  if (Object.keys(upd).length) await F.update(R(""), upd)
}
async function deleteRole(id) {
  const r = S.roles[id]; if (!r) return
  const used = roomsArr().filter(x => x.croles?.[id])
  if (!await confirmDialog(`Smazat roli „${r.name}“?`, used.length ? `Role se odebere z ${used.length} ${plural(used.length, "místnosti", "místností", "místností")} a členové, kteří přístup měli jen díky ní, ho ztratí.` : "Role se smaže. Členů se to nijak nedotkne.", "Smazat", true)) return
  const upd = { [`roles/${id}`]: null, [`roleUsers/${id}`]: null }
  const gone = { ...S.roleUsers }; delete gone[id]
  for (const x of used) { const croles = { ...x.croles }; delete croles[id]; const acc = computeAcc(croles, x.uacc); upd[`rooms/${x.id}/croles/${id}`] = null; upd[`rooms/${x.id}/acc`] = Object.keys(acc).length ? acc : null }
  const keep = S.roleUsers; S.roleUsers = gone
  try { await F.update(R(""), upd); toast("Role smazána") } catch (e) { S.roleUsers = keep; fail(e, "Roli se nepodařilo smazat") }
}

async function seedChannels() {
  const all = { Owner: true, ADMIN: true, ART: true, MEMBER: true }
  const defs = [
    ["obecné", "Cokoli, co se týká celé skupiny", all],
    ["akce-a-zkoušky", "Domlouvání termínů, dopravy a zkoušek", all],
    ["koncerty", "Vystoupení, program, technika", all],
    ["repertoár", "Noty, nahrávky, nácvik", all],
    ["hlasy", "Tenory a basy: ladění a drobnosti k hlasům", all],
    ["vedení", "Jen pro správce", { Owner: true, ADMIN: true }]
  ]
  const upd = {}
  defs.forEach(([name, topic, roles], i) => {
    const key = F.push(R("rooms")).key
    upd["rooms/" + key] = { type: "channel", cid: key, name, topic, roles, order: i + 1, createdBy: S.uid, createdAt: F.serverTimestamp(), lastAt: 0, count: 0 }
  })
  try { await F.update(R(""), upd); toast("Základní kanály vytvořeny") } catch (e) { fail(e, "Kanály se nepodařilo vytvořit") }
}

function profileDialog(uid) {
  const m = memberOfUid(uid)
  const canMention = canWrite() && S.rid && uid !== S.uid
  const el = openModal({
    title: "Člen", kind: "small", body: `<div class="profile">${avatar(uid, "xl")}<h3>${esc(nameOf(uid))}</h3>
    <p class="muted">${esc([m?.voice, ROLE_CS[roleOf(uid)]].filter(Boolean).join(" · "))}</p>
    <p class="status">${isOnline(uid) ? '<i class="on-dot inline"></i> Online' : (S.presence[uid]?.ts ? "Naposledy " + esc(fmtRel(S.presence[uid].ts)) : "Offline")}</p></div>`,
    actions: canMention ? `<button class="btn" data-act="close-modal">Zavřít</button><button class="btn primary" id="f-mention">Zmínit ve zprávě</button>` : `<button class="btn" data-act="close-modal">Zavřít</button>`
  })
  $("#f-mention", el)?.addEventListener("click", () => {
    closeModal(el)
    const ta = $("#msg-input"); if (!ta) return
    const label = "@" + nameOf(uid); S.labels.set(label, `<@${uid}>`)
    ta.value += (ta.value && !/\s$/.test(ta.value) ? " " : "") + label + " "; ta.focus(); autosize(ta)
  })
}

async function pinsDialog() {
  const ids = Object.keys(S.pins)
  const el = openModal({ title: "Připnuté zprávy", body: `<div class="pins" id="pins-body">${ids.length ? '<div class="spinner sm"></div>' : '<p class="muted pad">Zatím nic nepřipnuto. Zprávu připnete v její nabídce.</p>'}</div>` })
  if (!ids.length) return
  const msgs = []
  for (const id of ids) { const m = S.msgs.get(id) || (await F.get(R(`messages/${S.rid}/${id}`)).then(s => s.exists() ? { id, ...s.val() } : null).catch(() => null)); if (m) msgs.push(m) }
  msgs.sort((a, b) => b.ts - a.ts)
  $("#pins-body", el).innerHTML = msgs.map(m => `<button class="pin-row" data-act="pin-go" data-mid="${esc(m.id)}">${avatar(m.uid, "sm")}<span><b>${esc(nameOf(m.uid))}</b> <small>${esc(fmtRel(m.ts))}</small><br>${esc(snippet(m.text, 160))}</span></button>`).join("") || '<p class="muted pad">Připnuté zprávy už neexistují.</p>'
}

async function searchDialog() {
  const el = openModal({ title: "Hledat v " + (S.rooms[S.rid]?.type === "thread" ? "tomto vláknu" : "#" + S.rooms[S.rid]?.name), body: `<label class="fld"><input id="f-q" type="search" placeholder="Hledaný text nebo jméno autora" autofocus></label><div class="results" id="f-res"><p class="muted pad">Načítám zprávy…</p></div>` })
  let all = []
  try {
    const snap = await F.get(F.query(R("messages/" + S.rid), F.orderByKey(), F.limitToLast(1000)))
    snap.forEach(c => { all.push({ id: c.key, ...c.val() }) })
  } catch (e) { return fail(e) }
  const draw = () => {
    const q = fold($("#f-q", el).value.trim())
    const hits = q.length < 2 ? [] : all.filter(m => fold(snippet(m.text, 4000)).includes(q) || fold(nameOf(m.uid)).includes(q)).reverse().slice(0, 60)
    $("#f-res", el).innerHTML = q.length < 2 ? `<p class="muted pad">Zadejte aspoň dva znaky. Prohledá se ${all.length} ${plural(all.length, "zpráva", "zprávy", "zpráv")}.</p>` : (hits.length ? hits.map(m => `<button class="pin-row" data-act="pin-go" data-mid="${esc(m.id)}">${avatar(m.uid, "sm")}<span><b>${esc(nameOf(m.uid))}</b> <small>${esc(fmtDay(m.ts))} ${esc(fmtTime(m.ts))}</small><br>${esc(snippet(m.text, 160))}</span></button>`).join("") : `<p class="muted pad">Nic nenalezeno.</p>`)
  }
  draw(); $("#f-q", el).addEventListener("input", debounce(draw, 120))
}

function quickDialog() {
  const rooms = channels().filter(c => !c.archived).flatMap(c => [c, ...threadsOf(c.id).filter(t => !t.archived)])
  const el = openModal({ title: "Najít kanál nebo vlákno", body: `<label class="fld"><input id="f-q" type="search" placeholder="Začněte psát…" autofocus></label><div class="results" id="f-res"></div>` })
  let idx = 0, cur = []
  const draw = () => {
    const q = fold($("#f-q", el).value.trim())
    cur = rooms.filter(r => !q || fold(r.name).includes(q)).slice(0, 30)
    $("#f-res", el).innerHTML = cur.map((r, i) => `<button class="pick-row${i === idx ? " on" : ""}" data-act="quick-go" data-rid="${esc(r.id)}">${ic(r.type === "thread" ? "threads" : "hash")}<span>${esc(r.name)}${r.type === "thread" ? `<small>v #${esc(S.rooms[r.cid]?.name || "")}</small>` : ""}</span></button>`).join("") || `<p class="muted pad">Nic nenalezeno.</p>`
  }
  draw()
  $("#f-q", el).addEventListener("input", () => { idx = 0; draw() })
  $("#f-q", el).addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { idx = Math.min(cur.length - 1, idx + 1); draw(); e.preventDefault() }
    if (e.key === "ArrowUp") { idx = Math.max(0, idx - 1); draw(); e.preventDefault() }
    if (e.key === "Enter" && cur[idx]) { closeModal(el); setHash("#/" + cur[idx].id) }
  })
}

function applyTheme() {
  const dark = S.themePref === "dark" || (S.themePref === "auto" && matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.classList.toggle("dark", dark); document.body.classList.toggle("dark", dark)
  $("#theme-color")?.setAttribute("content", dark ? "#000000" : "#f2f2f7")
}
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => { if (S.themePref === "auto") applyTheme() })

// ═══════════════════════════════════════════════════════════════════
// Oznámení: service worker, push, místní oznámení
// ═══════════════════════════════════════════════════════════════════
let swReg = null
async function registerSw() {
  if (!("serviceWorker" in navigator)) return
  try { swReg = await navigator.serviceWorker.register("sw.js", { scope: "./" }) } catch (e) { console.warn("sw", e) }
  navigator.serviceWorker.addEventListener("message", e => { if (e.data?.type === "open") setHash(e.data.hash) })
}
const b64ToU8 = s => { const p = "=".repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...b].map(c => c.charCodeAt(0))) }
async function subHash(endpoint) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint))
  return [...new Uint8Array(d)].slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("")
}
// Zapnutí oznámení platí jen pro toto zařízení (příznak v localStorage a odběr v /chat/push/{uid}/{hash}); ostatní zařízení se nemění.
const DEV_PUSH = "10chat_push"
const devicePushOn = () => lsGet(DEV_PUSH) === "1" && "Notification" in window && Notification.permission === "granted"
async function enablePush() {
  if (!("Notification" in window)) return toast("Prohlížeč oznámení nepodporuje.")
  const perm = await Notification.requestPermission()
  if (perm !== "granted") { toast("Oznámení nejsou povolená."); return false }
  lsSet(DEV_PUSH, "1")
  try {
    if (!swReg) await registerSw()
    const reg = await navigator.serviceWorker.ready
    if (VAPID_PUBLIC.startsWith("__")) throw new Error("no vapid")
    let sub = await reg.pushManager.getSubscription()
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(VAPID_PUBLIC) })
    const j = sub.toJSON()
    await F.set(R(`push/${S.uid}/${await subHash(j.endpoint)}`), { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: clip(navigator.userAgent, 120), ts: F.serverTimestamp() })
    S.devSub = true
  } catch (e) { console.warn("push", e); S.devSub = false; toast("Oznámení se na tomto zařízení nepodařilo zapnout naplno, fungují jen při otevřené aplikaci.", 5000) }
  return true
}
async function disablePush() {
  lsSet(DEV_PUSH, "")
  S.devSub = false
  try {
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription()
    if (sub) { await F.remove(R(`push/${S.uid}/${await subHash(sub.endpoint)}`)).catch(() => {}); await sub.unsubscribe() }
  } catch {}
}
// po spuštění: zařízení, která push zapnula dřív (příznak jen v prefs.push), převést na příznak zařízení
async function syncDevicePush() {
  try {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription()
    S.devSub = !!sub && Notification.permission === "granted"
    if (S.devSub && lsGet(DEV_PUSH) !== "1") lsSet(DEV_PUSH, "1")
  } catch {}
}
function localNotify(n) {
  // při zapnutém push doručí oznámení server (i při zavřené aplikaci), místní jen když zařízení odběr nemá
  if (S.devSub || !devicePushOn() || notifMuted(n) || !("Notification" in window) || Notification.permission !== "granted") return
  const here = n.aid ? Feed.active && Feed.aid === n.aid : S.rid === n.rid
  if (document.visibilityState === "visible" && here) return
  const title = `${nameOf(n.from)} · ${n.rn || "10chat"}`
  const body = n.kind === "call" ? "zahájil/a hovor" : n.s ? `${NOTIF_KIND[n.kind] ? NOTIF_KIND[n.kind] + ": " : ""}${n.s}` : (NOTIF_KIND[n.kind] || "nová zpráva")
  const hash = n.aid ? `#/feed/${n.aid}${n.pid ? "/" + n.pid : ""}${n.pid && n.mid ? "/" + n.mid : ""}` : `#/${n.rid}${n.mid ? "/" + n.mid : ""}`
  const opts = { body, tag: n.id, icon: "icons/icon-192.png", badge: "icons/icon-192.png", data: { hash } }
  try { (swReg ? swReg.showNotification(title, opts) : Promise.resolve(new Notification(title, opts))) } catch {}
}

// ── Kontrola nové verze ─────────────────────────────────────────────
// Vrací číslo nové verze, false (máte nejnovější) nebo null (nepodařilo se zjistit)
async function newerVersion() {
  try {
    const t = await fetch("version.js?" + Date.now(), { cache: "no-store" }).then(r => r.text())
    const nv = (t.match(/version:\s*"([\d.]+)"/) || [])[1], cv = globalThis.TEN_VERSION?.version
    if (!nv || !cv) return null
    const [x, y] = [nv, cv].map(s => s.split(".").map(Number))
    return x[0] > y[0] || (x[0] === y[0] && (x[1] > y[1] || (x[1] === y[1] && x[2] > y[2]))) ? nv : false
  } catch { return null }
}
function startVersionCheck() {
  const check = async () => { const nv = await newerVersion(); if (nv) toast(`Je dostupná nová verze ${nv}. Obnovte stránku.`, 8000) }
  setTimeout(check, 20000); setInterval(check, 30 * 60 * 1000)
}

// ═══════════════════════════════════════════════════════════════════
// Události
// ═══════════════════════════════════════════════════════════════════
const msgOf = el => S.msgs.get(el.closest("[data-mid]")?.dataset.mid || el.dataset.mid)

const Feed = createFeed({
  S, F, R, ownBase: OWN_BASE,
  nameOf, firstName, avatar, roleOf, memberOfUid, textCtx, snippet, inboxArr, unreadInbox,
  toast, fail, openModal, closeModal, confirmDialog, openMenu, openEmojiPicker, copyText,
  isMod, canWrite: canWriteFeed, isDesktop, isTouch, setHash,
  isFeedMuted: aid => muted(feedMuteKey(aid)), toggleFeedMute: aid => toggleMute(feedMuteKey(aid)),
  rerenderSide: () => { renderRooms(); renderTabbar() }, onAkce: () => Call.akceChanged(), mHead
})

const Settings = createSettings({
  S, nameOf, avatar, roomTitle, akceName: id => Feed.akceName(id), devicePushOn, lsGet, isMod, isDesktop,
  roleLabel: r => ROLE_CS[r] || r, memberOf: e => S.byEmail[e], checkVersion: newerVersion
})

const Call = createCall({
  S, F, R, user: () => F.auth.currentUser,
  nameOf, firstName, avatar, roleOf, memberOfUid, levelOf, levelFor, roomTitle, inboxArr, isTouch, isMuted: muted, sendMessage, msgText: m => (m.text ? renderText(m.text, textCtx()) : ""), msgLabel: m => M.mediaLabel(m),
  toast, openModal, closeModal,
  rerender: () => { renderHead(); renderRooms() }, akce: () => Feed.allAkce(), isMod, confirmDialog, openMenu
})

const ACTIONS = {
  login, logout,
  "close-modal": () => closeModal(),
  "close-pop": closePop,
  "open-room": el => { setHash("#/" + el.dataset.rid); S.panel = "rooms" },
  back: () => { setHash("#/") },
  tab: el => {
    const k = el.dataset.tab
    if (k === "feed") { S.panel = "rooms"; if (Feed.active && !Feed.aid) renderChrome(); else setHash("#/feed"); return }
    S.panel = k
    if (Feed.active) { Feed.close(); setHash("#/"); return }
    if (S.panel === "rooms" && S.rid && !isDesktop()) closeRoom()
    renderChrome()
  },
  "open-feed": () => { S.panel = "rooms"; setHash("#/feed") },
  ...Feed.actions,
  ...Call.actions,
  panel: el => { S.panel = S.panel === el.dataset.panel ? "rooms" : el.dataset.panel; renderChrome() },
  "tab-room": el => { S.tab = el.dataset.tab; renderHead(); renderMessages(false, S.tab === "messages") },
  "profile-menu": el => profileMenu(el),
  quick: quickDialog, settings: () => setHash("#/settings"), search: searchDialog, pins: pinsDialog,
  "room-menu": el => roomMenu(el),
  "msg-menu": el => { const m = msgOf(el); m && msgMenu(el, m) },
  reply: el => { const m = msgOf(el); m && startReply(m) },
  react: el => toggleReaction(el.dataset.mid, el.dataset.e),
  "quick-react": el => { closeModal(); closePop(); toggleReaction(el.dataset.mid, el.dataset.e) },
  "react-pick": el => openEmojiPicker(el, el.dataset.mid),
  jump: el => jumpTo(el.dataset.mid),
  "open-ref": el => {
    const { rid, mid, nid, aid, pid } = el.dataset
    if (nid && S.inbox[nid] && !S.inbox[nid].read) F.set(R(`inbox/${S.uid}/${nid}/read`), true).catch(() => {})
    if (aid) { S.panel = "rooms"; closeModal(); setHash(`#/feed/${aid}${pid ? "/" + pid : ""}${pid && mid ? "/" + mid : ""}`); return }
    S.panel = "rooms"; closeModal()
    setHash("#/" + rid + (mid ? "/" + mid : "")); if (rid === S.rid && mid) jumpTo(mid)
  },
  "pin-go": el => { closeModal(); jumpTo(el.dataset.mid) },
  "quick-go": el => { closeModal(); setHash("#/" + el.dataset.rid) },
  older: () => loadOlder(),
  "to-bottom": () => { stickBottom(); S.newBelow = 0; renderJump(); markRead() },
  "new-thread": () => { if (S.rooms[S.rid]?.type === "channel") threadDialog(null) },
  "new-channel": () => { closeModal(); channelDialog(null) },
  seed: seedChannels,
  "manage-roles": () => rolesDialog(),
  "msg-info": el => msgInfo(el.dataset.mid),
  "toggle-archive": () => { S.showArchive = !S.showArchive; renderRooms() },
  "cancel-banner": () => { if (S.editing) cancelEdit(); else { S.replyTo = null; renderComposer(true) } },
  reopen: () => setArchived(S.rid, false),
  profile: el => profileDialog(el.dataset.uid),
  "inbox-filter": el => { S.inboxFilter = el.dataset.f; renderInbox() },
  "read-all": () => { const upd = {}; inboxArr().forEach(n => { if (!n.read) upd[`inbox/${S.uid}/${n.id}/read`] = true }); F.update(R(""), upd).catch(fail) },
  "ac-pick": el => pickAc(+el.dataset.i),
  attach: () => { const f = $("#file-in"); if (f) { M.clearCapture(f); f.click() } },
  photo: () => { const f = $("#file-in"); if (f) { M.clearCapture(f); f.accept = "image/*"; f.click() } },
  camera: () => M.takePhoto({ fileInput: $("#file-in"), openModal, closeModal, toast, onFile: f => addFiles([f]) }),
  "comp-emoji": el => openEmojiPicker(el, null, e => { const ta = $("#msg-input"); if (!ta) return; const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a; ta.value = ta.value.slice(0, a) + e + ta.value.slice(b); ta.focus(); ta.setSelectionRange(a + e.length, a + e.length); ta.dispatchEvent(new Event("input")) }, "Emoji"),
  "media-pick": el => openMediaPicker(el),
  "nokick-toggle": () => { lsSet("10chat_nokick", lsGet("10chat_nokick") === "1" ? "" : "1"); location.reload() },
  "debug-toggle": el => { const on = lsGet("10chat_debug") !== "1"; lsSet("10chat_debug", on ? "1" : ""); el.classList.toggle("on", on); el.setAttribute("aria-checked", on); debugLayout(on) },
  "tray-del": el => { const l = S.pend[S.rid] || [], i = l.findIndex(x => x.key === el.dataset.k); if (i >= 0) { const [x] = l.splice(i, 1); x.previewUrl && URL.revokeObjectURL(x.previewUrl); if (!l.length) delete S.pend[S.rid]; renderTray() } },
  lightbox: el => { const u = el.dataset.u; if (!/^https:\/\//.test(u)) return; openModal({ title: el.dataset.n || "Obrázek", kind: "lightbox", body: `<img class="lb-img" src="${esc(u)}" alt="${esc(el.dataset.n || "")}"><p class="lb-act"><a class="btn" href="${esc(u)}" target="_blank" rel="noopener noreferrer">Otevřít originál</a></p>` }) },
  theme: el => { S.themePref = el.dataset.t; lsSet("10chat_theme", S.themePref); applyTheme(); $$("[data-act=theme]").forEach(b => { const on = b.dataset.t === S.themePref; b.classList.toggle("on", on); b.setAttribute("aria-checked", on) }) },
  "push-toggle": async el => { const on = el.classList.contains("on"); if (on) await disablePush(); else if (!(await enablePush())) return; el.classList.toggle("on", !on); el.setAttribute("aria-checked", String(!on)) },
  unmute: el => toggleMute(el.dataset.rid).then(() => Settings.render())
}

document.addEventListener("click", e => {
  const el = e.target.closest("[data-act]")
  if (el && ACTIONS[el.dataset.act]) {
    if (el.tagName === "A") e.preventDefault()
    ACTIONS[el.dataset.act](el, e); return
  }
  const mention = e.target.closest(".mention[data-uid]")
  if (mention) return profileDialog(mention.dataset.uid)
  // klepnutí na zprávu na dotykovém zařízení otevře nabídku akcí
  const msg = e.target.closest(".msg")
  if (msg && isTouch() && !isDesktop() && !e.target.closest("a, button, .mention, img")) { const m = S.msgs.get(msg.dataset.mid); if (m) msgMenu(msg, m) }
})
document.addEventListener("keydown", e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (S.ready.all) quickDialog(); return }
  if (e.key === "Escape") { if ($("#pop-root").classList.contains("on")) return closePop(); if (modalStack.length) return closeModal() }
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.(".nt[role=button]")) { e.preventDefault(); e.target.click(); return }
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.(".mention[data-uid]")) { e.preventDefault(); profileDialog(e.target.dataset.uid) }
})
$("#list").addEventListener("scroll", () => { pinned = atBottom(); if (pinned) { S.newBelow = 0; markRead() } renderJump() }, { passive: true })
$("#list").addEventListener("load", e => { if (pinned && e.target.tagName === "IMG") { const l = $("#list"); l.scrollTop = l.scrollHeight } }, true)
addEventListener("focus", markRead)
addEventListener("hashchange", () => { closePop() })
// Diagnostika rozložení (Nastavení, Ladění): rozměry plochy, bezpečné oblasti a barevné čáry okrajů aplikace (červená), pole pro zprávu (zelená) a dolního okraje rozložení (azurová)
let dbgTimer = null
function debugLayout(on) {
  document.querySelectorAll("#dbg, #dbg-line, #dbg-l2, #dbg-l3, #dbg-style").forEach(e => e.remove()); clearInterval(dbgTimer); dbgTimer = null
  if (!on) return
  const st = document.createElement("style"); st.id = "dbg-style"; st.textContent = ".app{outline:3px solid red !important;outline-offset:-3px} .composer{outline:2px solid #0c0 !important;outline-offset:-2px} #dbg-line{position:fixed;left:0;right:0;bottom:0;height:3px;background:cyan;z-index:99998;pointer-events:none} #dbg-l2{position:fixed;left:0;right:0;top:800px;height:3px;background:orange;z-index:99998;pointer-events:none} #dbg-l3{position:fixed;left:0;right:0;top:846px;height:3px;background:magenta;z-index:99998;pointer-events:none} #dbg{position:fixed;left:6px;right:6px;top:calc(env(safe-area-inset-top,0px) + 4px);z-index:99999;padding:4px 6px;border-radius:8px;background:rgba(0,0,0,.82);color:#7f7;font:10px/13px ui-monospace,Menlo,monospace;pointer-events:none;white-space:pre-wrap}"
  document.head.appendChild(st)
  const line = document.createElement("div"); line.id = "dbg-line"; document.body.appendChild(line)
  for (const id of ["dbg-l2", "dbg-l3"]) { const l = document.createElement("div"); l.id = id; document.body.appendChild(l) }
  const box = document.createElement("div"); box.id = "dbg"; document.body.appendChild(box)
  const probe = document.createElement("div"); probe.style.cssText = "position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px) 0"; document.body.appendChild(probe)
  const probeH = u => { const d = document.createElement("div"); d.style.cssText = `position:fixed;visibility:hidden;height:${u};width:1px`; document.body.appendChild(d); const h = Math.round(d.getBoundingClientRect().height); d.remove(); return h }
  const r = e => { if (!e) return "-"; const b = e.getBoundingClientRect(); return `${Math.round(b.top)}..${Math.round(b.bottom)} (v ${Math.round(b.height)})` }
  const tick = () => {
    const vv = window.visualViewport, ps = getComputedStyle(probe)
    box.textContent = [`10chat ${globalThis.TEN_VERSION?.version}  standalone=${navigator.standalone === true || matchMedia("(display-mode: standalone)").matches}`,
      `inner ${innerWidth}x${innerHeight}  outer ${outerWidth}x${outerHeight}  screen ${screen.width}x${screen.height}`,
      `visualViewport ${vv ? Math.round(vv.width) + "x" + Math.round(vv.height) + " top " + Math.round(vv.offsetTop) + " scale " + vv.scale : "-"}  docEl ${document.documentElement.clientHeight}  scrollY ${Math.round(scrollY)}`,
      `kick ${window.__kick || 0}${lsGet("10chat_nokick") === "1" ? " (vypnuto)" : ""}  vp-short ${document.documentElement.classList.contains("vp-short")}  zkráceno ${window.__shortT?.on ?? "-"}..${window.__shortT?.off ?? "-"} ms`,
      `safe top ${ps.paddingTop} bottom ${ps.paddingBottom}   --app-h ${document.documentElement.style.getPropertyValue("--app-h")} --app-t ${document.documentElement.style.getPropertyValue("--app-t")}`,
      `vh ${probeH("100vh")} lvh ${probeH("100lvh")} svh ${probeH("100svh")} dvh ${probeH("100dvh")}  html ${r(document.documentElement)} body ${r(document.body)}`,
      `.app ${r($(".app"))}`, `.main ${r($(".main"))}`, `.list-wrap ${r($(".list-wrap"))}`, `#composer ${r($("#composer"))}`, `.comp ${r($(".comp"))}`].join("\n")
  }
  tick(); dbgTimer = setInterval(tick, 500)
}
if (lsGet("10chat_debug") === "1") addEventListener("load", () => debugLayout(true))

// iPhone, aplikace na ploše: okno bývá o výšku stavového řádku nižší než obrazovka (dolní oblast s lištou domů je mimo web, nelze do ní kreslit).
// V tom případě nemá smysl počítat s dolní bezpečnou oblastí (třída vp-short nuluje --safe-b), jinak pod polem pro zprávu zbývá zbytečná mezera.
function syncShortVp() {
  const pr = document.getElementById("safe-probe") || Object.assign(document.createElement("div"), { id: "safe-probe", ariaHidden: "true" })
  pr.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px) 0"
  if (!pr.isConnected) document.body.appendChild(pr)
  const cs = getComputedStyle(pr), top = parseFloat(cs.paddingTop) || 0, bot = parseFloat(cs.paddingBottom) || 0
  const short = navigator.standalone === true && top > 0 && bot > 0 && Math.abs(screen.height - innerHeight - top) <= 3
  document.documentElement.classList.toggle("vp-short", short)
  const T = window.__shortT || (window.__shortT = {}), ms = Math.round(performance.now())
  if (short && T.on == null) T.on = ms
  if (!short && T.on != null && T.off == null) T.off = ms   // kdy se okno zkrátilo a kdy se spravilo (od načtení stránky)
  return short
}
// iOS po otevření a zavření klávesnice zkrátí okno o stavový řádek a samo se nespraví (ověřeno na iPhonu 2. 12. 2026: bez přepočtu mezera zůstane). Po spuštění si okno srovná samo za asi 1,1 s, tam se nepřepočítává. Krátká změna meta viewport přinutí WebKit okno přepočítat.
let kickN = 0, kicking = false
function kickViewport() {
  if (kicking || lsGet("10chat_nokick") === "1") return
  if (!syncShortVp()) { kickN = 0; return }
  if (kickN >= 4 || document.activeElement?.matches?.("textarea, input")) return
  const m = document.querySelector('meta[name="viewport"]'); if (!m) return
  kickN++; window.__kick = kickN; kicking = true
  const orig = m.getAttribute("content")
  // Ověřeno na iPhonu 2. 12. 2026: samotné měřítko okno neopraví, spolu s krátkým přepnutím viewport-fit (WebKit znovu spočítá bezpečné oblasti) ano, obvykle hned na první pokus
  m.setAttribute("content", orig.replace("viewport-fit=cover", "viewport-fit=auto") + ", minimum-scale=1.0001")
  setTimeout(() => { m.setAttribute("content", orig); setTimeout(() => { kicking = false; window.dispatchEvent(new Event("resize")); kickViewport() }, 250) }, 80)
}
// Rozměr viditelné plochy do CSS (--app-h, --app-t): na iPhonu je rozložení v aplikaci na ploše občas vyšší než viditelná plocha
if (window.visualViewport) {
  const vv = visualViewport, syncVv = () => {
    const st = document.documentElement.style
    st.setProperty("--app-h", Math.round(vv.height) + "px"); st.setProperty("--app-t", Math.round(vv.offsetTop) + "px")
    syncShortVp()
  }
  syncVv(); vv.addEventListener("resize", syncVv); vv.addEventListener("scroll", syncVv); addEventListener("resize", syncVv); addEventListener("focusout", () => setTimeout(syncVv, 200))
}
// iOS: po zavření klávesnice někdy zůstane stránka posunutá a pod polem pro zprávu je prázdné místo; po odchodu z pole se vrátí na začátek
const resetScroll = () => { const a = document.activeElement; if (a && a.matches?.("textarea, input")) return; if (scrollY || (window.visualViewport && visualViewport.offsetTop)) scrollTo(0, 0) }
addEventListener("focusout", () => setTimeout(resetScroll, 150))
addEventListener("focusout", () => setTimeout(() => { kickN = 0; kickViewport() }, 400))
addEventListener("pageshow", e => { if (e.persisted) setTimeout(() => { kickN = 0; kickViewport() }, 300) })
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(() => { kickN = 0; kickViewport() }, 300) })
window.visualViewport?.addEventListener("resize", () => setTimeout(resetScroll, 50))
// Instagram po načtení sám pošle výšku obsahu: rám se přizpůsobí a zůstane-li seznam dole, zůstane dole
addEventListener("message", e => {
  if (e.origin !== "https://www.instagram.com") return
  let d = e.data; if (typeof d === "string") { try { d = JSON.parse(d) } catch { return } }
  const h = d && d.type === "MEASURE" ? Math.round(+d.details?.height) : 0; if (!(h >= 80 && h <= 2000)) return
  const fr = [...document.querySelectorAll(".embed.ig iframe")].find(f => f.contentWindow === e.source); if (!fr) return
  // ve zprávě je jen video: záhlaví (54 px) a zápatí (asi 155 px) Instagramu se ořízne, rám dostane poměr stran videa
  const w = fr.clientWidth, media = h - 54 - 155
  if (!(w > 0) || !(media >= w * 0.5 && media <= w * 1.8)) return
  const sc = fr.closest("#list, .feed-scroll, .fs-scroll"), stick = !!sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 120
  fr.parentElement.style.aspectRatio = `${w} / ${media}`; if (stick) sc.scrollTop = sc.scrollHeight
})
addEventListener("resize", () => { const ta = $("#msg-input"); if (ta) autosize(ta) })

// ladicí a testovací přístup (jen čtení stavu)
globalThis.__chat = { S }
