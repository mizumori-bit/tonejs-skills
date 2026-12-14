// Stereo depth, loudness shaping and role-separated voices at 44.1 kHz.
// - Pre-delayed Allpass + 4x4 Hadamard modulated FDN stereo reverb
// - Constant-power panning, L->R pan sweep, Air shelf and low-end mono focus
// - Dynamic SVF stereo voices (pad, woodwind, heroic, brass, strings, celesta)
// - Group-delay-compensated, oscillation-safe Karplus-Strong harp (pluckHarp)

import { rng } from './synth.mjs'

export const SR = 44100
const TAU = Math.PI * 2
export const pole = hz => 1 - Math.exp(-TAU * hz / SR)
export const m2hz = midi => 440 * 2 ** ((midi - 69) / 12)

export const stereoRooms = {
  open:  { title: '屋外・草原', preDelay: .022, size: 1.15, decay: .56, dampHz: 5400, lowCutHz: 190, wet: .42, width: 1.15 },
  hall:  { title: '広間・聖堂', preDelay: .032, size: 1.48, decay: .74, dampHz: 4200, lowCutHz: 170, wet: .56, width: 1.25 },
  cabin: { title: '室内・木造', preDelay: .011, size: .62,  decay: .42, dampHz: 3600, lowCutHz: 210, wet: .36, width: .95 }
}

export const voiceModes = ['heroic', 'brass', 'strings', 'woodwind', 'celesta', 'pad']

export function createStereo(frames) {
  if (!Number.isInteger(frames) || frames < 1) throw RangeError('frames')
  return [new Float32Array(frames), new Float32Array(frames)]
}

export function mixMonoPan(dst, src, atSec, gain = 1, pan = 0, wrap = false) {
  const angle = (Math.max(-1, Math.min(1, pan)) + 1) * Math.PI * .25
  const gL = Math.cos(angle) * gain, gR = Math.sin(angle) * gain
  const [L, R] = dst, n = L.length, start = Math.round(atSec * SR)
  if (wrap) {
    for (let i = 0; i < src.length; i++) {
      const idx = ((start + i) % n + n) % n
      L[idx] += src[i] * gL
      R[idx] += src[i] * gR
    }
  } else {
    const end = Math.min(n - start, src.length)
    for (let i = Math.max(0, -start); i < end; i++) {
      L[start + i] += src[i] * gL
      R[start + i] += src[i] * gR
    }
  }
}

export function mixPanSweep(dst, src, atSec, gain, panFrom, panTo) {
  const [L, R] = dst, start = Math.round(atSec * SR)
  const len = Math.min(L.length - start, src.length)
  for (let i = Math.max(0, -start); i < len; i++) {
    const u = i / Math.max(1, len - 1)
    const pan = panFrom + (panTo - panFrom) * u
    const angle = (Math.max(-1, Math.min(1, pan)) + 1) * Math.PI * .25
    L[start + i] += src[i] * Math.cos(angle) * gain
    R[start + i] += src[i] * Math.sin(angle) * gain
  }
}

export function mixStereo(dst, src, atSec = 0, gain = 1, wrap = false) {
  const [dL, dR] = dst, [sL, sR] = src, n = dL.length, start = Math.round(atSec * SR)
  if (wrap) {
    for (let i = 0; i < sL.length; i++) {
      const idx = ((start + i) % n + n) % n
      dL[idx] += sL[i] * gain
      dR[idx] += sR[i] * gain
    }
  } else {
    const end = Math.min(n - start, sL.length)
    for (let i = Math.max(0, -start); i < end; i++) {
      dL[start + i] += sL[i] * gain
      dR[start + i] += sR[i] * gain
    }
  }
}

function resolveRoom(room) {
  if (!room || room === 'dry') return null
  if (typeof room === 'string') {
    if (!Object.hasOwn(stereoRooms, room)) throw RangeError('unknown room')
    return stereoRooms[room]
  }
  return room
}

