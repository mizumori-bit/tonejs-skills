// Large-Scale Sound Synthesis (v0.14.0, 44.1 kHz stereo).
// Synthesizes massive mechanical & natural phenomena by combining force-propagation
// causal delays (timeline.mjs), multi-structure vibration, time-varying low frequencies,
// spatial dispersion, and crisp small-scale secondary contrast (gravel, panel rattle, vents)
// rather than relying on naive pitch-down + static sub-bass.

import { rng } from './synth.mjs'
import { SR, pole, createStereo, mixMonoPan, applyOneShotReverb, finalizeStereoSe } from './stereo.mjs'
import { getConstant, airAbsorptionDbPer100m } from './constants.mjs'
import { synthesizeTransient } from './transient.mjs'
import { createModalBody } from './modal.mjs'
import { synthesizeGranularRubble } from './residual.mjs'
import { synthesizeMechanical } from './mechanical.mjs'
import { synthesizeFriction } from './friction.mjs'
import { synthesizeFluid } from './fluid.mjs'
import { renderTimeline } from './timeline.mjs'

const TAU = Math.PI * 2

export const scaleTypes = Object.freeze([
  'mech_landing',
  'mech_footstep',
  'heavy_drop',
  'building_collapse',
  'rockslide',
  'thunder',
  'earth_rumble',
  'large_explosion',
  'giant_flyby',
  'large_engine_cycle'
])

function makeBandpass(q = 1.2) {
  let s1 = 0, s2 = 0
  const k = 1 / Math.max(.35, q)
  return (x, fc) => {
    const g = Math.tan(Math.PI * Math.min(Math.max(fc, 22), SR * .42) / SR)
    const a1 = 1 / (1 + g * (g + k)), a2 = g * a1
    const v3 = x - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + g * a2 * v3
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2
    return k * v1
  }
}

// Heavy seismic + chest-body impact primitive (20-95 Hz felt weight + 95-240 Hz body thud + surface crack).
function makeSeismicImpact({ intensity = 1, scale = 1, durationSec = .85, seed = 11, crispness = .75 } = {}) {
  const frames = Math.ceil(durationSec * SR)
  const mono = new Float32Array(frames)
  const rand = rng(seed * 313 + 17)
  const [seisLo, seisHi] = getConstant('scale.seismic_band_hz').value
  const [bodyLo, bodyHi] = getConstant('scale.body_thud_band_hz').value

  const fSub0 = Math.max(24, (seisHi * .82) / Math.sqrt(scale))
  const fSubEnd = Math.max(19, seisLo * 1.15 / Math.sqrt(scale))
  const fBody0 = Math.max(68, (bodyHi * .88) / Math.sqrt(scale))
  const fBodyEnd = Math.max(46, (bodyLo * .95) / Math.sqrt(scale))
  const bpBody = makeBandpass(1.6)
  const lpSub = pole(Math.min(130, seisHi * 1.1))
  let phSub = 0, phBody = 0, subNoise = 0

  for (let i = 0; i < frames; i++) {
    const t = i / SR
    const u = i / frames
    const w = rand() * 2 - 1
    // Downward pitch sag simulates massive mass compressing ground/structure.
    const fSub = fSubEnd + (fSub0 - fSubEnd) * Math.exp(-t / (.065 * Math.sqrt(scale)))
    const fBody = fBodyEnd + (fBody0 - fBodyEnd) * Math.exp(-t / (.038 * Math.sqrt(scale)))
    phSub += TAU * fSub / SR
    phBody += TAU * fBody / SR

    const envSub = Math.min(1, t / .004) * Math.exp(-t / (.22 * Math.sqrt(scale)))
    const envBody = Math.min(1, t / .002) * Math.exp(-t / (.085 * Math.sqrt(scale)))
    subNoise += lpSub * (w - subNoise)

    const seismic = (Math.sin(phSub) * .72 + subNoise * 2.1) * envSub
    const chest = (Math.sin(phBody) * .48 + bpBody(w, fBody) * .92) * envBody
    const fade = u > .9 ? (1 - u) / .1 : 1
    mono[i] = (seismic * .88 + chest * .75) * intensity * fade
  }

  if (crispness > .05) {
    const click = synthesizeTransient({
      velocity: Math.min(1, intensity), hardness: .68, mass: 2.2 * scale,
      roughness: .72, microHits: 4, durationSec: .045, seed: seed + 5
    })
    for (let i = 0; i < Math.min(frames, click.length); i++) {
      mono[i] += click[i] * crispness * .68
    }
  }
  mono[0] = 0; mono[frames - 1] = 0
  return mono
}

// Secondary high-frequency scale-contrast primitive: loose exterior armor/metal panel rattle.
function makePanelRattle({ intensity = .7, scale = 1, durationSec = .42, seed = 29 } = {}) {
  const frames = Math.ceil(durationSec * SR)
  const [L, R] = createStereo(frames)
  const rand = rng(seed * 431 + 11)
  const [detLo, detHi] = getConstant('scale.contrast_detail_hz').value
  const clacks = Math.max(4, Math.round(7 + 8 * intensity))
  let t = .004
  for (let k = 0; k < clacks && t < durationSec - .03; k++) {
    const progress = t / durationSec
    const pan = (rand() * 2 - 1) * .62
    const amp = intensity * (.25 + .55 * rand()) * Math.exp(-progress * 2.2)
    const decay = .008 + .018 * rand()
    const len = Math.max(32, Math.round(decay * 5.5 * SR))
    const hit = new Float32Array(len)
    const f1 = (580 + 850 * rand()) / (scale ** .25)
    const f2 = detLo * .85 + (detHi * .45) * rand()
    const bp1 = makeBandpass(4.2), bp2 = makeBandpass(2.4)
    for (let j = 0; j < len; j++) {
      const tj = j / SR
      const w = rand() * 2 - 1
      const env = Math.min(1, j / 3) * Math.exp(-tj / decay)
      hit[j] = (bp1(w, f1) * .72 + bp2(w, f2) * .65) * env
    }
    mixMonoPan([L, R], hit, t, amp, pan)
    t += .014 + .038 * rand()
  }
  return [L, R]
}

