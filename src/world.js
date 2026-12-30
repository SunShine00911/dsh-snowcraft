// Units: CSS pixels and seconds. Nothing in the simulation depends on the DOM.
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const grabDepth = .85
const blend = (a, b, t) => a + (b - a) * t
const bell = x => Math.exp(-x * x)
export function smooth(t) {
  t = clamp(t, 0, 1)
  return t * t * (3 - 2 * t)
}
// Wall-clock fits to three different flights in the recording. Only the
// horizontal component decays; height is a parabola even above the window.
const gravity = 1550
const airDrag = .50
const rollingFriction = 230
const sillTime = 69
const maxRadius = 48
const maxDepth = 84
const packing = Math.sqrt(maxDepth)
// An unfinished roll can still be picked up and placed deliberately. Only
// tiny or very unequal balls stick on lateral contact; peers push each other.
const crumbRadius = 8
const minHead = 5.25
const minHeadRatio = .33
const mergeSpeed = 720
const shatterSpeed = 1500
// Horizontally tangent circles resting on the same line have a vertical
// separation of |a-b|, not zero.
const spacing = (a, b) => 2 * Math.sqrt(a * b)
const layerGap = (a, b) => (a + b) * .82
// Count the airy surface of a thin track (0:32 and 0:57), then the denser
// core of a drift. Integrating the difference avoids reusing the same snow.
function packedDepth(h) {
  const depth = Math.max(0, h - .14)
  return .05 * depth + .245 * (1 - Math.exp(-depth / 1.2)) + .17 * Math.max(0, depth - 7)
}

// Exact solution of a critically damped spring chasing a linearly moving hand.
// Two time constants give the ball ~95 ms of lag. The speed *of the ball*, not
// just the last pointer delta, then survives the hand letting go mid-swing.
function follow(state, x, y, dt) {
  if (dt <= .00001) return { ...state, tx: x, ty: y }
  const k = 21, decay = Math.exp(-k * dt)
  function axis(pos, velocity, start, end) {
    const u = (end - start) / dt
    const gap = pos - start + 2 * u / k
    const b = velocity - u + k * gap
    return [end - 2 * u / k + (gap + b * dt) * decay, u + (velocity - u - k * b * dt) * decay]
  }
  const [px, vx] = axis(state.x, state.vx, state.tx, x)
  const [py, vy] = axis(state.y, state.vy, state.ty, y)
  return { x: px, y: py, vx, vy, tx: x, ty: y }
}

// A ledge has both a continuous surface (loose snow) and discrete packed balls.
// The footprint stays in ledge coordinates when the composer moves or resizes.
export class Ledge {
  constructor(floor) {
    this.floor = floor
    this.visible = false
    this.balls = []
    this.version = 0
  }

  place(left, y, width) {
    this.visible = true
    if (this.left === left && this.y === y && this.width === width) return
    const n = Math.max(2, Math.ceil(width / 4))
    const h = new Float32Array(n + 1)
    for (let i = 0; i <= n; i++) {
      const u = i / n
      if (this.h) h[i] = this.depth(this.left + u * this.width)
      else if (!this.floor) {
        // The opening shot already has a shallow cap and a pair of soft drifts.
        h[i] = 3.8 + .45 * Math.sin(u * 9) + 20 * bell((u - .237) / .045) + 4 * bell((u - .974) / .038)
      }
    }
    Object.assign(this, { left, y, width, h, n, dx: width / n, right: left + width, tmp: new Float32Array(n + 1) })
    this.version++
  }

  depth(x, profile = this.h) {
    const t = clamp((x - this.left) / this.dx, 0, this.n)
    const i = Math.min(this.n - 1, Math.floor(t))
    return blend(profile[i], profile[i + 1], t - i)
  }

  // Roll the support line down around the composer. The snow above and
  // below that line must also thin out, or a tall vertical face remains.
  corner(x) {
    if (this.floor) return 0
    const d = Math.min(x - this.left, this.right - x)
    return clamp(1 - d / 15, 0, 1) ** 2
  }

  edge(x) { return this.y + 8.1 * this.corner(x) }
  top(x) { return this.edge(x) - (1 - this.corner(x)) * this.depth(x) }
  bottom(x) {
    if (this.floor) return this.y
    return this.edge(x) + (1 - this.corner(x)) * Math.min(8, .6 + this.depth(x) * .33)
  }
  covers(x) { return x >= this.left && x <= this.right }

  // Height of the *centre* at first contact. A sloping drift touches a ball
  // to one side of its lowest point, sometimes before the centre crosses it.
  contact(x, r) {
    const left = Math.max(this.left, x-r), right = Math.min(this.right, x+r)
    if (left > right) return null
    let at = clamp(x, left, right), y = this.top(at) - Math.sqrt(Math.max(0, r*r - (at-x)**2))
    const i0 = Math.max(0, Math.ceil((left-this.left)/this.dx))
    for (let i = i0; i <= this.n; i++) {
      const px = this.left + i*this.dx
      if (px > right) break
      const py = this.top(px) - Math.sqrt(Math.max(0, r*r - (px-x)**2))
      if (py < y) { y = py; at = px }
    }
    return { x: at, y }
  }

  grow(dt) {
    const h = this.h, n = this.n
    for (let i = 0; i <= n; i++) {
      const u = i / n
      const bank = Math.pow(Math.abs(2 * u - 1), 2.6)
      const ripples = Math.sin(32 * u) * .08 + Math.cos(12 * u) * .07 + Math.sin(68 * u) * .03
      // The composer bed matures to roughly 35–45 px, not a thin rime. Snowfall
      // adds about a pixel per second after a sweep and slows near the cap;
      // weak lateral flow relaxes sharp cuts into a rolling, granular surface.
      const rate = this.floor ? .21 + .62 * bank + ripples : 1.12 + ripples * .8
      const cap = this.floor ? 22 + 31 * bank : 39 + 3.4 * Math.cos(u * 13) + 1.8 * Math.sin(u * 7 + .6)
      const snowfall = Math.max(0, rate * clamp((cap - h[i]) / 3, 0, 1))
      const flow = (h[Math.max(0, i - 1)] + h[Math.min(n, i + 1)] - 2 * h[i]) * .42
      this.tmp[i] = clamp(h[i] + (flow + snowfall) * dt, 0, maxDepth)
    }
    this.h = this.tmp
    this.tmp = h
    this.version++
  }