export function createStereoReverb(room) {
  const cfg = resolveRoom(room)
  if (!cfg) throw RangeError('room required')
  const preN = Math.max(16, Math.round(cfg.preDelay * SR))
  const preL = new Float32Array(preN), preR = new Float32Array(preN)
  let preIdx = 0

  const makeAp = (len, g) => ({ buf: new Float32Array(Math.max(16, len)), i: 0, g })
  const apL = [makeAp(Math.round(142 * cfg.size), .58), makeAp(Math.round(277 * cfg.size), .52)]
  const apR = [makeAp(Math.round(163 * cfg.size), .58), makeAp(Math.round(307 * cfg.size), .52)]

  const tank = [.0431, .0593, .0797, .1031].map(s => new Float32Array(Math.max(64, Math.round(s * cfg.size * SR))))
  const idx = [0, 0, 0, 0], damp = [0, 0, 0, 0]
  const lfoPhase = [.1, 1.7, 3.3, 4.9]
  const lfoInc = [.43, .57, .37, .61].map(hz => TAU * hz / SR)

  const lowCut = pole(cfg.lowCutHz), dampPole = pole(cfg.dampHz)
  let hpL = 0, hpR = 0
  const fb = cfg.decay, out = new Float64Array(2)

  function tickAp(ap, x) {
    const d = ap.buf[ap.i]
    const y = -ap.g * x + d
    ap.buf[ap.i] = x + ap.g * y
    ap.i = (ap.i + 1) % ap.buf.length
    return y
  }

  return (inL, inR) => {
    hpL += lowCut * (inL - hpL)
    hpR += lowCut * (inR - hpR)
    const cL = inL - hpL, cR = inR - hpR

    const pL = preL[preIdx], pR = preR[preIdx]
    preL[preIdx] = cL; preR[preIdx] = cR
    preIdx = (preIdx + 1) % preN

    const dL = tickAp(apL[1], tickAp(apL[0], pL))
    const dR = tickAp(apR[1], tickAp(apR[0], pR))

    const r = [0, 0, 0, 0]
    for (let k = 0; k < 4; k++) {
      const buf = tank[k], len = buf.length
      lfoPhase[k] += lfoInc[k]
      let pos = idx[k] - 12 + 6 * Math.sin(lfoPhase[k])
      while (pos < 0) pos += len
      const i0 = Math.floor(pos) % len, i1 = (i0 + 1) % len, frac = pos - Math.floor(pos)
      damp[k] += dampPole * (buf[i0] * (1 - frac) + buf[i1] * frac - damp[k])
      r[k] = damp[k]
    }

    const h0 = .5 * (r[0] + r[1] + r[2] + r[3])
    const h1 = .5 * (r[0] - r[1] + r[2] - r[3])
    const h2 = .5 * (r[0] + r[1] - r[2] - r[3])
    const h3 = .5 * (r[0] - r[1] - r[2] + r[3])

    const feed = [
      dL * .65 + fb * h0,
      dR * .65 + fb * h1,
      (dL - dR) * .45 + fb * h2,
      (dL + dR) * .45 + fb * h3
    ]
    for (let k = 0; k < 4; k++) {
      tank[k][idx[k]] = feed[k]
      idx[k] = (idx[k] + 1) % tank[k].length
    }

    const wetL = (r[0] - .74 * r[2] + .58 * r[3]) * .85
    const wetR = (r[1] + .74 * r[2] - .58 * r[3]) * .85
    const mid = .5 * (wetL + wetR), side = .5 * (wetL - wetR) * cfg.width
    out[0] = (mid + side) * cfg.wet
    out[1] = (mid - side) * cfg.wet
    return out
  }
}

export function applyLoopReverb(stereo, room = 'open', send = .35) {
  const cfg = resolveRoom(room)
  const [L, R] = stereo, n = L.length
  const outL = new Float32Array(n), outR = new Float32Array(n)
  if (!cfg || send <= 0) { outL.set(L); outR.set(R); return [outL, outR] }
  const rev = createStereoReverb(cfg), warm = Math.ceil(2.4 * SR)
  for (let i = -warm; i < n; i++) {
    const j = ((i % n) + n) % n
    const w = rev(L[j], R[j])
    if (i < 0) continue
    outL[i] = L[j] + w[0] * send
    outR[i] = R[j] + w[1] * send
  }
  return [outL, outR]
}

export function applyOneShotReverb(stereo, room = 'open', send = .3, tailSec = .75) {
  const cfg = resolveRoom(room)
  const [L, R] = stereo
  if (!cfg || send <= 0) return [L.slice(), R.slice()]
  const n = L.length + Math.round(tailSec * SR)
  const outL = new Float32Array(n), outR = new Float32Array(n)
  const rev = createStereoReverb(cfg)
  for (let i = 0; i < n; i++) {
    const xL = i < L.length ? L[i] : 0, xR = i < R.length ? R[i] : 0
    const w = rev(xL, xR)
    outL[i] = xL + w[0] * send
    outR[i] = xR + w[1] * send
  }
  return [outL, outR]
}

