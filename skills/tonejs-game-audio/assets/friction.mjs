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
  const [creakLo, creakHi] = getConstant('friction.creak_band_hz').value
  const [squealLo, squealHi] = getConstant('friction.squeal_band_hz').value
  const [rollLo, rollHi] = getConstant('friction.rolling_band_hz').value

  const bpScrapeL = makeBandpass(1.05 + .65 * (1 - rough))
  const bpScrapeR = makeBandpass(1.05 + .65 * (1 - rough))
  const bpBody1 = makeBandpass(o.motion === 'creak' ? 4.4 : 2.2)
  const bpBody2 = makeBandpass(o.motion === 'creak' ? 5.8 : 2.8)
  // Mode-coupled narrowband squeal resonators (excited by slip turbulence, not raw sine)
  const bpSqueal1 = makeBandpass(11.5)
  const bpSqueal2 = makeBandpass(14.0)
  const lpSub = pole(135)
  const hpDc = pole(24)

  // Stick-slip relaxation state: tension builds up with speed until exceeding static threshold,
  // then slips abruptly producing an impulsive pulse train (Akay / SAE creep groan & creak).
  let tension = 0
  let slipEnv = 0
  let rollPhase = 0
  let hopEnv = 0
  let subL = 0, subR = 0
  let dcL = 0, dcR = 0
  let drift = 0, drift2 = 0

  for (let i = 0; i < frames; i++) {
    const t = i / SR
    const u = i / frames

    // Motion-specific speed & pressure trajectory.
    let vInst = o.speed
    let pInst = o.pressure
    let macroEnv = Math.sin(Math.PI * u) ** .55
    if (o.motion === 'skid') {
      // Decelerating skid: high initial speed tapering to halt, breaking into stick-slip chatter at the end.
      vInst = o.speed * Math.max(.05, (1 - u) ** .70)
      pInst = o.pressure * (.78 + .22 * Math.sin(Math.PI * u))
      macroEnv = Math.min(1, u / .035) * Math.min(1, (1 - u) / .08)
    } else if (o.motion === 'creak') {
      // Organic slow-fast-slow hinge / floorboard loading (Akay stick-slip rate modulation).
      const wave = .5 + .5 * Math.sin(TAU * (.85 + .65 * o.speed) * t + .9 * Math.sin(TAU * .42 * t))
      vInst = o.speed * (.08 + .42 * wave)
      pInst = o.pressure * (.68 + .32 * wave)
      macroEnv = Math.min(1, u / .06) * Math.min(1, (1 - u) / .10)
    } else if (o.motion === 'roll') {
      macroEnv = Math.min(1, u / .08) * Math.min(1, (1 - u) / .12)
    }

    const wL = randL() * 2 - 1
    const wR = randR() * 2 - 1
    drift += .00045 * (wL * 2.2 - drift)
    drift2 += .0018 * (wR * 2.0 - drift2)
    subL += lpSub * (wL - subL); subR += lpSub * (wR - subR)

    // 1. Stick-slip relaxation oscillator (physical slip snaps).
    const stickRate = o.motion === 'creak'
      ? Math.max(creakLo, Math.min(110, (14 + 78 * vInst) / areaScale))
      : o.motion === 'skid'
        ? (220 + 620 * (.25 + .75 * vInst)) * (pair.squealHz / 1200)
        : (50 + 240 * vInst * (.6 + .8 * rough))
    tension += (stickRate * (1 + .26 * drift)) / SR
    const threshold = .76 + .44 * (1 - pair.stickiness) + .20 * randL()
    let slipImpulse = 0
    if (tension >= threshold) {
      tension -= threshold
      slipImpulse = (.60 + .40 * pInst) * pair.stickiness * (.75 + .5 * randL())
      slipEnv = Math.min(1.3, slipEnv + slipImpulse)
    }
    slipEnv *= Math.exp(-1 / (SR * (.0022 + .0085 * (1 - pair.damp))))

    // 2. Broadband asperity scraping (SDT sdt.scraping~ profile).
    const scrapeHz = o.motion === 'roll'
      ? Math.min(rollHi, (rollLo + (rollHi - rollLo) * (.22 + .58 * vInst)) / Math.sqrt(areaScale))
      : Math.min(9200, pair.grainHz * (.42 + .92 * vInst) / Math.sqrt(areaScale))
    const asperity = 1 + .55 * rough * Math.max(0, drift2)
    const sL = bpScrapeL(wL * asperity + slipImpulse * .25, scrapeHz)
    const sR = bpScrapeR(wR * asperity + slipImpulse * .25, scrapeHz * 1.05)
    const gritGain = (.24 + .76 * rough) * Math.sqrt(vInst * pInst) * (.72 + .42 * slipEnv)

    // 3. Coupled dual-mode structural body resonance (key for organic wood/glass/metal creaks).
    const baseBodyHz = o.motion === 'creak'
      ? Math.max(75, Math.min(creakHi, pair.bodyHz / Math.sqrt(areaScale)))
      : Math.max(70, pair.bodyHz / Math.sqrt(areaScale))
    const bodyHz1 = baseBodyHz * (.92 + .14 * pInst + .06 * drift)
    const bodyHz2 = Math.min(4800, bodyHz1 * (2.28 + .25 * (1 - pair.damp)))
    const bodyExcite = o.motion === 'creak'
      ? (slipImpulse * 2.6 + wL * rough * .18 * slipEnv) * pInst
      : (wL * rough * .42 + slipImpulse * 1.1) * pInst
    const body1 = bpBody1(bodyExcite, bodyHz1)
    const body2 = bpBody2(bodyExcite * .75, bodyHz2)
    const body = body1 * .85 + body2 * (o.motion === 'creak' ? .58 : .32)

    // 4. High-frequency friction-induced mode-coupling squeal (SAE / Popp & Rudolph:
    //    strictly for skid and smooth sticky slide; ZERO sine leak into roll or creak!).
    let sqFiltered = 0
    if (o.motion === 'skid' || (o.motion === 'slide' && pair.stickiness > .42 && rough < .55)) {
      const sqBase = Math.max(squealLo, Math.min(squealHi, pair.squealHz / Math.sqrt(areaScale)))
      const sqHz1 = sqBase * (.78 + .32 * vInst + .06 * drift)
      const sqHz2 = Math.min(6800, sqHz1 * 1.38)
      const wobble = .55 + .45 * Math.sin(TAU * (3.5 + 3.0 * vInst) * t + 2.1 * drift)
      const squealGain = o.motion === 'skid'
        ? 1.75 * pair.stickiness * wobble * (.35 + .65 * Math.min(1, vInst * 1.6))
        : .52 * pair.stickiness * (1 - rough * .7) * pInst
      const sqExcite = (wL * .65 + slipImpulse * 1.45) * squealGain
      sqFiltered = bpSqueal1(sqExcite, sqHz1) + bpSqueal2(sqExcite * .72, sqHz2) * .65
    }

    // 5. Rolling surface bumps, micro-hops & low mass rumble (SDT sdt.rolling~).
    let rollSigL = 0, rollSigR = 0
    if (o.motion === 'roll') {
      const bumpRate = (4.5 + 32 * vInst) / areaScale
      const prevRoll = rollPhase
      rollPhase = (rollPhase + bumpRate / SR) % 1
      if (rollPhase < prevRoll) {
        hopEnv = Math.min(1.1, hopEnv + (.28 + .72 * rough) * (.45 + .55 * randL()))
      }
      hopEnv *= Math.exp(-1 / (SR * (.005 + .013 * areaScale)))
      const massRumble = (1.65 * Math.sqrt(vInst * pInst)) * (.45 + .55 * hopEnv)
      rollSigL = (body * .88 + sL * .52) * hopEnv * 1.15 + subL * massRumble
      rollSigR = (body * .88 + sR * .52) * hopEnv * 1.15 + subR * massRumble
    }

    const skidRumbleL = o.motion === 'skid' ? subL * 1.4 * Math.sqrt(vInst * pInst) : 0
    const skidRumbleR = o.motion === 'skid' ? subR * 1.4 * Math.sqrt(vInst * pInst) : 0
    const gritWeight = o.motion === 'creak' ? .26 : o.motion === 'roll' ? .52 : .80
    const common = body * (o.motion === 'creak' ? 1.15 : .55) + sqFiltered
    const rawL = (common + sL * gritGain * gritWeight + rollSigL + skidRumbleL) * macroEnv
    const rawR = (common + sR * gritGain * gritWeight + rollSigR + skidRumbleR) * macroEnv

    const mid = .5 * (rawL + rawR)
    const side = .5 * (rawL - rawR) * o.stereoWidth
    const xL = mid + side
    const xR = mid - side

    dcL += hpDc * (xL - dcL); dcR += hpDc * (xR - dcR)
    L[i] = .62 * Math.tanh((xL - dcL) * 1.25)
    R[i] = .62 * Math.tanh((xR - dcR) * 1.25)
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