// Canonical §7 Causal Timeline for Heavy Mech Landing (negative anticipation -> causal cascade).
export const mechLandingTimeline = Object.freeze({
  id: 'mech_landing',
  events: Object.freeze([
    { at: -0.26, id: 'motorDecel', source: 'motorDeceleration', intensity: .72, gain: .52, pan: -.12 },
    { at: -0.09, id: 'brake',      source: 'servoBrake',        intensity: .82, gain: .56, pan:  .14 },
    { at:  0.00, id: 'impact',     source: 'groundContact',     intensity: 1.0, gain: 1.05, pan:  .00 },
    { at:  0.025, from: 'impact', transfer: .92, source: 'weightTransfer',  gain: .78, pan: -.08 },
    { at:  0.055, from: 'impact', transfer: .86, source: 'frameResonance',  gain: .74, pan:  .06 },
    { at:  0.085, from: 'impact', transfer: .80, source: 'suspension',      gain: .66, pan: -.18 },
    { at:  0.14,  from: 'impact', transfer: .68, source: 'panelRattle',     gain: .62, pan:  .22 },
    { at:  0.16,  from: 'impact', transfer: .62, source: 'debrisScatter',   gain: .54, pan:  .00 },
    { at:  0.29,  from: 'impact', transfer: .56, source: 'servoCorrection', gain: .48, pan: -.10 }
  ])
})

function buildMechRegistry() {
  return {
    motorDeceleration: ({ intensity, scale, seed }) => synthesizeMechanical({
      mechanism: 'motor', rpm: 2200, load: .68, torque: .6, size: 1.8 * scale, mass: 160 * scale,
      clearance: .14, wear: .18, durationSec: .32, seed,
      curve: (_t, u) => ({ rpm: 2300 - 1650 * u, acceleration: -.7, load: .72 * (1 - .4 * u) })
    }),
    servoBrake: ({ intensity, scale, seed }) => synthesizeMechanical({
      mechanism: 'servo', rpm: 1400, load: .85 * intensity, torque: .85, size: 1.4 * scale, mass: 90 * scale,
      clearance: .12, wear: .15, durationSec: .16, seed,
      curve: (_t, u) => ({ rpm: 1600 * (1 - .85 * u), acceleration: -.9, load: .88 })
    }),
    groundContact: ({ intensity, scale, seed }) => ({
      audio: makeSeismicImpact({ intensity, scale, durationSec: .92 * Math.sqrt(scale), seed, crispness: .82 }),
      state: { impactEnergy: intensity * scale }
    }),
    weightTransfer: ({ intensity, scale, seed }) => {
      const frames = Math.ceil(.55 * Math.sqrt(scale) * SR)
      const mono = new Float32Array(frames)
      const rand = rng(seed * 223 + 9)
      const lp = pole(Math.max(42, 85 / Math.sqrt(scale)))
      let y = 0
      for (let i = 0; i < frames; i++) {
        const t = i / SR, u = i / frames
        y += lp * ((rand() * 2 - 1) - y)
        const env = Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 1.3 * Math.exp(-t / (.28 * Math.sqrt(scale)))
        mono[i] = y * 3.8 * env * intensity
      }
      return mono
    },
    frameResonance: ({ intensity, scale, seed }) => {
      const body = createModalBody({
        material: 'steel', shape: 'plate', boundary: 'pinned-pinned',
        lengthM: 1.25 * Math.sqrt(scale), thicknessM: .028 * Math.sqrt(scale),
        fundamentalHz: Math.max(58, 128 / Math.sqrt(scale)), damping: .32, maxModes: 7, seed
      })
      return body.renderStrikes([{ atSec: 0, velocity: Math.min(1, intensity * .92), strikePos: .27 }], .75 * Math.sqrt(scale))
    },
    suspension: ({ intensity, scale, seed }) => {
      const hyd = synthesizeMechanical({
        mechanism: 'hydraulic', rpm: 950, load: Math.min(1, .8 * intensity), torque: .75,
        size: 1.5 * scale, clearance: .14, wear: .18, durationSec: .36, seed,
        curve: (_t, u) => ({ load: Math.max(.12, .9 * (1 - u)), rpm: 1100 - 650 * u })
      })
      const pneu = synthesizeMechanical({
        mechanism: 'pneumatic', rpm: 1100, load: Math.min(1, .7 * intensity),
        size: 1.2 * scale, durationSec: .28, seed: seed + 9,
        curve: (_t, u) => ({ load: Math.max(.08, .85 * Math.exp(-u * 2.4)) })
      })
      const len = hyd[0].length
      const out = createStereo(len)
      for (let i = 0; i < len; i++) {
        out[0][i] = hyd[0][i] * .72 + (i < pneu[0].length ? pneu[0][i] * .45 : 0)
        out[1][i] = hyd[1][i] * .72 + (i < pneu[1].length ? pneu[1][i] * .45 : 0)
      }
      return out
    },
    panelRattle: ({ intensity, scale, seed }) => makePanelRattle({
      intensity: Math.min(1, intensity), scale, durationSec: .44, seed
    }),
    debrisScatter: ({ intensity, scale, seed }) => synthesizeGranularRubble({
      intensity: Math.min(1, intensity * .72), size: .75 * Math.sqrt(scale),
      density: .62, dryness: .92, durationSec: .78, stereoWidth: .82, seed
    }),
    servoCorrection: ({ intensity, scale, seed }) => synthesizeMechanical({
      mechanism: 'servo', rpm: 650, load: .48 * Math.min(1, intensity), torque: .5,
      size: 1.1 * scale, clearance: .10, wear: .12, durationSec: .34, seed,
      curve: (_t, u) => ({ rpm: 500 + 780 * Math.sin(Math.PI * u), acceleration: Math.cos(Math.PI * u) * .5 })
    })
  }
}