export function applyPingPongDelay(stereo, delaySec, feedback = .28, wet = .24, lpHz = 3600, wrap = false) {
  const [L, R] = stereo, n = L.length
  const dN = Math.max(32, Math.round(delaySec * SR))
  const bufL = new Float32Array(dN), bufR = new Float32Array(dN)
  const outL = new Float32Array(n), outR = new Float32Array(n)
  const lp = pole(lpHz), warm = wrap ? Math.min(n, Math.ceil(2.2 * SR)) : 0
  let fL = 0, fR = 0, p = 0
  for (let i = -warm; i < n; i++) {
    const j = ((i % n) + n) % n
    const inMono = .5 * (L[j] + R[j])
    fL += lp * (bufL[p] - fL)
    fR += lp * (bufR[p] - fR)
    bufL[p] = inMono + fR * feedback
    bufR[p] = fL * feedback
    p = (p + 1) % dN
    if (i < 0) continue
    outL[i] = L[j] + fL * wet
    outR[i] = R[j] + fR * wet
  }
  return [outL, outR]
}

export function shapeStereoTone(stereo, {
  hpHz = 24, lowShelfHz = 150, lowDb = 0, airHz = 6500, airDb = 0, monoBelowHz = 0, width = 1
} = {}) {
  const [L, R] = stereo, n = L.length
  const hp = pole(hpHz), lo = pole(lowShelfHz), hi = pole(airHz)
  const monoPole = monoBelowHz > 0 ? pole(monoBelowHz) : 0
  const lowGain = 10 ** (lowDb / 20) - 1, airGain = 10 ** (airDb / 20) - 1
  let dcL = 0, dcR = 0, loL = 0, loR = 0, hiL = 0, hiR = 0, mL = 0, mR = 0
  const outL = new Float32Array(n), outR = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    dcL += hp * (L[i] - dcL); dcR += hp * (R[i] - dcR)
    let xL = L[i] - dcL, xR = R[i] - dcR
    if (lowGain !== 0) {
      loL += lo * (xL - loL); loR += lo * (xR - loR)
      xL += loL * lowGain; xR += loR * lowGain
    }
    if (airGain !== 0) {
      hiL += hi * (xL - hiL); hiR += hi * (xR - hiR)
      xL += (xL - hiL) * airGain; xR += (xR - hiR) * airGain
    }
    if (monoPole > 0) {
      mL += monoPole * (xL - mL); mR += monoPole * (xR - mR)
      const subM = .5 * (mL + mR), upL = xL - mL, upR = xR - mR
      const mid = .5 * (upL + upR), side = .5 * (upL - upR) * width
      xL = subM + mid + side; xR = subM + mid - side
    } else if (width !== 1) {
      const mid = .5 * (xL + xR), side = .5 * (xL - xR) * width
      xL = mid + side; xR = mid - side
    }
    outL[i] = xL; outR[i] = xR
  }
  return [outL, outR]
}

