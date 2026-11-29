// Jednoduchý simulátor pravidel RTDB (jen to, co pravidla pro /chat potřebují): .read/.write/.validate, proměnné $x, cascade zápisu.
const NOW = 1_800_000_000_000
String.prototype.matches = function (re) { return re.test(this) }
const parts = p => String(p).split("/").filter(Boolean)
const getAt = (t, p) => { let c = t; for (const k of parts(p)) { if (c == null || typeof c !== "object") return undefined; c = c[k] } return c }
const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v))
function snap(v) {
  const o = {
    val: () => (v === undefined ? null : v), exists: () => v !== undefined && v !== null,
    child: p => snap(getAt(v, p)), hasChildren: ks => v && typeof v === "object" && (!ks || ks.every(k => v[k] !== undefined)),
    isString: () => typeof v === "string", isNumber: () => typeof v === "number", isBoolean: () => typeof v === "boolean"
  }
  o.child = p => { const r = typeof p === "string" ? getAt(v, p) : undefined; if (typeof p !== "string") throw new Error("child(null)"); return snap(r) }
  return o
}
const evalExpr = (expr, ctx, vars) => {
  const names = ["auth", "root", "data", "newData", "now", ...Object.keys(vars)]
  try { return !!new Function(...names, "return (" + expr + ")")(ctx.auth, snap(ctx.root), snap(ctx.data), snap(ctx.newData), NOW, ...Object.values(vars)) } catch (e) { return false }
}
function match(rule, key) {
  if (rule[key] !== undefined && key[0] !== "$" && key[0] !== ".") return [rule[key], null]
  const w = Object.keys(rule).find(k => k[0] === "$")
  return w ? [rule[w], [w, key]] : [null, null]
}
function authorize(rules, root, auth, path, newVal, mode) {
  const ps = parts(path)
  // projdeme pravidla shora dolů; .write/.read se kaskáduje
  let node = rules, vars = {}, granted = false, dataV = root, nd = clone(newVal)
  const chain = [{ node, vars: { ...vars }, loc: [] }]
  for (const k of ps) {
    const [n, w] = match(node, k)
    if (!n) { node = null; break }
    if (w) vars = { ...vars, [w[0]]: w[1] }
    node = n; chain.push({ node, vars: { ...vars }, loc: ps.slice(0, chain.length) })
  }
  for (const c of chain) {
    const expr = c.node[mode === "read" ? ".read" : ".write"]
    if (expr === undefined) continue
    const data = getAt(root, c.loc.join("/")), newD = mode === "read" ? data : getAt(applied(root, ps, nd), c.loc.join("/"))
    if (evalExpr(String(expr), { auth, root, data, newData: newD }, c.vars)) { granted = true; break }
  }
  return granted
}
function applied(root, ps, val) {
  const r = clone(root) || {}
  if (!ps.length) return val
  let c = r
  for (let i = 0; i < ps.length - 1; i++) { if (c[ps[i]] == null || typeof c[ps[i]] !== "object") c[ps[i]] = {}; c = c[ps[i]] }
  if (val === null || val === undefined) delete c[ps[ps.length - 1]]; else c[ps[ps.length - 1]] = val
  return r
}
function validate(rules, root, auth, path, newVal) {
  const ps = parts(path), after = applied(root, ps, newVal)
  const errs = []
  const check = (node, vars, loc, checkDescend) => {
    const data = getAt(root, loc.join("/")), nv = getAt(after, loc.join("/"))
    if (nv !== undefined && nv !== null && node[".validate"] !== undefined && !evalExpr(String(node[".validate"]), { auth, root, data, newData: nv }, vars)) errs.push("validate " + loc.join("/"))
    if (!checkDescend || nv === undefined || nv === null || typeof nv !== "object") return
    for (const k of Object.keys(nv)) {
      const [n, w] = match(node, k); if (!n) continue
      check(n, w ? { ...vars, [w[0]]: w[1] } : vars, [...loc, k], true)
    }
  }
  // předci: jen jejich .validate; cílový uzel: celý podstrom
  let node = rules, vars = {}
  for (let i = 0; i <= ps.length; i++) {
    if (i === ps.length) { check(node, vars, ps, true); break }
    check(node, vars, ps.slice(0, i), false)
    const [n, w] = match(node, ps[i]); if (!n) break
    if (w) vars = { ...vars, [w[0]]: w[1] }
    node = n
  }
  return errs
}
// aplikuje operaci (set/update) jako uživatel; vrací { ok, why }
function resolveSv(v, old) {
  if (v && typeof v === "object" && v[".sv"] !== undefined) return v[".sv"] === "timestamp" ? NOW : (typeof old === "number" ? old : 0) + v[".sv"].increment
  if (v && typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) { const r = resolveSv(x, old?.[k]); if (r != null) o[k] = r } return o }
  return v
}
function apply(rules, root, uid, email, op) {
  const auth = uid ? { uid, token: { email } } : null
  const leaves = op.op === "update" ? Object.entries(op.value).map(([k, v]) => [op.path ? op.path + "/" + k : k, v]) : [[op.path, op.value]]
  let cur = root
  for (const [p, v] of leaves) {
    const nv = resolveSv(v, getAt(root, p))
    const nvn = nv === undefined || (nv && typeof nv === "object" && !Object.keys(nv).length) ? null : nv
    if (!authorize(rules, root, auth, p, nvn, "write")) return { ok: false, why: "write denied: " + p }
    const errs = validate(rules, root, auth, p, nvn)
    if (errs.length) return { ok: false, why: errs.join(", ") + " @ " + p }
    cur = applied(cur, parts(p), nvn)
  }
  return { ok: true, tree: cur }
}
module.exports = { apply, authorize, getAt, NOW }
