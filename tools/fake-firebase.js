// Falešný Firebase pro test klienta 10chat (v paměti).
exports.APP = `export const initializeApp = () => ({})`
exports.AUTH = `
export const getAuth = () => ({ get currentUser() { return globalThis.__user } })
export class GoogleAuthProvider {}
export const signInWithPopup = async () => {}, signInWithRedirect = async () => {}, getRedirectResult = async () => null, signOut = async () => {}
export const onAuthStateChanged = (a, cb) => { setTimeout(() => { const id = localStorage.getItem("__uid") || "uid_me", sd = JSON.parse(localStorage.getItem("__seed") || "{}"); cb(globalThis.__user = { uid: id, email: sd.chat?.users?.[id]?.email || "zdenek@10men.cz", displayName: id, getIdToken: async () => "tok:" + id }) }, 0); return () => {} }`
exports.DB = `
const tree = globalThis.__tree = JSON.parse(localStorage.getItem("__seed") || "{}")
const log = globalThis.__mockLog = []
const lis = []
const parts = p => String(p).split("/").filter(Boolean)
const getAt = (t, p) => { let c = t; for (const k of parts(p)) { if (c == null || typeof c !== "object") return undefined; c = c[k] } return c }
const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v))
const setAt = (p, v) => { const ps = parts(p); if (!ps.length) return; let c = tree; for (let i = 0; i < ps.length - 1; i++) { if (c[ps[i]] == null || typeof c[ps[i]] !== "object") c[ps[i]] = {}; c = c[ps[i]] } if (v == null) delete c[ps.at(-1)]; else c[ps.at(-1)] = v }
const sv = (v, old) => { if (v && typeof v === "object" && v[".sv"] !== undefined) return v[".sv"] === "timestamp" ? Date.now() : (typeof old === "number" ? old : 0) + v[".sv"].increment; if (v && typeof v === "object") { const o = Array.isArray(v) ? {} : {}; for (const [k, x] of Object.entries(v)) { const r = sv(x, old?.[k]); if (r != null && r !== undefined) o[k] = r } return Object.keys(o).length ? o : null } return v }
export const db = {}
export const getDatabase = () => db
export const ref = (d, p = "") => ({ path: parts(p).join("/"), key: parts(p).at(-1) || null, __ref: true })
export const query = (r, ...cs) => ({ ...r, cs })
export const orderByKey = () => ({ t: "key" }), orderByChild = c => ({ t: "child", c }), limitToLast = n => ({ t: "last", n }), startAt = v => ({ t: "start", v }), endAt = v => ({ t: "end", v }), endBefore = v => ({ t: "before", v })
export const serverTimestamp = () => ({ ".sv": "timestamp" }), increment = n => ({ ".sv": { increment: n } })
export const onDisconnect = () => ({ set() { return Promise.resolve() }, remove() { return Promise.resolve() }, cancel() { return Promise.resolve() } })
const rows = q => { let v = getAt(tree, q.path); if (!v || typeof v !== "object") return []; let ks = Object.keys(v).sort(); for (const c of q.cs || []) { if (c.t === "start") ks = ks.filter(k => k >= c.v); if (c.t === "end") ks = ks.filter(k => k <= c.v); if (c.t === "before") ks = ks.filter(k => k < c.v); if (c.t === "last") ks = ks.slice(-c.n) } return ks.map(k => [k, v[k]]) }
const snap = (q, val, key) => ({ key, val: () => clone(val) ?? null, exists: () => val != null && !(typeof val === "object" && !Object.keys(val).length), size: val && typeof val === "object" ? Object.keys(val).length : 0,
  forEach(cb) { if (val && typeof val === "object") for (const k of Object.keys(val).sort()) if (cb(snap(q, val[k], k))) return true; return false }, child: p => snap(q, getAt(val, p), parts(p).at(-1)), hasChildren: () => !!val && Object.keys(val).length > 0 })
const qsnap = q => { if (!q.cs?.length) return snap(q, getAt(tree, q.path), q.key); const r = Object.fromEntries(rows(q)); return snap(q, Object.keys(r).length ? r : null, q.key) }
export const get = async q => qsnap(q)
const notify = () => { for (const l of [...lis]) l.run() }
globalThis.__remote = (path, v) => { setAt(path, v); notify() }
export const onValue = (q, cb) => { let last; const l = { run() { const s = qsnap(q), j = JSON.stringify(s.val()); if (j !== last) { last = j; cb(s) } } }; lis.push(l); setTimeout(() => { last = undefined; l.run() }, 0); return () => lis.splice(lis.indexOf(l), 1) }
const child = (kind, q, cb) => { let prev = null; const l = { run() { const cur = Object.fromEntries(rows(q)); if (prev === null) { prev = {}; for (const [k, v] of Object.entries(cur)) if (kind === "added") cb(snap(q, v, k)); prev = JSON.parse(JSON.stringify(cur)); return }
  for (const [k, v] of Object.entries(cur)) { if (!(k in prev)) { if (kind === "added") cb(snap(q, v, k)) } else if (JSON.stringify(prev[k]) !== JSON.stringify(v) && kind === "changed") cb(snap(q, v, k)) }
  for (const k of Object.keys(prev)) if (!(k in cur) && kind === "removed") cb(snap(q, prev[k], k)); prev = JSON.parse(JSON.stringify(cur)) } }; lis.push(l); setTimeout(() => l.run(), 0); return () => lis.splice(lis.indexOf(l), 1) }
export const onChildAdded = (q, cb) => child("added", q, cb), onChildChanged = (q, cb) => child("changed", q, cb), onChildRemoved = (q, cb) => child("removed", q, cb)
let n = 0
export const push = r => ref(null, r.path + "/" + "k" + Date.now().toString(36) + String(++n).padStart(4, "0"))
const w = (op, path, value) => { log.push({ uid: localStorage.getItem("__uid") || "uid_me", op, path, value: clone(value) }) }
export const set = async (r, v) => { w("set", r.path, v); setAt(r.path, sv(v, getAt(tree, r.path))); notify() }
export const remove = async r => { w("set", r.path, null); setAt(r.path, null); notify() }
export const update = async (r, obj) => { w("update", r.path, obj); for (const [k, v] of Object.entries(obj)) { const p = r.path ? r.path + "/" + k : k; setAt(p, sv(v, getAt(tree, p))) } notify() }
`
