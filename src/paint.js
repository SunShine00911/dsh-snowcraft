import { clamp, smooth } from './world.js'

const TAU = Math.PI * 2
const coord = value => Math.round(value * 10) / 10

function dot(c, x, y, r, color) {
  c.beginPath()
  c.arc(x, y, r, 0, TAU)
  c.fillStyle = color
  c.fill()
}

// The hit layer is made of actual SVG outlines, not a screen-sized mouse trap.
// Use the same winding for every subpath so touching balls don't make holes.
function target(p) {
  const x = coord(p.x), y = coord(p.y), r = coord(p.r + 3)
  return `M${x-r} ${y}a${r} ${r} 0 1 1 ${r*2} 0a${r} ${r} 0 1 1 ${-r*2} 0Z`
}

function bankOutline(l, threshold, above, below) {
  let path = ''
  // Quadratic splines through adjacent midpoints avoid a sawtooth silhouette.
  for (let a = 0; a <= l.n; a++) {
    if (l.h[a] < threshold) continue
    let z = a
    while (z < l.n && l.h[z+1] >= threshold) z++
    if (z === a) continue
    // Turn the top and underside into one continuous spline. The two end
    // controls share an x coordinate, so they meet at a rounded tip rather
    // than a vertical cut. Apply this to gaps left by rolling, too.
    const tip = i => {
      const x = l.left + i*l.dx
      const outer = i === 0 || i === l.n
      const r = Math.min(3.8, .45 + l.h[i]*.2, (z-a)*l.dx/2)
      const y = outer ? l.edge(x) : (l.top(x) + l.bottom(x)) / 2
      const flat = outer && l.floor
      return { x, i, flat, mid: y+(below-above)/2,
        top: (flat ? l.top(x) : y-r) - above, bottom: (flat ? l.bottom(x) : y+r) + below }
    }
    const left = tip(a), right = tip(z)
    const point = (x, y) => `${coord(x)} ${coord(y)}`
    const curve = (start, end, side, sample) => {
      const step = Math.sign(end.i-start.i)
      let x = start.x, y = start[side], s = ''
      for (let i = start.i+step; ; i += step) {
        const nx = l.left + i*l.dx, ny = i === end.i ? end[side] : sample(nx)
        s += `Q${point(x, y)} ${point((x+nx)/2, (y+ny)/2)}`
        x = nx; y = ny
        if (i === end.i) break
      }
      return s + `Q${point(x, y)} ${point(x, end.flat ? y : end.mid)}`
    }
    path += 'M' + point(left.x, left.flat ? left.top : left.mid)
    path += curve(left, right, 'top', x => l.top(x) - above)
    if (right.flat) path += 'L' + point(right.x, right.bottom)
    path += curve(right, left, 'bottom', x => l.bottom(x) + below) + 'Z'
    a = z
  }
  return path
}

function outlines(l) {
  // A cleared track can be visible again before it is deep enough to roll.
  // Never let deeper snow on either side make that gap intercept clicks.
  const snow = bankOutline(l, .25, 0, 0)
  let hit = bankOutline(l, grabDepth, 4, 2)
  for (const b of l.balls) {
    const p = l.body(b)
    for (const part of l.layers(b, p)) hit += target(part)
  }
  return { snow, hit }
}

function paintBank(c, l, shape, light) {
  const gradient = c.createLinearGradient(0, l.y - 23, 0, l.y + 6)
  gradient.addColorStop(0, light ? '#f6fbff' : '#ebebeb')
  gradient.addColorStop(.66, light ? '#e3eefa' : '#e9e9e9')
  gradient.addColorStop(1, light ? '#b3cce1' : '#dedfdd')
  c.save()
  c.fillStyle = gradient
  c.shadowColor = light ? '#517da94d' : '#00000045'
  c.shadowBlur = light ? 4 : 2
  c.shadowOffsetY = 1.5
  c.fill(shape)
  c.shadowColor = 'transparent'
  c.lineWidth = .85
  c.lineJoin = 'round'
  c.strokeStyle = light ? '#9dbddc' : '#ffffff22'
  c.stroke(shape)
  c.restore()
}

