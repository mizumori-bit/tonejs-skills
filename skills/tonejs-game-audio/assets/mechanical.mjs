// Mechanical Sound Synthesis (v0.12.0, 44.1 kHz stereo).
// Continuous, click-free procedural synthesis for rotating & actuated machinery:
// motor, servo, gear, bearing, hydraulic, pneumatic, ratchet, turbine, structure.
// Parameter changes (rpm, load, torque, acceleration, wear, clearance) are smoothed
// per sample with continuous phase integration so transitions never glitch or drop out.

import { rng } from './synth.mjs'
import { SR, pole, createStereo } from './stereo.mjs'

const TAU = Math.PI * 2

export const mechanicalTypes = Object.freeze([
  'motor',
  'servo',
  'gear',
  'bearing',
  'hydraulic',
  'pneumatic',
  'ratchet',
  'turbine',
  'structure'
])

export const mechanicalDefaults = Object.freeze({
  mechanism: 'motor',
  rpm: 1800,          // rotational speed (0..24000)
  load: .72,          // normalized mechanical load (0..1)
  torque: .65,        // torque stress (0..1)
  acceleration: 0,    // signed acceleration (-1..1)
  size: 1.2,          // physical size multiplier (0.2..5)
  mass: 80,           // mass proxy in kg (0.5..5000)
  damping: .35,       // housing / acoustic damping (0..1)
  clearance: .12,     // mechanical play / backlash (0..1)
  wear: .18,          // bearing/tooth wear & eccentricity (0..1)
  teeth: 18,          // gear teeth / fan blades / ratchet pawls (4..96)
  seed: 42
})

function validateParams(o) {
  if (!mechanicalTypes.includes(o.mechanism)) throw RangeError('mechanism: ' + o.mechanism)
  for (const [k, lo, hi] of [
    ['rpm', 0, 24000], ['load', 0, 1], ['torque', 0, 1], ['acceleration', -1, 1],
    ['size', .2, 5], ['mass', .5, 5000], ['damping', 0, 1], ['clearance', 0, 1], ['wear', 0, 1]
  ]) {
    if (!Number.isFinite(o[k]) || o[k] < lo || o[k] > hi) throw RangeError(k)
  }
  if (!Number.isInteger(o.teeth) || o.teeth < 4 || o.teeth > 96) throw RangeError('teeth')
  if (!Number.isInteger(o.seed) || o.seed < 0) throw RangeError('seed')
}

function makeBandpass(q = 1.4) {
  let s1 = 0, s2 = 0
  const k = 1 / Math.max(.4, q)
  return (x, fc, sampleRate) => {
    const g = Math.tan(Math.PI * Math.min(Math.max(fc, 28), sampleRate * .42) / sampleRate)
    const a1 = 1 / (1 + g * (g + k)), a2 = g * a1
    const v3 = x - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + g * a2 * v3
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2
    return k * v1
  }
}