// Few (1969) / Ribner & Roy (1982) tortuous lightning channel N-wave thunder synthesis.
function renderThunder({ intensity, scale, distanceM, durationSec, seed }) {
  const frames = Math.ceil(durationSec * SR)
  const [L, R] = createStereo(frames)
  const rand = rng(seed * 709 + 43)
  const c0 = getConstant('air.speed_of_sound_20c').value
  const [thLo, thHi] = getConstant('scale.thunder_peak_band_hz').value
  const nWaveMsRef = getConstant('scale.thunder_nwave_ms').value

  // Construct a tortuous 3D lightning channel of 18-26 segments stretching upward and branching.
  const segCount = 20 + Math.floor(rand() * 8)
  const segments = []
  let x = (rand() - .5) * distanceM * .35
  let y = distanceM
  let z = 35
  for (let k = 0; k < segCount; k++) {
    const dist = Math.hypot(x, y, z)
    segments.push({ dist, pan: Math.max(-.85, Math.min(.85, x / Math.max(80, dist * .85))), energy: .55 + .75 * rand() })
    x += (rand() - .5) * 260
    y += (rand() - .32) * 240
    z += 85 + 145 * rand()
  }
  segments.sort((a, b) => a.dist - b.dist)
  const minDist = segments[0].dist

  // Convolve elemental weak-shock N-waves along segment arrival lags dt = (dist - minDist) / c0.
  const maxSpanSec = Math.max(.9, durationSec - .85)
  const rawSpan = (segments[segments.length - 1].dist - minDist) / c0
  const timeCompress = rawSpan > maxSpanSec ? (maxSpanSec / rawSpan) : 1

  for (let k = 0; k < segments.length; k++) {
    const s = segments[k]
    const atSec = ((s.dist - minDist) / c0) * timeCompress
    if (atSec >= durationSec - .15) continue
    // Distance attenuation & ISO 9613-1 high-frequency air absorption.
    const distScale = minDist / Math.max(40, s.dist)
    const atten4kDb = airAbsorptionDbPer100m(4000) * (s.dist / 100)
    const brightFactor = Math.max(.04, Math.min(1, 10 ** (-atten4kDb / 26)))
    // N-wave duration widens with propagation distance (nonlinear stretching).
    const nDurSec = Math.min(.065, (nWaveMsRef / 1000) * Math.sqrt(scale) * (.65 + .0016 * s.dist))
    const len = Math.max(64, Math.round(nDurSec * 4.5 * SR))
    const pulse = new Float32Array(len)

    // Filtered turbulent N-wave shock + rolling 20-125 Hz body.
    const lpAir = pole(Math.max(140, 2600 * brightFactor))
    const bpPeak = makeBandpass(1.1)
    const peakHz = thLo + (thHi - thLo) * (.22 + .55 * brightFactor) / Math.sqrt(scale)
    let lp = 0
    for (let i = 0; i < len; i++) {
      const t = i / SR
      const w = rand() * 2 - 1
      // Elemental N-wave: sharp positive jump -> linear fall through zero -> trailing shock.
      let nWave = 0
      if (t < nDurSec) {
        const u = t / nDurSec
        const rise = Math.min(1, u / .05)
        nWave = rise * (1 - 2 * u) * Math.exp(-u * .65)
      } else {
        nWave = -.18 * Math.exp(-(t - nDurSec) / (nDurSec * 1.4))
      }
      lp += lpAir * ((nWave * .85 + w * (.42 + .58 * brightFactor)) - lp)
      const tailEnv = Math.exp(-t / (nDurSec * 1.9))
      pulse[i] = (lp * .82 + bpPeak(w + nWave, peakHz) * .72) * tailEnv
    }
    const amp = s.energy * (.35 + .65 * distScale) * intensity * (k === 0 ? 1.25 : .78)
    mixMonoPan([L, R], pulse, atSec, amp, s.pan)
  }

  // Deep rolling atmospheric dispersion rumble (20-125 Hz) bridging segment arrivals.
  const lpSub = pole(Math.min(115, thHi * .85))
  const lpMid = pole(Math.max(160, 680 * Math.exp(-distanceM / 900)))
  const hpDc = pole(20)
  let sL = 0, sR = 0, mL = 0, mR = 0, rollWalk = 0, dcL = 0, dcR = 0
  const randL = rng(seed * 193 + 7), randR = rng(seed * 389 + 19)
  for (let i = 0; i < frames; i++) {
    const t = i / SR, u = i / frames
    const wL = randL() * 2 - 1, wR = randR() * 2 - 1
    rollWalk += .0004 * (wL * 4.2 - rollWalk)
    sL += lpSub * (wL - sL); sR += lpSub * (wR - sR)
    mL += lpMid * (wL - mL); mR += lpMid * (wR - mR)
    const rollEnv = Math.min(1, t / .06) * Math.exp(-t / (durationSec * .44)) * (.58 + .42 * Math.sin(TAU * (.9 + .6 * scale) * t + 2.8 * rollWalk))
    const endFade = u > .88 ? (1 - u) / .12 : 1
    L[i] += (sL * 3.1 + mL * .75) * rollEnv * endFade * intensity * .62
    R[i] += (sR * 3.1 + mR * .75) * rollEnv * endFade * intensity * .62
    dcL += hpDc * (L[i] - dcL); dcR += hpDc * (R[i] - dcR)
    L[i] = .76 * Math.tanh((L[i] - dcL) * 1.2)
    R[i] = .76 * Math.tanh((R[i] - dcR) * 1.2)
  }
  L[0] = 0; R[0] = 0; L[frames - 1] = 0; R[frames - 1] = 0
  return [L, R]
}

