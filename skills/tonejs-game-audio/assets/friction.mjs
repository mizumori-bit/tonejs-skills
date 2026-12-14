// Advanced Friction & Two-Material Contact Synthesis (v0.13.0, 44.1 kHz stereo).
// Supports independent object + surface pairing (e.g. steel x concrete, rubber x asphalt,
// wood x wood), stick-slip relaxation oscillation, surface roughness, pressure,
// sliding speed, contact area, rolling, dragging and creaking.

import { rng } from './synth.mjs'
import { SR, pole, createStereo } from './stereo.mjs'
import { getConstant } from './constants.mjs'

const TAU = Math.PI * 2

export const frictionMaterials = Object.freeze({
  steel:    { mu: .55, rough: .26, squealHz: 2450, bodyHz: 520,  stickiness: .42, grainHz: 3400, damp: .18 },
  brass:    { mu: .48, rough: .22, squealHz: 2150, bodyHz: 460,  stickiness: .38, grainHz: 2900, damp: .20 },
  glass:    { mu: .42, rough: .08, squealHz: 3650, bodyHz: 1120, stickiness: .62, grainHz: 5400, damp: .12 },
  wood:     { mu: .36, rough: .64, squealHz: 680,  bodyHz: 240,  stickiness: .68, grainHz: 1150, damp: .52 },
  concrete: { mu: .68, rough: .92, squealHz: 1480, bodyHz: 360,  stickiness: .30, grainHz: 2350, damp: .58 },
  asphalt:  { mu: .78, rough: .95, squealHz: 1320, bodyHz: 290,  stickiness: .58, grainHz: 2100, damp: .62 },
  plastic:  { mu: .34, rough: .32, squealHz: 1820, bodyHz: 510,  stickiness: .46, grainHz: 1950, damp: .48 },
  rubber:   { mu: .86, rough: .24, squealHz: 940,  bodyHz: 155,  stickiness: .92, grainHz: 780,  damp: .74 }
})

export const frictionMotions = Object.freeze(['slide', 'creak', 'roll', 'skid'])

export function pairProperties(object = 'steel', surface = 'concrete') {
  if (!Object.hasOwn(frictionMaterials, object)) throw RangeError('object: ' + object)
  if (!Object.hasOwn(frictionMaterials, surface)) throw RangeError('surface: ' + surface)
  const a = frictionMaterials[object], b = frictionMaterials[surface]
  // Reference kinetic friction overrides from constants.mjs when canonical pairs match.
  let mu = .5 * (a.mu + b.mu)
  if (object === 'steel' && surface === 'steel') mu = getConstant('friction.steel_steel_dry').value
  else if (object === 'rubber' && surface === 'asphalt') mu = getConstant('friction.rubber_asphalt_dry').value
  else if (object === 'wood' && surface === 'wood') mu = getConstant('friction.wood_wood_dry').value

  const roughness = Math.min(1, Math.hypot(a.rough, b.rough) * .76)
  const stickiness = Math.min(1, Math.sqrt(a.stickiness * b.stickiness) * (.75 + .45 * mu))
  const squealHz = Math.sqrt(a.squealHz * b.squealHz)
  const grainHz = .55 * b.grainHz + .45 * a.grainHz
  const bodyHz = Math.sqrt(a.bodyHz * b.bodyHz)
  const damp = .5 * (a.damp + b.damp)
  return { object, surface, mu, roughness, stickiness, squealHz, grainHz, bodyHz, damp }
}

function makeBandpass(q = 1.4) {
  let s1 = 0, s2 = 0
  const k = 1 / Math.max(.4, q)
  return (x, fc) => {
    const g = Math.tan(Math.PI * Math.min(Math.max(fc, 30), SR * .42) / SR)
    const a1 = 1 / (1 + g * (g + k)), a2 = g * a1
    const v3 = x - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + g * a2 * v3
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2
    return k * v1
  }
}

