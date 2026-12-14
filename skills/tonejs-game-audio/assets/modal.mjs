// Advanced Coupled Modal Synthesis (v0.11.0, 44.1 kHz).
// - Derives modes from material properties (constants.mjs), shape, thickness,
//   length and boundary conditions (free-free, clamped-free, pinned-pinned)
// - Mode-specific internal damping, acoustic radiation weighting and strike-node weights
// - Stateful modal resonator supporting re-excitation while already vibrating
// - Two-body coupled collision (both striker and target resonate with coupling transfer)

import { rng } from './synth.mjs'
import { SR, createStereo, mixMonoPan } from './stereo.mjs'
import { getConstant } from './constants.mjs'

const TAU = Math.PI * 2

export const modalMaterials = Object.freeze({
  steel:    { waveId: 'material.steel.wave_speed',     lossId: 'material.steel.loss_factor',     hardness: .92, hfLoss: .22, radiationCut: 360 },
  aluminum: { waveId: 'material.aluminum.wave_speed',  lossId: 'material.aluminum.loss_factor',  hardness: .82, hfLoss: .28, radiationCut: 420 },
  brass:    { waveId: 'material.brass.wave_speed',     lossId: 'material.brass.loss_factor',     hardness: .84, hfLoss: .18, radiationCut: 340 },
  glass:    { waveId: 'material.glass.wave_speed',     lossId: 'material.glass.loss_factor',     hardness: .96, hfLoss: .14, radiationCut: 520 },
  wood:     { waveId: 'material.wood_hard.wave_speed', lossId: 'material.wood_hard.loss_factor', hardness: .52, hfLoss: .48, radiationCut: 210 },
  concrete: { waveId: 'material.concrete.wave_speed',  lossId: 'material.concrete.loss_factor',  hardness: .86, hfLoss: .42, radiationCut: 280 },
  plastic:  { waveHz: 2100,                            lossId: 'material.plastic_abs.loss_factor', hardness: .60, hfLoss: .62, radiationCut: 390 },
  rubber:   { waveHz: 420,                             lossId: 'material.rubber.loss_factor',    hardness: .18, hfLoss: .85, radiationCut: 120 }
})

const shapeRatios = {
  bar: {
    'free-free':     () => getConstant('modal.bar_free_free').value,
    'clamped-free':  () => getConstant('modal.bar_clamped_free').value,
    'pinned-pinned': () => getConstant('modal.bar_pinned_pinned').value
  },
  plate: {
    'free-free':     () => [1, 1.48, 2.14, 2.59, 3.29, 4.76, 6.08, 7.64, 10.35],
    'clamped-free':  () => [1, 2.41, 3.65, 5.12, 6.84, 8.95, 11.4, 14.2],
    'pinned-pinned': () => [1, 2.02, 2.51, 3.98, 5.04, 6.52, 8.15, 10.1]
  },
  shell: {
    // Hollow shells/cups/bells exhibit slight geometric doublet splits (1.000 & 1.009).
    'free-free':     () => [1, 1.009, 2.31, 2.34, 4.06, 4.12, 6.38, 8.82],
    'clamped-free':  () => [1, 1.012, 2.68, 2.72, 4.55, 6.91, 9.45],
    'pinned-pinned': () => [1, 1.008, 2.18, 3.42, 4.98, 7.12]
  },
  membrane: {
    'free-free':     () => getConstant('modal.membrane_circular').value,
    'clamped-free':  () => getConstant('modal.membrane_circular').value,
    'pinned-pinned': () => getConstant('modal.membrane_circular').value
  }
}

const boundaryFactor = { 'free-free': 1.028, 'clamped-free': .162, 'pinned-pinned': .454 }