function radiusAt(r, t) {
  // The 47px airborne ball has a ~0.56px three-lobed deviation and a
  // ~0.42px five-lobed one. No high-frequency scallops on the perimeter.
  return r * (1 + .024 * Math.sin(3*t) + .018 * Math.sin(5*t+1))
}

function sphere(c, p, angle, light, flatten = 0) {
  const { x, y, r } = p
  c.save()
  c.translate(x, y)
  if (flatten) c.scale(1 + flatten * .84, 1 - flatten * .82)
  // Very slight lobes turn with the rolling snow, but the light stays put.
  c.beginPath()
  for (let i = 0; i <= 52; i++) {
    const a = i * TAU / 52, t = a - angle
    const size = radiusAt(r, t)
    c.lineTo(Math.cos(a) * size, Math.sin(a) * size)
  }
  c.closePath()
  const g = c.createLinearGradient(-.8*r, -.65*r, .8*r, .65*r)
  g.addColorStop(0, light ? '#ffffff' : '#ededeb')
  g.addColorStop(.38, light ? '#f4faff' : '#e8e8e6')
  g.addColorStop(.74, light ? '#ebf5ff' : '#e8e8e6')
  g.addColorStop(1, light ? '#bed6e9' : '#dededc')
  c.fillStyle = g
  c.shadowColor = light ? '#34537436' : '#00000010'
  c.shadowOffsetY = .75
  c.shadowBlur = 1.5
  c.fill()
  if (light) {
    c.shadowColor = 'transparent'
    c.strokeStyle = '#95b6d4'
    c.lineWidth = .85
    c.stroke()
  }
  c.restore()
}

// Three clear back-and-forth waves over 2.4 s, starting just after the new
// layer appears. Both the second and the third layer trigger a fresh greeting.
export function waveAngle(age, reduced, layers) {
  if (reduced || layers < 2) return 0
  const t = age - .10, duration = 2.4
  if (t < 0 || t >= duration) return 0
  return smooth(t / .16) * smooth((duration - t) / .18) * Math.sin(t * TAU * 1.25) * .16
}

function snowman(c, b, parts, light, time, reduced) {
  const appear = reduced ? 1 : clamp((time-b.born)/.105, 0, 1)
  const lower = parts.at(-2), h = parts.at(-1), r = lower.r
  const age = time - b.born
  const wave = waveAngle(age, reduced, parts.length)
  c.save()
  c.globalAlpha = appear
  c.strokeStyle = light ? '#53606b' : '#40403f'
  c.lineWidth = clamp(r * .095, 1.45, 3)
  c.lineCap = 'round'
  for (const sign of [-1, 1]) {
    const point = (x, y) => {
      if (sign === 1 && wave !== 0) {
        // Swing the whole right twig around the point where it meets the snow.
        const dx = x - .85, dy = y + .19, cos = Math.cos(wave), sin = Math.sin(wave)
        x = .85 + dx*cos - dy*sin
        y = -.19 + dx*sin + dy*cos
      }
      return [lower.x + (.84+(x-.84)*appear)*r*sign, lower.y + y*r]
    }
    c.beginPath()
    c.moveTo(...point(.85, -.19))
    c.lineTo(...point(1.13, -.39))
    c.lineTo(...point(1.30 + sign*.04, -.62 + sign*.04))
    c.moveTo(...point(1.13, -.39))
    c.lineTo(...point(1.14 - sign*.04, -.61 - sign*.035))
    c.stroke()
  }
  if (parts.length > 2) {
    // A short warm scarf marks the neck between the middle and top balls.
    const neck = h.y + h.r * .72
    c.strokeStyle = '#c96f5d'
    c.lineWidth = clamp(h.r * .16, 2, 5)
    c.beginPath()
    c.moveTo(h.x - h.r * .58, neck)
    c.quadraticCurveTo(h.x, neck + h.r * .08, h.x + h.r * .54, neck - h.r * .015)
    c.stroke()
    c.beginPath()
    c.moveTo(h.x + h.r * .40, neck + h.r * .02)
    c.quadraticCurveTo(h.x + h.r * .74, neck + h.r * .37, h.x + h.r * 1.02, neck + h.r * .60)
    c.stroke()
  }
  c.restore()
  c.save()
  c.globalAlpha = appear
  const dx = b.lookX, dy = b.lookY
  const x = h.x + dx * h.r * .21, y = h.y + dy * h.r * .085
  const blink = !reduced && (time + 7 * b.u) % 4.7 < .095
  for (const sign of [-1,1]) {
    c.beginPath()
    const radius = Math.max(1, h.r * .095)
    c.ellipse(x + sign*h.r*.33, y - h.r*.30, radius, blink ? .42 : radius * 1.12, 0, 0, TAU)
    c.fillStyle = '#2a2625'
    c.fill()
  }
  const w = h.r * .139
  c.translate(x, y + w*.5)
  c.scale(dx < 0 ? -1 : 1, 1)
  const tip = w + Math.abs(dx)*h.r*.40
  c.beginPath()
  c.arc(0, 0, w, Math.PI*.5, Math.PI*1.5)
  c.bezierCurveTo(tip*.56, -w, tip, -w*.48, tip, w*.06)
  c.bezierCurveTo(tip, w*.56, tip*.5, w, 0, w)
  c.closePath()
  c.fillStyle = '#ca7c68'
  c.fill()
  c.restore()
}

