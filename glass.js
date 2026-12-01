// Spodní lišta na iPhonu (Apple): vrstvy Liquid Glass, kapka na vybrané záložce, zmenšení při posunu a tažení kapky prstem (stejné chování jako v 10base).
const bar = document.getElementById("tabbar")
const apple = document.documentElement.getAttribute("data-platform") === "apple"
const mqm = matchMedia("(max-width: 768px)")
let pill = null, drag = null

function layers() {
  if (!bar.querySelector(".lg-blur")) bar.insertAdjacentHTML("afterbegin", '<i class="lg lg-blur" aria-hidden="true"></i><i class="lg lg-edge" aria-hidden="true"></i><i class="lg lg-spec" aria-hidden="true"></i><i class="lg-pill" aria-hidden="true"></i>')
  pill = bar.querySelector(".lg-pill")
}
function place(animate) {
  if (!pill || bar.classList.contains("lg-drag")) return
  const b = bar.querySelector("button.active")
  if (!b || !b.offsetWidth) { pill.style.opacity = 0; return }
  pill.style.opacity = 1
  if (!animate) pill.style.transition = "none"
  pill.style.transform = `translateX(${b.offsetLeft}px)`; pill.style.width = b.offsetWidth + "px"
  if (!animate) { void pill.offsetWidth; pill.style.transition = "" }
}
// Volá app.js po každém překreslení lišty (innerHTML vrstvy smaže).
export function syncTabbar() { if (!apple || !bar) return; layers(); place(false); requestAnimationFrame(() => place(false)) }

if (apple && bar) {
  new ResizeObserver(() => place(false)).observe(bar)
  new MutationObserver(() => { if (pill) place(true) }).observe(bar, { subtree: true, attributes: true, attributeFilter: ["class"] })

  const last = new WeakMap(), setMin = on => bar.classList.toggle("lg-min", !!on)
  document.addEventListener("scroll", e => {
    if (!mqm.matches || drag) return
    const t = e.target, el = t === document ? document.scrollingElement : t
    if (!el || !el.clientHeight || el.clientHeight < innerHeight * .4 || t.closest?.("textarea, .modal, .pop")) return
    const y = el.scrollTop, d = y - (last.has(el) ? last.get(el) : y)
    if (y <= 8) { setMin(false); last.set(el, y); return }
    if (Math.abs(d) < 8) return
    last.set(el, y); setMin(d > 0 && y > 48)
  }, true)
  bar.addEventListener("click", () => setMin(false))

  const btns = () => [...bar.querySelectorAll("button")].filter(b => b.offsetWidth > 0)
  const hot = b => { bar.querySelectorAll("button.lg-hot").forEach(x => { if (x !== b) x.classList.remove("lg-hot") }); if (b) b.classList.add("lg-hot") }
  bar.addEventListener("pointerdown", e => {
    if (!mqm.matches || (e.pointerType === "mouse" && e.button !== 0)) return
    const act = bar.querySelector("button.active"); if (!pill || !act) return
    drag = { id: e.pointerId, x0: e.clientX, left0: act.offsetLeft, act, on: false, hover: act }
  })
  bar.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return
    const dx = e.clientX - drag.x0
    if (!drag.on) {
      if (Math.abs(dx) < 8) return
      drag.on = true; bar.classList.add("lg-drag"); pill.style.transition = "none"
      try { bar.setPointerCapture(e.pointerId) } catch {}
    }
    const list = btns(), w = drag.act.offsetWidth, last = list[list.length - 1]
    const x = Math.max(list[0].offsetLeft, Math.min(last.offsetLeft + last.offsetWidth - w, drag.left0 + dx)), mid = x + w / 2
    pill.style.transform = `translateX(${x}px) scale(1.12)`
    const h = list.find(b => mid >= b.offsetLeft && mid < b.offsetLeft + b.offsetWidth) || drag.hover
    drag.hover = h; hot(h)
  })
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return
    const d = drag; drag = null
    if (!d.on) return
    bar.classList.remove("lg-drag"); hot(null); pill.style.transition = ""
    const swallow = ev => { ev.stopPropagation(); ev.preventDefault() }
    if (e.type !== "pointercancel" && d.hover && d.hover !== d.act) d.hover.click()
    bar.addEventListener("click", swallow, true); setTimeout(() => bar.removeEventListener("click", swallow, true), 450)
    place(true)
  }
  bar.addEventListener("pointerup", end); bar.addEventListener("pointercancel", end)
}
