// Procedural Residual Synthesis (v0.11.0, 44.1 kHz mono or stereo).
// Captures the non-periodic, living complexity that modal resonators and flat
// filtered noise miss: 4-band time-varying spectral envelopes, sparse Poisson
// micro-events vs dense fractal (1/f^beta) textures, multi-timescale modulation,
// and subtle pitch/phase drift.

import { rng } from './synth.mjs'
import { SR, pole, createStereo, mixMonoPan } from './stereo.mjs'
import { getConstant } from './constants.mjs'

const TAU = Math.PI * 2

export const residualPresets = Object.freeze({
  stone_grit: {
    durationSec: .48, density: .34, fractal: .58, drift: .22, nonlin: .18,
    modRates: [1.8, 12.5, 52],
    bands: [
      { hz: 190,  toHz: 95,   q: .75, gain: .52, decay: .15, attack: .005 },
      { hz: 780,  toHz: 390,  q: .85, gain: .64, decay: .10, attack: .003 },
      { hz: 2100, toHz: 980,  q: .95, gain: .48, decay: .055, attack: .002 },
      { hz: 4600, toHz: 2100, q: .85, gain: .24, decay: .028, attack: .001 }
    ],
    microRate: 36, microDecay: .0045, microBright: .32
  },
  metallic_shimmer: {
    durationSec: .58, density: .58, fractal: .34, drift: .30, nonlin: .20,
    modRates: [2.2, 15.0, 74],
    bands: [
      { hz: 280,  toHz: 210,  q: .90, gain: .26, decay: .16, attack: .004 },
      { hz: 1450, toHz: 1120, q: 1.15, gain: .46, decay: .18, attack: .003 },
      { hz: 3600, toHz: 2600, q: 1.25, gain: .54, decay: .14, attack: .002 },
      { hz: 7200, toHz: 4800, q: 1.05, gain: .36, decay: .085, attack: .001 }
    ],
    microRate: 16, microDecay: .0055, microBright: .55
  },
  wood_creak: {
    durationSec: .52, density: .42, fractal: .74, drift: .44, nonlin: .32,
    modRates: [1.4, 9.2, 42],
    bands: [
      { hz: 165,  toHz: 115,  q: .85, gain: .72, decay: .20, attack: .006 },
      { hz: 560,  toHz: 360,  q: 1.05, gain: .64, decay: .14, attack: .004 },
      { hz: 1450, toHz: 820,  q: .95, gain: .34, decay: .072, attack: .003 },
      { hz: 3200, toHz: 1600, q: .80, gain: .14, decay: .035, attack: .002 }
    ],
    microRate: 24, microDecay: .006, microBright: .22
  },
  air_turbulence: {
    durationSec: .78, density: .92, fractal: .86, drift: .28, nonlin: .10,
    modRates: [.85, 5.4, 24],
    bands: [
      { hz: 120,  toHz: 75,   q: .70, gain: .64, decay: .38, attack: .055 },
      { hz: 380,  toHz: 210,  q: .75, gain: .58, decay: .30, attack: .045 },
      { hz: 1100, toHz: 520,  q: .75, gain: .34, decay: .20, attack: .035 },
      { hz: 2600, toHz: 1100, q: .70, gain: .14, decay: .12, attack: .028 }
    ],
    microRate: 0, microDecay: .008, microBright: .20
  },
  debris_settle: {
    durationSec: .78, density: .22, fractal: .52, drift: .24, nonlin: .20,
    modRates: [1.1, 8.0, 46],
    bands: [
      { hz: 210,  toHz: 115,  q: .80, gain: .44, decay: .20, attack: .008 },
      { hz: 980,  toHz: 520,  q: .95, gain: .56, decay: .15, attack: .005 },
      { hz: 2600, toHz: 1300, q: 1.00, gain: .46, decay: .10, attack: .003 },
      { hz: 5400, toHz: 2500, q: .85, gain: .22, decay: .06, attack: .002 }
    ],
    microRate: 48, microDecay: .0055, microBright: .38
  }
})

// Simper zero-delay-feedback bandpass SVF (local per-band state).
function makeBandpass(q) {
  let s1 = 0, s2 = 0
  const k = 1 / Math.max(.4, q)
  return (x, fc) => {
    const g = Math.tan(Math.PI * Math.min(Math.max(fc, 30), SR * .43) / SR)
    const a1 = 1 / (1 + g * (g + k)), a2 = g * a1
    const v3 = x - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + g * a2 * v3
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2
    return k * v1
  }
}