  mound(x, amount, radius) {
    const c = (x - this.left) / this.dx, w = radius / this.dx
    for (let i = Math.max(0, Math.floor(c - 2.5 * w)); i <= Math.min(this.n, c + 2.5 * w); i++) {
      this.h[i] = clamp(this.h[i] + amount * bell((i - c) / w), 0, maxDepth)
    }
    this.version++
  }

  // A heavy ball placed into deep snow settles into a rounded bowl and pushes
  // part of the displaced snow up into a soft rim. Small crumbs don't dig.
  dent(x, r) {
    const depth = Math.min(r * .68, this.depth(x) * .62)
    if (depth < .8) return 0
    const c = (x - this.left) / this.dx, w = Math.max(1.4, r * .92 / this.dx)
    const first = Math.max(0, Math.floor(c - 2.3 * w)), last = Math.min(this.n, Math.ceil(c + 2.3 * w))
    const rim = new Float64Array(last - first + 1)
    let removed = 0, rimWeight = 0
    for (let i = first; i <= last; i++) {
      const before = this.h[i]
      const after = Math.max(.14, before - depth * bell((i - c) / w))
      this.h[i] = after
      removed += this.dx * (before - after)
      const t = Math.abs((i - c) / w)
      if (t > .6) {
        rim[i - first] = bell((t - 1.35) / .55)
        rimWeight += rim[i - first]
      }
    }
    if (removed > 0) {
      // Keep a little more than half of the displaced snow in the raised lip;
      // the rest represents compaction. This also prevents runaway growth.
      const lift = removed * .48 / Math.max(.001, rimWeight * this.dx)
      for (let i = first; i <= last; i++) {
        if (rim[i - first] > 0) this.h[i] = clamp(this.h[i] + lift * rim[i - first], 0, maxDepth)
      }
      this.version++
    }
    return removed
  }

  // Integrate a rounded contact patch along the path. Two adjacent strokes
  // give the same exposure as one long one, even at subpixel mouse speeds.
  sweep(from, to, radius, cut) {
    const start = Math.min(from, to), end = Math.max(from, to)
    if (start === end) return 0
    const first = Math.max(0, Math.ceil((start - radius - this.left) / this.dx))
    const last = Math.min(this.n, Math.floor((end + radius - this.left) / this.dx))
    let packed = 0
    for (let i = first; i <= last; i++) {
      const before = this.h[i]
      if (before <= .14) continue
      const x = this.left + i * this.dx
      const exposure = smooth(.5 + (end-x)/(2*radius)) - smooth(.5 + (start-x)/(2*radius))
      // A brush skims a layer of fixed thickness. A rolling ball continuously
      // packs the remaining column, so the same snow cannot be counted twice.
      this.h[i] = cut ? Math.max(.14, before - cut * exposure)
        : .14 + Math.max(0, Math.sqrt(before - .14) - packing * exposure) ** 2
      packed += this.dx * (packedDepth(before) - packedDepth(this.h[i]))
    }
    if (packed > 0) this.version++
    return packed
  }

  scoop(from, to, r) {
    return this.sweep(from, to, this.floor ? 40 : Math.min(34, 14 + .62*r), 0)
  }

  brush(from, to, speed) {
    // A light pass removes a few pixels even in a deep bank. The fast swipes
    // at 2:11 can reach the sill, with a long, curved shoulder at either end.
    return this.sweep(from, to, 40, 2.8 + 46 * smooth((Math.abs(speed)-1500)/1250))
  }

  support(x, r) {
    return this.edge(x) - r + 1 - Math.max(0, this.depth(x) - r * .5)
  }

  body(b) {
    const x = this.left + b.u * this.width
    return { x, y: this.support(x, b.r), r: b.r }
  }

  head(b, body) {
    const parts = this.layers(b, body)
    return parts.length > 1 ? parts.at(-1) : null
  }

  layers(b, body) {
    const parts = [{ kind: 'body', x: body.x, y: body.y, r: body.r, angle: b.angle || 0 }]
    const add = (kind, r, angle) => {
      if (!r) return
      const lower = parts.at(-1)
      const part = { kind, x: body.x, y: lower.y - layerGap(lower.r, r), r, angle: angle || 0 }
      parts.push(part)
    }
    add('middle', b.mid, b.midAngle)
    add('head', b.head, b.headAngle)
    return parts
  }

  remove(b) {
    const i = this.balls.indexOf(b)
    if (i >= 0) this.balls.splice(i, 1)
    this.version++
  }
}

export class World {
  constructor(width, height, random = Math.random) {
    this.random = random
    this.cap = new Ledge(false)
    this.floor = new Ledge(true)
    this.ledges = [this.cap, this.floor]
    this.pointer = { x: width * .6, y: height * .4 }
    this.time = this.growth = 0
    this.flakes = []
    this.shots = []
    this.powder = []
    this.collapses = []
    this.drag = null
    this.stroke = null
    this.windUntil = 0
    this.resize(width, height)
  }

  resize(w, h) {
    if (this.w === w && this.h === h) return
    this.endStroke()
    for (const f of this.flakes) { f.x *= w / this.w; f.y *= h / this.h }
    this.w = w
    this.h = h
    this.floor.place(0, h, w)
    const count = clamp(Math.round(w * h / 9400), 35, 420)
    while (this.flakes.length < count) this.flakes.push(this.flake(true))
    this.flakes.length = count
  }