export function synthesizeFriction(options = {}) {
  const o = {
    object: 'steel',
    surface: 'concrete',
    motion: 'slide',
    speed: .62,       // normalized sliding/rolling speed (0..1)
    pressure: .68,    // normal contact force (0..1)
    roughness: null,  // optional override (0..1)
    area: .5,         // contact area proxy (0.1..2)
    durationSec: 1.1,
    stereoWidth: .55,
    seed: 17,
    ...options
  }
  if (!frictionMotions.includes(o.motion)) throw RangeError('motion: ' + o.motion)
  for (const [k, lo, hi] of [
    ['speed', 0, 1], ['pressure', 0, 1], ['area', .1, 2],
    ['durationSec', .06, 12], ['stereoWidth', 0, 1]
  ]) {
    if (!Number.isFinite(o[k]) || o[k] < lo || o[k] > hi) throw RangeError(k)
  }
  if (o.roughness !== null && (!Number.isFinite(o.roughness) || o.roughness < 0 || o.roughness > 1)) {
    throw RangeError('roughness')
  }
  if (!Number.isInteger(o.seed) || o.seed < 0) throw RangeError('seed')

  const pair = pairProperties(o.object, o.surface)
  const rough = o.roughness ?? pair.roughness
  const frames = Math.ceil(o.durationSec * SR)
  const [L, R] = createStereo(frames)
  if (o.speed === 0 || o.pressure === 0) return [L, R]

  const randL = rng(o.seed * 211 + 19)
  const randR = rng(o.seed * 419 + 71)
  const areaScale = Math.sqrt(o.area)

  const bpScrapeL = makeBandpass(1.1 + .6 * (1 - rough))
  const bpScrapeR = makeBandpass(1.1 + .6 * (1 - rough))
  const bpBody = makeBandpass(2.1)
  const bpSqueal = makeBandpass(5.5)
  const hpDc = pole(24)

  // Stick-slip relaxation state: tension builds up with speed until exceeding static threshold,
  // then slips abruptly producing an impulsive sawtooth-like pulse train (creak / tire squeal).
  let tension = 0
  let slipEnv = 0
  let squealPhase = 0
  let rollPhase = 0
  let hopEnv = 0
  let dcL = 0, dcR = 0
  let drift = 0

  for (let i = 0; i < frames; i++) {
    const t = i / SR
    const u = i / frames

    // Motion-specific speed & pressure trajectory.
    let vInst = o.speed
    let pInst = o.pressure
    let macroEnv = Math.sin(Math.PI * u) ** .55
    if (o.motion === 'skid') {
      // Decelerating skid: high initial speed tapering to halt, stick-slip locks hard near stop.
      vInst = o.speed * Math.max(.06, (1 - u) ** .72)
      pInst = o.pressure * (.75 + .25 * Math.sin(Math.PI * u))
      macroEnv = Math.min(1, u / .04) * Math.min(1, (1 - u) / .08)
    } else if (o.motion === 'creak') {
      // Slow irregular pressure & velocity bursts typical of hinges / floorboards.
      const wave = .5 + .5 * Math.sin(TAU * (1.2 + .8 * o.speed) * t + .7 * Math.sin(TAU * .5 * t))
      vInst = o.speed * (.12 + .35 * wave)
      pInst = o.pressure * (.7 + .3 * wave)
      macroEnv = Math.min(1, u / .06) * Math.min(1, (1 - u) / .10)
    } else if (o.motion === 'roll') {
      macroEnv = Math.min(1, u / .08) * Math.min(1, (1 - u) / .12)
    }

    // Slow organic random walk modulating friction micro-variations.
    const wL = randL() * 2 - 1
    const wR = randR() * 2 - 1
    drift += .0006 * (wL - drift)

    // 1. Stick-slip relaxation oscillator.
    const stickRate = o.motion === 'creak'
      ? (18 + 95 * vInst) / areaScale
      : o.motion === 'skid'
        ? (280 + 780 * (.3 + .7 * vInst)) * (pair.squealHz / 1200)
        : (45 + 220 * vInst)
    tension += (stickRate * (1 + .22 * drift)) / SR
    const threshold = .78 + .42 * (1 - pair.stickiness) + .18 * randL()
    let slipImpulse = 0
    if (tension >= threshold) {
      tension -= threshold
      slipImpulse = (.55 + .45 * pInst) * pair.stickiness
      slipEnv = Math.min(1.2, slipEnv + slipImpulse)
    }
    slipEnv *= Math.exp(-1 / (SR * (.0025 + .009 * (1 - pair.damp))))

    // 2. Broadband asperity scraping filtered by pair grain frequency & speed.
    const scrapeHz = Math.min(9500, pair.grainHz * (.45 + .95 * vInst) / Math.sqrt(areaScale))
    const sL = bpScrapeL(wL, scrapeHz)
    const sR = bpScrapeR(wR, scrapeHz * 1.04)
    const gritGain = (.22 + .78 * rough) * Math.sqrt(vInst * pInst) * (.75 + .45 * slipEnv)

    // 3. Body resonance excited by both continuous roughness and stick-slip impulses.
    const bodyHz = Math.max(70, pair.bodyHz / Math.sqrt(areaScale) * (.92 + .16 * pInst))
    const bodyExcite = (wL * rough * .45 + slipImpulse * 1.35) * pInst
    const body = bpBody(bodyExcite, bodyHz)

    // 4. High-Q squeal / stick-slip tonal chirp (strong on skid, creak, glass/rubber/metal pairs).
    const sqHz = Math.min(6800, pair.squealHz / Math.sqrt(areaScale) * (.82 + .28 * vInst + .08 * drift))
    squealPhase += TAU * sqHz / SR
    const squealWeight = o.motion === 'skid'
      ? .72 * pair.stickiness * (.5 + .5 * Math.sin(TAU * 4.5 * t))
      : o.motion === 'creak'
        ? .58 * pair.stickiness * slipEnv
        : .20 * pair.stickiness * (1 - rough * .55) * pInst
    const sqTone = (Math.sin(squealPhase) + .35 * Math.sin(2 * squealPhase) * pInst) * squealWeight
    const sqFiltered = bpSqueal(sqTone + slipImpulse * .4 * squealWeight, sqHz)

    // 5. Rolling surface bumps & micro-hops.
    let rollSig = 0
    if (o.motion === 'roll') {
      const bumpRate = (4 + 34 * vInst) / areaScale
      const prevRoll = rollPhase
      rollPhase = (rollPhase + bumpRate / SR) % 1
      if (rollPhase < prevRoll) {
        hopEnv = Math.min(1, hopEnv + (.25 + .75 * rough) * (.5 + .5 * randL()))
      }
      hopEnv *= Math.exp(-1 / (SR * (.005 + .014 * areaScale)))
      rollSig = (body * .9 + sL * .55) * hopEnv * 1.15
    }

    const common = body * .55 + sqFiltered * .85 + rollSig
    const rawL = (common + sL * gritGain * .78) * macroEnv
    const rawR = (common + sR * gritGain * .78) * macroEnv

    const mid = .5 * (rawL + rawR)
    const side = .5 * (rawL - rawR) * o.stereoWidth
    const xL = mid + side
    const xR = mid - side

    dcL += hpDc * (xL - dcL); dcR += hpDc * (xR - dcR)
    L[i] = .62 * Math.tanh((xL - dcL) * 1.35)
    R[i] = .62 * Math.tanh((xR - dcR) * 1.35)
  }

  const fadeOut = Math.min(Math.round(SR * .015), Math.floor(frames / 4))
  for (let i = 0; i < fadeOut; i++) {
    const g = i / fadeOut
    L[frames - 1 - i] *= g
    R[frames - 1 - i] *= g
  }
  L[0] = 0; R[0] = 0; L[frames - 1] = 0; R[frames - 1] = 0
  return [L, R]
}

export function frictionLayer({ stereo, params = {}, recipe }) {
  const durationSec = params.durationSec ?? (stereo[0].length / SR)
  const seed = params.seed ?? recipe?.seed ?? 17
  const gain = params.gain ?? .8
  const [fL, fR] = synthesizeFriction({ ...params, durationSec, seed })
  const start = Math.max(0, Math.round((params.at ?? 0) * SR))
  const end = Math.min(stereo[0].length - start, fL.length)
  for (let i = 0; i < end; i++) {
    stereo[0][start + i] += fL[i] * gain
    stereo[1][start + i] += fR[i] * gain
  }
  return stereo
}