export function deriveModes(spec = {}) {
  const o = {
    material: 'steel',
    shape: 'plate',
    boundary: 'free-free',
    lengthM: .32,
    thicknessM: .006,
    damping: .18,         // external support / mounting damping (0..1)
    fundamentalHz: null,  // optional explicit fundamental override
    maxModes: 10,
    seed: 0,
    ...spec
  }
  if (!Object.hasOwn(modalMaterials, o.material)) throw RangeError('material: ' + o.material)
  if (!Object.hasOwn(shapeRatios, o.shape)) throw RangeError('shape: ' + o.shape)
  if (!Object.hasOwn(boundaryFactor, o.boundary)) throw RangeError('boundary: ' + o.boundary)
  for (const [k, lo, hi] of [['lengthM', .02, 6], ['thicknessM', .0005, .4], ['damping', 0, 1]]) {
    if (!Number.isFinite(o[k]) || o[k] < lo || o[k] > hi) throw RangeError(k)
  }
  if (o.fundamentalHz !== null && (!Number.isFinite(o.fundamentalHz) || o.fundamentalHz < 30 || o.fundamentalHz > 8000)) {
    throw RangeError('fundamentalHz')
  }

  const mat = modalMaterials[o.material]
  const c = mat.waveId ? getConstant(mat.waveId).value : mat.waveHz
  const eta = getConstant(mat.lossId).value

  // Euler-Bernoulli bending fundamental f1 ~ k_bc * c * h / L^2 (clamped to audible range).
  const derivedF1 = boundaryFactor[o.boundary] * c * o.thicknessM / (o.lengthM * o.lengthM)
  const f1 = o.fundamentalHz ?? Math.max(48, Math.min(4800, derivedF1))

  const baseRatios = shapeRatios[o.shape][o.boundary]()
  const rand = rng(o.seed * 193 + 41)
  const modes = []

  for (let m = 0; m < Math.min(o.maxModes, baseRatios.length); m++) {
    const r = baseRatios[m]
    // Subtle geometric tolerance detune for seeded realism.
    const freq = f1 * r * (1 + (o.seed ? (rand() - .5) * .014 : 0))
    if (freq >= SR * .43) continue

    // Mode-dependent effective loss: intrinsic material eta + external support damping + upper-mode loss.
    const supportEta = .0015 + .048 * (o.damping ** 1.6)
    const etaEff = (eta * (1 + mat.hfLoss * (r - 1)) + supportEta / Math.sqrt(r))
    // Decay time T60 = 6.908 / (pi * f * eta_eff), bounded to realistic playable tails.
    const t60 = Math.max(.022, Math.min(3.6, 6.908 / (Math.PI * freq * etaEff)))

    // Acoustic radiation efficiency: larger dimensions radiate low frequencies better;
    // small/thin objects attenuate sub-coincidence modes naturally.
    const sizeBoost = Math.min(1.8, Math.sqrt(o.lengthM / .32))
    const radCutoff = mat.radiationCut / sizeBoost
    const radEff = (freq / Math.hypot(freq, radCutoff)) * (1 / (r ** .38))

    modes.push({ index: m, ratio: r, freq, t60, radEff })
  }
  if (!modes.length) throw RangeError('no audible modes derived')
  return { spec: o, material: mat, fundamentalHz: f1, modes }
}

// Stateful modal resonator bank supporting overlapping re-excitation while ringing.
export function createModalBody(spec = {}) {
  const model = deriveModes(spec)
  const count = model.modes.length
  const y1 = new Float64Array(count)
  const y2 = new Float64Array(count)
  const a = new Float64Array(count)
  const b = new Float64Array(count)
  const gainScale = new Float64Array(count)

  const invCount = 1 / Math.sqrt(count)
  for (let m = 0; m < count; m++) {
    const mode = model.modes[m]
    const w = TAU * mode.freq / SR
    const radius = Math.exp(-Math.log(1000) / (SR * mode.t60))
    a[m] = 2 * radius * Math.cos(w)
    b[m] = radius * radius
    gainScale[m] = Math.sin(w) * mode.radEff * invCount
  }

  // Render a sequence of strikes [{ atSec, velocity, strikePos, contactSec }] while preserving
  // modal state across impacts (true ringing re-excitation).
  function renderStrikes(strikes, durationSec, externalForce = null) {
    const frames = Math.max(64, Math.ceil(durationSec * SR))
    const out = new Float32Array(frames)
    const sorted = [...strikes].sort((x, y) => x.atSec - y.atSec)

    // Precompute per-strike force pulses and per-mode spatial coupling weights.
    const activePulses = sorted.map(st => {
      const vel = st.velocity ?? .75
      const pos = Math.max(.01, Math.min(.99, st.strikePos ?? .31))
      const widthSec = st.contactSec ?? (.00025 + .0022 * (1 - model.material.hardness) ** 2) / (.7 + .5 * vel)
      const widthN = Math.max(3, Math.round(widthSec * SR))
      const start = Math.max(0, Math.round((st.atSec ?? 0) * SR))
      const weights = new Float64Array(count)
      const norm = Math.tan(Math.PI / (2 * widthN))
      for (let m = 0; m < count; m++) {
        // Spatial node pattern: striking at a node suppresses that mode cleanly.
        const nodeWeight = .08 + .92 * Math.abs(Math.sin(Math.PI * (m + 1) * pos))
        weights[m] = vel * nodeWeight * gainScale[m] * norm
      }
      return { start, end: start + widthN, widthN, weights }
    })

    for (let i = 0; i < frames; i++) {
      let sample = 0
      const ext = externalForce && i < externalForce.length ? externalForce[i] : 0
      for (let m = 0; m < count; m++) {
        let drive = ext * gainScale[m]
        for (let p = 0; p < activePulses.length; p++) {
          const pl = activePulses[p]
          if (i >= pl.start && i < pl.end) {
            drive += pl.weights[m] * Math.sin(Math.PI * (i - pl.start) / pl.widthN)
          }
        }
        const y = a[m] * y1[m] - b[m] * y2[m] + drive
        y2[m] = y1[m]
        y1[m] = y
        sample += y
      }
      out[i] = sample
    }

    const fadeOut = Math.min(Math.round(SR * .01), Math.floor(frames / 4))
    for (let i = 0; i < fadeOut; i++) out[frames - 1 - i] *= i / fadeOut
    out[0] = 0
    out[frames - 1] = 0
    return out
  }

  function reset() {
    y1.fill(0)
    y2.fill(0)
  }

  return { model, renderStrikes, reset }
}