export function painter(canvas, paths) {
  const c = canvas.getContext('2d')
  const cached = new Map()
  return (world, ratio, light, reduced) => {
    const width = Math.round(world.w*ratio), height = Math.round(world.h*ratio)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width; canvas.height = height
    }
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    c.clearRect(0, 0, world.w, world.h)
    const fade = Math.min(155, world.h * .16)
    for (const f of world.flakes) {
      const top = clamp((f.y - fade * .58) / fade, 0, 1)
      const base = clamp((world.h - f.y) / fade + (world.time - 66) * .3, 0, 1)
      const alpha = f.alpha * top * (world.time < 66 ? clamp((world.h-f.y)/fade-.43,0,1) : base)
      if (alpha < .01) continue
      c.globalAlpha = alpha
      dot(c, f.x, f.y, f.r, light ? '#8eafcf' : '#f8fbff')
    }
    c.globalAlpha = 1
    for (let i = 0; i < world.ledges.length; i++) {
      const l = world.ledges[i]
      if (!l.visible) {
        if (cached.delete(l)) paths[i].removeAttribute('d')
        continue
      }
      if (cached.get(l)?.version !== l.version) {
        const { snow, hit } = outlines(l)
        cached.set(l, { version: l.version, shape: snow && new Path2D(snow) })
        paths[i].setAttribute('d', hit)
      }
      const { shape } = cached.get(l)
      if (shape) paintBank(c, l, shape, light)
      for (const b of l.balls) {
        const p = l.body(b), parts = l.layers(b, p)
        for (const part of parts) sphere(c, part, part.angle, light)
        if (parts.length > 1) snowman(c, b, parts, light, world.time, reduced)
      }
    }
    for (const a of world.collapses) {
      const x = a.l.left + a.u*a.l.width, f = a.progress
      c.globalAlpha = 1 - f*f
      for (const part of (a.parts || [a.base, a.head])) {
        const y = part.y + (a.l.edge(x) - part.r*.2 - part.y)*f
        sphere(c, { x, y, r: part.r }, 0, light, f)
      }
      c.globalAlpha = 1
    }
    for (const s of world.shots) sphere(c, s, s.angle, light)
    if (world.drag?.active) sphere(c, world.drag, world.drag.angle, light)
    for (const p of world.powder) {
      const k = 1 - p.age/p.life
      c.globalAlpha = k * (reduced ? .35 : .92)
      const r = p.r * (.44 + .56*k)
      c.beginPath()
      c.ellipse(p.x, p.y, r, r*.8, p.angle+p.age*8, 0, TAU)
      c.fillStyle = light ? '#aac6df' : '#eeeeee'
      c.fill()
    }
    c.globalAlpha = 1
  }
}