// Stateful continuous mechanical audio generator.
// Can run inside an AudioWorkletProcessor, real-time script, or offline chunked renderer.
export function createMechanicalEngine(initial = {}, sampleRate = SR) {
  const target = { ...mechanicalDefaults, ...initial }
  validateParams(target)

  // Smoothed live state to guarantee zero clicks when parameters jump.
  const cur = {
    rpm: target.rpm,
    load: target.load,
    torque: target.torque,
    acceleration: target.acceleration,
    damping: target.damping,
    clearance: target.clearance,
    wear: target.wear
  }
  const slew = 1 - Math.exp(-TAU * 18 / sampleRate)
  const randL = rng(target.seed * 197 + 11)
  const randR = rng(target.seed * 389 + 53)

  let shaftPhase = 0
  let meshPhase = 0
  let pwmPhase = 0
  let clickEnv = 0
  let clickPhase = 0
  let rattleEnv = 0
  let rattlePhase = 0
  let prevAccelSign = Math.sign(cur.acceleration)
  let dcL = 0, dcR = 0, lpL = 0, lpR = 0, impLp = 0, cavEnv = 0

  const bpMainL = makeBandpass(1.35)
  const bpMainR = makeBandpass(1.35)
  const bpAirL = makeBandpass(.85)
  const bpAirR = makeBandpass(.85)
  const bpRes = makeBandpass(2.8)
  const hpDc = 1 - Math.exp(-TAU * 22 / sampleRate)

  function setParams(next = {}) {
    const merged = { ...target, ...next }
    validateParams(merged)
    Object.assign(target, merged)
  }

  function process(outL, outR = null) {
    const n = outL.length
    const mech = target.mechanism
    const sizeScale = Math.sqrt(target.size)
    const massFactor = Math.max(.5, Math.min(2.2, Math.log10(target.mass + 10) / 1.8))
    const bodyHz = Math.max(55, Math.min(900, 260 / (sizeScale * (.75 + .25 * massFactor))))
    const teeth = target.teeth

    for (let i = 0; i < n; i++) {
      // Smooth all dynamic control inputs per sample.
      cur.rpm += slew * (target.rpm - cur.rpm)
      cur.load += slew * (target.load - cur.load)
      cur.torque += slew * (target.torque - cur.torque)
      cur.acceleration += slew * (target.acceleration - cur.acceleration)
      cur.damping += slew * (target.damping - cur.damping)
      cur.clearance += slew * (target.clearance - cur.clearance)
      cur.wear += slew * (target.wear - cur.wear)

      const fRot = Math.max(0, cur.rpm / 60)
      const prevShaft = shaftPhase
      const prevMesh = meshPhase
      shaftPhase = (shaftPhase + fRot / sampleRate) % 1
      meshPhase = (meshPhase + (fRot * teeth) / sampleRate) % 1

      const wL = randL() * 2 - 1
      const wR = randR() * 2 - 1
      const ecc = 1 + cur.wear * .26 * Math.sin(TAU * shaftPhase)
      const stress = .35 + .65 * (cur.load * .6 + cur.torque * .4)
      const dampCut = 1 - Math.exp(-TAU * (1200 + 6800 * (1 - cur.damping * .78)) / sampleRate)

      // Backlash micro-clack when acceleration reverses sign under non-zero clearance.
      const accelSign = Math.abs(cur.acceleration) > .08 ? Math.sign(cur.acceleration) : prevAccelSign
      if (accelSign !== prevAccelSign && cur.clearance > .02) {
        clickEnv = Math.min(1, clickEnv + (.35 + .65 * cur.clearance))
        prevAccelSign = accelSign
      }

      let sigL = 0, sigR = 0

      if (mech === 'motor') {
        // Electromagnetic pole harmonics (2x, 4x, 6x shaft) + brush friction + bearing whirr.
        const hum = (
          .55 * Math.sin(TAU * shaftPhase * 2) +
          .32 * Math.sin(TAU * shaftPhase * 4) * stress +
          .18 * Math.sin(TAU * shaftPhase * 6) * cur.load
        ) * ecc
        const brushHz = Math.min(7200, 950 + fRot * 28 + cur.load * 900)
        const bL = bpMainL(wL, brushHz, sampleRate) * (.18 + .26 * cur.wear + .15 * cur.load)
        const bR = bpMainR(wR, brushHz * 1.04, sampleRate) * (.18 + .26 * cur.wear + .15 * cur.load)
        const drive = 1 + 1.8 * cur.torque * cur.load
        const core = Math.tanh(hum * drive) / Math.tanh(drive) * (.45 + .35 * Math.min(1, fRot / 12))
        sigL = core + bL
        sigR = core + bR
      } else if (mech === 'servo') {
        // High-frequency PWM switching whine + miniature high-speed gear mesh + braking chirp.
        const pwmHz = Math.min(5400, (1350 + fRot * 36 + cur.load * 620 + Math.abs(cur.acceleration) * 480) / Math.sqrt(sizeScale))
        pwmPhase = (pwmPhase + pwmHz / sampleRate) % 1
        const pwm = (.38 * Math.sin(TAU * pwmPhase) + .14 * Math.sin(TAU * 2 * pwmPhase)) * (.25 + .75 * stress)
        const mesh = (.34 * Math.sin(TAU * meshPhase) + .16 * Math.sin(TAU * 2 * meshPhase)) * ecc
        const gearNoiseHz = Math.min(6800, 1400 + fRot * teeth * 1.4)
        const gL = bpMainL(wL, gearNoiseHz, sampleRate) * (.16 + .24 * cur.wear)
        const gR = bpMainR(wR, gearNoiseHz * 1.05, sampleRate) * (.16 + .24 * cur.wear)
        const activity = Math.min(1, .2 + fRot / 8 + Math.abs(cur.acceleration) * .6)
        sigL = (pwm + mesh * .75) * activity + gL
        sigR = (pwm * .96 + mesh * .75) * activity + gR
      } else if (mech === 'gear') {
        // Gear mesh frequency + rotational sidebands (eccentricity) + tooth chatter from clearance/wear.
        const sideband = 1 + (.22 + .55 * cur.wear) * Math.sin(TAU * shaftPhase)
        const mesh = (.52 * Math.sin(TAU * meshPhase) + .26 * Math.sin(TAU * 2 * meshPhase) * stress +
          .14 * Math.sin(TAU * 3 * meshPhase)) * sideband
        if (meshPhase < prevMesh && cur.clearance > .05) {
          clickEnv = Math.min(1, clickEnv + cur.clearance * (.12 + .28 * cur.wear) * (.6 + .4 * randL()))
        }
        const gritHz = Math.min(6500, 680 + fRot * teeth * 1.1)
        const nL = bpMainL(wL, gritHz, sampleRate) * (.22 + .35 * cur.wear)
        const nR = bpMainR(wR, gritHz * 1.06, sampleRate) * (.22 + .35 * cur.wear)
        sigL = mesh * .55 * stress + nL
        sigR = mesh * .55 * stress + nR
      } else if (mech === 'bearing') {
        // Rolling element passage + subtle metallic raceway hiss + periodic wear pit ticks.
        const ballPass = Math.sin(TAU * meshPhase * .42) * .22 * (.4 + .6 * cur.wear)
        if (shaftPhase < prevShaft && cur.wear > .08) {
          clickEnv = Math.min(1, clickEnv + cur.wear * .65)
        }
        const raceHz = Math.min(8200, 1200 + fRot * 42)
        const rL = bpMainL(wL, raceHz, sampleRate) * (.26 + .32 * cur.wear)
        const rR = bpMainR(wR, raceHz * 1.07, sampleRate) * (.26 + .32 * cur.wear)
        const lowRoll = bpAirL(wL, Math.max(120, bodyHz * 1.1), sampleRate) * .32
        sigL = ballPass + rL + lowRoll
        sigR = ballPass + rR + lowRoll
      } else if (mech === 'hydraulic') {
        // Pump lobe pulsation + pressurized orifice fluid hiss + band-limited cavitation bubbles under heavy load.
        const pump = (.48 * Math.sin(TAU * shaftPhase * 5) + .24 * Math.sin(TAU * shaftPhase * 10)) * (.45 + .55 * cur.load)
        const hissHz = 680 + cur.load * 2200 + Math.abs(cur.acceleration) * 600
        const hL = bpMainL(wL, hissHz, sampleRate) * (.22 + .46 * cur.load)
        const hR = bpMainR(wR, hissHz * 1.08, sampleRate) * (.22 + .46 * cur.load)
        if (cur.load > .72 && randL() > .996) cavEnv = Math.min(.75, cavEnv + (cur.load - .65) * .6)
        cavEnv *= Math.exp(-1 / (sampleRate * .0045))
        const cav = bpAirL(wL, 1950, sampleRate) * cavEnv * .45
        sigL = pump * .55 + hL + cav
        sigR = pump * .55 + hR - cav * .8
      } else if (mech === 'pneumatic') {
        // High-pressure air discharge hiss + valve chamber resonance.
        const pressure = .15 + .85 * cur.load
        const jetHz = Math.min(7800, 1100 + pressure * 3600 * (1 - .4 * cur.damping))
        const aL = bpMainL(wL, jetHz, sampleRate) * .72 * pressure
        const aR = bpMainR(wR, jetHz * 1.06, sampleRate) * .72 * pressure
        const chamber = bpAirL(wL, Math.max(180, bodyHz * 1.8), sampleRate) * .38 * pressure
        sigL = aL + chamber
        sigR = aR + chamber
      } else if (mech === 'ratchet') {
        // Sharp discrete pawl clicks locked to tooth passage + damped metallic body ping.
        if (meshPhase < prevMesh && fRot > .05) {
          clickEnv = 1.0
          clickPhase = 0
        }
        const pawlHz = Math.min(4800, (1450 / sizeScale) * (.9 + .2 * (1 - cur.damping)))
        clickPhase += TAU * pawlHz / sampleRate
        const ping = (Math.sin(clickPhase) + .45 * Math.sin(clickPhase * 2.38)) * clickEnv * .65
        const snap = bpMainL(wL, pawlHz * 1.6, sampleRate) * clickEnv * .55
        sigL = ping + snap
        sigR = ping * .92 + bpMainR(wR, pawlHz * 1.68, sampleRate) * clickEnv * .55
      } else if (mech === 'turbine') {
        // Blade-pass tone + aerodynamic duct turbulence + high-speed turbine whine.
        const bpf = fRot * Math.min(24, teeth)
        const tone = (.38 * Math.sin(TAU * meshPhase) + .16 * Math.sin(TAU * 2 * meshPhase)) * Math.min(1, fRot / 15)
        const jetHz = Math.min(6400, 320 + bpf * 2.2 + cur.load * 900)
        const tL = bpAirL(wL, jetHz, sampleRate) * (.32 + .48 * Math.min(1, fRot / 40))
        const tR = bpAirR(wR, jetHz * 1.05, sampleRate) * (.32 + .48 * Math.min(1, fRot / 40))
        const rumble = Math.sin(TAU * shaftPhase) * .22 * stress
        sigL = tone * .55 + tL + rumble
        sigR = tone * .55 + tR + rumble
      } else {
        // 'structure': frame sympathetic resonance + band-limited exterior panel rattle.
        const frame = Math.sin(TAU * shaftPhase * 2) * .42 * stress + bpRes(wL, bodyHz, sampleRate) * .48 * stress
        if (Math.sin(TAU * shaftPhase * 3) > (1 - cur.clearance * .65) && fRot > 2) {
          rattleEnv = Math.min(.85, rattleEnv + .18 * cur.clearance * (.6 + .4 * cur.wear))
        }
        rattlePhase += TAU * (bodyHz * 3.8) / sampleRate
        impLp += .24 * (wR - impLp)
        const panel = (Math.sin(rattlePhase) * .65 + impLp * .35) * rattleEnv * .42
        sigL = frame + panel * .75
        sigR = frame - panel * .75
      }

      // Shared band-limited click & rattle decay envelopes (no raw unfiltered white-noise spikes).
      if (mech !== 'ratchet' && clickEnv > 1e-4) {
        clickPhase += TAU * (bodyHz * 4.4) / sampleRate
        impLp += .24 * (wL - impLp)
        const clack = (Math.sin(clickPhase) * .65 + impLp * .35) * clickEnv * .32
        sigL += clack; sigR += clack * .85
      }
      clickEnv *= Math.exp(-1 / (sampleRate * (.004 + .012 * (1 - cur.damping))))
      rattleEnv *= Math.exp(-1 / (sampleRate * (.012 + .028 * (1 - cur.damping))))

      // Housing damping lowpass + 22 Hz DC block + gentle soft headroom.
      lpL += dampCut * (sigL - lpL); lpR += dampCut * (sigR - lpR)
      dcL += hpDc * (lpL - dcL); dcR += hpDc * (lpR - dcR)
      const yL = .52 * Math.tanh((lpL - dcL) * 1.05)
      const yR = .52 * Math.tanh((lpR - dcR) * 1.05)
      outL[i] = yL
      if (outR) outR[i] = yR
    }
  }

  return { setParams, process, getParams: () => ({ ...target }) }
}

