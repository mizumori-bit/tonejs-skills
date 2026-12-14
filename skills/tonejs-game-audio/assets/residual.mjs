// Procedural Residual Synthesis (v0.11.0, 44.1 kHz mono or stereo).
// Captures the non-periodic, living complexity that modal resonators and flat
// filtered noise miss: 4-band time-varying spectral envelopes, sparse Poisson
// micro-events vs dense fractal (1/f^beta) textures, multi-timescale modulation,
// and subtle pitch/phase drift.

import { rng } from './synth.mjs'
import { SR, pole, createStereo } from './stereo.mjs'

const TAU = Math.PI * 2

export const residualPresets = Object.freeze({
  stone_grit: {
    durationSec: .48, density: .28, fractal: .45, drift: .25, nonlin: .22,
    modRates: [1.8, 13.5, 64],
    bands: [
      { hz: 220,  toHz: 110,  q: 1.1, gain: .42, decay: .16, attack: .004 },
      { hz: 1150, toHz: 620,  q: 1.5, gain: .65, decay: .12, attack: .002 },
      { hz: 3600, toHz: 1900, q: 1.9, gain: .82, decay: .075, attack: .001 },
      { hz: 8400, toHz: 4800, q: 1.4, gain: .50, decay: .042, attack: .001 }
    ],
    microRate: 46, microDecay: .011, microBright: .72
  },
  metallic_shimmer: {
    durationSec: .62, density: .52, fractal: .22, drift: .42, nonlin: .34,
    modRates: [2.4, 17.2, 92],
    bands: [
      { hz: 310,  toHz: 240,  q: 2.2, gain: .22, decay: .19, attack: .003 },
      { hz: 1850, toHz: 1500, q: 3.1, gain: .48, decay: .24, attack: .002 },
      { hz: 4900, toHz: 4100, q: 3.6, gain: .76, decay: .21, attack: .001 },
      { hz: 9800, toHz: 7600, q: 2.6, gain: .64, decay: .14, attack: .001 }
    ],
    microRate: 24, microDecay: .018, microBright: .88
  },
  wood_creak: {
    durationSec: .54, density: .36, fractal: .68, drift: .55, nonlin: .46,
    modRates: [1.4, 9.8, 48],
    bands: [
      { hz: 190,  toHz: 145,  q: 1.8, gain: .68, decay: .22, attack: .006 },
      { hz: 760,  toHz: 520,  q: 2.4, gain: .74, decay: .17, attack: .004 },
      { hz: 2100, toHz: 1350, q: 2.1, gain: .46, decay: .09, attack: .002 },
      { hz: 5400, toHz: 3200, q: 1.3, gain: .22, decay: .045, attack: .002 }
    ],
    microRate: 34, microDecay: .014, microBright: .38
  },
  air_turbulence: {
    durationSec: .85, density: .86, fractal: .78, drift: .32, nonlin: .15,
    modRates: [.9, 6.2, 31],
    bands: [
      { hz: 160,  toHz: 95,   q: .9,  gain: .55, decay: .45, attack: .035 },
      { hz: 680,  toHz: 390,  q: 1.1, gain: .72, decay: .38, attack: .025 },
      { hz: 2400, toHz: 1200, q: 1.2, gain: .64, decay: .28, attack: .018 },
      { hz: 6800, toHz: 3600, q: 1.0, gain: .40, decay: .18, attack: .012 }
    ],
    microRate: 12, microDecay: .022, microBright: .55
  },
  debris_settle: {
    durationSec: .78, density: .14, fractal: .38, drift: .30, nonlin: .28,
    modRates: [1.1, 8.4, 54],
    bands: [
      { hz: 240,  toHz: 140,  q: 1.2, gain: .35, decay: .22, attack: .008 },
      { hz: 1400, toHz: 850,  q: 1.8, gain: .58, decay: .18, attack: .005 },
      { hz: 4200, toHz: 2300, q: 2.0, gain: .75, decay: .14, attack: .003 },
      { hz: 9200, toHz: 5400, q: 1.5, gain: .48, decay: .09, attack: .002 }
    ],
    microRate: 58, microDecay: .016, microBright: .78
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

  // 2. Sparse Poisson-distributed stochastic micro-events (grit, settling particles, micro-chatter).
  if (o.microRate > 0 && sparseWeight > .02) {
    const maxEvents = Math.min(140, Math.ceil(o.microRate * o.durationSec * 2.2))
    let tCursor = .002 + rand() * .01
    for (let e = 0; e < maxEvents && tCursor < o.durationSec - .01; e++) {
      // Exponential inter-arrival time (Poisson process), slowing naturally as energy decays.
      const progress = tCursor / o.durationSec
      const localRate = Math.max(2, o.microRate * (1.25 - .85 * progress))
      const dt = -Math.log(Math.max(1e-4, rand())) / localRate
      tCursor += dt
      if (tCursor >= o.durationSec - .005) break

      const start = Math.round(tCursor * SR)
      const decay = o.microDecay * (.45 + 1.15 * rand())
      const len = Math.min(frames - start, Math.max(16, Math.ceil(decay * 5 * SR)))
      const amp = sparseWeight * (.16 + .48 * rand()) * Math.exp(-progress * 1.9)
      const grainHz = (650 + 6800 * o.microBright) * (.55 + .95 * rand())
      const wInc = TAU * grainHz / SR
      let ph = rand() * TAU, lp = 0
      const cut = pole(Math.min(14000, grainHz * 1.6))

      for (let j = 0; j < len; j++) {
        const tj = j / SR
        ph += wInc * (1 - .12 * o.drift * (tj / Math.max(.005, decay)))
        lp += cut * ((rand() * 2 - 1) - lp)
        const env = Math.min(1, j / 8) * Math.exp(-tj / decay)
        out[start + j] += amp * env * (.42 * Math.sin(ph) + .68 * lp)
      }
    }
  }

  const fadeOut = Math.min(Math.round(SR * .012), Math.floor(frames / 4))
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
  const gain = params.gain ?? .55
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