// 3-stage Voss/Paul-Kellet fractal pink/brown blend controlled by beta in [0, 1].
function makeFractalNoise(rand, beta) {
  let b0 = 0, b1 = 0, b2 = 0, br = 0
  return () => {
    const w = rand() * 2 - 1
    b0 = .99765 * b0 + w * .099046
    b1 = .96300 * b1 + w * .2965164
    b2 = .57000 * b2 + w * 1.0526913
    const pink = (b0 + b1 + b2 + w * .1848) * .28
    br = (br + .025 * w) / 1.025
    const brown = br * 3.1
    if (beta <= .5) {
      const u = beta * 2
      return w * (1 - u) + pink * u
    }
    const u = (beta - .5) * 2
    return pink * (1 - u) + brown * u
  }
}

function renderChannel(o, seedOffset) {
  const frames = Math.max(64, Math.ceil(o.durationSec * SR))
  const out = new Float32Array(frames)
  const rand = rng(o.seed * 733 + seedOffset * 101 + 29)
  const fNoise = makeFractalNoise(rand, o.fractal)

  const [rSlow, rMid, rFast] = o.modRates
  const pSlow0 = rand() * TAU, pMid0 = rand() * TAU, pFast0 = rand() * TAU
  const filters = o.bands.map(b => makeBandpass(b.q))

  // 1. Dense non-stationary fractal + multi-timescale modulated spectral bands.
  const denseWeight = .18 + .82 * o.density
  const sparseWeight = 1 - .75 * o.density
  const hpDc = pole(24)
  let dc = 0

  for (let i = 0; i < frames; i++) {
    const t = i / SR
    const u = i / frames
    // Three-timescale organic modulation (slow macro, mid turbulence, fast flutter).
    const mSlow = .78 + .22 * Math.sin(TAU * rSlow * t + pSlow0)
    const mMid = .76 + .24 * Math.sin(TAU * rMid * t + pMid0 + .6 * Math.sin(TAU * rSlow * .7 * t))
    const mFast = .84 + .16 * Math.sin(TAU * rFast * t + pFast0)
    const mod = mSlow * mMid * mFast

    const src = fNoise()
    let sum = 0
    for (let k = 0; k < o.bands.length; k++) {
      const b = o.bands[k]
      // Independent per-band frequency drift + spectral sweep.
      const driftRatio = 1 + o.drift * .14 * Math.sin(TAU * (rMid * (.7 + .35 * k)) * t + k * 1.9 + pMid0)
      const fc = (b.hz * (b.toHz / b.hz) ** (1 - Math.exp(-t / Math.max(.01, b.decay * 1.6)))) * driftRatio
      const env = Math.min(1, t / Math.max(1e-4, b.attack)) * Math.exp(-t / Math.max(.005, b.decay))
      sum += filters[k](src, fc) * b.gain * env
    }

    // Subtle asymmetric nonlinearity adds organic grit without harsh fizz.
    if (o.nonlin > 0) {
      const d = 1 + 2.4 * o.nonlin
      sum = (Math.tanh(sum * d + .08 * o.nonlin) - Math.tanh(.08 * o.nonlin)) / Math.tanh(d)
    }

    dc += hpDc * (sum - dc)
    out[i] = (sum - dc) * mod * denseWeight * (1 - u * .12)
  }

  // 2. Sparse Poisson-distributed stochastic micro-events (damped non-tonal broadband grains,
  //    avoiding pure sine pings that sound like shattering glass or crystal chimes).
  if (o.microRate > 0 && sparseWeight > .02) {
    const maxEvents = Math.min(110, Math.ceil(o.microRate * o.durationSec * 2.0))
    let tCursor = .006 + rand() * .014
    for (let e = 0; e < maxEvents && tCursor < o.durationSec - .01; e++) {
      const progress = tCursor / o.durationSec
      const localRate = Math.max(2, o.microRate * (1.2 - .85 * progress))
      const dt = -Math.log(Math.max(1e-4, rand())) / localRate
      tCursor += dt
      if (tCursor >= o.durationSec - .005) break

      const start = Math.round(tCursor * SR)
      const decay = o.microDecay * (.5 + 1.0 * rand())
      const len = Math.min(frames - start, Math.max(14, Math.ceil(decay * 5 * SR)))
      const amp = sparseWeight * (.12 + .34 * rand()) * Math.exp(-progress * 2.1)
      // Band-limited earthy/surface grain (no sinusoidal crystal ringing).
      const centerHz = (340 + 2900 * o.microBright) * (.6 + .8 * rand())
      const lpCut = pole(Math.min(7200, centerHz * 1.45))
      const hpCut = pole(Math.max(120, centerHz * .38))
      let lp = 0, hp = 0

      for (let j = 0; j < len; j++) {
        const tj = j / SR
        const w = rand() * 2 - 1
        lp += lpCut * (w - lp)
        hp += hpCut * (lp - hp)
        const grain = lp - hp
        const env = Math.min(1, j / 6) * Math.exp(-tj / decay)
        out[start + j] += amp * env * grain
      }
    }
  }

  // Keep residual naturally calibrated as organic surface texture supporting the modal body.
  const textureScale = .38
  const fadeOut = Math.min(Math.round(SR * .012), Math.floor(frames / 4))
  for (let i = 0; i < frames; i++) out[i] *= textureScale
  for (let i = 0; i < fadeOut; i++) out[frames - 1 - i] *= i / fadeOut
  out[0] = 0
  out[frames - 1] = 0
  return out
}

