// Fluid & Aerodynamic Sound Synthesis (v0.13.0, 44.1 kHz stereo).
// Time-varying physical approximations for wind, gust, whoosh, jet, vortex (Aeolian),
// fire/combustion, water flow, droplets, Minnaert bubbles, ocean waves and rain.

import { rng } from './synth.mjs'
import { SR, pole, createStereo, mixMonoPan } from './stereo.mjs'
import { getConstant, minnaertFreqHz } from './constants.mjs'

const TAU = Math.PI * 2

export const fluidTypes = Object.freeze([
  'wind',
  'gust',
  'whoosh',
  'jet',
  'vortex',
  'fire',
  'water_flow',
  'droplet',
  'bubbles',
  'waves',
  'rain'
])

function makeBandpass(q = 1.2) {
  let s1 = 0, s2 = 0
  const k = 1 / Math.max(.35, q)
  return (x, fc) => {
    const g = Math.tan(Math.PI * Math.min(Math.max(fc, 28), SR * .42) / SR)
    const a1 = 1 / (1 + g * (g + k)), a2 = g * a1
    const v3 = x - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + g * a2 * v3
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2
    return k * v1
  }
}

// Physically inspired Minnaert rising bubble chirp: f0 = 3.26 / radiusM (Hz),
// rising slightly in pitch as the bubble detaches and approaches the free surface.
function addMinnaertBubble(dst, atSec, radiusM, gain, pan, rand) {
  const f0 = Math.max(180, Math.min(7200, minnaertFreqHz(radiusM)))
  const zeta = .018 + .000018 * f0
  const tau = Math.max(.004, Math.min(.065, 1 / (Math.PI * f0 * zeta * 2.2)))
  const len = Math.max(48, Math.ceil(tau * 6 * SR))
  const mono = new Float32Array(len)
  const chirp = .12 + .18 * rand()
  let ph = rand() * TAU
  for (let i = 0; i < len; i++) {
    const t = i / SR
    const instHz = f0 * (1 + chirp * (1 - Math.exp(-t / Math.max(.004, tau * 1.1))))
    ph += TAU * instHz / SR
    const env = Math.min(1, t / .0012) * Math.exp(-t / tau)
    mono[i] = Math.sin(ph) * env
  }
  mixMonoPan(dst, mono, atSec, gain, pan)
}