// Two-body coupled collision: both striker and target resonate simultaneously,
// with cross-body vibration transfer (coupling) and independent stereo placement.
export function coupledCollision({
  striker = { material: 'steel', shape: 'bar', lengthM: .22, thicknessM: .008 },
  target = { material: 'wood', shape: 'plate', lengthM: .48, thicknessM: .015 },
  strikes = [{ atSec: 0, velocity: .8, strikePos: .29 }],
  coupling = .22,
  strikerGain = .62,
  targetGain = .92,
  strikerPan = -.28,
  targetPan = .24,
  durationSec = null,
  seed = 7
} = {}) {
  if (!Number.isFinite(coupling) || coupling < 0 || coupling > .6) throw RangeError('coupling')
  if (!Array.isArray(strikes) || !strikes.length) throw RangeError('strikes')

  const bodyA = createModalBody({ ...striker, seed })
  const bodyB = createModalBody({ ...target, seed: seed + 17 })

  const lastHit = Math.max(...strikes.map(s => s.atSec ?? 0))
  const maxTail = Math.max(bodyA.model.modes[0].t60, bodyB.model.modes[0].t60)
  const dur = durationSec ?? Math.min(5.0, lastHit + Math.max(.35, maxTail * .85))

  // Newton's 3rd law: both colliding bodies share the contact duration governed by combined stiffness.
  const combinedHardness = (bodyA.model.material.hardness * bodyB.model.material.hardness) /
    Math.max(.05, .5 * (bodyA.model.material.hardness + bodyB.model.material.hardness))
  const sharedStrikes = strikes.map(s => ({
    ...s,
    contactSec: s.contactSec ?? (.00025 + .0022 * (1 - combinedHardness) ** 2) / (.7 + .5 * (s.velocity ?? .75))
  }))

  // First pass: direct excitation of striker; feed a fraction into target to model coupled transfer.
  const strikerPcm = bodyA.renderStrikes(sharedStrikes, dur)
  const coupledForce = coupling > 0 ? strikerPcm.map(v => v * coupling * .35) : null
  const targetPcm = bodyB.renderStrikes(sharedStrikes, dur, coupledForce)

  const stereo = createStereo(strikerPcm.length)
  mixMonoPan(stereo, strikerPcm, 0, strikerGain, strikerPan)
  mixMonoPan(stereo, targetPcm, 0, targetGain, targetPan)

  return {
    stereo,
    strikerPcm,
    targetPcm,
    strikerModel: bodyA.model,
    targetModel: bodyB.model
  }
}

// Pipeline.mjs handler for the 'resonator' layer (supports single body or two-body coupled collision).
export function modalLayer({ stereo, params = {}, recipe }) {
  const durationSec = params.durationSec ?? (stereo[0].length / SR)
  const seed = params.seed ?? recipe?.seed ?? 7
  const gain = params.gain ?? 1

  if (params.striker && params.target) {
    const res = coupledCollision({ ...params, durationSec, seed })
    const end = Math.min(stereo[0].length, res.stereo[0].length)
    for (let i = 0; i < end; i++) {
      stereo[0][i] += res.stereo[0][i] * gain
      stereo[1][i] += res.stereo[1][i] * gain
    }
    return stereo
  }

  const body = createModalBody({ ...params, seed })
  const strikes = params.strikes ?? [{ atSec: params.at ?? 0, velocity: params.velocity ?? .8, strikePos: params.strikePos ?? .31 }]
  const mono = body.renderStrikes(strikes, durationSec)
  mixMonoPan(stereo, mono, 0, gain, params.pan ?? 0)
  return stereo
}
