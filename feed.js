// Feed: zeď každé akce z /akce (kromě zkoušek). Příspěvky, komentáře s odpovědmi (jedna úroveň, jako na Facebooku) a reakce.
// Data: /chat/feed/posts/{akce}/{příspěvek}, comments/{akce}/{příspěvek}/{komentář}, reactions/{akce}/{příspěvek}/{cíl}/{emoji}/{uid},
// meta/{akce} (poslední aktivita a počet příspěvků pro seznam), reads/{uid}/{akce}. Přílohy jdou přes funkci chatUpload (?kind=feed&aid=…).
import { esc, $, $$, ic, fmtRel, fmtTime, plural, renderText, imageUrls, clip, fold } from "./util.js"
import * as M from "./media.js"

const PAGE = 15
const MAX_TEXT = 4000
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}/
const LIKE = "👍"
const REACT_EMOJI = ["👍", "❤️", "😂", "🎉", "🙏", "👀", "😮", "😢"]
const STATUS_CLS = { "Plánovaná": "plan", "Proběhlá": "done", "Zrušená": "cancel", "Nápad": "idea" }

// Zkoušky se ve Feedu nezobrazují (typ Zkouška, nebo „zkouška“ v názvu); šablony opakujících se akcí také ne.
export const isRehearsal = a => a?.type === "Zkouška" || /zkou[sš]k/i.test(a?.name || "")
const cleanText = v => { const s = String(v || "").trim(); return s && !/^\[.*\]$/.test(s) ? s : "" }
export function feedAkce(all) {
  return Object.entries(all || {})
    .filter(([id, a]) => a && ID_RE.test(id) && !a.is_template && cleanText(a.name) && !isRehearsal(a))
    .map(([id, a]) => ({ id, name: cleanText(a.name), date: DATE_RE.test(a.date || "") ? a.date.slice(0, 10) : "", end: DATE_RE.test(a.date_end || "") ? a.date_end.slice(0, 10) : "", place: cleanText(a.place), type: a.type || "", status: a.status || "" }))
}
const fmtDate = d => d ? new Date(d + "T12:00:00").toLocaleDateString("cs-CZ", { weekday: "short", day: "numeric", month: "numeric", year: "numeric" }) : ""
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` }
const dateLine = a => [a.date ? fmtDate(a.date) + (a.end && a.end !== a.date ? " – " + fmtDate(a.end) : "") : "Bez termínu", a.place].filter(Boolean).join(" · ")

export function createFeed(h) {
  const { S, F, R } = h
  const st = {
    all: {}, meta: {}, reads: {}, ready: false, active: false,
    aid: null, jump: null, token: 0, unsubs: [],
    posts: new Map(), hasMore: false, oldest: null, comments: {}, reactions: {}, votes: {}, views: {},
    comp: {}, labels: new Map(), replying: null, sheet: null, openCm: new Set(), openRep: new Set(), showPast: false, q: ""
  }
  const akceList = () => feedAkce(st.all)
  const akceOf = aid => akceList().find(a => a.id === aid)
  const readOf = aid => st.reads[aid] ?? S.users[S.uid]?.joinedAt ?? S.bootTs
  const unreadAkce = a => { const m = st.meta[a.id]; return !!m && (m.lastAt || 0) > readOf(a.id) && m.lastBy !== S.uid }
  const unreadCount = () => akceList().filter(unreadAkce).length

  // ── Odběry dat ──────────────────────────────────────────────────
  function listen() {
    F.onValue(F.ref(F.db, "akce"), s => { st.all = s.val() || {}; st.ready = true; if (st.active) render(); h.rerenderSide(); h.onAkce?.() }, () => { st.ready = true })
    F.onValue(R("feed/meta"), s => { st.meta = s.val() || {}; if (st.active) renderList(); h.rerenderSide() }, () => {})
    F.onValue(R("feed/reads/" + S.uid), s => { st.reads = s.val() || {}; if (st.active) renderList(); h.rerenderSide() }, () => {})
  }

  function stop() { st.unsubs.forEach(u => { try { u() } catch {} }); st.unsubs = []; st.token++ }
  function clearWall() { st.sheet = null; st.posts = new Map(); st.comments = {}; st.reactions = {}; st.votes = {}; st.views = {}; st.viewSent = new Set(); st.hasMore = false; st.oldest = null; st.replying = null; st.openCm = new Set(); st.openRep = new Set() }

  async function open(aid, pid, cid) {
    st.active = true
    if (!aid && h.isDesktop()) {
      const list = sorted(akceList())
      const first = [...list.upcoming, ...list.undated, ...list.past][0]
      aid = (list.upcoming.find(unreadAkce) || first)?.id
      if (aid) history.replaceState(null, "", "#/feed/" + aid)
    }
    if (aid && !ID_RE.test(aid)) aid = null
    st.jump = pid ? { pid, cid: cid || null } : null
    if (aid === st.aid && st.unsubs.length) { render(); renderPosts(); return }
    stop(); clearWall(); st.loaded = false
    Object.values(st.comp).forEach(c => (c.files || []).forEach(i => i.previewUrl && URL.revokeObjectURL(i.previewUrl))); st.comp = {}
    st.aid = aid || null
    render()
    if (!aid) return
    const token = st.token
    try {
      const base = R("feed/posts/" + aid)
      const snap = await F.get(F.query(base, F.orderByKey(), F.limitToLast(PAGE)))
      if (token !== st.token) return
      snap.forEach(c => { st.posts.set(c.key, { id: c.key, ...c.val() }) })
      st.hasMore = snap.size >= PAGE
      st.oldest = st.posts.size ? [...st.posts.keys()][0] : null
      if (pid && !st.posts.has(pid)) { const one = await F.get(R(`feed/posts/${aid}/${pid}`)).catch(() => null); if (one?.exists()) st.posts.set(pid, { id: pid, ...one.val() }) }
      if (token !== st.token) return
      const live = F.query(base, F.orderByKey(), ...(st.oldest ? [F.startAt(st.oldest)] : []))
      st.unsubs.push(
        F.onChildAdded(live, c => { if (token !== st.token) return; const had = st.posts.has(c.key); st.posts.set(c.key, { id: c.key, ...c.val() }); if (!had && st.loaded) { renderPosts(); markRead() } }),
        F.onChildChanged(live, c => { if (token !== st.token) return; st.posts.set(c.key, { id: c.key, ...c.val() }); renderPosts() }),
        F.onChildRemoved(live, c => { if (token !== st.token) return; st.posts.delete(c.key); renderPosts() }),
        F.onValue(R("feed/comments/" + aid), s => { if (token !== st.token) return; st.comments = s.val() || {}; renderPosts() }),
        F.onValue(R("feed/reactions/" + aid), s => { if (token !== st.token) return; st.reactions = s.val() || {}; renderPosts() }),
        F.onValue(R("feed/votes/" + aid), s => { if (token !== st.token) return; st.votes = s.val() || {}; renderPosts() }),
        F.onValue(R("feed/views/" + aid), s => { if (token !== st.token) return; st.views = s.val() || {}; renderPosts() })
      )
      st.loaded = true
      renderPosts()
      markRead()
    } catch (e) { h.fail(e, "Příspěvky se nepodařilo načíst") }
  }
  function close() { st.active = false; stop(); st.aid = null; st.loaded = false; clearWall(); st.sheet = null; const sh = $("#feed-sheet"); if (sh && !sh.hidden) hideSheet(sh) }

  async function loadOlder() {
    if (!st.hasMore || !st.oldest) return
    try {
      const snap = await F.get(F.query(R("feed/posts/" + st.aid), F.orderByKey(), F.endBefore(st.oldest), F.limitToLast(PAGE)))
      const add = []; snap.forEach(c => { add.push([c.key, { id: c.key, ...c.val() }]) })
      st.posts = new Map([...add, ...st.posts])
      st.hasMore = snap.size >= PAGE
      st.oldest = add.length ? add[0][0] : st.oldest
      renderPosts()
    } catch (e) { h.fail(e, "Starší příspěvky se nepodařilo načíst") }
  }

  let readT
  function markRead() {
    clearTimeout(readT)
    readT = setTimeout(() => {
      if (!st.active || !st.aid || document.visibilityState !== "visible") return
      const m = st.meta[st.aid]
      if (m && (m.lastAt || 0) > (st.reads[st.aid] || 0) || (m && st.reads[st.aid] == null)) F.set(R(`feed/reads/${S.uid}/${st.aid}`), F.serverTimestamp()).catch(() => {})
      const upd = {}
      for (const n of h.inboxArr()) if (!n.read && n.aid === st.aid) upd[`inbox/${S.uid}/${n.id}/read`] = true
      if (Object.keys(upd).length) F.update(R(""), upd).catch(() => {})
    }, 500)
  }

  // ── Seznam akcí ─────────────────────────────────────────────────
  function sorted(list) {
    const today = todayIso(), q = fold(st.q.trim())
    const f = q ? list.filter(a => fold(a.name + " " + a.place).includes(q)) : list
    const cancelled = a => a.status === "Zrušená"
    const upcoming = f.filter(a => a.date && (a.end || a.date) >= today && !cancelled(a)).sort((a, b) => a.date.localeCompare(b.date))
    const undated = f.filter(a => !a.date && !cancelled(a))
    const past = f.filter(a => !upcoming.includes(a) && !undated.includes(a)).sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    return { upcoming, undated, past }
  }
  function akceRow(a) {
    const m = st.meta[a.id] || {}, un = unreadAkce(a), act = a.id === st.aid
    const sc = STATUS_CLS[a.status]
    return `<a class="akce${act ? " active" : ""}${un ? " unread" : ""}" href="#/feed/${esc(a.id)}" data-aid="${esc(a.id)}" ${act ? 'aria-current="page"' : ""}>
      <span class="akce-ic">${ic("calendar")}</span>
      <span class="akce-t"><b>${esc(a.name)}</b><small>${esc(dateLine(a))}</small>${m.lastS ? `<small class="akce-last">${esc(fmtRel(m.lastAt))} · ${esc(m.lastS)}</small>` : `<small class="akce-last">Zatím bez příspěvků</small>`}</span>
      <span class="akce-side">${sc && sc !== "plan" ? `<span class="chip ${sc}">${esc(a.status)}</span>` : ""}${m.posts ? `<span class="akce-n">${ic("comment")}${m.posts}</span>` : ""}${un ? '<span class="dot" aria-label="Nové příspěvky"></span>' : ""}</span></a>`
  }
  // Na telefonu je zeď jako na Facebooku: pod příspěvkem počty reakcí a komentářů a tlačítka; komentáře jsou ve spodní kartě po klepnutí na „N komentářů“
  const mqPhone = matchMedia("(max-width: 768px)")
  const phone = () => mqPhone.matches
  mqPhone.addEventListener?.("change", () => { if (!phone()) closeThread(); renderPosts() })
  function ensureShell() {
    const host = $("#feed"); if (!host || host.dataset.built) return
    host.dataset.built = "1"
    host.innerHTML = `<div class="feed-list" id="feed-list">${h.mHead("Feed")}<header class="feed-list-head"><h2>Feed</h2>
        <div class="feed-search">${ic("search")}<input type="search" id="feed-q" placeholder="Hledat akci" aria-label="Hledat akci" autocomplete="off"></div></header>
        <div class="feed-items" id="feed-items"></div></div>
      <div class="feed-wall" id="feed-wall"><header class="room-head" id="feed-head"></header><div class="feed-scroll" id="feed-scroll"><div class="feed-col"><div id="feed-compose"></div><div id="feed-posts"></div></div></div></div>
      <div class="fsheet" id="feed-sheet" hidden></div>`
    $("#feed-q").addEventListener("input", e => { st.q = e.target.value; renderList() })
    host.addEventListener("input", onInput)
    host.addEventListener("keydown", onKey)
    host.addEventListener("paste", onPaste)
    host.addEventListener("change", onChange)
    host.addEventListener("load", () => syncLines(), true)
    addEventListener("resize", () => syncLines())
    host.addEventListener("submit", e => { e.preventDefault(); const k = e.target.dataset.ck; if (k) send(k) })
  }
  function renderList() {
    const el = $("#feed-items"); if (!el) return
    const all = akceList()
    if (!st.ready) { el.innerHTML = `<div class="empty-side"><p>Načítám akce…</p></div>`; return }
    if (!all.length) { el.innerHTML = `<div class="empty-side"><p>V databázi zatím nejsou žádné akce (zkoušky se sem nezobrazují).</p></div>`; return }
    const g = sorted(all)
    let html = ""
    if (g.upcoming.length) html += `<div class="sec"><span>Nadcházející</span></div>` + g.upcoming.map(akceRow).join("")
    if (g.undated.length) html += `<div class="sec"><span>Bez termínu</span></div>` + g.undated.map(akceRow).join("")
    if (g.past.length) {
      const open = st.showPast || !!st.q.trim() || g.past.some(a => a.id === st.aid)
      html += `<button class="sec sec-btn" data-act="f-past" aria-expanded="${open}"><span>Proběhlé a zrušené (${g.past.length})</span>${ic(open ? "down" : "chevron")}</button>` + (open ? g.past.map(akceRow).join("") : "")
    }
    if (!html) html = `<div class="empty-side"><p>Nic neodpovídá hledání.</p></div>`
    el.innerHTML = html
  }

  // ── Zeď akce ────────────────────────────────────────────────────
  function render() {
    ensureShell()
    const host = $("#feed"); if (!host) return
    host.dataset.v = st.aid ? "wall" : "list"
    renderList(); renderHead()
    const a = akceOf(st.aid)
    const comp = $("#feed-compose")
    if (!st.aid || !a) { comp.innerHTML = ""; comp.dataset.aid = ""; renderPosts(); return }
    if (comp.dataset.aid !== st.aid) { comp.dataset.aid = st.aid; comp.innerHTML = h.canWrite() ? composerHtml("post") : `<div class="readonly">${ic("lock")}<span>Jako host můžete příspěvky jen číst.</span></div>`; renderTray("post"); autosizeAll(comp); renderPollBox() }
    renderPosts()
  }
  function renderHead() {
    const el = $("#feed-head"); if (!el) return
    const a = akceOf(st.aid)
    const nIn = h.unreadInbox()
    const muteBtn = a ? `<button class="icon-btn" data-act="f-mute" aria-pressed="${h.isFeedMuted(st.aid)}" aria-label="${h.isFeedMuted(st.aid) ? "Zrušit ztlumení oznámení" : "Ztlumit oznámení z této akce"}" title="${h.isFeedMuted(st.aid) ? "Zrušit ztlumení" : "Ztlumit oznámení"}">${ic(h.isFeedMuted(st.aid) ? "megaOff" : "mega")}</button>` : ""
    const btns = `<div class="head-btns">${muteBtn}<button class="icon-btn d-only${S.panel === "inbox" ? " on" : ""}" data-act="panel" data-panel="inbox" aria-label="Oznámení" title="Oznámení">${ic("bell")}${nIn ? `<b class="tb-badge">${nIn > 99 ? "99+" : nIn}</b>` : ""}</button><button class="icon-btn d-only${S.panel === "members" ? " on" : ""}" data-act="panel" data-panel="members" aria-label="Členové" title="Členové">${ic("users")}</button></div>`
    const back = `<button class="icon-btn back" data-act="f-back" aria-label="Zpět na seznam akcí">${ic("back")}</button>`
    if (!a) { el.innerHTML = `${back}<div class="head-main"><div class="head-t"><h1>Feed</h1><p class="topic">Zeď každé akce: příspěvky, komentáře a reakce</p></div></div>${btns}`; return }
    const sc = STATUS_CLS[a.status]
    el.innerHTML = `${back}<div class="head-main"><div class="head-t"><h1>${ic("calendar")}${esc(a.name)}</h1><p class="topic">${esc(dateLine(a))}${a.status ? ` · <span class="chip ${sc || ""}">${esc(a.status)}</span>` : ""}</p></div></div>${btns}`
  }

  let postsQ = 0
  function renderPosts() { cancelAnimationFrame(postsQ); postsQ = requestAnimationFrame(doRenderPosts) }
  function doRenderPosts() {
    const el = $("#feed-posts"); if (!el) return
    if (!st.aid) { el.innerHTML = `<div class="empty"><div class="empty-ic">${ic("feed")}</div><h2>Vyberte akci</h2><p>Každá akce má svou zeď, kam se dají psát příspěvky a diskutovat pod nimi.</p></div>`; return }
    const a = akceOf(st.aid)
    if (!a) { el.innerHTML = st.ready ? `<div class="empty"><div class="empty-ic">${ic("calendar")}</div><h2>Akce nenalezena</h2><p>Tato akce už neexistuje, nebo je to zkouška (ty se ve Feedu nezobrazují).</p></div>` : ""; return }
    if (!st.loaded) { el.innerHTML = `<div class="feed-load"><div class="spinner"></div></div>`; return }
    const j = st.jump
    if (j) { st.openCm.add(j.pid); if (j.cid) { openChain(j.pid, st.comments[j.pid]?.[j.cid]?.parent); if (phone()) st.sheet = j.pid } }
    const active = document.activeElement, ck = active?.dataset?.ck, pos = ck ? [active.selectionStart, active.selectionEnd] : null
    const posts = [...st.posts.values()].sort((x, y) => y.id < x.id ? -1 : 1)
    el.innerHTML = (posts.length ? posts.map(postHtml).join("") : `<div class="empty"><div class="empty-ic">${ic("feed")}</div><h2>Zeď je zatím prázdná</h2><p>${h.canWrite() ? "Napište první příspěvek: domluvte dopravu, sdílejte fotky nebo nápady k této akci." : "Zatím tu nikdo nic nenapsal."}</p></div>`) +
      (st.hasMore ? `<div class="feed-more"><button class="btn" data-act="f-older">Starší příspěvky</button></div>` : "")
    for (const k of Object.keys(st.comp)) { if (k !== "post") { const ta = el.querySelector(`textarea[data-ck="${CSS.escape(k)}"]`); if (ta) { ta.value = st.comp[k].text || ""; autosize(ta) } renderTray(k) } }
    if (ck) { const ta = el.querySelector(`textarea[data-ck="${CSS.escape(ck)}"]`); if (ta) { ta.focus(); try { ta.setSelectionRange(pos[0], pos[1]) } catch {} } }
    if (st.replying && !ck) el.querySelector(`textarea[data-ck="${CSS.escape(st.replying)}"]`)?.focus()
    renderSheet(); doJump(); schedulePollTick(); observePosts(); syncLines()
  }

  // čas jako na Facebooku: právě teď, před X m / h / d, od týdne datum
  function relShort(ts) {
    if (!ts) return "právě teď"
    const d = Math.max(0, Date.now() - ts), m = Math.floor(d / 6e4)
    if (m < 1) return "právě teď"
    if (m < 60) return `před ${m} m`
    if (m < 1440) return `před ${Math.floor(m / 60)} h`
    if (m < 10080) return `před ${Math.floor(m / 1440)} d`
    const x = new Date(ts); return `${x.getDate()}. ${x.getMonth() + 1}.` + (x.getFullYear() === new Date().getFullYear() ? "" : " " + x.getFullYear())
  }
  const fullTime = ts => ts ? new Date(ts).toLocaleString("cs-CZ", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }) : ""
  const mediaOf = m => M.attHtml(m.att) + M.gifHtml(m.gif)
  const textOf = m => m.text ? `<div class="msg-text">${renderText(m.text, h.textCtx())}</div>` : ""
  const imgsOf = m => imageUrls(m.text).map(u => `<a class="img-prev" href="${esc(u)}" target="_blank" rel="noopener noreferrer"><img src="${esc(u)}" alt="Obrázek z odkazu" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></a>`).join("")

  // reakce: st.reactions[příspěvek][cíl][emoji][uid]
  const reactOf = (pid, tid) => st.reactions[pid]?.[tid] || {}
  const reactTotals = (pid, tid) => Object.entries(reactOf(pid, tid)).map(([e, u]) => [e, Object.keys(u || {})]).filter(([, u]) => u.length).sort((a, b) => b[1].length - a[1].length)
  const iReacted = (pid, tid) => Object.values(reactOf(pid, tid)).some(u => u?.[S.uid])
  const iLike = (pid, tid) => !!reactOf(pid, tid)[LIKE]?.[S.uid]
  function reactChips(pid, tid, small, except) {
    const t = reactTotals(pid, tid).filter(([e]) => e !== except); if (!t.length) return ""
    return `<span class="reacts${small ? " small" : ""}">${t.map(([e, u]) => `<button class="react${u.includes(S.uid) ? " mine" : ""}" data-act="f-react" data-pid="${esc(pid)}" data-tid="${esc(tid)}" data-e="${esc(e)}" aria-pressed="${u.includes(S.uid)}" aria-label="Reakce ${esc(e)}: ${u.length}" title="${esc(u.map(h.firstName).join(", "))}"><span>${esc(e)}</span><b>${u.length}</b></button>`).join("")}</span>`
  }
  function actionBtns(pid, tid, kind) {
    if (!h.canWrite()) return ""
    return `<button class="fa-btn${iLike(pid, tid) ? " on" : ""}" data-act="f-react" data-pid="${esc(pid)}" data-tid="${esc(tid)}" data-e="${LIKE}" aria-pressed="${iLike(pid, tid)}">${ic("thumb")}<span>Líbí se mi</span></button>` +
      `<button class="fa-btn icon" data-act="f-react-pick" data-pid="${esc(pid)}" data-tid="${esc(tid)}" aria-label="Další reakce" title="Další reakce">${ic("smile")}</button>`
  }

  const commentsOf = pid => Object.entries(st.comments[pid] || {}).map(([id, c]) => ({ id, ...c })).sort((a, b) => a.id < b.id ? -1 : 1)
  // řádek s počty pod příspěvkem: reakce vlevo (klepnutí ukáže, kdo reagoval), komentáře a zobrazení vpravo (klepnutí na zobrazení ukáže, kdo příspěvek viděl)
  const rxUsers = (pid, tid) => { const m = new Map(); for (const [e, u] of Object.entries(reactOf(pid, tid))) for (const uid of Object.keys(u || {})) { if (!m.has(uid)) m.set(uid, []); m.get(uid).push(e) } return m }
  const viewersOf = pid => Object.keys(st.views[pid] || {})
  function rxButton(pid, tid, cls, word) {
    const t = reactTotals(pid, tid), users = rxUsers(pid, tid).size; if (!users) return ""
    return `<button class="${cls}" data-act="f-reactors" data-pid="${esc(pid)}" data-tid="${esc(tid)}" aria-label="Kdo reagoval: ${users}"><span class="fp-emo">${t.slice(0, 3).map(([e]) => esc(e)).join("")}</span><b>${users}${word ? " " + plural(users, "reakce", "reakce", "reakcí") : ""}</b></button>`
  }
  // lišta pod příspěvkem: reakce, komentáře a zobrazení (ikona a počet), vpravo emoji, které členové zvolili (klepnutí ukáže kdo)
  function postBar(p, n) {
    const can = h.canWrite(), users = rxUsers(p.id, p.id).size, mine = iReacted(p.id, p.id), v = viewersOf(p.id).length, t = reactTotals(p.id, p.id)
    const btn = (act, icon, count, label, extra = "", on = false) => `<button class="fb${on ? " on" : ""}" data-act="${act}" data-pid="${esc(p.id)}"${extra} aria-label="${esc(label)}" title="${esc(label)}">${ic(icon)}<b>${count}</b></button>`
    const stat = (icon, count, label) => `<span class="fb static" aria-label="${esc(label)}" title="${esc(label)}">${ic(icon)}<b>${count}</b></span>`
    const rx = can ? btn("f-react-pick", "smile", users, "Reagovat", ` data-tid="${esc(p.id)}"`, mine) : stat("smile", users, "Reakce")
    const cm = phone() ? btn("f-thread", "comment", n, "Komentáře") : can ? btn("f-comment", "comment", n, "Komentovat") : n ? btn("f-expand", "comment", n, "Komentáře") : stat("comment", 0, "Komentáře")
    const vw = v ? btn("f-viewers", "eye", v, "Kdo příspěvek viděl") : stat("eye", 0, "Zobrazení")
    const emo = users ? `<button class="fp-rx" data-act="f-reactors" data-pid="${esc(p.id)}" data-tid="${esc(p.id)}" aria-label="Kdo reagoval: ${users}">${t.slice(0, 3).map(([e]) => `<i>${esc(e)}</i>`).join("")}</button>` : ""
    return `<div class="fp-bar"><div class="fp-btns">${rx}${cm}${vw}</div>${emo}</div>`
  }

  // ── Anketa ──────────────────────────────────────────────────────
  const POLL_MAX = 6
  const pollOpts = poll => Object.keys(poll.options || {}).sort().map(id => ({ id, t: poll.options[id].t }))
  const pollClosed = poll => Date.now() >= (poll.deadline || 0)
  // hlas jednoho člena: řetězec (jedna volba) nebo { id: true } (více voleb); počítají se jen možnosti, které v anketě ještě jsou
  const votesOf = (poll, v) => (typeof v === "string" ? [v] : Object.keys(v || {}).filter(k => v[k] === true)).filter(id => poll.options?.[id])
  function remaining(ms) {
    const m = Math.ceil(ms / 6e4)
    if (m < 1) return "méně než minutu"
    if (m < 60) return `${m} m`
    if (m < 1440) return `${Math.floor(m / 60)} h`
    const d = Math.floor(m / 1440), hh = Math.floor((m % 1440) / 60)
    return hh ? `${d} d ${hh} h` : `${d} d`
  }
  const dayLabel = ts => { const x = new Date(ts); return `${x.getDate()}. ${x.getMonth() + 1}. ${x.getFullYear()}` }
  function pollHtml(p) {
    const poll = p.poll; if (!poll) return ""
    const opts = pollOpts(poll), votes = st.votes[p.id] || {}, closed = pollClosed(poll), multi = poll.multi === true
    const mine = votesOf(poll, votes[S.uid])
    const cnt = Object.fromEntries(opts.map(o => [o.id, 0])); let voters = 0
    for (const v of Object.values(votes)) { const l = votesOf(poll, v); if (l.length) voters++; for (const id of l) cnt[id]++ }
    const top = Math.max(0, ...Object.values(cnt)), can = h.canWrite() && !closed
    const rows = opts.map(o => {
      const n = cnt[o.id], pct = voters ? Math.round(n * 100 / voters) : 0, on = mine.includes(o.id)
      const who = Object.entries(votes).filter(([, v]) => votesOf(poll, v).includes(o.id)).map(([u]) => h.firstName(u)).join(", ")
      return `<button type="button" class="po${multi ? " multi" : ""}${on ? " mine" : ""}${closed && top && n === top ? " win" : ""}" data-act="f-vote" data-pid="${esc(p.id)}" data-o="${esc(o.id)}" ${can ? "" : "disabled"} role="${multi ? "checkbox" : "radio"}" aria-checked="${on}" ${who ? `title="${esc(who)}"` : ""}>
        <span class="po-bar" style="width:${pct}%"></span><span class="po-mark">${on ? ic("check") : ""}</span><span class="po-t">${esc(o.t)}</span><span class="po-n">${voters ? pct + " %" : ""}</span></button>`
    }).join("")
    const foot = closed ? `Uzavřeno ${esc(dayLabel(poll.deadline))}` : `Zbývá ${esc(remaining(poll.deadline - Date.now()))}`
    const kind = multi ? "Vyberte jednu nebo více možností" : "Vyberte jednu možnost"
    return `<div class="poll${closed ? " closed" : ""}" data-pid="${esc(p.id)}" role="${multi ? "group" : "radiogroup"}" aria-label="${esc(poll.title || "Anketa")}">
      <div class="po-head">${ic("poll")}<b>${esc(poll.title || "Anketa")}</b></div>
      ${closed ? "" : `<div class="po-kind">${kind}</div>`}
      <div class="po-list">${rows}</div>
      <div class="po-foot">${voters} ${multi ? plural(voters, "hlasující", "hlasující", "hlasujících") : plural(voters, "hlas", "hlasy", "hlasů")} · ${foot}</div></div>`
  }
  let pollT = 0
  function schedulePollTick() {
    clearTimeout(pollT)
    const now = Date.now(), open = [...st.posts.values()].filter(p => p.poll && p.poll.deadline > now)
    if (!open.length) return
    const next = Math.min(...open.map(p => p.poll.deadline - now + 300), 60000)
    pollT = setTimeout(renderPosts, Math.max(1000, next))
  }

  function postHtml(p) {
    const cms = commentsOf(p.id), top = cms.filter(c => !c.parent), n = cms.length
    const shown = st.openCm.has(p.id) || top.length <= 2 ? top : top.slice(-2)
    const hidden = top.length - shown.length
    const imgs = imgsOf(p)
    return `<article class="fpost" id="fp-${esc(p.id)}" data-pid="${esc(p.id)}" aria-label="Příspěvek od ${esc(h.nameOf(p.uid))}">
      <header class="fp-head"><button class="plain" data-act="profile" data-uid="${esc(p.uid)}" aria-label="Profil: ${esc(h.nameOf(p.uid))}">${h.avatar(p.uid)}</button>
        <div class="fp-who"><button class="msg-name plain" data-act="profile" data-uid="${esc(p.uid)}">${esc(h.nameOf(p.uid))}</button><span class="sep" aria-hidden="true">·</span><time datetime="${p.ts ? new Date(p.ts).toISOString() : ""}" title="${esc(fullTime(p.ts))}">${esc(relShort(p.ts))}</time>${p.edited ? '<span class="sep" aria-hidden="true">·</span><span class="edited">upraveno</span>' : ""}</div>
        <button class="icon-btn sm" data-act="f-menu" data-pid="${esc(p.id)}" aria-label="Další akce" title="Další akce">${ic("more")}</button></header>
      <div class="fp-body">${textOf(p)}${mediaOf(p)}${imgs}</div>
      ${pollHtml(p)}
      ${postBar(p, n)}
      ${phone() ? "" : `<div class="fp-comments">
        ${hidden > 0 ? `<button class="fc-more" data-act="f-expand" data-pid="${esc(p.id)}">Zobrazit starší komentáře (${hidden})</button>` : ""}
        ${shown.map(c => commentHtml(p, c, cms)).join("")}
        ${h.canWrite() ? `<div class="fc-new">${h.avatar(S.uid, "sm")}${composerHtml(`c:${p.id}`, "Komentář…")}</div>` : ""}
      </div>`}</article>`
  }
  // seznamy uživatelů: kdo reagoval (s emoji vpravo) a kdo příspěvek viděl
  const userRow = (uid, right) => `<li class="ul-row">${h.avatar(uid)}<span class="ul-name">${esc(h.nameOf(uid))}</span>${right ? `<span class="ul-emo">${right}</span>` : ""}</li>`
  function openReactors(pid, tid) {
    const users = rxUsers(pid, tid); if (!users.size) return
    const tot = reactTotals(pid, tid)
    const list = f => [...users.entries()].filter(([, es]) => !f || es.includes(f)).sort((a, b) => h.nameOf(a[0]).localeCompare(h.nameOf(b[0]), "cs"))
    const draw = f => list(f).map(([uid, es]) => userRow(uid, f ? esc(f) : es.map(esc).join(" "))).join("")
    const el = h.openModal({ title: "Reakce", kind: "small", body: `<div class="rx-tabs" role="tablist">${[["", `Vše ${users.size}`], ...tot.map(([e, u]) => [e, `${e} ${u.length}`])].map(([e, l], i) => `<button type="button" role="tab" class="rx-tab${i ? "" : " on"}" data-f="${esc(e)}" aria-selected="${!i}">${esc(l)}</button>`).join("")}</div><ul class="ul" id="rx-list">${draw("")}</ul>` })
    el.addEventListener("click", e => { const b = e.target.closest(".rx-tab"); if (!b) return; $$(".rx-tab", el).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-selected", x === b) }); $("#rx-list", el).innerHTML = draw(b.dataset.f) })
  }
  function openViewers(pid) {
    const ids = viewersOf(pid).sort((a, b) => (st.views[pid][b] || 0) - (st.views[pid][a] || 0)); if (!ids.length) return
    h.openModal({ title: `Zobrazení (${ids.length})`, kind: "small", body: `<ul class="ul">${ids.map(u => userRow(u, "")).join("")}</ul>` })
  }

  // zobrazení příspěvku: člen ho viděl, když byl aspoň zpola (u dlouhých aspoň půl obrazovky) vidět po dobu necelé vteřiny; vlastní příspěvek se nepočítá
  let io = null; const viewTimers = new Map()
  function observePosts() {
    io?.disconnect(); viewTimers.forEach(clearTimeout); viewTimers.clear()
    if (!st.active || !st.aid) return
    io = new IntersectionObserver(es => {
      for (const e of es) {
        const pid = e.target.dataset.pid, r = e.intersectionRect, b = e.boundingClientRect
        const seen = e.isIntersecting && r.height >= Math.min(b.height * .5, innerHeight * .5)
        if (seen && !viewTimers.has(pid)) viewTimers.set(pid, setTimeout(() => { viewTimers.delete(pid); markViewed(pid) }, 700))
        else if (!seen && viewTimers.has(pid)) { clearTimeout(viewTimers.get(pid)); viewTimers.delete(pid) }
      }
    }, { threshold: [0, .25, .5, .75, 1] })
    $$(".fpost").forEach(el => { const p = st.posts.get(el.dataset.pid); if (p && p.uid !== S.uid && !st.views[p.id]?.[S.uid]) io.observe(el) })
  }
  function markViewed(pid) {
    const p = st.posts.get(pid); if (!p || p.uid === S.uid || st.views[pid]?.[S.uid] || st.viewSent.has(pid) || document.visibilityState !== "visible") return
    st.viewSent.add(pid)
    F.set(R(`feed/views/${st.aid}/${pid}/${S.uid}`), F.serverTimestamp()).catch(() => st.viewSent.delete(pid))
  }

  // spodní karta s vlákny komentářů (telefon)
  const vv = window.visualViewport
  function fitSheet() {
    const el = $("#feed-sheet"); if (!el || el.hidden) return
    el.style.setProperty("--vvh", (vv ? vv.height : innerHeight) + "px"); el.style.setProperty("--vvt", (vv ? vv.offsetTop : 0) + "px")
  }
  vv?.addEventListener("resize", fitSheet); vv?.addEventListener("scroll", fitSheet)
  function renderSheet() {
    const el = $("#feed-sheet"); if (!el) return
    const p = st.sheet && st.posts.get(st.sheet)
    if (!p || !phone()) { if (!el.hidden) hideSheet(el); return }
    const wasOpen = !el.hidden, sc = $(".fs-scroll", el), top0 = sc ? sc.scrollTop : 0
    const active = document.activeElement, inside = active && el.contains(active), ck = inside ? active.dataset?.ck : null, pos = ck ? [active.selectionStart, active.selectionEnd] : null
    const cms = commentsOf(p.id), tops = cms.filter(c => !c.parent), n = cms.length
    el.hidden = false
    el.innerHTML = `<div class="fs-backdrop" data-act="f-thread-close"></div>
      <section class="fs-card" role="dialog" aria-modal="true" aria-label="Komentáře">
        <header class="fs-head"><h3>${n ? `${n} ${plural(n, "komentář", "komentáře", "komentářů")}` : "Komentáře"}</h3><button class="icon-btn sm" data-act="f-thread-close" aria-label="Zavřít komentáře">${ic("close")}</button></header>
        <div class="fs-scroll">${tops.length ? tops.map(c => commentHtml(p, c, cms)).join("") : `<div class="fs-empty">Zatím tu nejsou žádné komentáře.${h.canWrite() ? " Napište první." : ""}</div>`}</div>
        ${h.canWrite() ? `<div class="fs-foot"><div class="fc-new">${h.avatar(S.uid, "sm")}${composerHtml(`c:${p.id}`, "Komentář…")}</div></div>` : ""}
      </section>`
    document.documentElement.classList.add("has-fsheet")
    fitSheet()
    for (const k of Object.keys(st.comp)) { if (k !== "post") { const ta = el.querySelector(`textarea[data-ck="${CSS.escape(k)}"]`); if (ta) { ta.value = st.comp[k].text || ""; autosize(ta) } renderTray(k) } }
    const sc2 = $(".fs-scroll", el)
    if (st.sheetStick) { st.sheetStick = false; sc2.scrollTop = sc2.scrollHeight } else sc2.scrollTop = top0
    if (ck) { const ta = el.querySelector(`textarea[data-ck="${CSS.escape(ck)}"]`); if (ta) { ta.focus(); try { ta.setSelectionRange(pos[0], pos[1]) } catch {} } }
    else if (st.replying) el.querySelector(`textarea[data-ck="${CSS.escape(st.replying)}"]`)?.focus()
    if (!wasOpen) requestAnimationFrame(() => el.classList.add("in"))
    if (st.sheetFocus) { st.sheetFocus = false; taOf(`c:${p.id}`)?.focus() }
    syncLines()
  }
  function hideSheet(el) { el.classList.remove("in"); el.hidden = true; el.innerHTML = ""; document.documentElement.classList.remove("has-fsheet") }
  function openThread(pid, focus) { st.sheet = pid; st.sheetFocus = !!focus; renderSheet() }
  function closeThread() { st.sheet = null; st.replying = null; const el = $("#feed-sheet"); if (el && !el.hidden) { el.classList.remove("in"); setTimeout(() => { if (!st.sheet) hideSheet(el) }, 300) } }
  // Vlákno má dvě úrovně: komentář a pod ním odpovědi (včetně odpovědí na odpovědi), které se řadí chronologicky vedle sebe a kdo komu odpovídá,
  // ukazuje zmínka v textu. Nové odpovědi se vždy věší na komentář nejvyšší úrovně; starší hlubší větve se vykreslí také zploštěně.
  const kids = (all, id) => all.filter(r => r.parent === id)
  const descendants = (all, id) => kids(all, id).flatMap(r => [r.id, ...descendants(all, r.id)])
  const openChain = (pid, cid) => { for (let g = 0; cid && g < 5; g++) { st.openRep.add(cid); cid = st.comments[pid]?.[cid]?.parent } }
  function commentHtml(p, c, all, depth = 0, rootId = c.id) {
    const sub = depth === 0 ? descendants(all, c.id).map(id => all.find(x => x.id === id)).filter(Boolean).sort((a, b) => a.id < b.id ? -1 : 1) : []
    const total = descendants(all, c.id).length
    const rkey = `c:${p.id}:${c.id}`
    const replyTo = depth === 0 ? c.id : rootId
    const open = st.openRep.has(c.id) || st.replying === rkey
    const canW = h.canWrite()
    return `<div class="fc d${depth}" id="fc-${esc(c.id)}" data-cid="${esc(c.id)}" data-pid="${esc(p.id)}">
      <button class="plain fc-av" data-act="profile" data-uid="${esc(c.uid)}" aria-label="Profil: ${esc(h.nameOf(c.uid))}">${h.avatar(c.uid, "sm")}</button>
      <div class="fc-main">
        <div class="fc-head"><button class="msg-name plain" data-act="profile" data-uid="${esc(c.uid)}">${esc(h.nameOf(c.uid))}</button><span class="sep" aria-hidden="true">·</span><time datetime="${c.ts ? new Date(c.ts).toISOString() : ""}" title="${esc(fullTime(c.ts))}">${esc(relShort(c.ts))}</time>${c.edited ? '<span class="sep" aria-hidden="true">·</span><span class="edited">upraveno</span>' : ""}<button class="icon-btn sm fc-more-btn" data-act="f-menu" data-pid="${esc(p.id)}" data-cid="${esc(c.id)}" aria-label="Další akce s komentářem" title="Další akce">${ic("more")}</button></div>
        <div class="fc-bubble">${textOf(c)}${mediaOf(c)}${imgsOf(c)}</div>
        <div class="fc-meta">
          <button class="fa-btn${iLike(p.id, c.id) ? " on" : ""}" data-act="f-react" data-pid="${esc(p.id)}" data-tid="${esc(c.id)}" data-e="${LIKE}" aria-pressed="${iLike(p.id, c.id)}" aria-label="Líbí se mi" ${canW ? "" : "disabled"}>${ic("thumb")}</button>
          ${canW ? `<button class="fa-btn" data-act="f-reply" data-pid="${esc(p.id)}" data-cid="${esc(replyTo)}" data-ru="${esc(c.uid)}" aria-label="Odpovědět" title="Odpovědět">${ic("reply")}</button><button class="fa-btn" data-act="f-react-pick" data-pid="${esc(p.id)}" data-tid="${esc(c.id)}" aria-label="Další reakce" title="Další reakce">${ic("smile")}</button>` : ""}
          ${rxButton(p.id, c.id, "fc-rx")}</div>
        ${sub.length && !open ? `<button class="fc-more" data-act="f-replies" data-pid="${esc(p.id)}" data-cid="${esc(c.id)}" aria-expanded="false">${ic("reply")} Zobrazit ${total} ${plural(total, "odpověď", "odpovědi", "odpovědí")}${ic("chevron")}</button>` : ""}
        ${(sub.length && open) || (canW && st.replying === rkey) ? `<div class="fc-replies">${sub.length && open ? sub.map(r => commentHtml(p, r, all, 1, c.id)).join("") : ""}${canW && st.replying === rkey ? `<div class="fc-new reply">${h.avatar(S.uid, "sm")}${composerHtml(rkey, "Odpověď…")}</div>` : ""}</div>` : ""}
        ${sub.length && open ? `<button class="fc-more less" data-act="f-replies-hide" data-pid="${esc(p.id)}" data-cid="${esc(c.id)}" aria-expanded="true">Skrýt odpovědi</button>` : ""}
      </div></div>`
  }

  // ── Psaní: příspěvek, komentář, odpověď ─────────────────────────
  const comp = k => st.comp[k] || (st.comp[k] = { text: "", files: [], gif: null, busy: false })
  const isPost = k => k === "post"
  // Pole pro psaní (příspěvek, komentář i odpověď): text vlevo (u odpovědi s čipem oslovení), vedle skupina tlačítek (zmínka, emoji, fotka, soubor, GIF, u příspěvku anketa), vpravo Odeslat.
  // Jakmile je text delší než řádek, tlačítka sjedou o řádek níž (třída multi na .comp, viz autosize).
  // Oslovení v odpovědi není součást textu: na začátek se připojí až při odeslání a jde odebrat křížkem (nebo klávesou Backspace v prázdném poli).
  function composerHtml(k, ph) {
    const post = isPost(k), reply = !post && k.split(":").length === 3
    const c = comp(k), to = reply && c.rto && c.ru && c.ru !== S.uid ? c.ru : null
    const tool = (act, icon, label, title = label) => `<button type="button" class="icon-btn" data-act="${act}" data-ck="${esc(k)}" aria-label="${label}" title="${title}">${ic(icon)}</button>`
    const label = post ? "Nový příspěvek" : reply ? "Odpověď" : "Komentář", send = post ? "Přidat příspěvek" : "Odeslat"
    return `<form class="${post ? "feed-comp" : "fcomp"}" data-ck="${esc(k)}" autocomplete="off" novalidate>
      <div class="ac hidden" data-ac="${esc(k)}" role="listbox" aria-label="Návrhy"></div>
      ${post ? `<div class="poll-edit hidden" data-pollbox></div>` : ""}
      <div class="comp">
        <div class="tray hidden" data-tray="${esc(k)}" aria-live="polite"></div>
        <div class="fc-write">
          ${reply ? `<span class="fc-to${to ? "" : " hidden"}" data-to="${esc(k)}"><span>${to ? esc(h.nameOf(to)) : ""}</span><button type="button" data-act="f-to-x" data-ck="${esc(k)}" aria-label="Neoslovovat" title="Neoslovovat">${ic("close")}</button></span>` : ""}
          <textarea data-ck="${esc(k)}" rows="1" maxlength="${MAX_TEXT + 200}" placeholder="${esc(ph || "Co je nového?")}" aria-label="${label}" enterkeyhint="${post ? "enter" : "send"}"></textarea>
        </div>
        <div class="fc-tools">
          ${tool("f-at", "at", "Zmínit člena", "Zmínit (@)")}${tool("f-emoji", "smile", "Vložit emoji")}${tool("f-photo", "image", "Přiložit fotku")}${tool("f-attach", "clip", "Přiložit soubor")}${post ? `<button type="button" class="icon-btn" data-act="f-poll" aria-label="Přidat anketu" title="Anketa" aria-pressed="false">${ic("poll")}</button>` : ""}${tool("f-gif", "sticker", "Vložit GIF")}
        </div>
        <button type="submit" class="icon-btn send" aria-label="${send}" title="${send}">${ic("send")}</button>
      </div></form>`
  }
  // Editor ankety (stejný pro nový příspěvek i pozdější úpravu): název nahoře, typ, možnosti dole, uzávěrka.
  // Stav pe = { title, multi, opts: [{ id, t }], date, dl }; id mají jen možnosti, které už v anketě jsou.
  const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d }
  const newPoll = () => ({ title: "", multi: false, opts: [{ id: null, t: "" }, { id: null, t: "" }], date: isoDay(addDays(3)), dl: null })
  const pollToEdit = poll => ({ title: poll.title || "", multi: poll.multi === true, opts: pollOpts(poll).map(o => ({ id: o.id, t: o.t })), date: isoDay(new Date(poll.deadline)), dl: poll.deadline })
  function pollEditor(box, pe, { lockType = false, counts = {} } = {}) {
    const draw = focus => {
      const o = pe.opts
      box.innerHTML = `<input type="text" class="pe-name" data-pt maxlength="100" value="${esc(pe.title)}" placeholder="Název ankety" aria-label="Název ankety" autocomplete="off">
        <div class="seg wide pe-type" role="radiogroup" aria-label="Typ ankety">${[[false, "Jedna možnost"], [true, "Více možností"]].map(([m, l]) => `<button type="button" role="radio" aria-checked="${pe.multi === m}" class="${pe.multi === m ? "on" : ""}" data-pm="${m ? 1 : 0}" ${lockType && pe.multi !== m ? "disabled" : ""}>${l}</button>`).join("")}</div>
        ${lockType ? `<div class="pe-note">Typ už nejde změnit, protože někdo hlasoval.</div>` : ""}
        <div class="pe-opts">${o.map((x, i) => `<div class="pe-row"><span class="pe-mark${pe.multi ? " multi" : ""}" aria-hidden="true"></span><input type="text" data-po="${i}" maxlength="80" value="${esc(x.t)}" placeholder="Možnost ${i + 1}" aria-label="Možnost ${i + 1}" autocomplete="off">${counts[x.id] ? `<small class="pe-n">${counts[x.id]} ${plural(counts[x.id], "hlas", "hlasy", "hlasů")}</small>` : ""}${o.length > 2 ? `<button type="button" class="icon-btn sm" data-pdel="${i}" aria-label="Odebrat možnost ${i + 1}">${ic("close")}</button>` : ""}</div>`).join("")}</div>
        <div class="pe-foot">${o.length < POLL_MAX ? `<button type="button" class="fc-more" data-padd>${ic("plus")} Přidat možnost</button>` : "<span></span>"}<label class="pe-date">Hlasovat lze do <input type="date" data-pd value="${esc(pe.date)}" min="${isoDay(new Date())}" max="${isoDay(addDays(365))}" aria-label="Uzávěrka ankety"></label></div>`
      if (focus === "last") box.querySelector(`[data-po="${o.length - 1}"]`)?.focus()
      else if (focus === "title") box.querySelector("[data-pt]")?.focus()
    }
    box.oninput = e => { const f = e.target; if (f.matches("[data-pt]")) pe.title = f.value; else if (f.matches("[data-po]")) pe.opts[+f.dataset.po].t = f.value; else if (f.matches("[data-pd]") && f.value) pe.date = f.value }
    box.onchange = box.oninput
    box.onclick = e => {
      const b = e.target.closest("button"); if (!b || !box.contains(b)) return
      if (b.dataset.pm !== undefined && !b.disabled) { pe.multi = b.dataset.pm === "1"; draw() }
      else if (b.dataset.padd !== undefined && pe.opts.length < POLL_MAX) { pe.opts.push({ id: null, t: "" }); draw("last") }
      else if (b.dataset.pdel !== undefined && pe.opts.length > 2) { pe.opts.splice(+b.dataset.pdel, 1); draw() }
    }
    draw()
    return { focus: () => draw("title") }
  }
  // z editoru složí poll pro databázi; vrací { poll } nebo { error }
  function buildPoll(pe) {
    const title = pe.title.trim(); if (!title) return { error: "Zadejte název ankety." }
    const opts = pe.opts.map(o => ({ id: o.id, t: o.t.trim() })).filter(o => o.t)
    if (opts.length < 2) return { error: "Anketa potřebuje aspoň dvě možnosti." }
    if (new Set(opts.map(o => fold(o.t))).size !== opts.length) return { error: "Možnosti ankety se nesmí opakovat." }
    const free = Array.from({ length: POLL_MAX }, (_, i) => "o" + i).filter(id => !opts.some(o => o.id === id))
    for (const o of opts) if (!o.id) o.id = free.shift()
    const [y, m, d] = pe.date.split("-").map(Number)
    const unchanged = pe.dl && pe.date === isoDay(new Date(pe.dl))
    const deadline = unchanged ? pe.dl : new Date(y, m - 1, d, 23, 59, 59).getTime()
    if (!unchanged && !(deadline > Date.now() + 60e3)) return { error: "Uzávěrka ankety musí být v budoucnu." }
    return { poll: { title, multi: pe.multi, options: Object.fromEntries(opts.map(o => [o.id, { t: o.t }])), deadline } }
  }
  function renderPollBox(focus) {
    const box = $("[data-pollbox]"), c = comp("post"), on = !!c.poll
    $$('[data-act="f-poll"]').forEach(b => { b.classList.toggle("on", on); b.setAttribute("aria-pressed", on) })
    const ta = taOf("post"); if (ta) { ta.placeholder = on ? "Text k anketě…" : "Co je nového?"; autosize(ta) }
    if (!box) return
    box.classList.toggle("hidden", !on)
    if (!on) { box.innerHTML = ""; return }
    const ed = pollEditor(box, c.poll)
    if (focus) ed.focus()
  }
  const fit = ta => { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 220) + "px" }
  // pole je na jeden řádek, dokud se text vejde; delší text nebo nový řádek přesune tlačítka pod něj (a drží se tak, dokud pole není prázdné)
  const autosize = ta => {
    fit(ta)
    const box = ta.closest(".feed-comp .comp, .fcomp .comp"); if (!box) return
    if (!ta.value) {   // prázdné pole: tlačítka vedle, ale jen když zbyde dost místa pro zástupný text (jinak pod něj)
      box.classList.remove("multi"); fit(ta)
      if (ta.offsetParent && ta.clientWidth < 170) { box.classList.add("multi"); fit(ta) }
      return
    }
    const cs = getComputedStyle(ta), one = (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3) + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
    if (!box.classList.contains("multi") && (ta.value.includes("\n") || ta.scrollHeight > one * 1.4)) { box.classList.add("multi"); fit(ta) }
  }
  const autosizeAll = root => $$("textarea", root).forEach(autosize)
  const formOf = k => $(`form[data-ck="${CSS.escape(k)}"]`)
  const taOf = k => $(`textarea[data-ck="${CSS.escape(k)}"]`)

  function onInput(e) {
    const ta = e.target; if (!ta.matches?.("textarea[data-ck]")) return
    const k = ta.dataset.ck; comp(k).text = ta.value; autosize(ta)
    const upto = ta.value.slice(0, ta.selectionStart), m = upto.match(/(^|\s)@([^\s@#]{0,30})$/)
    if (!m) return closeAc(k)
    const q = fold(m[2])
    ac = { k, range: [ta.selectionStart - m[2].length - 1, ta.selectionStart], idx: 0, items: Object.keys(S.users).filter(u => u !== S.uid && h.memberOfUid(u) && fold(h.nameOf(u)).includes(q)).slice(0, 6).map(u => ({ label: "@" + h.nameOf(u), token: `<@${u}>`, uid: u, sub: h.memberOfUid(u).voice || "" })) }
    renderAc()
  }
  let ac = { k: null, items: [], idx: 0, range: null }
  function renderAc() {
    const el = $(`[data-ac="${CSS.escape(ac.k || "")}"]`); if (!el) return
    if (!ac.items.length) return closeAc(ac.k)
    el.classList.remove("hidden")
    el.innerHTML = ac.items.map((it, i) => `<button type="button" role="option" class="ac-item${i === ac.idx ? " on" : ""}" data-act="f-ac" data-i="${i}" aria-selected="${i === ac.idx}">${h.avatar(it.uid, "sm")}<span><b>${esc(it.label)}</b><small>${esc(it.sub)}</small></span></button>`).join("")
  }
  function closeAc(k) { ac = { k: null, items: [], idx: 0, range: null }; $$("[data-ac]").forEach(el => el.classList.add("hidden")) }
  function pickAc(i) {
    const it = ac.items[i], ta = ac.k && taOf(ac.k); if (!it || !ta || !ac.range) return
    st.labels.set(it.label, it.token)
    ta.value = ta.value.slice(0, ac.range[0]) + it.label + " " + ta.value.slice(ac.range[1])
    comp(ac.k).text = ta.value
    const pos = ac.range[0] + it.label.length + 1
    ta.setSelectionRange(pos, pos); ta.focus(); closeAc(); autosize(ta)
  }
  // čip s oslovením v odpovědi: ukáže nebo schová podle stavu pole
  function syncTo(k) {
    const el = $(`[data-to="${CSS.escape(k)}"]`); if (!el) return
    const c = comp(k), on = !!(c.rto && c.ru && c.ru !== S.uid)
    el.classList.toggle("hidden", !on); const n = el.firstElementChild; if (n) n.textContent = on ? h.nameOf(c.ru) : ""
    syncLines()
  }
  // linie vlákna: svislá čára od avataru komentáře k první odpovědi (vzdálenost zná až rozložení, proto se měří)
  function syncLines() {
    for (const ta of document.querySelectorAll(".feed-comp textarea, .fcomp textarea")) autosize(ta)
    for (const w of document.querySelectorAll(".fc-write")) { const to = w.querySelector(".fc-to"); w.style.setProperty("--to-w", to && !to.classList.contains("hidden") ? to.offsetWidth + 6 + "px" : "0px") }
    for (const rep of document.querySelectorAll(".fc.d0 > .fc-main > .fc-replies")) {
      const av = rep.parentElement.parentElement.querySelector(":scope > .fc-av"); if (!av) continue
      const up = Math.max(0, Math.round(rep.getBoundingClientRect().top - av.getBoundingClientRect().bottom) - 2)
      rep.style.setProperty("--up", up + "px")
    }
  }
  function onKey(e) {
    const ta = e.target; if (!ta.matches?.("textarea[data-ck]")) return
    if (e.key === "Backspace" && !ta.value && !ta.selectionStart && st.comp[ta.dataset.ck]?.rto) { e.preventDefault(); st.comp[ta.dataset.ck].rto = false; return syncTo(ta.dataset.ck) }
    if (ac.items.length && ac.k === ta.dataset.ck) {
      if (e.key === "ArrowDown") { e.preventDefault(); ac.idx = (ac.idx + 1) % ac.items.length; return renderAc() }
      if (e.key === "ArrowUp") { e.preventDefault(); ac.idx = (ac.idx - 1 + ac.items.length) % ac.items.length; return renderAc() }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); return pickAc(ac.idx) }
      if (e.key === "Escape") { e.preventDefault(); return closeAc() }
    }
    if (e.key === "Escape" && st.replying === ta.dataset.ck) { st.replying = null; renderPosts() }
    else if (e.key === "Escape" && st.sheet) { closeThread() }
    if (e.key === "Enter" && !e.shiftKey && !h.isTouch() && !isPost(ta.dataset.ck)) { e.preventDefault(); send(ta.dataset.ck) }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && isPost(ta.dataset.ck)) { e.preventDefault(); send(ta.dataset.ck) }
  }
  function onPaste(e) {
    const ta = e.target; if (!ta.matches?.("textarea[data-ck]")) return
    const fs = [...(e.clipboardData?.files || [])]
    if (fs.length) { e.preventDefault(); addFiles(ta.dataset.ck, fs) }
  }
  function onChange(e) { const fin = e.target; if (fin.matches?.("input[data-feed-file]")) { addFiles(fin.dataset.ck, [...fin.files]); fin.value = "" } }

  // přílohy
  function addFiles(k, files) {
    if (!h.canWrite() || !files.length) return
    const c = comp(k), max = isPost(k) ? M.MAX_ATT : 1
    for (const f of files) {
      if (c.files.length >= max) { h.toast(max === 1 ? "K jednomu komentáři lze přiložit jeden soubor." : `Najednou lze přiložit nejvýše ${max} souborů.`); break }
      const item = { key: Math.random().toString(36).slice(2), name: f.name || "soubor", size: f.size, status: "up", previewUrl: /^image\//.test(f.type) ? URL.createObjectURL(f) : "" }
      c.files.push(item); uploadItem(k, item, f)
    }
    renderTray(k)
  }
  async function uploadItem(k, item, f) {
    const aid = st.aid
    try {
      const p = await M.prepareFile(f)
      item.name = p.name; item.size = p.blob.size
      if (p.blob.size > M.MAX_FILE) throw new Error(`Soubor je větší než ${M.MAX_FILE / 1048576} MB.`)
      const r = await M.upload(S.user, p.blob, { kind: "feed", aid, name: p.name })
      item.file = { u: r.url, n: r.name, m: r.mime || "", s: r.size, w: p.w, h: p.h }
      item.status = "ok"
    } catch (e) { console.warn(e); item.status = "err"; item.err = e.message || "Nahrání se nezdařilo" }
    if ((st.comp[k]?.files || []).includes(item)) renderTray(k)
  }
  function renderTray(k) {
    const el = $(`[data-tray="${CSS.escape(k)}"]`); if (!el) return
    const c = st.comp[k] || { files: [], gif: null }
    el.classList.toggle("hidden", !c.files.length && !c.gif)
    el.innerHTML = c.files.map(i => `<div class="tray-item ${i.status}">${i.previewUrl ? `<img src="${esc(i.previewUrl)}" alt="">` : `<span class="tray-ic">${ic("file")}</span>`}
      <span class="tray-name"><b>${esc(i.name)}</b><small>${i.status === "up" ? "Nahrávám…" : i.status === "err" ? esc(i.err) : esc(M.fmtSize(i.size))}</small></span>
      <button type="button" class="icon-btn sm" data-act="f-tray-del" data-ck="${esc(k)}" data-k="${esc(i.key)}" aria-label="Odebrat ${esc(i.name)}">${ic("close")}</button></div>`).join("") +
      (c.gif ? `<div class="tray-item ok"><img src="${esc(c.gif.p || c.gif.u)}" alt="GIF" referrerpolicy="no-referrer"><span class="tray-name"><b>GIF</b><small>${esc(c.gif.t || "Giphy")}</small></span><button type="button" class="icon-btn sm" data-act="f-tray-del" data-ck="${esc(k)}" data-k="gif" aria-label="Odebrat GIF">${ic("close")}</button></div>` : "")
  }
  function pickFiles(k, accept = "") {
    let fin = $("#feed-file"); if (!fin) { fin = document.createElement("input"); fin.type = "file"; fin.id = "feed-file"; fin.hidden = true; fin.setAttribute("data-feed-file", ""); $("#feed").appendChild(fin) }
    fin.multiple = isPost(k); fin.accept = accept; fin.dataset.ck = k; fin.click()
  }

  // GIF z Giphy (vyhledávání přes funkci chatGifs)
  function gifDialog(k) {
    if (!h.canWrite()) return
    let q = "", gifs = [], busy = false
    const el = h.openModal({ title: "GIF", kind: "sheet-menu mp-sheet", body: `<div class="mp"><input type="search" class="mp-q" placeholder="Hledat GIF" aria-label="Hledat GIF" autocomplete="off"><div class="mp-body"><div class="mp-grid g"></div><p class="mp-hint"></p><p class="mp-credit">Powered by GIPHY</p></div></div>` })
    const grid = $(".mp-grid", el), hint = $(".mp-hint", el), input = $("input", el)
    const load = async () => {
      if (busy) return; busy = true
      hint.textContent = "Načítám…"; grid.innerHTML = ""
      try {
        gifs = await M.searchGifs(S.user, q, 0)
        grid.innerHTML = gifs.map((g, i) => `<button type="button" class="mp-gif" data-i="${i}" aria-label="${esc(g.t || "GIF")}"><img src="${esc(g.p)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join("")
        hint.textContent = gifs.length ? "" : "Nic nenalezeno."
      } catch (e) { hint.textContent = e.status === 503 ? "GIFy zatím nejsou zapnuté. Správce musí doplnit klíč Giphy." : (e.message || "GIFy se nepodařilo načíst.") }
      busy = false
    }
    let t; input.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { q = input.value.trim(); load() }, 350) })
    el.addEventListener("click", e => {
      const b = e.target.closest(".mp-gif"); if (!b) return
      const g = gifs[+b.dataset.i]; if (!g) return
      comp(k).gif = { u: g.u, p: g.p, w: g.w, h: g.h, t: g.t || "" }
      h.closeModal(el); renderTray(k); taOf(k)?.focus()
    })
    load()
  }

  const tokenize = text => { let out = text; for (const [label, token] of [...st.labels.entries()].sort((a, b) => b[0].length - a[0].length)) if (out.includes(label)) out = out.split(label).join(token); return out }
  const detokenize = text => String(text || "").replace(/<@([\w-]{6,64})>/g, (m, u) => { const l = "@" + h.nameOf(u); st.labels.set(l, m); return l }).replace(/<@&(\w+)>/g, (m, k) => { const l = "@" + k; st.labels.set(l, m); return l })
  const parseMentions = text => { const o = {}; for (const m of text.matchAll(/<@([\w-]{6,64})>/g)) o[m[1]] = true; return o }
  const compactAtt = a => Object.fromEntries(Object.entries({ u: a.u, n: a.n, m: a.m || "", s: a.s, w: a.w || null, h: a.h || null }).filter(([, v]) => v !== null))

  async function send(k) {
    const c = comp(k), a = akceOf(st.aid)
    if (!a || c.busy || !h.canWrite()) return
    if (c.files.some(i => i.status === "up")) return h.toast("Počkejte, soubory se ještě nahrávají.")
    const att = c.files.filter(i => i.status === "ok").map(i => i.file)
    if (c.files.some(i => i.status === "err") && !att.length && !c.text.trim() && !c.gif) return h.toast("Nahrání se nezdařilo. Odstraňte soubor a zkuste to znovu.")
    const body = tokenize(c.text).trim(), toUid = !isPost(k) && c.rto && c.ru && c.ru !== S.uid ? c.ru : null
    const text = toUid && body ? `<@${toUid}> ${body}` : body
    let pollItem = null
    if (isPost(k) && c.poll) { const r = buildPoll(c.poll); if (r.error) return h.toast(r.error); pollItem = r.poll }
    if (!text && !att.length && !c.gif && !pollItem) return
    if (text.length > MAX_TEXT) return h.toast(`Text je příliš dlouhý (nejvýše ${MAX_TEXT} znaků).`)
    const [, pidK, parent] = k.split(":")
    const aid = st.aid, upd = {}
    const item = { uid: S.uid, text, ts: F.serverTimestamp() }
    const mentions = parseMentions(text)
    if (Object.keys(mentions).length) item.mentions = mentions
    if (att.length) item.att = att.map(compactAtt)
    if (c.gif) item.gif = c.gif
    if (pollItem) item.poll = pollItem
    const label = text ? "" : (pollItem ? "Anketa: " + pollItem.title : M.mediaLabel(item))
    let pid, cid
    if (isPost(k)) {
      pid = F.push(R(`feed/posts/${aid}`)).key
      upd[`feed/posts/${aid}/${pid}`] = item
      upd[`feed/meta/${aid}/posts`] = F.increment(1)
    } else {
      pid = pidK; cid = F.push(R(`feed/comments/${aid}/${pid}`)).key
      if (parent) { item.parent = parent; const ru = st.replying === k && comp(k).rto ? comp(k).ru : null; if (ru) item.ru = ru }
      upd[`feed/comments/${aid}/${pid}/${cid}`] = item
    }
    const summary = clip(h.snippet(text || label, 90), 90)
    upd[`feed/meta/${aid}/lastAt`] = F.serverTimestamp()
    upd[`feed/meta/${aid}/lastBy`] = S.uid
    upd[`feed/meta/${aid}/lastS`] = isPost(k) ? (item.poll ? clip("Anketa: " + item.poll.title, 120) : summary) : clip(`${h.firstName(S.uid)}: ${summary}`, 120)
    upd[`feed/reads/${S.uid}/${aid}`] = F.serverTimestamp()
    // oznámení: zmínění, autor komentáře, na který odpovídám, autor příspěvku
    const rec = new Map(), add = (uid, kind) => { if (uid && uid !== S.uid && h.memberOfUid(uid) && !rec.has(uid)) rec.set(uid, kind) }
    for (const u of Object.keys(mentions)) add(u, "mention")
    if (!isPost(k)) { if (parent) add(st.comments[pid]?.[parent]?.uid, "reply"); add(item.ru, "reply"); add(st.posts.get(pid)?.uid, "comment") }
    for (const [uid, kind] of rec) {
      const nk = F.push(R("inbox/" + uid)).key
      upd[`inbox/${uid}/${nk}`] = { kind, from: S.uid, rid: "feed", aid, pid, ...(cid ? { mid: cid } : {}), ts: F.serverTimestamp(), s: clip(h.snippet(text, 120) || label, 120), rn: clip(a.name, 60), read: false }
    }
    c.busy = true
    try {
      await F.update(R(""), upd)
      ;(c.files || []).forEach(i => i.previewUrl && URL.revokeObjectURL(i.previewUrl))
      delete st.comp[k]; st.labels.clear()
      if (st.replying === k) st.replying = null
      const ta = taOf(k); if (ta) { ta.value = ""; autosize(ta) }
      renderTray(k); if (isPost(k)) renderPollBox(); renderPosts()
      if (!isPost(k)) { st.openCm.add(pid); if (parent) openChain(pid, parent); else if (st.sheet === pid) st.sheetStick = true; renderPosts() }
    } catch (e) { c.busy = false; h.fail(e, isPost(k) ? "Příspěvek se nepodařilo odeslat" : "Komentář se nepodařilo odeslat"); return }
    c.busy = false
  }

  // ── Reakce, úpravy, mazání ──────────────────────────────────────
  async function react(pid, tid, emoji) {
    if (!h.canWrite()) return
    // jeden člen má na jeden příspěvek (komentář) jednu reakci: nová nahradí předchozí, stejná ji zruší
    const cur = reactOf(pid, tid), mine = !!cur[emoji]?.[S.uid], base = `feed/reactions/${st.aid}/${pid}/${tid}`
    const upd = {}
    for (const [e, u] of Object.entries(cur)) if (u?.[S.uid]) upd[`${base}/${e}/${S.uid}`] = null
    if (!mine) upd[`${base}/${emoji}/${S.uid}`] = true
    try { await F.update(R(""), upd) } catch (e) { h.fail(e, "Reakci se nepodařilo uložit") }
  }
  const findItem = (pid, cid) => cid ? st.comments[pid]?.[cid] && { id: cid, ...st.comments[pid][cid] } : st.posts.get(pid)
  function menu(anchor, pid, cid) {
    const it = findItem(pid, cid); if (!it) return
    const mine = it.uid === S.uid
    h.openMenu(anchor, [
      mine && h.canWrite() && { id: "edit", icon: "edit", label: it.poll ? "Upravit text" : "Upravit", run: () => editDialog(pid, cid) },
      mine && h.canWrite() && !cid && it.poll && { id: "edit-poll", icon: "poll", label: "Upravit anketu", run: () => editPoll(pid) },
      !cid && { id: "link", icon: "link", label: "Kopírovat odkaz na příspěvek", run: async () => h.toast(await h.copyText(`${h.ownBase}#/feed/${st.aid}/${pid}`) ? "Odkaz zkopírován" : "Kopírování se nepovedlo") },
      it.text && { id: "copy", icon: "copy", label: "Kopírovat text", run: async () => h.toast(await h.copyText(h.snippet(it.text, 4000)) ? "Text zkopírován" : "Kopírování se nepovedlo") },
      (mine || h.isMod() || (cid && st.posts.get(pid)?.uid === S.uid)) && h.canWrite() && { sep: true },
      (mine || h.isMod()) && h.canWrite() && { id: "del", icon: "trash", label: "Smazat", danger: true, run: () => remove(pid, cid) }
    ].map(x => x || null), { title: cid ? "Komentář" : "Příspěvek" })
  }
  // Úprava ankety autorem po zveřejnění: název, typ (dokud nikdo nehlasoval), možnosti a uzávěrka
  function editPoll(pid) {
    const it = st.posts.get(pid); if (!it?.poll) return
    const votes = st.votes[pid] || {}, counts = {}
    for (const v of Object.values(votes)) for (const id of votesOf(it.poll, v)) counts[id] = (counts[id] || 0) + 1
    const pe = pollToEdit(it.poll)
    const el = h.openModal({ title: "Upravit anketu", body: `<div class="poll-edit in-modal" id="f-pe"></div>`, actions: `<button class="btn" data-act="close-modal">Zrušit</button><button class="btn primary" id="f-pe-ok">Uložit</button>` })
    pollEditor($("#f-pe", el), pe, { lockType: Object.keys(votes).length > 0, counts })
    $("#f-pe-ok", el).addEventListener("click", async () => {
      const r = buildPoll(pe); if (r.error) return h.toast(r.error)
      const gone = (it.poll.options ? Object.keys(it.poll.options) : []).filter(id => !r.poll.options[id] && counts[id])
      if (gone.length && !await h.confirmDialog("Odebrat možnosti s hlasy?", "Hlasy pro odebrané možnosti se přestanou počítat.", "Odebrat", true)) return
      try { await F.update(R(`feed/posts/${st.aid}/${pid}`), { poll: r.poll, edited: F.serverTimestamp() }); h.closeModal(el); h.toast("Anketa upravena") } catch (e) { h.fail(e, "Úprava ankety se nepodařila") }
    })
  }
  function editDialog(pid, cid) {
    const it = findItem(pid, cid); if (!it) return
    st.labels.clear()
    const el = h.openModal({ title: cid ? "Upravit komentář" : "Upravit příspěvek", body: `<textarea class="f-edit" id="f-edit" rows="5" maxlength="${MAX_TEXT + 200}" aria-label="Text">${esc(detokenize(it.text))}</textarea>`, actions: `<button class="btn" data-act="close-modal">Zrušit</button><button class="btn primary" id="f-edit-ok">Uložit</button>` })
    $("#f-edit-ok", el).addEventListener("click", async () => {
      const text = tokenize($("#f-edit", el).value).trim()
      if (!text && !(it.att || it.gif || it.poll)) return h.toast("Text nesmí být prázdný. Chcete-li ho odstranit, použijte Smazat.")
      if (text === it.text) return h.closeModal(el)
      const path = cid ? `feed/comments/${st.aid}/${pid}/${cid}` : `feed/posts/${st.aid}/${pid}`
      const ms = parseMentions(text)
      try { await F.update(R(path), { text, edited: F.serverTimestamp(), mentions: Object.keys(ms).length ? ms : null }); h.closeModal(el) } catch (e) { h.fail(e, "Úprava se nepodařila") }
    })
  }
  async function remove(pid, cid) {
    const it = findItem(pid, cid); if (!it) return
    const replies = cid ? descendants(commentsOf(pid), cid).map(id => ({ id })) : []
    const what = cid ? "komentář" : "příspěvek"
    const extra = cid ? (replies.length ? ` Zmizí i ${replies.length} ${plural(replies.length, "odpověď", "odpovědi", "odpovědí")} pod ním.` : "") : (commentsOf(pid).length ? " Zmizí i všechny komentáře pod ním." : "")
    if (!await h.confirmDialog(`Smazat ${what}?`, `Vrátit to nejde.${extra}`, "Smazat", true)) return
    const aid = st.aid, upd = {}
    if (cid) {
      for (const x of [cid, ...replies.map(r => r.id)]) { upd[`feed/comments/${aid}/${pid}/${x}`] = null; upd[`feed/reactions/${aid}/${pid}/${x}`] = null }
    } else {
      upd[`feed/posts/${aid}/${pid}`] = null; upd[`feed/comments/${aid}/${pid}`] = null; if (it.poll) upd[`feed/votes/${aid}/${pid}`] = null; if (st.views[pid]) upd[`feed/views/${aid}/${pid}`] = null; upd[`feed/reactions/${aid}/${pid}`] = null
      if ((st.meta[aid]?.posts || 0) > 0) upd[`feed/meta/${aid}/posts`] = F.increment(-1)
    }
    try { await F.update(R(""), upd) } catch (e) { h.fail(e, `Smazání se nepodařilo`) }
  }

  // přeskok na příspěvek nebo komentář (z oznámení nebo odkazu); čeká se, až se data načtou a vykreslí
  function doJump() {
    const j = st.jump; if (!j) return
    const el = $("#" + (j.cid ? "fc-" : "fp-") + CSS.escape(j.cid || j.pid)); if (!el) return
    st.jump = null
    el.scrollIntoView({ block: "center" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 2200)
  }

  const actions = {
    "f-past": () => { st.showPast = !st.showPast; renderList() },
    "f-back": () => { h.setHash("#/feed") },
    "f-mute": () => st.aid && h.toggleFeedMute(st.aid),
    "f-older": () => loadOlder(),
    "f-react": el => react(el.dataset.pid, el.dataset.tid, el.dataset.e),
    "f-react-pick": el => h.openEmojiPicker(el, null, e => react(el.dataset.pid, el.dataset.tid, e)),
    "f-menu": el => menu(el, el.dataset.pid, el.dataset.cid),
    "f-expand": el => { st.openCm.add(el.dataset.pid); renderPosts() },
    "f-replies": el => { st.openRep.add(el.dataset.cid); renderPosts() },
    "f-replies-hide": el => { st.openRep.delete(el.dataset.cid); if (st.replying === `c:${el.dataset.pid || ""}:${el.dataset.cid}`) st.replying = null; renderPosts() },
    "f-reactors": el => openReactors(el.dataset.pid, el.dataset.tid),
    "f-viewers": el => openViewers(el.dataset.pid),
    "f-thread": el => openThread(el.dataset.pid, el.dataset.focus === "1"),
    "f-thread-close": () => closeThread(),
    "f-comment": el => { const pid = el.dataset.pid; st.openCm.add(pid); renderPosts(); requestAnimationFrame(() => requestAnimationFrame(() => $(`#fp-${CSS.escape(pid)} .fp-comments`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }))) },
    "f-reply": el => {
      const { pid, cid, ru } = el.dataset, k = `c:${pid}:${cid}`
      st.replying = k; openChain(pid, cid); st.openCm.add(pid)
      const c = comp(k); c.ru = ru; c.rto = true
      renderPosts()
    },
    "f-poll": () => { const c = comp("post"); c.poll = c.poll ? null : newPoll(); renderPollBox(!!c.poll) },
    "f-vote": async el => {
      const p = st.posts.get(el.dataset.pid); if (!p?.poll || !h.canWrite()) return
      if (pollClosed(p.poll)) return h.toast("Anketa je uzavřená.")
      const mine = votesOf(p.poll, st.votes[p.id]?.[S.uid]), o = el.dataset.o, path = R(`feed/votes/${st.aid}/${p.id}/${S.uid}`)
      let val
      if (p.poll.multi === true) { const next = mine.includes(o) ? mine.filter(x => x !== o) : [...mine, o]; val = next.length ? Object.fromEntries(next.map(x => [x, true])) : null }
      else val = mine.includes(o) ? null : o
      try { await F.set(path, val) } catch (e) { h.fail(e, "Hlas se nepodařilo uložit") }
    },
    "f-at": el => { const ta = taOf(el.dataset.ck); if (!ta) return; ta.value += (ta.value && !/\s$/.test(ta.value) ? " " : "") + "@"; comp(el.dataset.ck).text = ta.value; ta.focus(); ta.dispatchEvent(new Event("input", { bubbles: true })) },
    "f-attach": el => pickFiles(el.dataset.ck),
    "f-photo": el => pickFiles(el.dataset.ck, "image/*"),
    "f-emoji": el => {
      const k = el.dataset.ck
      h.openEmojiPicker(el, null, e => { const ta = taOf(k); if (!ta) return; const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a; ta.value = ta.value.slice(0, a) + e + ta.value.slice(b); comp(k).text = ta.value; ta.focus(); ta.setSelectionRange(a + e.length, a + e.length); autosize(ta) }, "Emoji")
    },
    "f-to-x": el => { const k = el.dataset.ck; comp(k).rto = false; syncTo(k); taOf(k)?.focus() },
    "f-gif": el => gifDialog(el.dataset.ck),
    "f-ac": el => pickAc(+el.dataset.i),
    "f-tray-del": el => {
      const k = el.dataset.ck, c = st.comp[k]; if (!c) return
      if (el.dataset.k === "gif") c.gif = null
      else { const i = c.files.findIndex(x => x.key === el.dataset.k); if (i >= 0) { const [x] = c.files.splice(i, 1); x.previewUrl && URL.revokeObjectURL(x.previewUrl) } }
      renderTray(k)
    }
  }

  return {
    listen, open, close, render, renderHead, actions, markRead, unreadCount,
    get active() { return st.active }, get aid() { return st.aid }, state: st,
    akceName: aid => akceOf(aid)?.name || "",
    allAkce: () => st.all
  }
}