export function finalizeStereoSe(stereo, {
  targetPeak = .64, maxRms = .16, softDrive = 1.15,
  normalize = true, mode = null, trim = true, dcBlock = true, ceiling = .98
} = {}) {
  if (!Array.isArray(stereo) || stereo.length !== 2) throw RangeError('expected stereo [L, R]')
  const [srcL, srcR] = stereo
  if (!srcL?.length || !srcR?.length || srcL.length !== srcR.length) throw RangeError('invalid stereo length')
  const resolvedMode = mode ?? (normalize ? 'normalized' : 'raw')
  if (!['normalized', 'raw', 'dynamic'].includes(resolvedMode)) throw RangeError('mode')
  for (const [k, v] of [['targetPeak', targetPeak], ['maxRms', maxRms], ['softDrive', softDrive], ['ceiling', ceiling]]) {
    if (!Number.isFinite(v) || v <= 0) throw RangeError(k)
  }

  const n = srcL.length, hp = pole(20)
  const workL = new Float32Array(n), workR = new Float32Array(n)
  let dcL = 0, dcR = 0, last = -1, peak = 0
  for (let i = 0; i < n; i++) {
    const aL = srcL[i], aR = srcR[i]
    if (!Number.isFinite(aL) || !Number.isFinite(aR)) throw RangeError('invalid sample')
    let vL = aL, vR = aR
    if (dcBlock) {
      dcL += hp * (aL - dcL); dcR += hp * (aR - dcR)
      vL = aL - dcL; vR = aR - dcR
    }
    workL[i] = vL; workR[i] = vR
    const a = Math.max(Math.abs(vL), Math.abs(vR))
    if (a > 2.5e-4) last = i
    if (a > peak) peak = a
  }

  // Clamp trimmed length strictly to [1, n] so short (<45ms) buffers never overrun.
  const minKeep = Math.min(n, Math.round(SR * .045))
  const len = !trim
    ? n
    : last < 0
      ? minKeep
      : Math.min(n, Math.max(minKeep, Math.min(n, last + Math.round(SR * .015))))

  const outL = workL.subarray(0, len).slice(), outR = workR.subarray(0, len).slice()
  if (peak <= 1e-9 || len <= 1) {
    outL.fill(0); outR.fill(0)
    return [outL, outR]
  }

  let postPeak = 0, e = 0
  if (resolvedMode === 'normalized') {
    const preScale = targetPeak / peak
    const normDrive = Math.tanh(softDrive)
    const invRef = 1 / Math.max(.01, targetPeak)
    for (let i = 0; i < len; i++) {
      const sL = Math.tanh(outL[i] * preScale * invRef * softDrive) / normDrive * targetPeak
      const sR = Math.tanh(outR[i] * preScale * invRef * softDrive) / normDrive * targetPeak
      outL[i] = sL; outR[i] = sR
      postPeak = Math.max(postPeak, Math.abs(sL), Math.abs(sR))
      e += .5 * (sL * sL + sR * sR)
    }
  } else if (resolvedMode === 'dynamic') {
    // Preserve input dynamics: linear for quiet signals, organic soft-knee saturation near targetPeak.
    const driveGain = softDrive / Math.max(.01, targetPeak)
    for (let i = 0; i < len; i++) {
      const sL = Math.tanh(outL[i] * driveGain) / driveGain
      const sR = Math.tanh(outR[i] * driveGain) / driveGain
      outL[i] = sL; outR[i] = sR
      postPeak = Math.max(postPeak, Math.abs(sL), Math.abs(sR))
      e += .5 * (sL * sL + sR * sR)
    }
  } else {
    // 'raw' (normalize: false): preserve original level, only guard against digital clipping above ceiling.
    for (let i = 0; i < len; i++) {
      const sL = outL[i], sR = outR[i]
      postPeak = Math.max(postPeak, Math.abs(sL), Math.abs(sR))
      e += .5 * (sL * sL + sR * sR)
    }
  }

  const rms = Math.sqrt(e / len)
  let trimGain = 1
  if (resolvedMode === 'raw') {
    if (postPeak > ceiling) trimGain = ceiling / postPeak
  } else {
    if (rms > maxRms) trimGain = Math.min(trimGain, maxRms / rms)
    if (postPeak * trimGain > targetPeak) trimGain = Math.min(trimGain, targetPeak / postPeak)
  }

  const fadeIn = len >= 4 ? Math.min(14, Math.floor(len / 4)) : 0
  const fadeOut = len >= 4 ? Math.min(Math.round(SR * .008), Math.max(1, Math.floor(len / 3))) : 0
  for (let i = 0; i < len; i++) {
    let g = trimGain
    if (fadeIn > 0 && i < fadeIn) g *= i / fadeIn
    if (fadeOut > 0 && i >= len - fadeOut) g *= (len - 1 - i) / fadeOut
    outL[i] *= g; outR[i] *= g
  }
  outL[0] = 0; outR[0] = 0; outL[len - 1] = 0; outR[len - 1] = 0
  return [outL, outR]
}

export function meterStereo([L, R]) {
  if (!L?.length || L.length !== R?.length) throw Error('invalid stereo length')
  let ll = 0, rr = 0, lr = 0, peak = 0
  for (let i = 0; i < L.length; i++) {
    const a = L[i], b = R[i]
    if (!Number.isFinite(a) || !Number.isFinite(b)) throw Error('invalid sample')
    ll += a * a; rr += b * b; lr += a * b
    peak = Math.max(peak, Math.abs(a), Math.abs(b))
  }
  const rms = Math.sqrt((ll + rr) / (2 * L.length))
  const monoRms = Math.sqrt(Math.max(0, ll + rr + 2 * lr) / (4 * L.length))
  const correlation = lr / Math.max(1e-20, Math.sqrt(ll * rr))
  const seam = Math.max(Math.abs(L[0] - L[L.length - 1]), Math.abs(R[0] - R[R.length - 1]))
  return { peak, rms, monoRms, monoRatio: monoRms / Math.max(1e-12, rms), correlation, seam }
}