  flake(initial) {
    const size = this.random()
    return {
      x: this.random() * this.w, y: initial ? this.random() * this.h : -2,
      r: .82 + size * .85, speed: 12 + size * 19 + this.random() * 4,
      phase: this.random() * Math.PI * 2, sway: 3 + this.random() * 5, vx: 0, vy: 0,
      rate: .54 + this.random() * .92, alpha: .37 + size * .36
    }
  }

  burst(x, y, r, speed = 1, impulse = 0) {
    const n = Math.round(6 + r * .64)
    for (let i = 0; i < n; i++) {
      const a = this.random() * Math.PI * 2
      const v = speed * (45 + this.random() * 160)
      this.powder.push({ x, y, vx: Math.cos(a) * v + clamp(impulse * .055, -110, 110), vy: Math.sin(a) * v - 65,
        r: (.85 + this.random() ** 2 * 4.2) * clamp(r / 12, .55, 1.3), angle: a, age: 0, life: .20 + this.random() * .31 })
    }
    if (this.powder.length > 280) this.powder.splice(0, this.powder.length - 280)
  }

  mergeShots(a, b) {
    const aa = a.r * a.r, bb = b.r * b.r, total = aa + bb
    const keep = aa >= bb ? a : b
    keep.x = (a.x * aa + b.x * bb) / total
    keep.y = (a.y * aa + b.y * bb) / total
    keep.vx = (a.vx * aa + b.vx * bb) / total
    keep.vy = (a.vy * aa + b.vy * bb) / total
    keep.r = Math.min(maxRadius, Math.sqrt(total))
    keep.spin = (a.spin * aa + b.spin * bb) / total
    keep.angle = (a.angle * aa + b.angle * bb) / total
    keep.gentle = a.gentle && b.gentle
    keep.age = Math.min(a.age, b.age)
    return keep
  }

  canMerge(a, b, speed) {
    const small = Math.min(a.r, b.r), large = Math.max(a.r, b.r)
    return speed < mergeSpeed && (small <= crumbRadius || small < large * minHeadRatio)
  }

  mergeInto(l, b, s) {
    const area = b.r * b.r + s.r * s.r
    b.r = Math.min(maxRadius, Math.sqrt(area))
    b.born = this.time
    if (b.r >= crumbRadius) b.soft = false
    l.version++
  }

  bounceShot(s, p, airborne = false) {
    const dx = s.x - p.x, dy = s.y - p.y, distance = Math.hypot(dx, dy)
    const nx = distance ? dx / distance : 0, ny = distance ? dy / distance : -1
    const overlap = s.r + p.r - distance + .2
    const share = airborne ? p.r ** 2 / (s.r ** 2 + p.r ** 2) : 1
    const normal = (s.vx - (p.vx ?? 0)) * nx + (s.vy - (p.vy ?? 0)) * ny
    const impulse = Math.max(0, -1.3 * normal)
    s.x += nx * overlap * share; s.y += ny * overlap * share
    s.vx += nx * impulse * share; s.vy += ny * impulse * share
    if (airborne) {
      p.x -= nx * overlap * (1-share); p.y -= ny * overlap * (1-share)
      p.vx -= nx * impulse * (1-share); p.vy -= ny * impulse * (1-share)
    } else if (ny < -.9 && Math.abs(s.vx) < 40) {
      // A refused fourth layer must slide off, not balance on top forever.
      s.vx = (Math.sign(dx) || 1) * 40
    }
  }

  hit(x, y) {
    for (const l of this.ledges) {
      if (!l.visible) continue
      for (let i = l.balls.length - 1; i >= 0; i--) {
        const b = l.balls[i], base = l.body(b), parts = l.layers(b, base)
        for (let j = parts.length - 1; j >= 0; j--) {
          const part = parts[j]
          if (Math.hypot(part.x - x, part.y - y) <= part.r + 3) {
            return { l, b, head: part.kind === 'head', layer: part.kind, part }
          }
        }
      }
      if (l.covers(x) && l.depth(x) >= grabDepth && y >= l.top(x) - 4 && y <= l.bottom(x) + 2) return { l }
    }
    return null
  }

  grab(x, y, t) {
    if (this.drag) return false
    this.endStroke()
    const pick = this.hit(x, y)
    if (!pick) return false
    const { l, b, part } = pick
    const layer = pick.layer || 'body'
    pick.layer = layer
    if (b) b.vx = 0
    const ball = part || { x, y: l.top(x) - 2, r: 4 }
    this.drag = { ...ball, pick, active: false, lifted: !!b && layer !== 'body', fromX: x, fromY: y,
      ledge: l, tx: ball.x, ty: ball.y, samples: [{ x, y, t }],
      angle: (layer === 'head' ? b?.headAngle : layer === 'middle' ? b?.midAngle : b?.angle) || 0 }
    return true
  }

  endStroke() {
    this.stroke = null
    this.pointer.open = false
  }

