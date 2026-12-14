// Dedicated physical contact transient synthesizer (v0.11.0, 44.1 kHz mono).
// Models the first 0-35 ms of contact: velocity-dependent Hertzian pressure pulse,
// local surface acceleration burst, asymmetric envelope, rapid high-end decay
// and seeded sub-millisecond micro-impacts.

import { rng } from './synth.mjs'
import { SR, pole } from './stereo.mjs'

const TAU = Math.PI * 2

export const transientDefaults = Object.freeze({
  velocity: .72,      // normalized impact velocity (0..1)
  hardness: .78,      // combined contact hardness (0..1)
  mass: .45,          // effective local mass proxy (0.1..4)
  roughness: .35,     // surface asperity driving micro-impacts (0..1)
  microHits: 3,       // number of micro-asperity sub-contacts (1..6)
  asymmetry: 2.6,     // rise sharpness vs unloading tail (>1)
  durationSec: .048,  // buffer length in seconds (0.008..0.15)
  seed: 11
})

export function synthesizeTransient(options = {}) {
  const o = { ...transientDefaults, ...options }
  for (const [k, lo, hi] of [
    ['velocity', 0, 1], ['hardness', 0, 1], ['mass', .1, 4],
    ['roughness', 0, 1], ['asymmetry', 1, 8], ['durationSec', .008, .15]
  ]) {
    if (!Number.isFinite(o[k]) || o[k] < lo || o[k] > hi) throw RangeError(k)
  }
  if (!Number.isInteger(o.microHits) || o.microHits < 1 || o.microHits > 6) throw RangeError('microHits')
  if (!Number.isInteger(o.seed) || o.seed < 0) throw RangeError('seed')

  const frames = Math.max(64, Math.ceil(o.durationSec * SR))
  const out = new Float32Array(frames)
  if (o.velocity === 0) return out

  const rand = rng(o.seed * 131 + 17)
  const v = o.velocity
  const h = o.hardness
  const scale = Math.sqrt(o.mass)

  // Contact duration shrinks as hardness and closing velocity increase.
  const contactSec = (.00018 + .0024 * (1 - h) ** 2) * scale / (.68 + .62 * v)
  // Upper broadband cutoff expands with both velocity and hardness.
  const topHz = Math.min(16500, 1800 + (9500 * h + 4800 * v) * (.72 + .28 / scale))
  const midHz = Math.min(7200, 620 + 3600 * h + 1600 * v)
  const lowHz = Math.max(85, Math.min(480, 260 / scale * (.78 + .38 * v)))

  // Build primary contact + seeded asperity micro-impacts.
  const hits = [{ at: 0, gain: 1, width: contactSec }]
  const spanSec = (.0012 + .0085 * o.roughness) * scale
  for (let k = 1; k < o.microHits; k++) {
    const u = k / o.microHits
    const at = (.00035 + spanSec * (u ** 1.35) * (.7 + .6 * rand()))
    const gain = (.22 + .36 * o.roughness) * (1 - .45 * u) * (.75 + .5 * rand())
    hits.push({ at, gain, width: contactSec * (.65 + .7 * rand()) })
  }

  const lpTop = pole(topHz), hpTop = pole(Math.min(4800, topHz * .38))
  const lpMid = pole(midHz), hpMid = pole(Math.min(1200, midHz * .24))
  const lpLow = pole(lowHz)

  // Band-specific decay times: high frequencies collapse far faster than local body thud.
  const tauHigh = (.00085 + .0028 * (1 - h)) * scale
  const tauMid = (.0032 + .0075 * (1 - h * .6)) * scale
  const tauLow = (.0085 + .014 * scale)

  for (const hit of hits) {
    const start = Math.round(hit.at * SR)
    if (start >= frames) continue
    const w = hit.width
    const pRise = o.asymmetry
    let sTop = 0, hTop = 0, sMid = 0, hMid = 0, sLow = 0, ph = 0

    for (let i = start; i < frames; i++) {
      const t = (i - start) / SR
      // Asymmetric contact-pressure envelope: rapid rise, slower elastic unloading.
      const x = t / Math.max(1e-5, w)
      const pulse = x < 14 ? (x ** pRise) * Math.exp(pRise * (1 - x)) : 0

      // Local deformation broadband noise split into three rapidly decaying bands.
      const n = rand() * 2 - 1
      sTop += lpTop * (n - sTop); hTop += hpTop * (sTop - hTop)
      const bandHigh = sTop - hTop

      sMid += lpMid * (n - sMid); hMid += hpMid * (sMid - hMid)
      const bandMid = sMid - hMid

      sLow += lpLow * (n - sLow)

      // Acceleration-noise local compression dipole (pitched downward over contact duration).
      const instHz = lowHz * (1 + 1.85 * Math.exp(-t / Math.max(.0012, w * 2.2)))
      ph += TAU * instHz / SR
      const accel = Math.sin(ph) * Math.exp(-t / tauLow) * (.45 + .55 * (1 - h))

      const envHigh = Math.min(1, t / Math.max(1e-4, w * .35)) * Math.exp(-t / tauHigh)
      const envMid = Math.min(1, t / Math.max(2e-4, w * .65)) * Math.exp(-t / tauMid)
      const envLow = Math.min(1, t / Math.max(3e-4, w)) * Math.exp(-t / tauLow)

      const sample = hit.gain * (
        (.52 * h + .25) * bandHigh * envHigh +
        .58 * bandMid * envMid +
        .42 * sLow * envLow +
        .36 * accel +
        .28 * pulse * (1 - .35 * h)
      )
      out[i] += sample * (v ** .82)
    }
  }

  // Smooth tail & zero endpoints.
  const fadeOut = Math.min(Math.round(SR * .004), Math.floor(frames / 3))
  for (let i = 0; i < fadeOut; i++) out[frames - 1 - i] *= i / fadeOut
  out[0] = 0
  out[frames - 1] = 0
  return out
}

// Pipeline.mjs handler for the 'transient' layer.
export function transientLayer({ stereo, params = {}, recipe }) {
  const mono = synthesizeTransient({
    seed: recipe?.seed ?? transientDefaults.seed,
    ...params
  })
  const gain = params.gain ?? 1
  const pan = Math.max(-1, Math.min(1, params.pan ?? 0))
  const angle = (pan + 1) * Math.PI * .25
  const gL = Math.cos(angle) * gain, gR = Math.sin(angle) * gain
  const start = Math.max(0, Math.round((params.at ?? 0) * SR))
  const end = Math.min(stereo[0].length - start, mono.length)
  for (let i = 0; i < end; i++) {
    stereo[0][start + i] += mono[i] * gL
    stereo[1][start + i] += mono[i] * gR
  }
  return stereo
}