// Friedlander blast wave + roaring turbulent fireball + shock reflection + flying rubble rain.
function renderLargeExplosion({ intensity, scale, distanceM, durationSec, seed }) {
  const frames = Math.ceil(durationSec * SR)
  const [L, R] = createStereo(frames)
  const rand = rng(seed * 823 + 31)
  const bDecay = getConstant('scale.blast_friedlander_decay').value
  const tPlusSec = (getConstant('scale.blast_positive_ms').value / 1000) * (scale ** .45)
  const atten4kDb = airAbsorptionDbPer100m(4000) * (distanceM / 100)
  const crackFactor = Math.max(.08, Math.min(1, 10 ** (-atten4kDb / 22)))

  // 1. Friedlander shock front + turbulent combustion fireball bed.
  const bpFireL = makeBandpass(.85), bpFireR = makeBandpass(.85)
  const bpCrackL = makeBandpass(1.1), bpCrackR = makeBandpass(1.1)
  const lpSub = pole(95)
  const hpDc = pole(20)
  let subL = 0, subR = 0, billow = 0, dcL = 0, dcR = 0
  const randL = rng(seed * 179 + 5), randR = rng(seed * 349 + 13)

  for (let i = 0; i < frames; i++) {
    const t = i / SR, u = i / frames
    const wL = randL() * 2 - 1, wR = randR() * 2 - 1
    billow += .0008 * (wL * 4.0 - billow)
    subL += lpSub * (wL - subL); subR += lpSub * (wR - subR)

    // Friedlander waveform: p(t) = (1 - t/t+) * exp(-b * t/t+)
    const tau = t / tPlusSec
    const friedlander = Math.min(1, t / .0006) * (1 - tau) * Math.exp(-bDecay * tau) * (tau < 5.5 ? 1 : 0)
    // Sharp supersonic shock crack right on detonation front (scaled by distance).
    const crackEnv = Math.exp(-t / (.014 * Math.sqrt(scale))) * crackFactor
    const crackL = bpCrackL(wL, 1800 + 2600 * crackFactor) * crackEnv * 1.15
    const crackR = bpCrackR(wR, 1950 + 2400 * crackFactor) * crackEnv * 1.15

    // Subsonic billowing fireball combustion roar (40-420 Hz) peaking just after shock front.
    const fireEnv = Math.min(1, t / .035) * Math.exp(-t / (.65 * Math.sqrt(scale))) * (.72 + .28 * Math.sin(TAU * 2.4 * t + 2.5 * billow))
    const fireHz = (95 + 240 * Math.exp(-t / .35) + 65 * Math.max(0, billow)) / Math.sqrt(scale)
    const fireL = (subL * 3.6 + bpFireL(wL, fireHz) * 1.05) * fireEnv
    const fireR = (subR * 3.6 + bpFireR(wR, fireHz * 1.05) * 1.05) * fireEnv

    const endFade = u > .9 ? (1 - u) / .1 : 1
    L[i] = (friedlander * 1.35 + crackL + fireL * .85) * endFade * intensity
    R[i] = (friedlander * 1.35 + crackR + fireR * .85) * endFade * intensity
  }

  // 2. Delayed terrain / building shockwave slapback reflection (+0.22..0.34 s).
  const slapDelay = .22 + .10 * Math.sqrt(scale)
  if (slapDelay + .4 < durationSec) {
    const slap = makeSeismicImpact({ intensity: intensity * .48, scale: scale * 1.25, durationSec: .55, seed: seed + 19, crispness: .18 })
    mixMonoPan([L, R], slap, slapDelay, .58, (rand() - .5) * .6)
  }

  // 3. Secondary small-scale debris & gravel rain (dramatic high-frequency scale contrast!).
  if (durationSec > .7) {
    const rubble = synthesizeGranularRubble({
      intensity: Math.min(1, intensity * .68), size: .85 * Math.sqrt(scale),
      density: .68, dryness: .90, durationSec: Math.min(1.6, durationSec - .28), stereoWidth: .88, seed: seed + 41
    })
    const start = Math.round(.26 * SR)
    const len = Math.min(frames - start, rubble[0].length)
    for (let i = 0; i < len; i++) {
      L[start + i] += rubble[0][i] * .48
      R[start + i] += rubble[1][i] * .48
    }
  }

  for (let i = 0; i < frames; i++) {
    dcL += hpDc * (L[i] - dcL); dcR += hpDc * (R[i] - dcR)
    L[i] = .76 * Math.tanh((L[i] - dcL) * 1.18)
    R[i] = .76 * Math.tanh((R[i] - dcR) * 1.18)
  }
  L[0] = 0; R[0] = 0; L[frames - 1] = 0; R[frames - 1] = 0
  return [L, R]
}