  move(x, y, t, canPush = true) {
    const prev = this.pointer
    const d = this.drag
    this.pointer = { x, y, t, open: canPush && !d }
    if (!d) {
      if (canPush && prev.open && t > prev.t && t - prev.t < .15) this.nudge(prev, this.pointer)
      else this.stroke = null
      return
    }
    const { b, layer } = d.pick, l = d.ledge
    const dt = Math.max(0, t - d.samples.at(-1).t)
    d.samples.push({ x, y, t })
    // Discard the start of a long hold even when the following flick only
    // contributed two fresh move events. It must not dilute release velocity.
    while (d.samples.length > 2 && d.samples[0].t < t - .12) d.samples.shift()
    if (!d.active) {
      const stillClick = layer === 'body' && !(b?.head || b?.mid) ? 2.2 : 4
      if (Math.hypot(x - d.fromX, y - d.fromY) < stillClick) return
      if (b && (!l.balls.includes(b) || !l.layers(b, l.body(b)).some(part => part.kind === layer))) { this.drag = null; return }
      d.active = true
      if (layer === 'head') {
        d.detachedMiddle = b.mid
        d.detachedMiddleAngle = b.midAngle
        if (b.mid) {
          b.head = b.mid
          b.headAngle = b.midAngle
          b.mid = 0
          b.midAngle = 0
        } else b.head = 0
        l.version++
      } else if (layer === 'middle') {
        this.collapse(l, b)
        this.drag = null
        return
      }
      else if (b) {
        if (b.head || b.mid) {
          // Pulling the supporting ball out from under a complete figure
          // compresses both parts into a fresh drift. A mere click does not.
          this.collapse(l, b)
          this.drag = null
          return
        }
        l.remove(b)
      }
    }
    const lift = y < Math.min(d.fromY - 11, l.edge(d.x) - d.r - 8) || x < l.left - 7 || x > l.right + 7
    if (!d.motion || dt > .1) {
      d.motion = { x: d.tx, y: d.ty, tx: d.tx, ty: d.ty, vx: 0, vy: 0 }
      d.tracked = 0
    }
    if (dt > .001) d.tracked++
    d.motion = follow(d.motion, x, y, Math.min(dt, .1))
    d.sinceMove = 0
    d.tx = x; d.ty = y
    const m = d.motion
    Object.assign(d.samples.at(-1), { vx: m.vx, vy: m.vy })
    if (!d.lifted && lift) d.lifted = true
    else if (d.lifted && layer === 'body') {
      // Touching down while still held re-engages rolling. Never collect the
      // intervening strip the hand flew over, or swallow a stacking target.
      for (const bed of this.ledges) {
        if (!bed.visible || !bed.covers(m.x) || !bed.covers(x) || (bed.floor && this.time < sillTime)) continue
        if (y < bed.top(x) - d.r * .55 || y > bed.y + 60 || m.y + d.r < bed.top(m.x) - 2) continue
        if (bed.balls.some(other => Math.abs(bed.body(other).x - m.x) < d.r + other.r)) continue
        d.ledge = bed; d.lifted = false; d.fromY = y
        d.x = m.x
        break
      }
    }
    if (d.lifted) {
      d.x = m.x; d.y = m.y
    } else {
      const speed = dt > .1 ? (x - d.samples.at(-2).x) / dt : m.vx
      this.roll(d.ledge, d, clamp(m.x, d.ledge.left, d.ledge.right), speed)
      m.y = m.ty = d.ty = d.y; m.vy = 0
    }
  }

  // Air responds in every direction. Only a lateral pass through the actual
  // snow can push, pack or brush. Subdivide long moves to find first contact.
  nudge(prev, hand) {
    const dx = hand.x - prev.x, dy = hand.y - prev.y
    const length = Math.hypot(dx, dy), elapsed = hand.t - prev.t
    if (length < .001 || elapsed <= .00001) return
    if (length > 360) { this.stroke = null; return }
    this.stir(prev, dx, dy, length, elapsed)
    if (Math.abs(dy) > Math.abs(dx) * 1.4) {
      if (this.stroke && Math.abs(hand.y-this.stroke.y) > 3) this.stroke = null
      return
    }
    const steps = Math.ceil(Math.abs(dx) / 4)
    for (let i = 0; i < steps; i++) {
      this.pass(prev.x + dx*i/steps, prev.x + dx*(i+1)/steps, prev.y + dy*(i+.5)/steps, dx/elapsed)
    }
    if (this.stroke) this.stroke.y = hand.y
  }

  pass(from, to, y, speed) {
    const dir = Math.sign(speed), distance = Math.abs(to-from)
    const previous = this.stroke
    this.stroke = null
    for (const l of this.ledges) {
      if (!l.visible || (l.floor && this.time < sillTime) || y < l.y - 160 || y > l.y + 10) continue
      const stroke = previous?.l === l && previous.dir === dir ? previous : null
      // Keep an established roll across the full rim (including its curved
      // underside). A new ball still needs actual snow under the pointer.
      for (const b of l.balls) {
        const p = l.body(b), off = y-p.y, along = (p.x-from)*dir
        const engaged = b === stroke?.ball && along >= -1 && along <= p.r + 12 &&
          y >= p.y - p.r - 5
        if (!engaged && (along < -p.r || along > distance+p.r || Math.abs(off) >= p.r)) continue
        const reach = Math.sqrt(Math.max(0, p.r*p.r - off*off))
        if (!engaged && (along < -reach || along > distance+reach)) continue
        if (b.head || b.mid || along < -1) return
        const contact = this.stroke = engaged ? stroke : { l, dir, ball: b, pushed: 0 }
        const push = Math.min(distance, distance + reach - along)
        if (push > 0) {
          // Bound coasting by the total contact, not the last input sample.
          contact.pushed += push
          const limit = Math.sqrt(2 * rollingFriction * contact.pushed)
          this.roll(l, b, p.x + dir*push, dir * Math.min(78, limit, Math.abs(speed)*.42))
        }
        return
      }
      const x = (from+to)*.5
      if (!l.covers(x) || y > l.bottom(x) + 2) continue
      if (l.floor) {
        // The leading edge of the brush already lowers the snow ahead of the
        // cursor. Test against the pre-stroke surface or a fast pass skips.
        const depth = l.depth(x, stroke?.profile)
        if (depth < grabDepth || y < l.y - depth - 8) continue
        const brush = this.stroke = stroke?.profile ? stroke : { l, dir, dust: 0, profile: l.h.slice() }
        const packed = l.brush(from, to, speed)
        // Sprinkle along the track, not once per hardware event.
        brush.dust += Math.min(distance, packed * 6)
        if (brush.dust >= 16) {
          brush.dust -= 16
          this.burst(to, l.y - depth, 2.8, .24, speed)
        }
        return
      }
      // Require a continuous run on fresh snow. Until the gesture is clear,
      // leave it intact: a click, tremor or approach to a ball isn't a scoop.
      if (y < l.top(x) - 4 || l.depth(x) < grabDepth) continue
      if (l.balls.some(b => Math.abs(l.body(b).x - x) < b.r + 9)) return
      const run = this.stroke = stroke && !stroke.ball ? stroke : { l, dir, start: from }
      if ((to-run.start)*dir < 12) return
      // A second, distinct swipe can begin before the first one has stopped
      // coasting. Fold abandoned seeds behind the hand back into the bank;
      // leave anything ahead available to roll into and absorb.
      for (const old of [...l.balls]) {
        if (old.soft && (run.start - l.body(old).x)*dir > old.r + 9) this.collapse(l, old)
      }
      const ball = this.settle(l, { x: run.start, r: 3.2, angle: 0, seed: true })
      if (ball) {
        run.ball = ball
        run.pushed = Math.abs(to-run.start)
        this.roll(l, ball, to, dir * Math.min(78, Math.abs(speed)*.42))
      }
      return
    }
  }

