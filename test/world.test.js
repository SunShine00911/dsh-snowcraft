import test from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world.js'
import { waveAngle } from '../src/paint.js'

function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function makeWorld(depth = .1) {
  const world = new World(1200, 700, seeded(17))
  world.flakes = []
  world.cap.place(80, 440, 1040)
  world.cap.h.fill(depth)
  world.cap.version++
  return world
}

function addFigure(world, { x = 600, body = 40, mid = 0, head = 0 } = {}) {
  const b = world.settle(world.cap, { x, y: world.cap.top(x), r: body, angle: 0, seed: false })
  b.born = 0
  b.soft = false
  b.mid = mid
  b.head = head
  return b
}

function placement(target, r, extra = {}) {
  return { x: target.x, y: target.y - target.r - r * .45, r, vx: 0, vy: 90, angle: 0, spin: 0, gentle: true, age: 0, ...extra }
}

test('rolling across a drift grows one ball and lowers the track behind it', () => {
  const world = makeWorld(24)
  const start = world.cap.left + 20
  for (let x = start; x < start + 180; x += 4) world.pass(x, x + 4, world.cap.top(x + 2), 420)
  world.step(1 / 60)
  assert.equal(world.cap.balls.length, 1)
  assert.ok(world.cap.balls[0].r > 12)
  assert.ok(world.cap.depth(start + 110) < 24)
})

test('a body accepts a normal head and then one more layer, but not a fourth', () => {
  const world = makeWorld(), b = addFigure(world)
  assert.equal(world.tryStack(world.cap, placement(world.cap.body(b), 20), 13), true)
  assert.equal(world.cap.layers(b, world.cap.body(b)).length, 2)
  assert.equal(world.tryStack(world.cap, placement(world.cap.head(b, world.cap.body(b)), 16), 13), true)
  assert.equal(world.cap.layers(b, world.cap.body(b)).length, 3)
  assert.equal(world.collapses.length, 0)
})

test('a new snowman waves three times at two or three layers, then stops', () => {
  for (const layers of [2, 3]) {
    let peaks = 0, troughs = 0
    const samples = Array.from({ length: 720 }, (_, i) => waveAngle(i / 240, false, layers))
    for (let i = 1; i < samples.length - 1; i++) {
      if (samples[i] > .02 && samples[i] > samples[i - 1] && samples[i] >= samples[i + 1]) peaks++
      if (samples[i] < -.02 && samples[i] < samples[i - 1] && samples[i] <= samples[i + 1]) troughs++
    }
    assert.equal(peaks, 3)
    assert.equal(troughs, 3)
  }
  assert.equal(waveAngle(.6, true, 3), 0)
  assert.equal(waveAngle(2.6, false, 3), 0)
})

test('a fourth ball overwhelms a completed three-layer snowman into a drift', () => {
  const world = makeWorld(), b = addFigure(world, { mid: 22, head: 16 })
  const incoming = placement(world.cap.head(b, world.cap.body(b)), 12)
  assert.equal(world.tryStack(world.cap, incoming, 13), true)
  assert.equal(world.cap.balls.length, 0)
  assert.equal(world.collapses.length, 1)
  assert.equal(world.collapses[0].parts.length, 4)
})

test('a clearly larger ball crushes a two-layer snowman, while an ordinary head still stacks', () => {
  const world = makeWorld(), b = addFigure(world, { head: 20 })
  assert.equal(world.tryStack(world.cap, placement(world.cap.head(b, world.cap.body(b)), 24), 13), false)
  assert.equal(world.cap.layers(b, world.cap.body(b)).length, 2)
  assert.equal(world.tryStack(world.cap, placement(world.cap.head(b, world.cap.body(b)), 70), 13), true)
  assert.equal(world.collapses.length, 1)
  assert.equal(world.collapses[0].parts.length, 3)
})

test('a large ball settles into deep snow, presses a bowl, and raises a soft rim', () => {
  const world = makeWorld(30)
  const before = [...world.cap.h]
  const ball = world.settle(world.cap, { x: 600, y: world.cap.top(600), r: 30, angle: 0, seed: false })
  const delta = world.cap.h.map((v, i) => v - before[i])
  assert.ok(Math.min(...delta) < -10)
  assert.ok(Math.max(...delta) > 1)
  assert.ok(world.cap.balls.includes(ball))
})

test('a small ball leaves the snow profile untouched', () => {
  const world = makeWorld(30)
  const before = [...world.cap.h]
  world.settle(world.cap, { x: 600, y: world.cap.top(600), r: 10, angle: 0, seed: false })
  assert.deepEqual([...world.cap.h], before)
})

test('an undisturbed composer snowbed matures to a deep, slowly recovering layer', () => {
  const world = new World(1410, 905, seeded(29))
  world.flakes = []
  world.cap.place(466, 445, 751)
  const mean = () => world.cap.h.reduce((a, b) => a + b, 0) / world.cap.h.length
  assert.ok(mean() < 10)
  for (let i = 0; i < 30 * 60; i++) world.step(1 / 60)
  assert.ok(mean() > 35 && mean() < 43)
  assert.ok(Math.max(...world.cap.h) <= 84)
})
