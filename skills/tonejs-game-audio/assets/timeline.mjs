// Causal Event Timeline Engine (v0.14.0, 44.1 kHz stereo).
// Schedules multi-stage procedural SFX with negative anticipation timestamps (at < 0)
// and causal state/intensity propagation between upstream and downstream events.

import { SR, createStereo, mixMonoPan, meterStereo } from './stereo.mjs'

export function validateTimeline(timeline) {
  if (!timeline || typeof timeline !== 'object') throw RangeError('timeline must be an object')
  if (!Array.isArray(timeline.events) || !timeline.events.length) {
    throw RangeError('timeline.events must be a non-empty array')
  }
  const ids = new Set()
  for (let i = 0; i < timeline.events.length; i++) {
    const ev = timeline.events[i]
    if (!ev || typeof ev !== 'object') throw RangeError('event[' + i + ']')
    if (!Number.isFinite(ev.at)) throw RangeError('event.at[' + i + ']')
    if (typeof ev.source !== 'string' && typeof ev.source !== 'function') {
      throw RangeError('event.source[' + i + ']')
    }
    if (ev.id !== undefined) {
      if (typeof ev.id !== 'string' || !ev.id) throw RangeError('event.id[' + i + ']')
      if (ids.has(ev.id)) throw RangeError('duplicate event.id: ' + ev.id)
      ids.add(ev.id)
    }
    if (ev.intensity !== undefined && (!Number.isFinite(ev.intensity) || ev.intensity < 0 || ev.intensity > 4)) {
      throw RangeError('event.intensity[' + i + ']')
    }
    if (ev.transfer !== undefined && (!Number.isFinite(ev.transfer) || ev.transfer < 0 || ev.transfer > 4)) {
      throw RangeError('event.transfer[' + i + ']')
    }
    if (ev.gain !== undefined && (!Number.isFinite(ev.gain) || ev.gain < 0 || ev.gain > 8)) {
      throw RangeError('event.gain[' + i + ']')
    }
    if (ev.pan !== undefined && (!Number.isFinite(ev.pan) || ev.pan < -1 || ev.pan > 1)) {
      throw RangeError('event.pan[' + i + ']')
    }
  }
  for (const ev of timeline.events) {
    if (ev.from !== undefined && !ids.has(ev.from)) {
      throw RangeError('unknown causal parent event.from: ' + ev.from)
    }
  }
  return timeline
}

// Normalizes timestamps (shifting negative anticipation to >= 0) and resolves causal order.
export function resolveTimeline(timeline, initialState = {}) {
  validateTimeline(timeline)
  let minAt = Infinity
  for (const ev of timeline.events) {
    if (ev.at < minAt) minAt = ev.at
  }
  const anchorOffsetSec = minAt < 0 ? -minAt : 0

  const indexed = timeline.events.map((ev, index) => ({
    ...ev,
    _index: index,
    shiftedAt: ev.at + anchorOffsetSec
  }))

  // Chronological order with stable tie-breaking; ensure causal parent precedes child if same timestamp.
  indexed.sort((a, b) => (a.shiftedAt - b.shiftedAt) || (a._index - b._index))

  // Detect any cyclic or backward causal dependency (child before parent).
  const seen = new Set()
  for (const ev of indexed) {
    if (ev.from && !seen.has(ev.from)) {
      throw RangeError(`causal parent "${ev.from}" must occur at or before child "${ev.id ?? ev.source}"`)
    }
    if (ev.id) seen.add(ev.id)
  }

  return {
    anchorOffsetSec,
    events: indexed,
    initialState: { ...initialState }
  }
}

function mixStereoAt(dst, src, atSec, gain = 1, pan = 0) {
  const start = Math.max(0, Math.round(atSec * SR))
  const len = Math.min(dst[0].length - start, src[0].length)
  if (len <= 0) return
  // Subtle stereo balance shift when pan != 0 while preserving original stereo image.
  const gL = gain * (pan > 0 ? (1 - .45 * pan) : 1)
  const gR = gain * (pan < 0 ? (1 + .45 * pan) : 1)
  for (let i = 0; i < len; i++) {
    dst[0][start + i] += src[0][i] * gL
    dst[1][start + i] += src[1][i] * gR
  }
}