// Offline/pre-rendered mechanical sound with optional time-varying curve(t, u) => partialParams.
export function synthesizeMechanical(options = {}) {
  const {
    durationSec = 1.6,
    curve = null,
    fadeSec = .02,
    ...rest
  } = options
  if (!Number.isFinite(durationSec) || durationSec <= .02 || durationSec > 30) throw RangeError('durationSec')
  const frames = Math.ceil(durationSec * SR)
  const [L, R] = createStereo(frames)
  const eng = createMechanicalEngine(rest, SR)

  const block = 128
  const tmpL = new Float32Array(block), tmpR = new Float32Array(block)
  for (let pos = 0; pos < frames; pos += block) {
    const len = Math.min(block, frames - pos)
    if (typeof curve === 'function') {
      const t = pos / SR
      const patch = curve(t, t / durationSec)
      if (patch) eng.setParams(patch)
    }
    const subL = len === block ? tmpL : tmpL.subarray(0, len)
    const subR = len === block ? tmpR : tmpR.subarray(0, len)
    eng.process(subL, subR)
    L.set(subL, pos)
    R.set(subR, pos)
  }

  const fadeN = Math.min(Math.round(fadeSec * SR), Math.floor(frames / 4))
  for (let i = 0; i < fadeN; i++) {
    const g = i / fadeN
    L[i] *= g; R[i] *= g
    L[frames - 1 - i] *= g; R[frames - 1 - i] *= g
  }
  L[0] = 0; R[0] = 0; L[frames - 1] = 0; R[frames - 1] = 0
  return [L, R]
}

// Pipeline.mjs handler for mechanical excitation/body layer.
export function mechanicalLayer({ stereo, params = {}, recipe }) {
  const durationSec = params.durationSec ?? (stereo[0].length / SR)
  const seed = params.seed ?? recipe?.seed ?? 42
  const gain = params.gain ?? .85
  const [mL, mR] = synthesizeMechanical({ ...params, durationSec, seed })
  const start = Math.max(0, Math.round((params.at ?? 0) * SR))
  const end = Math.min(stereo[0].length - start, mL.length)
  for (let i = 0; i < end; i++) {
    stereo[0][start + i] += mL[i] * gain
    stereo[1][start + i] += mR[i] * gain
  }
  return stereo
}