export function synthesizeResidual(options = {}) {
  const base = options.preset
    ? residualPresets[options.preset]
    : residualPresets.stone_grit
  if (!base) throw RangeError('unknown residual preset: ' + options.preset)

  const o = {
    ...base,
    stereoWidth: 0,
    seed: 19,
    ...options
  }
  for (const [k, lo, hi] of [
    ['durationSec', .02, 12], ['density', 0, 1], ['fractal', 0, 1],
    ['drift', 0, 1], ['nonlin', 0, 1], ['stereoWidth', 0, 1],
    ['microRate', 0, 400], ['microDecay', .002, .2], ['microBright', 0, 1]
  ]) {
    if (!Number.isFinite(o[k]) || o[k] < lo || o[k] > hi) throw RangeError(k)
  }
  if (!Number.isInteger(o.seed) || o.seed < 0) throw RangeError('seed')
  if (!Array.isArray(o.bands) || !o.bands.length) throw RangeError('bands')

  const left = renderChannel(o, 0)
  if (o.stereoWidth <= 0) return left

  // Independent decorrelated right channel blended by stereoWidth for natural spatial texture.
  const rightRaw = renderChannel(o, 1)
  const w = o.stereoWidth
  const [L, R] = createStereo(left.length)
  for (let i = 0; i < left.length; i++) {
    const mid = .5 * (left[i] + rightRaw[i])
    const side = .5 * (left[i] - rightRaw[i]) * w
    L[i] = mid + side
    R[i] = mid - side
  }
  L[0] = 0; R[0] = 0; L[L.length - 1] = 0; R[R.length - 1] = 0
  return [L, R]
}

// Pipeline.mjs handler for the 'residual' layer.
export function residualLayer({ stereo, params = {}, recipe }) {
  const res = synthesizeResidual({
    durationSec: recipe?.durationSec ?? .5,
    seed: recipe?.seed ?? 19,
    stereoWidth: .65,
    ...params
  })
  const gain = params.gain ?? .45
  const start = Math.max(0, Math.round((params.at ?? 0) * SR))
  if (Array.isArray(res)) {
    const end = Math.min(stereo[0].length - start, res[0].length)
    for (let i = 0; i < end; i++) {
      stereo[0][start + i] += res[0][i] * gain
      stereo[1][start + i] += res[1][i] * gain
    }
  } else {
    const end = Math.min(stereo[0].length - start, res.length)
    for (let i = 0; i < end; i++) {
      stereo[0][start + i] += res[i] * gain
      stereo[1][start + i] += res[i] * gain
    }
  }
  return stereo
}

