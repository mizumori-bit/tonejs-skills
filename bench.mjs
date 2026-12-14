// Footprint, generation time and memory benchmark for tonejs-skills (v0.10.0).
// Compares procedural code/recipe footprint against uncompressed WAV and 96 kbps OGG/Opus estimates.

import { readdirSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { performance } from 'node:perf_hooks'
import { materialSound } from './skills/tonejs-game-audio/assets/materials.mjs'
import { contact, landingDefaults } from './skills/tonejs-game-audio/assets/contact.mjs'
import { metal } from './skills/tonejs-game-audio/assets/metal.mjs'
import { synthVoiceStereo, pluckHarp, applyOneShotReverb, finalizeStereoSe } from './skills/tonejs-game-audio/assets/stereo.mjs'
import { createPipeline } from './skills/tonejs-game-audio/assets/pipeline.mjs'
import { transientLayer } from './skills/tonejs-game-audio/assets/transient.mjs'
import { modalLayer } from './skills/tonejs-game-audio/assets/modal.mjs'
import { residualLayer } from './skills/tonejs-game-audio/assets/residual.mjs'
import { synthesizeMechanical } from './skills/tonejs-game-audio/assets/mechanical.mjs'
import { synthesizeFriction } from './skills/tonejs-game-audio/assets/friction.mjs'
import { synthesizeFluid } from './skills/tonejs-game-audio/assets/fluid.mjs'
import { synthesizeLargeScale } from './skills/tonejs-game-audio/assets/scale.mjs'

const assetsDir = new URL('./skills/tonejs-game-audio/assets/', import.meta.url)
const files = readdirSync(assetsDir).filter(f => f.endsWith('.mjs')).sort()

let coreRaw = 0, coreGz = 0, catalogRaw = 0, catalogGz = 0
const moduleRows = []
for (const file of files) {
  const buf = readFileSync(new URL(file, assetsDir))
  const gz = gzipSync(buf, { level: 9 }).length
  const isCatalog = file === 'palette.mjs'
  if (isCatalog) { catalogRaw += buf.length; catalogGz += gz }
  else { coreRaw += buf.length; coreGz += gz }
  moduleRows.push({ file, rawKB: +(buf.length / 1024).toFixed(2), gzipKB: +(gz / 1024).toFixed(2) })
}

const presets = [
  { name: 'material:brass_drop', recipe: { material: 'brass', motion: 'drop', size: .55, force: .5, seed: 3 }, run: () => materialSound({ material: 'brass', motion: 'drop', size: .55, force: .5, seed: 3 }) },
  { name: 'contact:mech_landing', recipe: landingDefaults, run: () => contact(landingDefaults) },
  { name: 'metal:clasp', recipe: { kind: 'clasp', seed: 7 }, run: () => metal({ kind: 'clasp', seed: 7 }) },
  { name: 'stereo:harp_reverb', recipe: { hz: 523.25, sec: .55, room: 'open' }, run: () => {
    const h = pluckHarp(523.25, .55, .85, 31)
    return finalizeStereoSe(applyOneShotReverb([h, h.slice()], 'open', .35, .45))
  }},
  { name: 'stereo:brass_note', recipe: { hz: 440, length: .6, mode: 'brass' }, run: () => synthVoiceStereo({ hz: 440, length: .6, mode: 'brass', seed: 9 }) },
  { name: 'v011:steel_on_stone', recipe: { id: 'steel-stone', durationSec: .95, seed: 7, layers: { transient: { velocity: .85, hardness: .9 }, resonator: { striker: { material: 'steel', shape: 'bar', lengthM: .24, thicknessM: .009 }, target: { material: 'concrete', shape: 'plate', lengthM: .9, thicknessM: .06 }, coupling: .24 }, residual: { preset: 'stone_grit', gain: .48 } } }, run: () => {
    const p = createPipeline({ transient: transientLayer, resonator: modalLayer, residual: residualLayer, propagation: ({ stereo }) => applyOneShotReverb(stereo, 'open', .32, .35), mixing: ({ stereo }) => finalizeStereoSe(stereo, { targetPeak: .68, maxRms: .15 }) })
    return p.render({ id: 'steel-stone', durationSec: .95, seed: 7, layers: {
      transient: { velocity: .85, hardness: .9, roughness: .42, microHits: 4, gain: .82 },
      resonator: { striker: { material: 'steel', shape: 'bar', lengthM: .24, thicknessM: .009 }, target: { material: 'concrete', shape: 'plate', lengthM: .9, thicknessM: .06 }, coupling: .24 },
      residual: { preset: 'stone_grit', durationSec: .55, gain: .48, stereoWidth: .65 },
      propagation: {}, mixing: {}
    }}).stereo
  }},
  { name: 'v012:servo_spinup', recipe: { mechanism: 'servo', rpm: 1800, load: .72, torque: .65, durationSec: 1.2 }, run: () => synthesizeMechanical({
    mechanism: 'servo', rpm: 400, load: .55, torque: .65, size: 1.1, mass: 35, damping: .3, clearance: .14, wear: .18, durationSec: 1.2,
    curve: (_t, u) => ({ rpm: 400 + 2600 * Math.sin(Math.PI * u), acceleration: Math.cos(Math.PI * u) })
  })},
  { name: 'v013:rubber_skid', recipe: { object: 'rubber', surface: 'asphalt', motion: 'skid', speed: .85, pressure: .8, durationSec: 1.1 }, run: () => synthesizeFriction({ object: 'rubber', surface: 'asphalt', motion: 'skid', speed: .85, pressure: .8, durationSec: 1.1, seed: 17 }) },
  { name: 'v013:water_stream', recipe: { type: 'water_flow', intensity: .72, size: 1.0, durationSec: 1.5 }, run: () => synthesizeFluid({ type: 'water_flow', intensity: .72, size: 1.0, durationSec: 1.5, seed: 23 }) },
  { name: 'v014:mech_landing', recipe: { type: 'mech_landing', intensity: .9, scale: 1.0, room: 'open' }, run: () => synthesizeLargeScale({ type: 'mech_landing', intensity: .9, scale: 1.0, room: 'open', seed: 101 }).stereo }
]

const benchRows = []
let totalDurationSec = 0
let totalPcmBytes = 0
let totalRecipeBytes = 0

for (const p of presets) {
  const recipeBytes = Buffer.byteLength(JSON.stringify(p.recipe), 'utf8')
  const t0 = performance.now()
  const out = p.run()
  const genMs = performance.now() - t0
  const isStereo = Array.isArray(out)
  const frames = isStereo ? out[0].length : out.length
  const channels = isStereo ? 2 : 1
  const durSec = frames / 44100
  const pcmBytes = frames * channels * 4
  const wav16Bytes = frames * channels * 2 + 44
  const ogg96Bytes = Math.round(durSec * (96000 / 8)) // 96 kbps compressed estimate

  totalDurationSec += durSec
  totalPcmBytes += pcmBytes
  totalRecipeBytes += recipeBytes

  benchRows.push({
    preset: p.name,
    recipeB: recipeBytes,
    genMs: +genMs.toFixed(2),
    durMs: Math.round(durSec * 1000),
    pcmKB: +(pcmBytes / 1024).toFixed(1),
    wav16KB: +(wav16Bytes / 1024).toFixed(1),
    ogg96KB: +(ogg96Bytes / 1024).toFixed(1)
  })
}

const pkgVersion = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version
console.log(`=== tonejs-skills v${pkgVersion} Footprint & Generation Benchmark ===\n`)
console.log(`Core DSP modules (${files.length - 1} files, excl. palette.mjs): ${(coreRaw / 1024).toFixed(1)} KB raw / ${(coreGz / 1024).toFixed(1)} KB gzip`)
console.log(`Optional palette.mjs (303 CC0 presets)           : ${(catalogRaw / 1024).toFixed(1)} KB raw / ${(catalogGz / 1024).toFixed(1)} KB gzip`)
console.log('\n--- Per-Preset Synthesis Metrics ---')
console.table(benchRows)
console.log(`Total ${benchRows.length} presets: recipes = ${totalRecipeBytes} B | PCM RAM = ${(totalPcmBytes / 1024).toFixed(1)} KB | Total audio = ${totalDurationSec.toFixed(2)} s`)
console.log(`Equivalent 16-bit WAV = ${(benchRows.reduce((a, r) => a + r.wav16KB, 0)).toFixed(1)} KB | Estimated 96kbps OGG = ${(benchRows.reduce((a, r) => a + r.ogg96KB, 0)).toFixed(1)} KB`)