// Colossal flying craft / cruiser / leviathan pass-by with bow pressure wave + slow Doppler roar + wake.
function renderGiantFlyby({ intensity, scale, durationSec, seed }) {
  const frames = Math.ceil(durationSec * SR)
  const [L, R] = createStereo(frames)
  const randL = rng(seed * 271 + 13), randR = rng(seed * 541 + 29)
  const lpSub = pole(Math.max(45, 95 / Math.sqrt(scale)))
  const bpCoreL = makeBandpass(1.1), bpCoreR = makeBandpass(1.1)
  const bpTurbL = makeBandpass(4.2), bpTurbR = makeBandpass(4.2)
  const bpWakeL = makeBandpass(.85), bpWakeR = makeBandpass(.85)
  const hpDc = pole(20)

  let subL = 0, subR = 0, ph1 = 0, ph2 = 0, eddy = 0, dcL = 0, dcR = 0
  for (let i = 0; i < frames; i++) {
    const t = i / SR, u = i / frames
    const wL = randL() * 2 - 1, wR = randR() * 2 - 1
    eddy += .0004 * (wL * 3.8 - eddy)
    subL += lpSub * (wL - subL); subR += lpSub * (wR - subR)

    // Slow massive Doppler curve centered around u = 0.46.
    const rel = (u - .46) * 2.2
    const prox = 1 / (1 + rel * rel * 3.6)
    const doppler = 1 - .32 * Math.tanh(rel * 1.8)
    const bowEnv = Math.exp(-(((u - .34) / .18) ** 2))
    const wakeEnv = u > .42 ? Math.sin(Math.PI * Math.min(1, (u - .42) / .58)) ** 1.2 : 0
    const edge = Math.min(1, u / .07) * Math.min(1, (1 - u) / .10)

    // Deep resonant engine hum (sub-harmonic + fifth) Doppler-shifting downward as it passes.
    const fHum = (52 / Math.sqrt(scale)) * doppler
    ph1 += TAU * fHum / SR
    ph2 += TAU * (fHum * 1.498) / SR
    const hum = (Math.sin(ph1) * .52 + Math.sin(ph2) * .28) * prox * (.82 + .18 * Math.sin(TAU * 3.2 * t))

    const fCore = (180 + 260 * prox) * doppler / Math.sqrt(scale)
    const fTurb = (520 + 620 * prox) * doppler / Math.sqrt(scale)
    const coreL = bpCoreL(wL, fCore) * prox * .95 + bpTurbL(wL, fTurb) * prox * .42
    const coreR = bpCoreR(wR, fCore * 1.04) * prox * .95 + bpTurbR(wR, fTurb * .97) * prox * .42
    const wakeL = bpWakeL(wL, 120 + 240 * (1 - u) + 40 * eddy) * wakeEnv * .68
    const wakeR = bpWakeR(wR, 130 + 240 * (1 - u) - 40 * eddy) * wakeEnv * .68
    const bow = (subL + subR) * 1.65 * (bowEnv * .85 + prox * .65)

    // Wide L -> R trajectory.
    const pan = Math.max(-.88, Math.min(.88, (-1 + 2 * u) * .88))
    const gL = Math.cos((pan + 1) * Math.PI * .25)
    const gR = Math.sin((pan + 1) * Math.PI * .25)
    const xL = (bow + (hum + coreL) * gL * 1.2 + wakeL * .8) * edge * intensity
    const xR = (bow + (hum + coreR) * gR * 1.2 + wakeR * .8) * edge * intensity
    dcL += hpDc * (xL - dcL); dcR += hpDc * (xR - dcR)
    L[i] = .74 * Math.tanh((xL - dcL) * 1.2)
    R[i] = .74 * Math.tanh((xR - dcR) * 1.2)
  }
  L[0] = 0; R[0] = 0; L[frames - 1] = 0; R[frames - 1] = 0
  return [L, R]
}

// Tectonic / seismic ground rumble with shifting strata stress + intermittent rock snaps + surface grit.
function renderEarthRumble({ intensity, scale, durationSec, seed }) {
  const frames = Math.ceil(durationSec * SR)
  const [L, R] = createStereo(frames)
  const randL = rng(seed * 307 + 7), randR = rng(seed * 617 + 19), randEv = rng(seed * 911 + 5)
  const [seisLo, seisHi] = getConstant('scale.seismic_band_hz').value
  const lp1 = pole(Math.min(110, seisHi / Math.sqrt(scale)))
  const lp2 = pole(Math.max(26, seisLo * 2.1 / Math.sqrt(scale)))
  const bpMidL = makeBandpass(1.2), bpMidR = makeBandpass(1.2)
  const hpDc = pole(18)

  let aL = 0, aR = 0, bL = 0, bR = 0, walk1 = 0, walk2 = 0, dcL = 0, dcR = 0
  for (let i = 0; i < frames; i++) {
    const t = i / SR, u = i / frames
    const wL = randL() * 2 - 1, wR = randR() * 2 - 1
    walk1 += .00025 * (wL * 4.5 - walk1)
    walk2 += .0009 * (wR * 3.6 - walk2)
    aL += lp1 * (wL - aL); bL += lp2 * (aL - bL)
    aR += lp1 * (wR - aR); bR += lp2 * (aR - bR)

    const surge = (.42 + .58 * (.5 + .5 * Math.sin(TAU * .42 * t + 2.6 * walk1))) * (.75 + .25 * Math.sin(TAU * 1.8 * t + 1.8 * walk2))
    const edge = Math.min(1, u / .12) * Math.min(1, (1 - u) / .16)
    const midHz = (130 + 180 * Math.max(0, .5 + .5 * walk2)) / Math.sqrt(scale)
    L[i] = (bL * 4.4 + bpMidL(wL, midHz) * .38) * surge * edge * intensity
    R[i] = (bR * 4.4 + bpMidR(wR, midHz * 1.07) * .38) * surge * edge * intensity
  }

  // Subtle deep strata cracks & surface gravel rattle for scale contrast.
  const grit = synthesizeGranularRubble({
    intensity: Math.min(1, intensity * .42), size: .95 * scale, density: .38, dryness: .86,
    durationSec: durationSec * .9, stereoWidth: .85, seed: seed + 17
  })
  const start = Math.round(.08 * durationSec * SR)
  const len = Math.min(frames - start, grit[0].length)
  for (let i = 0; i < len; i++) {
    const env = Math.sin(Math.PI * (i / len))
    L[start + i] += grit[0][i] * .26 * env
    R[start + i] += grit[1][i] * .26 * env
  }

  for (let i = 0; i < frames; i++) {
    dcL += hpDc * (L[i] - dcL); dcR += hpDc * (R[i] - dcR)
    L[i] = .74 * Math.tanh((L[i] - dcL) * 1.25)
    R[i] = .74 * Math.tanh((R[i] - dcR) * 1.25)
  }
  L[0] = 0; R[0] = 0; L[frames - 1] = 0; R[frames - 1] = 0
  return [L, R]
}