// Physically-informed Granular Rockfall / Rubble / Gravel Cascade Synthesis (v0.13.2).
// Grounded in SDT sdt.crumbling~ & geophysical rockfall spectra:
//   - 20-250 Hz: heavy boulder ground thuds
//   - 250 Hz-4 kHz: dry low-Q (0.9..2.2) stone-on-stone interlocking clatter & crunch bed
//   - 4-14 kHz: crisp mineral chips & scattering fine gravel (power-law size distribution)
// Avoids pitched high-Q modal strikes ("pokopokon") by using ultra-short Hertzian clicks
// through heavily damped low-Q stone formants plus a continuous dry tumbling grit bed.
export function synthesizeGranularRubble(options = {}) {
  const o = {
    intensity: .85,   // cascade energy / velocity (0.1..1)
    size: 1.0,        // boulder scale (0.3..3; larger = heavier/lower)
    density: .72,     // stone impact density (0.1..1)
    dryness: .88,     // dry broadband vs slight stone body (0..1)
    durationSec: 1.35,
    stereoWidth: .82,
    seed: 41,
    ...options
  }
  for (const [k, lo, hi] of [
    ['intensity', .05, 1], ['size', .3, 3], ['density', .1, 1],
    ['dryness', 0, 1], ['durationSec', .15, 10], ['stereoWidth', 0, 1]
  ]) {
    if (!Number.isFinite(o[k]) || o[k] < lo || o[k] > hi) throw RangeError(k)
  }
  if (!Number.isInteger(o.seed) || o.seed < 0) throw RangeError('seed')

  const frames = Math.ceil(o.durationSec * SR)
  const [L, R] = createStereo(frames)
  const rand = rng(o.seed * 613 + 37)
  const [crunchLo, crunchHi] = getConstant('granular.rock_crunch_band_hz').value
  const [qLo, qHi] = getConstant('granular.rock_contact_q').value
  const powerAlpha = getConstant('fracture.powerlaw_exponent').value

  // Helper: render a single dry Hertzian stone-on-stone impact (zero pitched sine tail).
  function addStoneHit(atSec, massClass, amp, pan) {
    // massClass: 0 = fine gravel chip, 1 = medium dry cobble ("garagara"), 2 = heavy boulder
    const decay = massClass === 2
      ? (.010 + .012 * rand()) * Math.sqrt(o.size)
      : massClass === 1
        ? (.0032 + .0055 * rand()) * (.8 + .35 * Math.sqrt(o.size))
        : (.0012 + .0028 * rand())
    const len = Math.max(24, Math.min(Math.round(.09 * SR), Math.ceil(decay * 6.5 * SR)))
    const mono = new Float32Array(len)

    // Low-Q dry stone formants (lower Q = drier, non-hollow).
    const qBase = qLo + (qHi - qLo) * (1 - .55 * o.dryness) * (.65 + .35 * rand())
    const f1 = massClass === 2
      ? (130 + 160 * rand()) / Math.sqrt(o.size)
      : massClass === 1
        ? (crunchLo * 1.5 + 1150 * rand()) / (o.size ** .35)
        : (1850 + 3400 * rand())
    const f2 = Math.min(8200, f1 * (1.85 + 1.15 * rand()))
    const bp1 = makeBandpass(qBase)
    const bp2 = makeBandpass(Math.max(.75, qBase * .85))
    const lpThud = pole(Math.max(70, 175 / Math.sqrt(o.size)))
    let thud = 0

    // Brief Hertzian contact pulse (0.25-1.5 ms) exciting broadband noise burst.
    const contactSec = massClass === 2 ? .0016 : massClass === 1 ? .0007 : .0003
    for (let i = 0; i < len; i++) {
      const t = i / SR
      const w = rand() * 2 - 1
      const hertz = t < contactSec ? Math.sin(Math.PI * t / contactSec) : 0
      const env = Math.min(1, t / .00035) * Math.exp(-t / decay)
      const crisp = (bp1(w + hertz * 1.1, f1) * .95 + bp2(w, f2) * (.55 + .45 * o.dryness)) * env
      let y = crisp
      if (massClass === 2) {
        thud += lpThud * ((w * .65 + hertz * 1.8) - thud)
        y += thud * 1.45 * Math.exp(-t / (decay * 1.7))
      }
      mono[i] = y
    }
    mixMonoPan([L, R], mono, atSec, amp, pan)
  }

  // 1. Gravity-driven tumbling rock clusters (heavy boulders -> cobble clatter -> gravel tail).
  const clusterCount = Math.max(3, Math.round((4 + 5 * o.density) * Math.min(2.2, o.durationSec)))
  for (let c = 0; c < clusterCount; c++) {
    const clusterU = (c / clusterCount) * .58 + rand() * .07
    let tBounce = clusterU * o.durationSec
    let energy = o.intensity * (1 - clusterU * .65) * (.65 + .45 * rand())
    let dt = (.042 + .065 * rand()) * Math.sqrt(o.size)
    const basePan = (rand() * 2 - 1) * o.stereoWidth * .68
    const bounces = 3 + Math.floor(rand() * 4)

    for (let b = 0; b < bounces && tBounce < o.durationSec - .05; b++) {
      const isBoulder = (b === 0 && c < 3 && rand() < .75)
      addStoneHit(tBounce, isBoulder ? 2 : 1, energy * (isBoulder ? 1.15 : .88), basePan + (rand() - .5) * .22)
      // Each tumble impact kicks up 2-5 immediate dry cobble/pebble scrapes & clicks.
      const subHits = 2 + Math.floor(rand() * 4)
      for (let s = 0; s < subHits; s++) {
        const st = tBounce + (.004 + .034 * rand())
        if (st >= o.durationSec - .03) break
        const uPow = Math.max(.04, rand())
        const subAmp = Math.min(.95, .24 * (uPow ** (-1 / powerAlpha))) * energy
        const mc = rand() < .58 ? 1 : 0
        addStoneHit(st, mc, subAmp, Math.max(-.9, Math.min(.9, basePan + (rand() - .5) * .65)))
      }
      tBounce += dt
      dt *= .62 + .22 * rand()
      energy *= .58 + .18 * rand()
    }
  }

  // 2. Fine gravel & mineral scatter tail ("parapara" spreading wide and tapering naturally).
  const gravelCount = Math.min(180, Math.round((48 + 72 * o.density) * o.durationSec))
  let tG = .02
  for (let g = 0; g < gravelCount && tG < o.durationSec - .025; g++) {
    const u = tG / o.durationSec
    const localRate = Math.max(8, (65 + 70 * o.density) * (1.25 - .95 * u))
    tG += -Math.log(Math.max(1e-4, rand())) / localRate
    if (tG >= o.durationSec - .025) break
    const uPow = Math.max(.05, rand())
    const amp = Math.min(.72, .11 * (uPow ** (-1 / powerAlpha))) * o.intensity * Math.exp(-u * 1.45)
    const pan = (rand() * 2 - 1) * o.stereoWidth
    addStoneHit(tG, rand() < .22 && u < .45 ? 1 : 0, amp, pan)
  }

  // 3. Continuous dry stone-on-stone sliding/grinding crunch bed underneath the impacts.
  const bpSlideL = makeBandpass(.85), bpSlideR = makeBandpass(.85)
  const bpGritL = makeBandpass(1.15), bpGritR = makeBandpass(1.15)
  const lpSub = pole(120)
  const hpDc = pole(24)
  let walk = 0, subL = 0, subR = 0, dcL = 0, dcR = 0
  const randL = rng(o.seed * 311 + 5), randR = rng(o.seed * 577 + 17)

  for (let i = 0; i < frames; i++) {
    const t = i / SR
    const u = i / frames
    const wL = randL() * 2 - 1
    const wR = randR() * 2 - 1
    walk += .0016 * (wL * 4 - walk)
    // Surge early during main rockslide, taper off into trailing dust/gravel.
    const bedEnv = Math.min(1, u / .035) * Math.exp(-u * 2.35) * (.55 + .45 * Math.sin(TAU * 4.5 * t + 2.4 * walk))
    const slideHz = crunchLo * 2.2 + (crunchHi * .38) * Math.max(0, .5 + .5 * walk)
    const gritHz = 1600 + 2100 * (1 - u * .45)
    subL += lpSub * (wL - subL); subR += lpSub * (wR - subR)

    const bL = (bpSlideL(wL, slideHz) * .48 + bpGritL(wL, gritHz) * .34 + subL * .65) * bedEnv * o.intensity * .42
    const bR = (bpSlideR(wR, slideHz * 1.06) * .48 + bpGritR(wR, gritHz * .94) * .34 + subR * .65) * bedEnv * o.intensity * .42
    L[i] += bL
    R[i] += bR
  }

  // Final DC block, clean soft headroom, and zero endpoints.
  const fadeOut = Math.min(Math.round(SR * .02), Math.floor(frames / 4))
  for (let i = 0; i < frames; i++) {
    dcL += hpDc * (L[i] - dcL); dcR += hpDc * (R[i] - dcR)
    let vL = .74 * Math.tanh((L[i] - dcL) * 1.25)
    let vR = .74 * Math.tanh((R[i] - dcR) * 1.25)
    if (i >= frames - fadeOut) {
      const g = (frames - 1 - i) / fadeOut
      vL *= g; vR *= g
    }
    L[i] = vL; R[i] = vR
  }
  L[0] = 0; R[0] = 0; L[frames - 1] = 0; R[frames - 1] = 0
  return [L, R]
}