export function renderTimeline(timeline, registry = {}, options = {}) {
  const o = {
    seed: 101,
    intensity: 1.0,
    scale: 1.0,
    durationSec: null,
    tailPadSec: .08,
    inspect: false,
    initialState: {},
    ...options
  }
  if (!Number.isInteger(o.seed) || o.seed < 0) throw RangeError('seed')
  if (!Number.isFinite(o.intensity) || o.intensity < 0 || o.intensity > 4) throw RangeError('intensity')
  if (!Number.isFinite(o.scale) || o.scale <= 0 || o.scale > 10) throw RangeError('scale')

  const resolved = resolveTimeline(timeline, {
    globalIntensity: o.intensity,
    scale: o.scale,
    energy: o.intensity,
    ...o.initialState
  })

  const state = { ...resolved.initialState }
  const upstreamMap = new Map()
  const rendered = []
  let maxEndFrames = Math.ceil((resolved.anchorOffsetSec + .1) * SR)

  for (let k = 0; k < resolved.events.length; k++) {
    const ev = resolved.events[k]
    const upstream = ev.from ? upstreamMap.get(ev.from) : null
    const baseIntensity = ev.intensity ?? 1.0
    const transfer = ev.transfer ?? 1.0
    const propagated = upstream
      ? upstream.effectiveIntensity * transfer * baseIntensity
      : baseIntensity * o.intensity
    const effectiveIntensity = Math.max(0, Math.min(4, propagated))

    // Optional causal parameter hook: lets upstream state reshape downstream params.
    let params = { ...(ev.params ?? {}) }
    if (typeof ev.propagate === 'function') {
      const next = ev.propagate({ state, upstream, event: ev, intensity: effectiveIntensity, params })
      if (next && typeof next === 'object') params = { ...params, ...next }
    }

    const fn = typeof ev.source === 'function' ? ev.source : registry[ev.source]
    if (typeof fn !== 'function') {
      throw RangeError('missing timeline source handler: ' + ev.source)
    }

    const evSeed = o.seed + k * 31 + 7
    const result = fn({
      intensity: effectiveIntensity,
      scale: o.scale,
      state,
      upstream,
      event: ev,
      params,
      seed: evSeed
    })

    let audio = result
    let statePatch = null
    if (result && !Array.isArray(result) && !(result instanceof Float32Array) && result.audio) {
      audio = result.audio
      statePatch = result.state ?? null
    }
    if (statePatch && typeof statePatch === 'object') Object.assign(state, statePatch)

    const isStereo = Array.isArray(audio) && audio.length === 2
    const frames = isStereo ? audio[0].length : (audio instanceof Float32Array ? audio.length : 0)
    if (!frames) throw RangeError('timeline source returned empty audio: ' + ev.source)

    const startFrame = Math.round(ev.shiftedAt * SR)
    if (startFrame + frames > maxEndFrames) maxEndFrames = startFrame + frames

    const record = {
      id: ev.id ?? null,
      source: typeof ev.source === 'string' ? ev.source : 'inline',
      at: ev.at,
      shiftedAt: ev.shiftedAt,
      from: ev.from ?? null,
      effectiveIntensity,
      gain: ev.gain ?? 1.0,
      pan: ev.pan ?? 0,
      frames,
      isStereo,
      audio
    }
    if (ev.id) upstreamMap.set(ev.id, record)
    rendered.push(record)
  }

  const totalFrames = o.durationSec !== null
    ? Math.max(64, Math.ceil(o.durationSec * SR))
    : Math.max(64, maxEndFrames + Math.round(o.tailPadSec * SR))
  const stereo = createStereo(totalFrames)
  const trace = []

  for (const r of rendered) {
    if (r.isStereo) mixStereoAt(stereo, r.audio, r.shiftedAt, r.gain, r.pan)
    else mixMonoPan(stereo, r.audio, r.shiftedAt, r.gain, r.pan)

    if (o.inspect) {
      const m = r.isStereo ? meterStereo(r.audio) : meterStereo([r.audio, r.audio])
      trace.push({
        id: r.id,
        source: r.source,
        at: +r.at.toFixed(4),
        shiftedAt: +r.shiftedAt.toFixed(4),
        from: r.from,
        intensity: +r.effectiveIntensity.toFixed(3),
        durMs: Math.round((r.frames / SR) * 1000),
        peak: +m.peak.toFixed(4)
      })
    }
  }

  stereo[0][0] = 0; stereo[1][0] = 0
  stereo[0][totalFrames - 1] = 0; stereo[1][totalFrames - 1] = 0

  return {
    stereo,
    anchorOffsetSec: resolved.anchorOffsetSec,
    durationSec: totalFrames / SR,
    state,
    trace
  }
}

// Pipeline.mjs integration handler (can act as 'excitation' or 'structure' layer).
export function timelineLayer({ stereo, params = {}, recipe }) {
  if (!params.timeline) throw RangeError('timelineLayer requires params.timeline')
  const res = renderTimeline(params.timeline, params.registry ?? {}, {
    seed: params.seed ?? recipe?.seed ?? 101,
    intensity: params.intensity ?? 1.0,
    scale: params.scale ?? 1.0,
    durationSec: params.durationSec ?? (stereo[0].length / SR),
    initialState: params.initialState ?? {}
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