export function stereoToAudioBuffer(ctx, [L, R]) {
  const buf = ctx.createBuffer(2, L.length, SR)
  buf.getChannelData(0).set(L)
  buf.getChannelData(1).set(R)
  return buf
}

export function synthVoiceStereo({
  hz, length, release = .28, velocity = .85, mode = 'heroic',
  slideSemitones = 0, vibrato = true, detuneCents = 6, seed = 1
}) {
  if (!voiceModes.includes(mode) || !(hz >= 40 && hz <= 4200) ||
      !(length > 0 && length <= 12) || !(velocity > 0 && velocity <= 1)) throw RangeError('voice')
  const total = Math.ceil((length + release) * SR)
  const L = new Float32Array(total), R = new Float32Array(total)
  const rand = rng(seed)

  const isPad = mode === 'pad', isBrass = mode === 'brass', isStrings = mode === 'strings'
  const isCelesta = mode === 'celesta', isHeroic = mode === 'heroic', isWoodwind = mode === 'woodwind'

  const attack = isPad ? .022 : isStrings ? .07 : isWoodwind ? .038 : isBrass ? .03 : isCelesta ? .003 : .02
  const fStart = isPad ? 320 : isBrass ? 420 : isWoodwind ? 900 : isStrings ? 1100 : isCelesta ? 7200 : 1200
  const fPeak = isPad ? 1120 : isBrass ? 4800 * (.65 + .45 * velocity) : isWoodwind ? 3400 * (.7 + .35 * velocity) :
    isStrings ? 3800 * (.7 + .35 * velocity) : isCelesta ? 9200 : 4600 * (.65 + .45 * velocity)
  const fSustain = isPad ? 760 : isBrass ? 2100 : isWoodwind ? 2300 : isStrings ? 2400 : isCelesta ? 2200 : 2100
  const q = isBrass ? 1.55 : isWoodwind ? 1.35 : isPad ? .78 : isHeroic ? 1.25 : .85

  const makeSvf = () => {
    let s1 = 0, s2 = 0
    const k = 1 / q
    return (x, fc) => {
      const g = Math.tan(Math.PI * Math.min(Math.max(fc, 40), SR * .43) / SR)
      const a1 = 1 / (1 + g * (g + k)), a2 = g * a1
      const v3 = x - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + g * a2 * v3
      s1 = 2 * v1 - s1; s2 = 2 * v2 - s2
      return v2
    }
  }
  const filtL = makeSvf(), filtR = makeSvf()
  const blep = (p, dt) => p < dt ? ((p /= dt), p + p - p * p - 1) : p > 1 - dt ? ((p = (p - 1) / dt), p * p + p + p + 1) : 0

  let pL = rand(), pR = rand(), pSub = rand(), brLp = 0
  const detL = 2 ** (-detuneCents / 1200), detR = 2 ** (detuneCents / 1200)

  for (let i = 0; i < total; i++) {
    const t = i / SR, off = Math.max(0, Math.min(1, (t - length) / release))
    const vibDepth = vibrato ? Math.max(0, Math.min(1, (t - .15) / .22)) * Math.sin(TAU * 5.4 * t) : 0
    const cents = slideSemitones * 100 * Math.exp(-t / .018) + (isBrass ? 10 : isHeroic ? 13 : isStrings ? 9 : 4) * vibDepth
    const f = hz * 2 ** (cents / 1200)
    const dtL = f * detL / SR, dtR = f * detR / SR, dtS = f / SR
    const w = rand() * 2 - 1
    brLp += .35 * (w - brLp)

    let yL = 0, yR = 0
    if (isCelesta) {
      const env = Math.exp(-t * 3.1), glint = Math.exp(-t * 28)
      yL = (Math.sin(TAU * pL) + .42 * Math.sin(TAU * 2 * pL) * Math.exp(-t * 5.5) + .18 * Math.sin(TAU * 3 * pL) * Math.exp(-t * 9) + .12 * Math.sin(TAU * 4 * pL) * glint) * env
      yR = (Math.sin(TAU * pR) + .42 * Math.sin(TAU * 2 * pR) * Math.exp(-t * 5.5) + .18 * Math.sin(TAU * 3 * pR) * Math.exp(-t * 9) + .12 * Math.sin(TAU * 4 * pR) * glint) * env
    } else if (isHeroic) {
      const sawL = 2 * pL - 1 - blep(pL, dtL), sawR = 2 * pR - 1 - blep(pR, dtR)
      const tri = 1 - 4 * Math.abs(((pSub + .25) % 1) - .5)
      const bellAttack = Math.sin(TAU * 2 * pSub) * Math.exp(-t * 26) * .28 * velocity
      const breath = (w - brLp) * Math.exp(-t * 22) * .14
      yL = .55 * sawL + .45 * tri + bellAttack + breath
      yR = .55 * sawR + .45 * tri + bellAttack - breath * .8
    } else if (isBrass) {
      const sawL = 2 * pL - 1 - blep(pL, dtL), sawR = 2 * pR - 1 - blep(pR, dtR)
      const sub = Math.sin(TAU * pSub * .5) * .25
      yL = .78 * sawL + .22 * sawR + sub
      yR = .78 * sawR + .22 * sawL + sub
    } else if (isPad) {
      const triL = 1 - 4 * Math.abs(((pL + .25) % 1) - .5), triR = 1 - 4 * Math.abs(((pR + .25) % 1) - .5)
      yL = .52 * triL + .48 * (Math.sin(TAU * pL) + .22 * Math.sin(TAU * 2 * pL))
      yR = .52 * triR + .48 * (Math.sin(TAU * pR) + .22 * Math.sin(TAU * 2 * pR))
    } else if (isWoodwind) {
      const sqL = (pL < .34 ? 1 : -1) + blep(pL, dtL) - blep((pL + .66) % 1, dtL)
      const sqR = (pR < .34 ? 1 : -1) + blep(pR, dtR) - blep((pR + .66) % 1, dtR)
      const core = Math.sin(TAU * pSub) * .55 + .28 * Math.sin(TAU * 3 * pSub)
      const reed = (w - brLp) * Math.exp(-t * 18) * .16
      yL = .46 * sqL + .54 * core + reed
      yR = .46 * sqR + .54 * core - reed * .8
    } else {
      const sawL = 2 * pL - 1 - blep(pL, dtL), sawR = 2 * pR - 1 - blep(pR, dtR)
      const core = Math.sin(TAU * pSub) * .35
      const bow = (w - brLp) * .05 * (1 + 1.8 * Math.exp(-t / .05))
      yL = .65 * sawL + core + bow
      yR = .65 * sawR + core - bow
    }

    pL = (pL + dtL) % 1; pR = (pR + dtR) % 1; pSub = (pSub + dtS) % 1
    const fEnv = t < attack ? fStart + (fPeak - fStart) * (t / attack) :
      fSustain + (fPeak - fSustain) * Math.exp(-(t - attack) / (isBrass ? .16 : isPad ? .85 : .22))
    const env = Math.min(1, t / attack) * (1 - off) ** 2 * velocity
    L[i] = filtL(yL, fEnv) * env
    R[i] = filtR(yR, fEnv) * env
  }
  L[total - 1] = 0; R[total - 1] = 0
  return [L, R]
}