export function synthesizeFluid(options = {}) {
  const o = {
    type: 'wind',
    intensity: .72,   // flow speed / fire vigor / rain heaviness (0..1)
    size: 1.0,        // obstacle / channel / droplet scale (0.25..4)
    turbulence: .55,  // non-stationary eddy modulation depth (0..1)
    durationSec: 2.2,
    stereoWidth: .75,
    seed: 23,
    ...options
  }
  if (!fluidTypes.includes(o.type)) throw RangeError('fluid type: ' + o.type)
  for (const [k, lo, hi] of [
    ['intensity', 0, 1], ['size', .25, 4], ['turbulence', 0, 1],
    ['durationSec', .08, 20], ['stereoWidth', 0, 1]
  ]) {
    if (!Number.isFinite(o[k]) || o[k] < lo || o[k] > hi) throw RangeError(k)
  }
  if (!Number.isInteger(o.seed) || o.seed < 0) throw RangeError('seed')

  const frames = Math.ceil(o.durationSec * SR)
  const [L, R] = createStereo(frames)
  if (o.intensity === 0) return [L, R]

  const randL = rng(o.seed * 257 + 13)
  const randR = rng(o.seed * 521 + 41)
  const randEv = rng(o.seed * 883 + 97)
  const strouhal = getConstant('fluid.strouhal_cylinder').value
  const [windLoHz, windHiHz] = getConstant('fluid.wind_resonance_hz').value
  const [windQLo, windQHi] = getConstant('fluid.wind_resonance_q').value
  const [fireLapLo, fireLapHi] = getConstant('fluid.fire_lapping_hz').value
  const [fireCrkLo, fireCrkHi] = getConstant('fluid.fire_crackle_hz').value
  const wavePeriodRef = getConstant('fluid.wave_period_sec').value
  const powerAlpha = getConstant('fracture.powerlaw_exponent').value

  const bp1L = makeBandpass(.95), bp1R = makeBandpass(.95)
  const bp2L = makeBandpass(1.6), bp2R = makeBandpass(1.6)
  // High-Q resonant filters for outdoor wind howling (Farnell Designing Sound, Q = 5..11)
  const bpWind1L = makeBandpass(windQLo + .8), bpWind1R = makeBandpass(windQLo + .8)
  const bpWind2L = makeBandpass(Math.min(windQHi, 8.8)), bpWind2R = makeBandpass(Math.min(windQHi, 8.8))
  const bpWhistle = makeBandpass(8.5)
  const lpLow = pole(150)
  const lpSub = pole(fireLapHi)
  const hpDc = pole(22)

  let eddy1 = 0, eddy2 = 0, eddyR = 0, panDrift = 0
  let lowL = 0, lowR = 0, subL = 0, subR = 0, lapWalk = 0
  let vPhase = 0, dcL = 0, dcR = 0
  const ph1 = randL() * TAU, ph2 = randR() * TAU

  // --- Discrete droplet / bubble / crackle / raindrop layers ---
  if (o.type === 'droplet') {
    const r0 = (.0009 + .0016 * o.size) * (.85 + .3 * randEv())
    // Initial tiny surface impact + main Minnaert bubble cavity + optional secondary tiny satellite bubble.
    const impact = new Float32Array(Math.round(.012 * SR))
    let lp = 0
    const cut = pole(4800)
    for (let i = 0; i < impact.length; i++) {
      lp += cut * ((randEv() * 2 - 1) - lp)
      impact[i] = lp * Math.exp(-i / (.0018 * SR)) * .32
    }
    mixMonoPan(L ? [L, R] : [L, R], impact, 0, o.intensity, 0)
    addMinnaertBubble([L, R], .0025, r0, .85 * o.intensity, -.06, randEv)
    if (o.turbulence > .3) {
      addMinnaertBubble([L, R], .028 + .025 * randEv(), r0 * .52, .32 * o.intensity, .18, randEv)
    }
  } else if (o.type === 'bubbles' || o.type === 'water_flow') {
    const rate = o.type === 'bubbles' ? (10 + 38 * o.intensity) : (28 + 85 * o.intensity)
    const count = Math.min(320, Math.ceil(rate * o.durationSec))
    let t = .005
    for (let k = 0; k < count && t < o.durationSec - .04; k++) {
      t += -Math.log(Math.max(1e-4, randEv())) / rate
      if (t >= o.durationSec - .03) break
      const radiusM = (.0006 + .0038 * (randEv() ** 1.6)) * Math.sqrt(o.size)
      const gain = (o.type === 'bubbles' ? .52 : .24) * (.35 + .65 * randEv()) * o.intensity
      const pan = (randEv() * 2 - 1) * o.stereoWidth
      addMinnaertBubble([L, R], t, radiusM, gain, pan, randEv)
    }
  } else if (o.type === 'rain') {
    // Foreground & mid-ground discrete raindrops panned across stereo space.
    const dropRate = 35 + 140 * o.intensity
    const count = Math.min(480, Math.ceil(dropRate * o.durationSec))
    let t = .002
    for (let k = 0; k < count && t < o.durationSec - .02; k++) {
      t += -Math.log(Math.max(1e-4, randEv())) / dropRate
      if (t >= o.durationSec - .015) break
      const pan = (randEv() * 2 - 1) * o.stereoWidth
      const isClose = randEv() < .24
      if (isClose) {
        const radiusM = (.0007 + .0014 * randEv()) * Math.sqrt(o.size)
        addMinnaertBubble([L, R], t, radiusM, .26 * o.intensity, pan, randEv)
      }
      const len = Math.round((.004 + .008 * randEv()) * SR)
      const tick = new Float32Array(len)
      const cut = pole(1800 + 5400 * randEv())
      let lp = 0
      for (let j = 0; j < len; j++) {
        lp += cut * ((randEv() * 2 - 1) - lp)
        tick[j] = lp * Math.exp(-j / (.0015 * SR))
      }
      mixMonoPan([L, R], tick, t, (.14 + .28 * randEv()) * o.intensity, pan)
    }
  } else if (o.type === 'fire') {
    // Farnell / SDT fire crackles: Poisson-timed ultra-short high-Q wood-fiber snaps
    // with power-law amplitude distribution (many tiny ticks + occasional loud sharp POP!).
    const popRate = 12 + 44 * o.intensity
    const count = Math.min(280, Math.ceil(popRate * o.durationSec))
    let t = .008
    for (let k = 0; k < count && t < o.durationSec - .02; k++) {
      t += -Math.log(Math.max(1e-4, randEv())) / popRate
      if (t >= o.durationSec - .015) break
      // Power-law amplitude: most crackles are delicate, rare ones snap sharply.
      const uPow = Math.max(.025, randEv())
      const amp = Math.min(1.15, .10 * (uPow ** (-1 / powerAlpha))) * o.intensity
      const decay = .00045 + .0016 * (randEv() ** 1.4)
      const len = Math.max(24, Math.round(decay * 7 * SR))
      const pop = new Float32Array(len)
      const snapHz = fireCrkLo + (fireCrkHi - fireCrkLo) * randEv()
      const bpSnap = makeBandpass(3.2 + 2.5 * randEv())
      for (let j = 0; j < len; j++) {
        const w = randEv() * 2 - 1
        const env = Math.min(1, j / 2) * Math.exp(-(j / SR) / decay)
        pop[j] = bpSnap(w, snapHz) * env * 2.4
      }
      mixMonoPan([L, R], pop, t, amp, (randEv() * 2 - 1) * o.stereoWidth)
    }
  } else if (o.type === 'waves') {
    // Receding shoreline wash foam & delicate Minnaert micro-bubbles after each wave crest.
    const period = Math.max(3.2, Math.min(wavePeriodRef * 1.15, wavePeriodRef * (.82 + .35 * o.size)))
    const waveCount = Math.ceil(o.durationSec / period) + 1
    for (let wIdx = 0; wIdx < waveCount; wIdx++) {
      const washStart = wIdx * period + period * .36
      const washEnd = Math.min(o.durationSec - .05, washStart + period * .46)
      if (washStart >= o.durationSec - .05) break
      const fizzRate = 28 + 62 * o.intensity
      let t = washStart
      for (let k = 0; k < 140 && t < washEnd; k++) {
        t += -Math.log(Math.max(1e-4, randEv())) / fizzRate
        if (t >= washEnd) break
        const uW = (t - washStart) / Math.max(.1, washEnd - washStart)
        const radiusM = .00075 + .0018 * (randEv() ** 1.7)
        const gain = .11 * Math.sin(Math.PI * uW) * (.4 + .6 * randEv()) * o.intensity
        addMinnaertBubble([L, R], t, radiusM, gain, (randEv() * 2 - 1) * o.stereoWidth, randEv)
      }
    }
  }

  // --- Continuous time-varying turbulent & resonant fluid bed ---
  if (o.type !== 'droplet') {
    for (let i = 0; i < frames; i++) {
      const t = i / SR
      const u = i / frames
      const wL = randL() * 2 - 1
      const wR = randR() * 2 - 1

      // Multi-timescale turbulent eddy walk (avoids static noise monotony).
      eddy1 += .00014 * (wL * 4.8 - eddy1)
      eddyR += .00016 * (wR * 4.8 - eddyR)
      eddy2 += .0012 * (wR * 3.0 - eddy2)
      panDrift += .00012 * (wL * 2.5 - panDrift)
      const slowWave = .5 + .5 * Math.sin(TAU * (.18 + .20 * o.turbulence) * t + ph1 + 1.5 * eddy1)
      const medWave = .5 + .5 * Math.sin(TAU * (1.05 + 1.4 * o.turbulence) * t + ph2 + .9 * eddy2)
      const edgeFade = Math.min(1, u / .05) * Math.min(1, (1 - u) / .08)

      let yL = 0, yR = 0

      if (o.type === 'wind' || o.type === 'gust' || o.type === 'vortex') {
        // Farnell outdoor wind: deep low-frequency pressure buffeting (35-145 Hz) +
        // high-Q resonant howling sweeping 120-760 Hz (eliminates hairdryer 1-4 kHz constant hiss).
        const gustEnv = o.type === 'gust'
          ? (Math.sin(Math.PI * u) ** 1.45) * (.58 + .42 * slowWave)
          : (.28 + .72 * slowWave) * (.76 + .24 * medWave)
        const vFlow = (.30 + .70 * o.intensity) * (.38 + .85 * gustEnv)

        // 1. Open-air sub-pressure buffeting (cascaded lowpass brown-like bed).
        lowL += lpLow * (wL - lowL); subL += lpSub * (lowL - subL)
        lowR += lpLow * (wR - lowR); subR += lpSub * (lowR - subR)
        const buffetL = subL * 2.8 * (.45 + .55 * gustEnv)
        const buffetR = subR * 2.8 * (.45 + .55 * gustEnv)

        // 2. Dual independent high-Q resonant wind sweeps in [120..760 Hz].
        const spanHz = windHiHz - windLoHz
        const f1L = Math.max(95, (windLoHz + spanHz * Math.min(1, .18 + .65 * vFlow + .16 * eddy1)) / Math.sqrt(o.size))
        const f1R = Math.max(95, (windLoHz + spanHz * Math.min(1, .22 + .62 * vFlow + .16 * eddyR)) / Math.sqrt(o.size))
        const f2L = Math.min(920, f1L * (1.42 + .22 * o.turbulence))
        const f2R = Math.min(920, f1R * (1.36 + .22 * o.turbulence))

        const howlL = (bpWind1L(wL, f1L) * 1.45 + bpWind2L(wL, f2L) * .85 * vFlow) * gustEnv
        const howlR = (bpWind1R(wR, f1R) * 1.45 + bpWind2R(wR, f2R) * .85 * vFlow) * gustEnv

        // 3. Delicate foliage/air whisper ONLY blooming during gust peaks (zero constant blower noise).
        const leafGate = (gustEnv ** 2.4) * o.intensity * .14
        const leafL = bp2L(wL, 2600 + 900 * vFlow) * leafGate
        const leafR = bp2R(wR, 2850 + 900 * vFlow) * leafGate

        // 4. Strouhal Aeolian vortex shedding tone (strong on 'vortex', subtle on gust peaks).
        const windSpeedMs = 4 + 20 * vFlow
        const diameterM = .010 * o.size
        const fVortex = Math.max(160, Math.min(2600, strouhal * windSpeedMs / diameterM))
        vPhase += TAU * fVortex / SR
        const vWeight = o.type === 'vortex' ? .62 * (vFlow ** 1.3) : .10 * Math.max(0, vFlow - .58)
        const whistle = bpWhistle(Math.sin(vPhase) * .65 + wL * .35, fVortex) * vWeight

        const pan = Math.max(-.75, Math.min(.75, panDrift * o.stereoWidth))
        const gL = Math.cos((pan + 1) * Math.PI * .25)
        const gR = Math.sin((pan + 1) * Math.PI * .25)
        yL = (buffetL * .58 + (howlL + leafL) * gL * 1.15 + whistle * .85) * edgeFade
        yR = (buffetR * .58 + (howlR + leafR) * gR * 1.15 + whistle * .85) * edgeFade
      } else if (o.type === 'whoosh') {
        // Fast aerodynamic pass-by: Doppler frequency rises into peak then plunges downward.
        const env = (Math.sin(Math.PI * u) ** 1.4)
        const fSweep = (320 + 3600 * (Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 1.2) * (1 - .45 * u)) / Math.sqrt(o.size)
        const aL = bp1L(wL, fSweep) * env * 1.15
        const aR = bp1R(wR, fSweep * 1.05) * env * 1.15
        const pan = (-1 + 2 * u) * o.stereoWidth * .85
        yL = aL * Math.cos((pan + 1) * Math.PI * .25)
        yR = aR * Math.sin((pan + 1) * Math.PI * .25)
      } else if (o.type === 'jet') {
        // Pressurized nozzle exhaust / thruster jet with broadband core + upper shear hiss.
        const env = Math.min(1, u / .04) * Math.min(1, (1 - u) / .08) * (.82 + .18 * medWave)
        const fCore = (620 + 1850 * o.intensity) / Math.sqrt(o.size)
        const fShear = Math.min(8200, 2200 + 4200 * o.intensity)
        yL = (bp1L(wL, fCore) * .75 + bp2L(wL, fShear) * .58) * env
        yR = (bp1R(wR, fCore * 1.04) * .75 + bp2R(wR, fShear * .97) * .58) * env
      } else if (o.type === 'fire') {
        // Farnell 3-layer fire: intermittent 30-115 Hz flame lapping + delicate sap hissing
        // (power-law wood crackles already mixed above).
        lowL += lpLow * (wL - lowL); subL += lpSub * (lowL - subL)
        lowR += lpLow * (wR - lowR); subR += lpSub * (lowR - subR)
        lapWalk += .0025 * (wL * 3.5 - lapWalk)
        const lapRaw = Math.max(0, .42 + .58 * Math.sin(TAU * (3.2 + 3.8 * o.turbulence) * t + 2.8 * lapWalk))
        const lapGate = (lapRaw ** 2.1) * (.55 + .45 * slowWave)
        const lapHz = fireLapLo + (fireLapHi - fireLapLo) * (.3 + .7 * lapRaw)
        const flameL = (subL * 4.2 + bp1L(wL, lapHz * 2.2) * .42) * lapGate
        const flameR = (subR * 4.2 + bp1R(wR, lapHz * 2.4) * .42) * lapGate
        // Very subtle, soft hissing sap wisps (not loud static).
        const hissGate = (.25 + .75 * (slowWave ** 2)) * .16
        const hissL = bp2L(wL, 2600 + 1200 * medWave) * hissGate
        const hissR = bp2R(wR, 2900 + 1200 * slowWave) * hissGate
        yL = (flameL + hissL) * edgeFade * o.intensity
        yR = (flameR + hissR) * edgeFade * o.intensity
      } else if (o.type === 'water_flow') {
        const fFlow = (420 + 1450 * o.intensity) / Math.sqrt(o.size)
        const fFoam = Math.min(7200, 1800 + 3400 * o.intensity)
        const flowMod = .76 + .24 * medWave
        yL = (bp1L(wL, fFlow) * .52 + bp2L(wL, fFoam) * .36) * flowMod * edgeFade * o.intensity
        yR = (bp1R(wR, fFlow * 1.05) * .52 + bp2R(wR, fFoam * .95) * .36) * flowMod * edgeFade * o.intensity
      } else if (o.type === 'bubbles') {
        // Soft submerged rumble underneath discrete Minnaert bubbles.
        lowL += lpLow * (wL - lowL); lowR += lpLow * (wR - lowR)
        yL = lowL * .65 * edgeFade * o.intensity
        yR = lowR * .65 * edgeFade * o.intensity
      } else if (o.type === 'waves') {
        // Real coastal surf cycle (~5.5-7.5 s): rolling deep swell -> breaking crest -> receding foam hiss.
        const period = Math.max(3.2, Math.min(wavePeriodRef * 1.15, wavePeriodRef * (.82 + .35 * o.size)))
        const phase = (t / period) % 1
        const swell = phase < .34 ? Math.sin((phase / .34) * Math.PI * .5) ** 1.4 : Math.exp(-(phase - .34) / .28)
        const breaker = phase >= .26 && phase < .58 ? Math.sin(((phase - .26) / .32) * Math.PI) ** 1.5 : 0
        const wash = phase >= .36 ? Math.sin(Math.min(1, (phase - .36) / .58) * Math.PI) * .72 : 0

        lowL += lpLow * (wL - lowL); subL += lpSub * (lowL - subL)
        lowR += lpLow * (wR - lowR); subR += lpSub * (lowR - subR)
        const deepL = subL * 3.1 * (.28 + .82 * swell)
        const deepR = subR * 3.1 * (.28 + .82 * swell)

        const crestHz = 260 + 2100 * (breaker ** 1.1) + 420 * wash
        const foamL = bp1L(wL, crestHz) * (.18 * swell + .88 * breaker + .38 * wash)
        const foamR = bp1R(wR, crestHz * 1.07) * (.18 * swell + .88 * breaker + .38 * wash)
        const fizzL = bp2L(wL, 3200 + 2400 * breaker) * (.32 * breaker + .42 * wash)
        const fizzR = bp2R(wR, 3500 + 2200 * breaker) * (.32 * breaker + .42 * wash)

        // Subtle shoreline left-to-right crest sweep.
        const pan = Math.sin(phase * TAU) * .32 * o.stereoWidth
        const gL = Math.cos((pan + 1) * Math.PI * .25)
        const gR = Math.sin((pan + 1) * Math.PI * .25)
        yL = (deepL + (foamL + fizzL) * gL * 1.25) * edgeFade * o.intensity
        yR = (deepR + (foamR + fizzR) * gR * 1.25) * edgeFade * o.intensity
      } else if (o.type === 'rain') {
        // Distant decorrelated rain curtain supporting the discrete drops above.
        const fCurtain = 1200 + 3800 * o.intensity
        const mod = .88 + .12 * slowWave
        yL = (bp1L(wL, fCurtain) * .48 + bp2L(wL, fCurtain * 1.9) * .32) * mod * edgeFade * o.intensity
        yR = (bp1R(wR, fCurtain * 1.04) * .48 + bp2R(wR, fCurtain * 1.82) * .32) * mod * edgeFade * o.intensity
      }

      const mid = .5 * (yL + yR)
      const side = .5 * (yL - yR) * o.stereoWidth
      L[i] += mid + side
      R[i] += mid - side
    }
  }

  // Final 22 Hz DC block, soft headroom limiter and clean zero endpoints.
  const fadeOut = Math.min(Math.round(SR * .02), Math.floor(frames / 4))
  for (let i = 0; i < frames; i++) {
    dcL += hpDc * (L[i] - dcL); dcR += hpDc * (R[i] - dcR)
    let vL = .68 * Math.tanh((L[i] - dcL) * 1.3)
    let vR = .68 * Math.tanh((R[i] - dcR) * 1.3)
    if (i >= frames - fadeOut) {
      const g = (frames - 1 - i) / fadeOut
      vL *= g; vR *= g
    }
    L[i] = vL; R[i] = vR
  }
  L[0] = 0; R[0] = 0; L[frames - 1] = 0; R[frames - 1] = 0
  return [L, R]
}

export function fluidLayer({ stereo, params = {}, recipe }) {
  const durationSec = params.durationSec ?? (stereo[0].length / SR)
  const seed = params.seed ?? recipe?.seed ?? 23
  const gain = params.gain ?? .8
  const [fL, fR] = synthesizeFluid({ ...params, durationSec, seed })
  const start = Math.max(0, Math.round((params.at ?? 0) * SR))
  const end = Math.min(stereo[0].length - start, fL.length)
  for (let i = 0; i < end; i++) {
    stereo[0][start + i] += fL[i] * gain
    stereo[1][start + i] += fR[i] * gain
  }
  return stereo
}
