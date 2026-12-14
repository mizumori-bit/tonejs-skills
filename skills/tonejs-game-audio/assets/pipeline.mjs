// Common 9-layer procedural audio architecture (v0.10.0).
// Layers are decoupled and optional: a recipe activates only what it needs,
// and any layer can be bypassed or profiled for A/B inspection.

import { rng } from './synth.mjs'
import { SR, createStereo, meterStereo, finalizeStereoSe } from './stereo.mjs'

export const LAYERS = Object.freeze([
  'excitation',
  'resonator',
  'transient',
  'residual',
  'structure',
  'radiation',
  'propagation',
  'perception',
  'mixing'
])

function ensureStereo(buf) {
  if (Array.isArray(buf) && buf.length === 2 && buf[0] instanceof Float32Array && buf[1] instanceof Float32Array) {
    return buf
  }
  if (buf instanceof Float32Array) {
    return [buf.slice(), buf.slice()]
  }
  throw RangeError('stage must return Float32Array or [Float32Array, Float32Array]')
}

export function validateRecipe(recipe) {
  if (!recipe || typeof recipe !== 'object') throw RangeError('recipe must be an object')
  if (!recipe.id || typeof recipe.id !== 'string') throw RangeError('recipe.id')
  const dur = recipe.durationSec ?? 1
  if (!Number.isFinite(dur) || dur <= 0 || dur > 60) throw RangeError('recipe.durationSec')
  const seed = recipe.seed ?? 0
  if (!Number.isInteger(seed) || seed < 0) throw RangeError('recipe.seed')
  if (!recipe.layers || typeof recipe.layers !== 'object') throw RangeError('recipe.layers')
  for (const key of Object.keys(recipe.layers)) {
    if (!LAYERS.includes(key)) throw RangeError('unknown layer: ' + key)
  }
  return true
}

// Create a reusable layered synthesis pipeline from a map of layer handlers.
// Each handler receives ({ stereo, params, state, sampleRate, rand, recipe })
// and returns either a modified stereo pair [L, R] or mono Float32Array.
export function createPipeline(registry = {}) {
  for (const key of Object.keys(registry)) {
    if (!LAYERS.includes(key)) throw RangeError('unknown layer handler: ' + key)
    if (typeof registry[key] !== 'function') throw RangeError('handler must be a function: ' + key)
  }

  function render(recipe, {
    bypass = [],
    only = null,
    inspect = false,
    finalize = null,
    sampleRate = SR
  } = {}) {
    validateRecipe(recipe)
    const bypassSet = new Set(bypass)
    if (only !== null && !LAYERS.includes(only)) throw RangeError('unknown only layer: ' + only)

    const frames = Math.max(1, Math.ceil((recipe.durationSec ?? 1) * sampleRate))
    let stereo = createStereo(frames)
    const state = { events: [], metadata: {} }
    const trace = []
    const seed = recipe.seed ?? 0

    for (let idx = 0; idx < LAYERS.length; idx++) {
      const layerName = LAYERS[idx]
      const params = recipe.layers[layerName]
      if (!params || bypassSet.has(layerName)) continue
      if (only !== null && layerName !== only) continue

      const handler = typeof params === 'function' ? params : registry[layerName]
      if (!handler) throw RangeError('missing handler for layer: ' + layerName)

      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
      const rand = rng(seed * 997 + idx * 37 + 13)
      const next = handler({
        stereo,
        params: typeof params === 'function' ? {} : params,
        state,
        sampleRate,
        rand,
        recipe
      })
      if (next !== undefined) stereo = ensureStereo(next)
      if (inspect) {
        const dt = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0
        trace.push({ layer: layerName, ms: +dt.toFixed(3), ...meterStereo(stereo) })
      }
    }

    if (finalize) {
      stereo = finalizeStereoSe(stereo, finalize)
    }

    return {
      stereo,
      metrics: meterStereo(stereo),
      trace,
      state
    }
  }

  return { render, layers: LAYERS }
}