  stir(prev, dx, dy, length, elapsed) {
    const radius = 92, speed = Math.min(165, length/elapsed * .68)
    const steps = Math.ceil(length / 16), ds = length / steps
    // Wind follows the hand, with a small curl around its path. Approach a
    // bounded velocity per pixel travelled rather than adding a kick per event.
    for (const f of this.flakes) {
      const x = f.x-prev.x, y = f.y-prev.y
      if (Math.abs(x) > radius + Math.abs(dx) || Math.abs(y) > radius + Math.abs(dy)) continue
      for (let i = 0; i < steps; i++) {
        const t = (i + .5) / steps
        const rx = (x-dx*t)/radius, ry = (y-dy*t)/radius
        const falloff = 1 - rx*rx - ry*ry
        if (falloff <= 0) continue
        const mix = 1 - Math.exp(-ds * falloff * falloff / 45)
        f.vx = blend(f.vx, speed * (.72*dx/length - .48*ry), mix)
        f.vy = blend(f.vy, speed * (.72*dy/length + .48*rx), mix)
        this.windUntil = this.time + .45
      }
    }
  }

  roll(l, ball, next, speed) {
    const held = ball === this.drag, start = held ? ball.x : l.body(ball).x
    const dir = Math.sign(next - start)
    if (Math.abs(next - start) > .001) {
      const hand = this.drag
      const stopAt = x => {
        if ((next-x)*dir > 0) {
          next = start + dir * Math.max(0, (x-start)*dir)
          speed = 0
        }
      }
      // Process contacts in travel order. An absorbed crumb must not hide
      // the next ball (or a fixed snowman) from a long, sparse pointer move.
      const center = b => b === hand ? hand.x : l.left + b.u*l.width
      const ahead = l.balls.filter(b => b !== ball && (center(b)-start)*dir > 0)
      if (!held && hand?.active && !hand.lifted && hand.ledge === l && (hand.x-start)*dir > 0) ahead.push(hand)
      const fixed = b => b === hand || b.head || b.mid || (b === hand?.pick.b && !hand.active)
      ahead.sort((a, b) => (center(a)-center(b))*dir)
      const approach = speed
      const wall = ahead.find(b => fixed(b) || Math.abs(approach - b.vx) >= shatterSpeed)
      if (wall) stopAt(center(wall) - dir * spacing(ball.r, wall.r))
      const packed = l.scoop(start, next, ball.r)
      ball.r = Math.min(maxRadius, Math.sqrt(ball.r ** 2 + packed))
      for (const other of ahead) {
        if ((center(other)-next)*dir > spacing(ball.r, other.r) + .001) break
        if (!fixed(other)) {
          const relative = Math.abs(approach - other.vx)
          if (this.canMerge(ball, other, relative)) {
            // Keep the ball under the hand, but don't yank a much larger
            // neighbour backwards by a whole diameter on first contact.
            const share = other.r ** 2 / (ball.r ** 2 + other.r ** 2)
            next += dir * Math.max(0, (center(other)-next)*dir) * share
            this.mergeInto(l, ball, other)
            l.remove(other)
            continue
          }
          if (relative >= shatterSpeed) {
            const x = center(other) - dir * spacing(ball.r, other.r)
            this.shatter(l, other, { x, y: l.support(x, ball.r), r: ball.r }, approach)
            if (held) this.drag = null
            else l.remove(ball)
            return
          }
          const impulse = dir * Math.min(850, Math.max(other.vx*dir, Math.abs(speed)*.72))
          this.roll(l, other, next + dir*spacing(ball.r, other.r), impulse)
        }
        // A neighbour may have grown, met a snowman or rolled off the edge.
        if (other === hand || l.balls.includes(other)) {
          stopAt(center(other) - dir * spacing(ball.r, other.r))
        }
        break
      }
      ball.angle += (next - start) / ball.r
      if (ball.soft) {
        ball.born = this.time
        // Inertia alone shouldn't turn a glancing pass into a permanent ball.
        const pushed = this.stroke?.ball === ball ? this.stroke.pushed : 0
        if (ball.r >= 12 || (ball.r >= crumbRadius && pushed >= 28)) ball.soft = false
      }
    }
    if (held) {
      ball.x = next; ball.y = l.support(next, ball.r)
    } else if (!l.covers(next)) {
      const p = l.body(ball)
      l.remove(ball)
      this.shots.push({ ...p, x: next, vx: speed, vy: 0, spin: speed/p.r,
        angle: ball.angle, gentle: false, age: 0, leftLedge: l })
    } else {
      ball.u = (next - l.left) / l.width
      ball.vx = speed
      l.version++
    }
  }