export function synthesizeLargeScale(options = {}) {
  const o = {
    type: 'mech_landing',
    intensity: .88,    // overall force / severity (0.1..1.5)
    scale: 1.0,        // physical mass/size multiplier (0.4..3.0)
    distanceM: 180,    // observer distance in meters (used by thunder / large_explosion)
    room: 'open',      // FDN spatial preset ('open' | 'hall' | 'cabin')
    durationSec: null, // optional explicit duration override
    seed: 101,
    inspect: false,
    ...options
  }
  if (!scaleTypes.includes(o.type)) throw RangeError('scale type: ' + o.type)
  for (const [k, lo, hi] of [
    ['intensity', .05, 1.5], ['scale', .4, 3.0], ['distanceM', 15, 4000]
  ]) {
    if (!Number.isFinite(o[k]) || o[k] < lo || o[k] > hi) throw RangeError(k)
  }
  if (o.durationSec !== null && (!Number.isFinite(o.durationSec) || o.durationSec < .35 || o.durationSec > 16)) {
    throw RangeError('durationSec')
  }
  if (!Number.isInteger(o.seed) || o.seed < 0) throw RangeError('seed')

  let stereo = null
  let anchorOffsetSec = 0
  let trace = []
  let reverbSend = .16
  let reverbTail = .42

  if (o.type === 'mech_landing') {
    const res = renderTimeline(mechLandingTimeline, buildMechRegistry(), {
      seed: o.seed, intensity: o.intensity, scale: o.scale, durationSec: o.durationSec, inspect: o.inspect
    })
    stereo = res.stereo; anchorOffsetSec = res.anchorOffsetSec; trace = res.trace
    reverbSend = .20; reverbTail = .45
  } else if (o.type === 'mech_footstep') {
    const reg = buildMechRegistry()
    const tl = {
      events: [
        { at: -0.20, id: 'lift', source: 'servoBrake',    intensity: .55, gain: .44, pan: -.14 },
        { at:  0.00, id: 'heel', source: 'groundContact', intensity: 1.0, gain: 1.00, pan: -.04 },
        { at:  0.048, from: 'heel', transfer: .72, source: 'groundContact',  gain: .68, pan:  .06 },
        { at:  0.06,  from: 'heel', transfer: .65, source: 'frameResonance', gain: .58, pan:  .00 },
        { at:  0.09,  from: 'heel', transfer: .68, source: 'suspension',     gain: .52, pan:  .14 },
        { at:  0.12,  from: 'heel', transfer: .52, source: 'panelRattle',    gain: .48, pan: -.18 },
        { at:  0.13,  from: 'heel', transfer: .48, source: 'debrisScatter',  gain: .44, pan:  .00 }
      ]
    }
    const res = renderTimeline(tl, reg, {
      seed: o.seed, intensity: o.intensity, scale: o.scale, durationSec: o.durationSec, inspect: o.inspect
    })
    stereo = res.stereo; anchorOffsetSec = res.anchorOffsetSec; trace = res.trace
    reverbSend = .16; reverbTail = .36
  } else if (o.type === 'heavy_drop') {
    const reg = {
      whoosh: ({ intensity, scale, seed }) => synthesizeFluid({
        type: 'whoosh', intensity: Math.min(1, intensity * .75), size: 1.4 * scale, durationSec: .24, seed
      }),
      slam: ({ intensity, scale, seed }) => makeSeismicImpact({
        intensity, scale: scale * 1.15, durationSec: .95 * Math.sqrt(scale), seed, crispness: .90
      }),
      ring: ({ intensity, scale, seed }) => {
        const b = createModalBody({
          material: 'steel', shape: 'bar', boundary: 'free-free',
          lengthM: 1.4 * Math.sqrt(scale), thicknessM: .045 * Math.sqrt(scale),
          fundamentalHz: Math.max(55, 110 / Math.sqrt(scale)), damping: .38, maxModes: 6, seed
        })
        return b.renderStrikes([{ atSec: 0, velocity: Math.min(1, intensity), strikePos: .29 }], .75)
      },
      rubble: ({ intensity, scale, seed }) => synthesizeGranularRubble({
        intensity: Math.min(1, intensity * .82), size: 1.1 * scale, density: .72, dryness: .92, durationSec: 1.15, seed
      })
    }
    const tl = {
      events: [
        { at: -0.18, id: 'fall', source: 'whoosh', intensity: .72, gain: .48 },
        { at:  0.00, id: 'hit',  source: 'slam',   intensity: 1.0, gain: 1.08 },
        { at:  0.015, from: 'hit', transfer: .82, source: 'ring',   gain: .62, pan: .12 },
        { at:  0.05,  from: 'hit', transfer: .78, source: 'rubble', gain: .70 },
        { at:  0.19,  from: 'hit', transfer: .44, source: 'slam',   gain: .58, pan: -.14 }
      ]
    }
    const res = renderTimeline(tl, reg, {
      seed: o.seed, intensity: o.intensity, scale: o.scale, durationSec: o.durationSec, inspect: o.inspect
    })
    stereo = res.stereo; anchorOffsetSec = res.anchorOffsetSec; trace = res.trace
    reverbSend = .18; reverbTail = .40
  } else if (o.type === 'building_collapse') {
    const dur = o.durationSec ?? 3.4
    const reg = {
      groan: ({ intensity, seed }) => synthesizeFriction({
        object: 'wood', surface: 'wood', motion: 'creak', speed: .45, pressure: Math.min(1, intensity),
        durationSec: .65, seed
      }),
      snap: ({ intensity, seed }) => synthesizeTransient({
        velocity: Math.min(1, intensity), hardness: .92, mass: .9, roughness: .8, microHits: 5, durationSec: .06, seed
      }),
      pancake: ({ intensity, scale, seed }) => makeSeismicImpact({
        intensity, scale: scale * 1.35, durationSec: 1.05, seed, crispness: .78
      }),
      rumble: ({ intensity, scale, seed }) => renderEarthRumble({
        intensity: Math.min(1.2, intensity * .95), scale: scale * 1.1, durationSec: Math.max(1.2, dur - .5), seed
      }),
      cascade: ({ intensity, scale, seed }) => synthesizeGranularRubble({
        intensity: Math.min(1, intensity), size: 1.3 * scale, density: .92, dryness: .92,
        durationSec: Math.max(1.2, dur - .45), stereoWidth: .90, seed
      })
    }
    const tl = {
      events: [
        { at: -0.45, id: 'stress', source: 'groan', intensity: .78, gain: .64, pan: -.24 },
        { at: -0.22, id: 'rebar1', source: 'snap',  intensity: .88, gain: .78, pan:  .28 },
        { at: -0.09, id: 'rebar2', source: 'snap',  intensity: .95, gain: .82, pan: -.18 },
        { at:  0.00, id: 'fail1',  source: 'pancake', intensity: 1.0, gain: 1.05, pan: -.08 },
        { at:  0.06, from: 'fail1', transfer: .92, source: 'rumble',  gain: .78 },
        { at:  0.08, from: 'fail1', transfer: .96, source: 'cascade', gain: .88 },
        { at:  0.34, from: 'fail1', transfer: .88, source: 'pancake', gain: .94, pan:  .18 },
        { at:  0.74, from: 'fail1', transfer: .72, source: 'pancake', gain: .82, pan: -.20 },
        { at:  1.18, from: 'fail1', transfer: .54, source: 'pancake', gain: .64, pan:  .12 }
      ]
    }
    const res = renderTimeline(tl, reg, {
      seed: o.seed, intensity: o.intensity, scale: o.scale, durationSec: dur, inspect: o.inspect
    })
    stereo = res.stereo; anchorOffsetSec = res.anchorOffsetSec; trace = res.trace
    reverbSend = .24; reverbTail = .58
  } else if (o.type === 'rockslide') {
    const dur = o.durationSec ?? 3.0
    const reg = {
      crack: ({ intensity, seed }) => synthesizeTransient({
        velocity: Math.min(1, intensity), hardness: .9, mass: 1.2, roughness: .95, microHits: 4, durationSec: .05, seed
      }),
      boulder: ({ intensity, scale, seed }) => makeSeismicImpact({
        intensity, scale: scale * 1.15, durationSec: .75, seed, crispness: .86
      }),
      rubble: ({ intensity, scale, seed }) => synthesizeGranularRubble({
        intensity: Math.min(1, intensity), size: 1.15 * scale, density: .90, dryness: .94,
        durationSec: Math.max(.9, dur * .68), stereoWidth: .92, seed
      }),
      rumble: ({ intensity, scale, seed }) => renderEarthRumble({
        intensity: Math.min(1, intensity * .75), scale, durationSec: Math.max(1.0, dur - .3), seed
      })
    }
    const tl = {
      events: [
        { at: -0.16, id: 'init',  source: 'crack',   intensity: .88, gain: .72, pan: -.30 },
        { at:  0.00, id: 'wave1', source: 'boulder', intensity: .95, gain: .92, pan: -.26 },
        { at:  0.03, from: 'wave1', transfer: .95, source: 'rubble',  gain: .95, pan: -.18 },
        { at:  0.06, from: 'wave1', transfer: .82, source: 'rumble',  gain: .62 },
        { at:  0.42, from: 'wave1', transfer: .88, source: 'boulder', gain: .88, pan:  .22 },
        { at:  0.48, from: 'wave1', transfer: .84, source: 'rubble',  gain: .85, pan:  .20 },
        { at:  0.96, from: 'wave1', transfer: .65, source: 'boulder', gain: .68, pan: -.12 }
      ]
    }
    const res = renderTimeline(tl, reg, {
      seed: o.seed, intensity: o.intensity, scale: o.scale, durationSec: dur, inspect: o.inspect
    })
    stereo = res.stereo; anchorOffsetSec = res.anchorOffsetSec; trace = res.trace
    reverbSend = .14; reverbTail = .42
  } else if (o.type === 'thunder') {
    const dur = o.durationSec ?? 3.8
    stereo = renderThunder({ intensity: o.intensity, scale: o.scale, distanceM: o.distanceM, durationSec: dur, seed: o.seed })
    reverbSend = .28; reverbTail = .72
  } else if (o.type === 'earth_rumble') {
    const dur = o.durationSec ?? 3.2
    stereo = renderEarthRumble({ intensity: o.intensity, scale: o.scale, durationSec: dur, seed: o.seed })
    reverbSend = .12; reverbTail = .35
  } else if (o.type === 'large_explosion') {
    const dur = o.durationSec ?? 2.8
    stereo = renderLargeExplosion({ intensity: o.intensity, scale: o.scale, distanceM: o.distanceM, durationSec: dur, seed: o.seed })
    reverbSend = .26; reverbTail = .65
  } else if (o.type === 'giant_flyby') {
    const dur = o.durationSec ?? 4.2
    stereo = renderGiantFlyby({ intensity: o.intensity, scale: o.scale, durationSec: dur, seed: o.seed })
    reverbSend = .18; reverbTail = .48
  } else if (o.type === 'large_engine_cycle') {
    const dur = o.durationSec ?? 4.0
    const reg = {
      bleed: ({ intensity, scale, seed }) => synthesizeMechanical({
        mechanism: 'pneumatic', rpm: 900, load: Math.min(1, .75 * intensity), size: 1.5 * scale, durationSec: .42, seed,
        curve: (_t, u) => ({ load: .8 * Math.sin(Math.PI * u) })
      }),
      starter: ({ intensity, scale, seed }) => synthesizeMechanical({
        mechanism: 'servo', rpm: 400, load: Math.min(1, .7 * intensity), size: 1.6 * scale, durationSec: .75, seed,
        curve: (_t, u) => ({ rpm: 320 + 1350 * u, acceleration: .7 })
      }),
      ignite: ({ intensity, scale, seed }) => makeSeismicImpact({
        intensity: intensity * .92, scale: scale * 1.1, durationSec: .65, seed, crispness: .55
      }),
      coreRun: ({ intensity, scale, seed }) => synthesizeMechanical({
        mechanism: 'turbine', rpm: 1200, load: Math.min(1, .8 * intensity), torque: .8,
        size: 2.2 * scale, mass: 320 * scale, clearance: .16, wear: .20, durationSec: Math.max(1.5, dur - 1.0), seed,
        curve: (_t, u) => {
          const rpm = u < .35 ? (550 + 2100 * (u / .35)) : u < .68 ? 2650 : (2650 - 2150 * ((u - .68) / .32))
          const load = u < .35 ? .88 : u < .68 ? .72 : Math.max(.15, .65 * (1 - (u - .68) / .32))
          return { rpm, load, acceleration: u < .35 ? .8 : u < .68 ? 0 : -.8 }
        }
      }),
      frame: ({ intensity, scale, seed }) => synthesizeMechanical({
        mechanism: 'structure', rpm: 900, load: Math.min(1, .68 * intensity), size: 2.0 * scale,
        clearance: .18, wear: .22, durationSec: Math.max(1.5, dur - 1.1), seed: seed + 13,
        curve: (_t, u) => ({ rpm: u < .65 ? (480 + 700 * u) : Math.max(180, 950 * (1 - (u - .65) / .35)) })
      })
    }
    const tl = {
      events: [
        { at: -0.36, id: 'pre',   source: 'bleed',   intensity: .75, gain: .52, pan: -.18 },
        { at: -0.22, id: 'start', source: 'starter', intensity: .82, gain: .56, pan:  .14 },
        { at:  0.00, id: 'ign',   source: 'ignite',  intensity: 1.0, gain: .95, pan:  .00 },
        { at:  0.02, from: 'ign', transfer: .92, source: 'coreRun', gain: .82, pan:  .06 },
        { at:  0.08, from: 'ign', transfer: .72, source: 'frame',   gain: .54, pan: -.12 },
        { at: Math.max(1.2, dur - 1.05), from: 'ign', transfer: .68, source: 'bleed', gain: .64, pan: .22 }
      ]
    }
    const res = renderTimeline(tl, reg, {
      seed: o.seed, intensity: o.intensity, scale: o.scale, durationSec: dur, inspect: o.inspect
    })
    stereo = res.stereo; anchorOffsetSec = res.anchorOffsetSec; trace = res.trace
    reverbSend = .22; reverbTail = .48
  }

  // Apply realistic spatial dispersion & studio headroom limiter.
  if (reverbSend > 0) {
    stereo = applyOneShotReverb(stereo, o.room, reverbSend, reverbTail)
  }
  stereo = finalizeStereoSe(stereo, {
    targetPeak: .78, maxRms: .20, mode: 'dynamic', ceiling: .88
  })

  return {
    stereo,
    anchorOffsetSec,
    durationSec: stereo[0].length / SR,
    trace
  }
}

// Pipeline.mjs integration handler.
export function scaleLayer({ stereo, params = {}, recipe }) {
  const res = synthesizeLargeScale({
    seed: params.seed ?? recipe?.seed ?? 101,
    durationSec: params.durationSec ?? null,
    ...params
  })
  const gain = params.gain ?? 1.0
  const start = Math.max(0, Math.round((params.at ?? 0) * SR))
  const end = Math.min(stereo[0].length - start, res.stereo[0].length)
  for (let i = 0; i < end; i++) {
    stereo[0][start + i] += res.stereo[0][i] * gain
    stereo[1][start + i] += res.stereo[1][i] * gain
  }
  return stereo
}
