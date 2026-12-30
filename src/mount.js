import { World } from './world.js'
import { painter } from './paint.js'

// The resident composer's overlay can be a zero-height line at its top.
// Its horizontal span and position, not its area, locate the snow bank.
function rimInView(rect, viewport) {
  return rect.width >= 60 && rect.top >= viewport.top && rect.top < viewport.bottom &&
    rect.right > viewport.left && rect.left < viewport.right
}

// A session contributes only its own invisible measurement box. All artwork is
// drawn in the shell, so balls can leave a clipped composer and cross columns.
function mount(anchors, root, canvas, svg, paths, light) {
  const doc = root.ownerDocument, win = doc.defaultView
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)')
  const world = new World(Math.max(1, root.clientWidth), Math.max(1, root.clientHeight))
  const paint = painter(canvas, paths)
  const controller = new win.AbortController()
  const on = (node, type, fn, capture = false) => node.addEventListener(type, fn, { signal: controller.signal, capture })
  let pointer = null, frame = 0, last = 0, hidden = false, origin = { left: 0, top: 0 }

  function finish(cancel, event) {
    if (pointer === null || (event && event.pointerId !== pointer)) return
    const id = pointer
    pointer = null
    if (cancel) world.release(0, 0, 0, true)
    else world.release(event.clientX-origin.left, event.clientY-origin.top, event.timeStamp/1000)
    if (svg.hasPointerCapture(id)) svg.releasePointerCapture(id)
    svg.style.cursor = 'grab'
  }

  on(svg, 'pointerdown', e => {
    if (hidden || pointer !== null || !e.isPrimary || e.button !== 0 || e.altKey) return
    if (!world.grab(e.clientX-origin.left, e.clientY-origin.top, e.timeStamp/1000)) return
    e.preventDefault()
    e.stopPropagation()
    pointer = e.pointerId
    svg.setPointerCapture(pointer)
    svg.style.cursor = 'grabbing'
  })
  // Don't join an open-hand stroke across a click, selection or window exit.
  on(win, 'pointerdown', () => world.endStroke(), true)
  on(win, 'pointerout', e => { if (!e.relatedTarget) world.endStroke() }, true)
  on(win, 'pointermove', e => {
    if (hidden || !world.cap.visible || !e.isPrimary || (pointer !== null && e.pointerId !== pointer)) return
    if (pointer !== null && e.pointerType === 'mouse' && !(e.buttons & 1)) { finish(true, e); return }
    if (pointer !== null) {
      for (const sample of e.getCoalescedEvents?.() || []) {
        if (sample.timeStamp < e.timeStamp) world.move(sample.clientX-origin.left, sample.clientY-origin.top, sample.timeStamp/1000, false)
      }
    }
    world.move(e.clientX-origin.left, e.clientY-origin.top, e.timeStamp/1000,
      pointer === null && e.pointerType === 'mouse' && !e.buttons && !e.altKey)
  }, true)
  on(svg, 'pointerup', e => finish(false, e))
  on(svg, 'pointercancel', e => finish(true, e))
  on(svg, 'lostpointercapture', e => finish(true, e))

  function hide(value) {
    if (hidden === value) return
    world.endStroke()
    if (value) finish(true)
    hidden = value
    root.style.visibility = hidden ? 'hidden' : ''
    last = 0
  }
  on(win, 'keydown', e => {
    if (e.key === 'Alt') hide(true)
    if (e.key === 'Escape' && pointer !== null) finish(true)
  }, true)
  on(win, 'keyup', e => { if (e.key === 'Alt') hide(false) }, true)
  on(win, 'blur', () => { world.endStroke(); finish(true); hide(false) })
  on(doc, 'visibilitychange', () => { world.endStroke(); finish(true); hide(false); last = 0 })

  function tick(now) {
    frame = win.requestAnimationFrame(tick)
    if (hidden || doc.hidden) return
    const busy = pointer !== null || world.shots.length || world.powder.length || world.collapses.length ||
      (!motion.matches && world.time < world.windUntil) ||
      world.ledges.some(l => l.balls.some(b => b.vx))
    if (last && now-last < (busy ? 6 : motion.matches ? 63 : 31)) return
    const dt = last ? Math.min(.08, (now-last)/1000) : 1/60
    last = now
    origin = root.getBoundingClientRect()
    if (origin.width < 1 || origin.height < 1) return
    let card
    for (const anchor of anchors) {
      if (anchor.ownerDocument !== doc || !anchor.isConnected) continue
      const rect = anchor.getBoundingClientRect()
      if (!rimInView(rect, origin)) continue
      if (anchor.checkVisibility && !anchor.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
      card = rect
    }
    if (!card) {
      if (world.cap.visible) { world.endStroke(); finish(true); world.cap.visible = false }
      if (root.style.opacity !== '0') { root.style.opacity = '0'; svg.style.display = 'none' }
      return
    }
    if (!world.cap.visible) { root.style.opacity = '1'; svg.style.display = 'block' }
    world.resize(origin.width, origin.height)
    world.cap.place(card.left-origin.left+2, card.top-origin.top, card.width-4)
    world.step(dt, motion.matches)
    paint(world, Math.min(win.devicePixelRatio || 1, 2), light.current, motion.matches)
  }
  frame = win.requestAnimationFrame(tick)
  return () => {
    win.cancelAnimationFrame(frame)
    finish(true)
    controller.abort()
  }
}

export function plugin(React, dictionaries) {
  const h = React.createElement
  const absolute = { position: 'absolute', inset: 0, pointerEvents: 'none' }
  const cover = { ...absolute, width: '100%', height: '100%', display: 'block' }
  return {
    inject: ['slots', 'locale'],
    apply(ctx) {
      const anchors = new Set()
      ctx.effect(() => ctx.locale.register('snowcraft', dictionaries))
      const t = ctx.locale.bind('snowcraft')

      function SnowRim() {
        const ref = React.useRef(null)
        React.useLayoutEffect(() => {
          const anchor = ref.current
          anchors.add(anchor)
          return () => { anchors.delete(anchor) }
        }, [])
        return h('div', { ref, 'aria-hidden': true, style: { ...absolute, bottom: 'auto', height: 1 } })
      }

      function SnowWindow({ useTheme }) {
        const root = React.useRef(null), canvas = React.useRef(null), svg = React.useRef(null)
        const rim = React.useRef(null), sill = React.useRef(null)
        const light = React.useRef(false)
        const scheme = useTheme(s => s.active.colorScheme)
        React.useLayoutEffect(() => { light.current = scheme === 'light' }, [scheme])
        React.useLayoutEffect(() => mount(anchors, root.current, canvas.current, svg.current,
          [rim.current, sill.current], light), [])
        const hit = ref => h('path', {
          ref, fill: 'transparent', style: { pointerEvents: 'visibleFill', touchAction: 'none' }
        }, h('title', null, t(ref === sill ? 'sill' : 'rim')))
        return h('div', {
          ref: root,
          style: { ...cover, position: 'fixed', overflow: 'hidden', userSelect: 'none', isolation: 'isolate' }
        },
        h('canvas', { ref: canvas, style: cover, 'aria-hidden': true }),
        h('svg', { ref: svg, role: 'img', 'aria-label': t('play'), style: { ...cover, cursor: 'grab' } }, hit(rim), hit(sill)))
      }

      for (const [name, id, component] of [
        ['conversation.input.overlay', 'snowcraft.rim', SnowRim],
        ['shell.overlay', 'snowcraft.window', SnowWindow]
      ]) ctx.slots.inject(name, () => ctx.slots.register({ name, id, order: -90 }, component))
    }
  }
}