  release(x, y, t, cancel = false) {
    const d = this.drag
    if (!d) return
    if (!cancel) this.move(x, y, t)
    if (this.drag !== d) return
    this.drag = null
    const { b, layer } = d.pick, l = d.ledge
    if (!d.active) {
      if (b?.soft) b.born = this.time
      return
    }
    if (cancel) {
      if (layer === 'head' && l.balls.includes(b)) {
        if (d.detachedMiddle) {
          b.mid = b.head
          b.midAngle = b.headAngle
        }
        b.head = d.r
        b.headAngle = d.angle
        l.version++
      }
      else this.settle(l, { ...d, x: d.lifted ? d.fromX : d.x })
      return
    }
    const first = d.samples[0], span = Math.max(1 / 60, t - first.t)
    const fresh = t - d.samples[d.samples.length - 2].t < .085
    // Very sparse input (one move and a release) has no usable spring history.
    const tracked = d.tracked >= 4
    let vx = (x - first.x) / span, vy = (y - first.y) / span
    if (tracked) {
      // Average the ball's momentum across the final 40 ms. Interpolate by
      // timestamp so the same stroke works with a mouse or a high-rate pen.
      const last = d.samples.at(-1)
      let older = last, newer = last
      for (let i = d.samples.length-2; i >= 0; i--) {
        if (d.samples[i].vx == null) break
        newer = older; older = d.samples[i]
        if (older.t <= t-.04) break
      }
      const f = clamp((t-.04-older.t) / Math.max(.00001, newer.t-older.t), 0, 1)
      // A fast sideways sling covers several ball diameters per sample;
      // averaging the whole wind-up would make it drop onto the near target.
      const sling = clamp((Math.abs(last.vx)-500)/1550, 0, 1)
      const flick = clamp((Math.abs(last.vy)-2400)/2000, 0, 1)
      vx = .93 * blend(blend(older.vx, newer.vx, f), last.vx, .5 + .5*sling)
      // Preserve a sustained lift; smooth the much noisier end of a snap.
      const earlierY = blend(older.vy, newer.vy, f)
      const steady = clamp(2 - 10 * Math.abs(earlierY-last.vy) / Math.max(1, Math.abs(last.vy)), 0, 1)
      vy = blend(earlierY, last.vy, .5 + Math.max(.5*sling, .15*flick, .5*steady))
    }
    vx = fresh ? clamp(vx, -5000, 5000) : 0
    vy = fresh ? clamp(vy, -4800, 4800) : 0
    if (!d.lifted && vy > -300) {
      this.settle(l, d, clamp(vx * .36, -750, 750))
      return
    }
    // A slow lift is a placement. A flick retains the velocity, not the distance
    // from the initial press, so a throw may leave through the top and return.
    const gentle = Math.hypot(vx, vy) < 325
    const shot = { x, y, r: d.r, vx: gentle ? 0 : vx, vy: gentle ? 0 : vy,
      gentle, age: 0, angle: d.angle, spin: vx / (d.r * 3) }
    if (!gentle && tracked) { shot.x = d.motion.x; shot.y = d.motion.y }
    for (const bed of this.ledges) {
      if (!bed.visible || !bed.covers(x) || (bed.floor && this.time < sillTime)) continue
      if (this.tryStack(bed, shot, 13)) return
      if (gentle && y + d.r >= bed.top(x) - 9 && y <= bed.y + 4) {
        this.settle(bed, shot); return
      }
    }
    this.shots.push(shot)
  }

  settle(l, ball, vx = 0) {
    const pad = Math.min(ball.r, l.width / 2)
    const left = l.left + pad, right = l.right - pad
    // Only merge actual drops. The seed of a new pass is not a collision:
    // moving an existing ball back to the start of the gesture would snap it.
    for (const other of l.balls) {
      if (ball.seed || other.head || other.mid || other === this.drag?.pick.b) continue
      const p = l.body(other)
      if (Math.abs(p.x - ball.x) > spacing(ball.r, other.r) + 3) continue
      const speed = Math.hypot((ball.vx ?? vx) - other.vx, ball.vy ?? 0)
      if (!this.canMerge(ball, p, speed)) continue
      this.mergeInto(l, other, ball)
      return other
    }
    // A low drop can miss the stacking zone. Find the nearest free interval
    // instead of putting the ball inside its neighbour or a complete figure.
    let x, error = Infinity, start = left
    const consider = end => {
      if (start > end) return
      const candidate = clamp(ball.x, start, end), diff = Math.abs(candidate - ball.x)
      if (diff < error) { x = candidate; error = diff }
    }
    const occupied = l.balls.map(b => {
      const center = l.body(b).x, gap = spacing(ball.r, b.r)
      return [center - gap, center + gap]
    }).sort((a, b) => a[0] - b[0])
    for (const [lo, hi] of occupied) {
      consider(Math.min(right, lo))
      start = Math.max(start, hi)
    }
    consider(right)
    if (x === undefined) {
      this.burst(ball.x, l.top(ball.x) - ball.r, ball.r, .5)
      l.mound(ball.x, ball.r * .82, ball.r * 1.30)
      return
    }
    // Only a real ball, not a loose seed, presses a crater into a deep drift.
    if (!ball.seed && ball.r >= 18) l.dent(x, ball.r)
    const u = (x - l.left) / l.width
    const settled = { u, vx, r: ball.r, angle: ball.angle, head: 0, headAngle: 0,
      mid: 0, midAngle: 0, lookX: 0, lookY: 0, born: this.time,
      soft: !!ball.seed || ball.r < minHead }
    l.balls.push(settled)
    l.version++
    return settled
  }