// Group-delay-compensated Karplus-Strong harp (loop gain strictly < 1.0 across all pitches).
export function pluckHarp(hz, seconds = .45, velocity = .8, seed = 31) {
  if (!(hz >= 80 && hz <= 3500) || !(seconds > .05 && seconds <= 6) || !(velocity > 0 && velocity <= 1)) {
    throw RangeError('harp')
  }
  const frames = Math.ceil(seconds * SR), out = new Float32Array(frames), rand = rng(seed)
  const delay = SR / hz - .5, n = Math.max(4, Math.floor(delay)), frac = delay - n
  const ks = new Float32Array(frames)
  let excLp = 0
  for (let i = 0; i < n + 1; i++) { excLp += .42 * ((rand() * 2 - 1) - excLp); ks[i] = excLp }
  const pick = Math.max(1, Math.round(n * .21))
  for (let i = n; i >= pick; i--) ks[i] -= ks[i - pick] * .55
  const damp = Math.min(.994, .986 + .006 * velocity)
  let prev = 0
  for (let i = 0; i < frames; i++) {
    const t = i / SR
    let s
    if (i <= n) s = ks[i]
    else {
      const delayed = ks[i - n] * (1 - frac) + ks[i - n - 1] * frac
      s = .5 * (delayed + prev) * damp
      prev = delayed
      ks[i] = s
    }
    const body = (Math.sin(TAU * hz * t) + .24 * Math.sin(TAU * 2 * hz * t) * Math.exp(-t * 9)) * Math.exp(-t * 6.5)
    out[i] = (.72 * s + .34 * body) * velocity * Math.min(1, t / .0025) * Math.min(1, (frames - 1 - i) / (.04 * SR))
  }
  out[frames - 1] = 0
  return out
}