  tryStack(l, s, extra) {
    // A quick hand release can be a short downward shot even when the hand
    // stayed centred over the snowman. Treat that as placement, not a hit,
    // while keeping fast lateral flicks in the collision path.
    const placing = s.gentle || (s.vy >= 0 && s.vy < 1100 && Math.abs(s.vx) < 500)
    if (!placing || s.vy < 0 || s.vy > 1100) return false
    // Placing a fourth ball on a completed figure, or a disproportionately
    // large ball on a two-layer figure, overwhelms it and both become a drift.
    // Ordinary heads still reach the normal stacking path below.
    let crush, crushDistance = Infinity
    for (const b of l.balls) {
      if (b.r < 6) continue
      const parts = l.layers(b, l.body(b))
      if (parts.length < 2) continue
      const target = parts.at(-1)
      const tooMany = parts.length > 2
      const tooBig = parts.length === 2 && s.r >= target.r * 1.32
      if (!tooMany && !tooBig) continue
      const dx = Math.abs(target.x - s.x), dy = target.y - s.y
      if (dx > target.r * .84 + 5 || dy < target.r * .33 ||
          dy > target.r + s.r + extra || dx >= crushDistance) continue
      crush = b; crushDistance = dx
    }
    if (crush) { this.collapse(l, crush, s); return true }
    let best, lower, distance = Infinity
    for (const b of l.balls) {
      // A body can accept a head; a two-layer figure can accept one final
      // top ball. Never silently grow a fourth layer.
      if (b.mid || b.r < 6) continue
      const p = l.body(b), target = b.head ? l.head(b, p) : p
      if (!target || s.r > target.r * 1.08 || s.r < Math.max(minHead, target.r * minHeadRatio)) continue
      const dx = Math.abs(target.x - s.x), dy = target.y - s.y
      // The spring follows the pointer by a few pixels. A release on the
      // exposed top can therefore leave the ball centre almost level with the
      // target even though the hand visibly placed it from above. Keep that
      // overlap tolerance only for the exposed head; a first head still needs
      // to be clearly above the body, or a low drop beside it hides inside.
      const minDy = target.kind === 'head' ? -s.r * .35 : target.r * .33
      if (dx > target.r * .84 + 5 || dy < minDy ||
          dy > target.r + s.r + extra || dx >= distance) continue
      best = b; lower = target
      distance = dx
    }
    if (!best || !lower) return false
    best.vx = 0
    best.soft = false
    if (best.head) {
      best.mid = best.head
      best.midAngle = best.headAngle
    }
    best.head = Math.max(s.r, lower.r * .65)
    best.headAngle = s.angle
    best.born = this.time
    l.version++
    return true
  }

  breakHead(l, b, impulse = 0) {
    const head = l.head(b, l.body(b))
    if (!head) return
    this.burst(head.x, head.y, head.r, 1, impulse)
    if (b.mid) {
      b.head = b.mid
      b.headAngle = b.midAngle
      b.mid = 0
      b.midAngle = 0
    } else b.head = 0
    l.version++
  }

  collapse(l, b, incoming = null) {
    const base = l.body(b)
    const parts = l.layers(b, base).map(part => ({ ...part }))
    if (incoming) {
      const top = parts.at(-1)
      parts.push({ kind: 'incoming', x: top.x, y: top.y - top.r - incoming.r * .92,
        r: incoming.r, angle: incoming.angle || 0 })
    }
    const r = Math.hypot(...parts.map(part => part.r))
    this.collapses.push({ l, u: b.u, base: parts[0], head: parts.at(-1), parts, age: 0, r, progress: 0 })
    if (parts.length > 1) {
      for (const side of [-1,1]) this.burst(base.x + side*b.r*.65, base.y, r*.56, .72, side*1800)
    }
    l.remove(b)
  }

  shatter(l, b, incoming, impulse) {
    const base = l.body(b), r = Math.hypot(b.r, incoming.r, b.mid, b.head)
    this.burst(base.x, base.y, b.r, 1, impulse)
    this.burst(incoming.x, incoming.y, incoming.r, .85, impulse)
    l.remove(b)
    l.mound(base.x, r * .82, r * 1.30)
  }

  impact(s, fromX, fromY) {
    for (const l of this.ledges) {
      if (!l.visible || s.leftLedge === l || s.y + s.r < l.y - 240 || s.y - s.r > l.y + 12) continue
      if (this.tryStack(l, s, 2)) return true
      for (const b of l.balls) {
        const base = l.body(b)
        const part = l.layers(b, base).findLast(p => Math.hypot(p.x - s.x, p.y - s.y) <= p.r + s.r)
        if (!part) continue
        const speed = Math.hypot(s.vx - b.vx, s.vy)
        if (!b.head && !b.mid && b !== this.drag?.pick.b && this.canMerge(s, base, speed)) {
          this.mergeInto(l, b, s)
          return true
        }
        if (speed < shatterSpeed) {
          this.bounceShot(s, part)
          return false
        }
        if (part.kind === 'body') {
          this.shatter(l, b, s, s.vx)
          return true
        }
        if (part.kind === 'head') this.breakHead(l, b, s.vx)
        else this.collapse(l, b)
        this.burst(s.x, s.y, s.r, .85, s.vx)
        return true
      }
      if (s.vy <= 0 || s.y + s.r < l.y - 57 || s.y > l.y + 5 || (l.floor && this.time < sillTime)) continue
      const contact = l.contact(s.x, s.r)
      if (!contact || s.y < contact.y) continue
      // Only cross the upper surface from above. Throwing from below the
      // composer must work, even if the apex is inside its outline.
      const before = l.contact(fromX, s.r)
      if (!l.floor && before && fromY > before.y + .5) continue
      if (s.gentle && s.vy < 465 && l.covers(s.x)) this.settle(l, s)
      else {
        // Compact on the first point touched, not under the cursor. A new
        // hit on a slope adds snow there without flattening the old mound.
        this.burst(contact.x, l.top(contact.x) - .26*s.r, s.r, .52, s.vx)
        l.mound(contact.x, s.r * .82, s.r * 1.30)
      }
      return true
    }
    return false
  }

  fly(dt) {
    // Subdivide fast shots so two balls cannot pass through one another, even
    // with a low refresh rate. An upward shot has no artificial ceiling.
    let speed = 0
    for (const s of this.shots) speed = Math.max(speed, Math.hypot(s.vx, s.vy))
    const steps = Math.max(1, Math.ceil(dt * (speed + gravity*dt) / 3)), h = dt / steps
    const damping = Math.exp(-h * airDrag)
    for (let k = 0; k < steps; k++) {
      for (let i = this.shots.length - 1; i >= 0; i--) {
        const s = this.shots[i], fromX = s.x, fromY = s.y
        s.x += s.vx * (1 - damping) / airDrag
        s.vx *= damping
        s.y += (s.vy + gravity * h * .5) * h
        s.vy += gravity * h
        s.angle += s.spin * h
        s.age += h
        if (s.x < -s.r || s.x > this.w + s.r || s.y > this.h + s.r || s.age > 9 || this.impact(s, fromX, fromY)) {
          this.shots.splice(i, 1)
          continue
        }
        for (let j = i + 1; j < this.shots.length; j++) {
          const other = this.shots[j]
          if (Math.hypot(s.x - other.x, s.y - other.y) > s.r + other.r) continue
          const speed = Math.hypot(s.vx - other.vx, s.vy - other.vy)
          if (this.canMerge(s, other, speed)) {
            const keep = this.mergeShots(s, other)
            this.shots.splice(keep === s ? j : i, 1)
          } else if (speed >= shatterSpeed) {
            this.burst(s.x, s.y, s.r, 1, s.vx - other.vx)
            this.burst(other.x, other.y, other.r, 1, other.vx - s.vx)
            this.shots.splice(j, 1)
            this.shots.splice(i, 1)
          } else {
            this.bounceShot(s, other, true)
          }
          break
        }
      }
    }
  }

  step(dt, reduced = false) {
    this.time += dt
    this.growth += dt
    const d = this.drag
    if (d?.active && d.motion) {
      // Extrapolate only for display; the next pointer sample advances the
      // canonical spring from its own timestamp, independently of frame rate.
      d.sinceMove += dt
      const shown = follow(d.motion, d.tx, d.ty, d.sinceMove)
      if (d.lifted) {
        d.x = shown.x
        d.y = shown.y
      } else if (d.sinceMove > .025 && Math.abs(d.x - shown.x) > .05) {
        this.roll(d.ledge, d, clamp(shown.x, d.ledge.left, d.ledge.right), shown.vx)
      }
    }
    for (let i = this.collapses.length-1; i >= 0; i--) {
      const a = this.collapses[i]
      a.age += dt
      const f = Math.min(1, a.age/.19), progress = f*f*(3-2*f)
      a.l.mound(a.l.left + a.u*a.l.width, (progress-a.progress)*a.r*1.02, a.r*1.37)
      a.progress = progress
      if (f === 1) this.collapses.splice(i, 1)
    }
    for (const l of this.ledges) {
      if (!l.visible) continue
      if (this.growth >= .1 && (!l.floor || this.time >= sillTime)) l.grow(this.growth)
      for (const b of [...l.balls]) {
        if (!l.balls.includes(b)) continue
        if (b.vx && !b.head && b !== this.drag?.pick.b) {
          const duration = Math.min(dt, Math.abs(b.vx)/rollingFriction)
          const end = Math.sign(b.vx) * Math.max(0, Math.abs(b.vx) - rollingFriction*dt)
          this.roll(l, b, l.body(b).x + (b.vx+end)*.5*duration, end)
        }
        // The pointer can stop without sending a final event. Let an
        // unfinished swipe relax back into usable snow, without an explosion.
        if (b.soft && !b.vx && !b.head && b !== this.drag?.pick.b && this.time - b.born > .7) {
          this.collapse(l, b)
          continue
        }
        if (!b.head) continue
        const p = l.head(b, l.body(b)), k = 1 - Math.exp(-dt * 13)
        b.lookX = blend(b.lookX, Math.tanh((this.pointer.x - p.x) / 71), k)
        b.lookY = blend(b.lookY, Math.tanh((this.pointer.y - p.y) / 145), k)
      }
    }
    if (this.growth >= .1) this.growth = 0
    const h = reduced ? dt * .4 : dt
    const damp = Math.exp(-4.8 * h), drift = (1-damp) / 4.8 * (reduced ? .3 : 1)
    for (let i = 0; i < this.flakes.length; i++) {
      const f = this.flakes[i], beforeY = f.y
      f.phase += f.rate * h
      f.x += (Math.cos(f.phase) * f.sway + Math.sin(this.time * .38) * 3) * h + f.vx * drift
      f.y += f.speed * h + f.vy * drift
      f.vx *= damp
      f.vy *= damp
      if (f.x < -2) f.x += this.w + 4
      if (f.x > this.w + 2) f.x -= this.w + 4
      for (const l of this.ledges) {
        if (!l.visible || !l.covers(f.x)) continue
        const top = l.top(f.x)
        // A downdraft can cross the whole rim in one frame. Check the start
        // of the fall, without catching flakes rising from below the card.
        if (f.y < top || (!l.floor && (f.y < beforeY || beforeY > top + 4))) continue
        if (!l.floor || this.time >= sillTime) l.mound(f.x, f.r * .26, 3 + f.r * 3)
        this.flakes[i] = this.flake(false)
        break
      }
      if (f.y > this.h + 3) this.flakes[i] = this.flake(false)
    }
    if (this.shots.length) this.fly(dt)
    for (let i = this.powder.length - 1; i >= 0; i--) {
      const p = this.powder[i]
      p.age += dt
      if (p.age > p.life) { this.powder.splice(i, 1); continue }
      p.vy += 640 * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
    }
  }
}
