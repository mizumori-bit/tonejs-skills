// Structured acoustic constants library for procedural game audio (v0.10.0).
// Every entry explicitly declares its provenance so empirical/artistic values
// are never mistaken for measured physical constants.

export const PROVENANCE = Object.freeze([
  'MEASURED',
  'THEORETICAL',
  'DERIVED',
  'EMPIRICAL',
  'ARTISTIC'
])

function entry(id, category, value, unit, range, provenance, source, confidence, conditions = {}, validation = '') {
  return Object.freeze({ id, category, value, unit, range, provenance, conditions, source, confidence, validation })
}

export const acousticConstants = Object.freeze([
  // --- Air & Propagation ---
  entry('air.speed_of_sound_20c', 'propagation', 343.2, 'm/s', [300, 380], 'THEORETICAL',
    'Ideal gas acoustics c = sqrt(gamma * R * T / M) at 20 C dry air', 'high', { tempC: 20, rh: 0 },
    'Matches standard textbook value 343.2 m/s within 0.1%'),
  entry('air.density_20c', 'propagation', 1.204, 'kg/m^3', [0.8, 1.5], 'MEASURED',
    'Standard dry air density at 20 C, 101.325 kPa', 'high', { tempC: 20, pressureKPa: 101.325 }),
  entry('air.impedance_20c', 'propagation', 413.3, 'Pa*s/m', [350, 460], 'DERIVED',
    'Z0 = rho * c = 1.204 * 343.2', 'high', { tempC: 20 }),
  entry('air.absorption_octaves_20c_50rh', 'propagation',
    Object.freeze([0.04, 0.11, 0.28, 0.50, 0.99, 2.28, 6.22, 20.2]),
    'dB/100m', [0, 60], 'THEORETICAL',
    'ISO 9613-1 reference attenuation at 125,250,500,1k,2k,4k,8k,16k Hz (20 C, 50% RH)', 'high',
    { tempC: 20, rh: 50, bandsHz: [125, 250, 500, 1000, 2000, 4000, 8000, 16000] }),

  // --- Material Acoustic Properties (Density, Wave Speed, Internal Loss Factor) ---
  entry('material.steel.loss_factor', 'material', 0.0004, 'eta', [0.0001, 0.002], 'MEASURED',
    'Literature structural steel internal damping range (Cremer/Heckl)', 'medium', { form: 'bulk_plate' }),
  entry('material.steel.wave_speed', 'material', 5100, 'm/s', [4800, 5950], 'MEASURED',
    'Longitudinal bar wave speed in carbon steel', 'high', { mode: 'longitudinal_bar' }),
  entry('material.steel.impedance', 'material', 45.6e6, 'Pa*s/m', [40e6, 48e6], 'DERIVED',
    'rho(7850) * c_p(5810) approximate bulk steel acoustic impedance', 'high'),

  entry('material.aluminum.loss_factor', 'material', 0.0005, 'eta', [0.0001, 0.003], 'MEASURED',
    'Literature aluminum alloy internal damping range', 'medium'),
  entry('material.aluminum.wave_speed', 'material', 5000, 'm/s', [4900, 6420], 'MEASURED',
    'Longitudinal bar wave speed in aluminum', 'high'),

  entry('material.brass.loss_factor', 'material', 0.0006, 'eta', [0.0002, 0.003], 'MEASURED',
    'Literature brass alloy internal damping range', 'medium'),
  entry('material.brass.wave_speed', 'material', 3500, 'm/s', [3400, 4700], 'MEASURED',
    'Longitudinal bar wave speed in brass', 'high'),

  entry('material.glass.loss_factor', 'material', 0.0012, 'eta', [0.0005, 0.004], 'MEASURED',
    'Soda-lime glass internal loss factor range', 'medium'),
  entry('material.glass.wave_speed', 'material', 5200, 'm/s', [4800, 5700], 'MEASURED',
    'Longitudinal bar wave speed in soda-lime glass', 'high'),

  entry('material.wood_hard.loss_factor', 'material', 0.010, 'eta', [0.006, 0.025], 'MEASURED',
    'Seasoned hardwood (oak/maple) internal loss factor along grain', 'medium', { grain: 'along' }),
  entry('material.wood_hard.wave_speed', 'material', 3850, 'm/s', [3000, 4600], 'MEASURED',
    'Longitudinal wave speed along hardwood grain', 'medium', { grain: 'along' }),

  entry('material.concrete.loss_factor', 'material', 0.015, 'eta', [0.008, 0.035], 'MEASURED',
    'Poured concrete structural internal damping range', 'medium'),
  entry('material.concrete.wave_speed', 'material', 3400, 'm/s', [3000, 4000], 'MEASURED',
    'Longitudinal wave speed in cured concrete', 'medium'),

  entry('material.plastic_abs.loss_factor', 'material', 0.025, 'eta', [0.012, 0.06], 'MEASURED',
    'Rigid polymer (ABS/acrylic) internal loss factor range', 'medium'),
  entry('material.rubber.loss_factor', 'material', 0.18, 'eta', [0.08, 0.45], 'MEASURED',
    'Vulcanized elastomer internal loss factor range', 'medium'),

  // --- Modal Ratios (Euler-Bernoulli Beam & Plate Theory) ---
  entry('modal.bar_free_free', 'modal', Object.freeze([1, 2.756, 5.404, 8.933, 13.344]),
    'ratio', [1, 20], 'THEORETICAL',
    'Euler-Bernoulli free-free uniform bar transverse bending eigenvalues', 'high'),
  entry('modal.bar_clamped_free', 'modal', Object.freeze([1, 6.267, 17.548, 34.387, 56.843]),
    'ratio', [1, 60], 'THEORETICAL',
    'Euler-Bernoulli cantilever (clamped-free) transverse bending eigenvalues', 'high'),
  entry('modal.bar_pinned_pinned', 'modal', Object.freeze([1, 4, 9, 16, 25]),
    'ratio', [1, 30], 'THEORETICAL',
    'Euler-Bernoulli simply supported beam eigenvalues (n^2)', 'high'),
  entry('modal.membrane_circular', 'modal', Object.freeze([1, 1.593, 2.136, 2.295, 2.653, 2.917]),
    'ratio', [1, 5], 'THEORETICAL',
    'Circular clamped membrane Bessel function J_m zeros normalized to J_0,1', 'high'),

  // --- Friction & Contact ---
  entry('friction.steel_steel_dry', 'friction', 0.57, 'mu_k', [0.42, 0.78], 'MEASURED',
    'Dry sliding kinetic friction coefficient (clean mild steel on steel)', 'medium'),
  entry('friction.rubber_asphalt_dry', 'friction', 0.85, 'mu_k', [0.65, 1.05], 'MEASURED',
    'Dry rubber on asphalt kinetic friction range', 'medium'),
  entry('friction.wood_wood_dry', 'friction', 0.32, 'mu_k', [0.20, 0.50], 'MEASURED',
    'Dry wood on wood kinetic friction range', 'medium'),
  entry('contact.restitution_game_steel', 'contact', 0.57, 'e', [0.35, 0.75], 'ARTISTIC',
    'Game-scale bounce timing coefficient used in contact.mjs/materials.mjs', 'medium'),

  // --- Fluid & Aeroacoustics ---
  entry('fluid.minnaert_constant_1atm', 'fluid', 3.26, 'Hz*m', [3.2, 3.35], 'THEORETICAL',
    'Minnaert air bubble resonance f*R = (1/(2*pi))*sqrt(3*gamma*P0/rho) in water at 1 atm', 'high',
    { pressureAtm: 1, medium: 'water' }),
  entry('fluid.strouhal_cylinder', 'fluid', 0.20, 'St', [0.18, 0.22], 'MEASURED',
    'Aeolian tone / vortex shedding Strouhal number for cylinders (Re 300..1e5)', 'high',
    { geometry: 'cylinder' }),

  // --- Room Acoustics & Surface Absorption ---
  entry('room.sabine_constant_20c', 'room', 0.161, 's/m', [0.155, 0.166], 'THEORETICAL',
    'Sabine RT60 = 0.161 * V / A at 20 C', 'high', { tempC: 20 }),
  entry('room.alpha_concrete_1khz', 'room', 0.02, 'alpha', [0.01, 0.04], 'MEASURED',
    'Smooth unpainted concrete random-incidence absorption coefficient near 1 kHz', 'high'),
  entry('room.alpha_wood_panel_1khz', 'room', 0.07, 'alpha', [0.04, 0.12], 'MEASURED',
    'Wood paneling absorption coefficient near 1 kHz', 'medium'),
  entry('room.alpha_carpet_1khz', 'room', 0.35, 'alpha', [0.20, 0.55], 'MEASURED',
    'Heavy carpet absorption coefficient near 1 kHz', 'medium'),
  entry('room.rt60_small_room', 'room', 0.35, 's', [0.20, 0.55], 'EMPIRICAL',
    'Typical furnished small room mid-band RT60 target', 'medium'),
  entry('room.rt60_warehouse', 'room', 1.85, 's', [1.20, 2.80], 'EMPIRICAL',
    'Typical industrial warehouse mid-band RT60 target', 'medium'),
  entry('room.rt60_hangar', 'room', 3.40, 's', [2.40, 5.20], 'EMPIRICAL',
    'Large metallic aircraft/mech hangar mid-band RT60 target', 'medium'),

  // --- Octave-Band Architectural & Outdoor Surface Absorption (125..4000 Hz, ISO 354 / ASTM C423) ---
  entry('surface.absorption.concrete_smooth', 'surface', Object.freeze([0.01, 0.01, 0.02, 0.02, 0.02, 0.05]),
    'alpha', [0, 1], 'MEASURED',
    'Smooth unpainted concrete octave-band absorption (125,250,500,1k,2k,4k Hz; ISO 354 / ASTM C423)', 'high',
    { bandsHz: [125, 250, 500, 1000, 2000, 4000] }),
  entry('surface.absorption.brick_unglazed', 'surface', Object.freeze([0.03, 0.03, 0.03, 0.04, 0.05, 0.07]),
    'alpha', [0, 1], 'MEASURED',
    'Unglazed smooth brick octave-band absorption (125..4000 Hz; ISO 354 / ASTM C423)', 'high',
    { bandsHz: [125, 250, 500, 1000, 2000, 4000] }),
  entry('surface.absorption.wood_floor', 'surface', Object.freeze([0.15, 0.11, 0.10, 0.07, 0.06, 0.07]),
    'alpha', [0, 1], 'MEASURED',
    'Hardwood floor on joists octave-band absorption (125..4000 Hz; architectural acoustics tables)', 'high',
    { bandsHz: [125, 250, 500, 1000, 2000, 4000] }),
  entry('surface.absorption.wood_plywood', 'surface', Object.freeze([0.60, 0.30, 0.10, 0.10, 0.10, 0.10]),
    'alpha', [0, 1], 'MEASURED',
    'Thin plywood paneling (~1 cm on studs) resonant low-band absorption (125..4000 Hz)', 'medium',
    { bandsHz: [125, 250, 500, 1000, 2000, 4000] }),
  entry('surface.absorption.glass_plate', 'surface', Object.freeze([0.20, 0.06, 0.04, 0.03, 0.02, 0.02]),
    'alpha', [0, 1], 'MEASURED',
    'Heavy plate glass octave-band absorption (125..4000 Hz)', 'high',
    { bandsHz: [125, 250, 500, 1000, 2000, 4000] }),
  entry('surface.absorption.carpet_heavy', 'surface', Object.freeze([0.08, 0.24, 0.57, 0.69, 0.71, 0.73]),
    'alpha', [0, 1], 'MEASURED',
    'Heavy carpet on foam/felt backing octave-band absorption (125..4000 Hz; ISO 354 / ASTM C423)', 'high',
    { bandsHz: [125, 250, 500, 1000, 2000, 4000] }),
  entry('surface.absorption.water', 'surface', Object.freeze([0.01, 0.01, 0.01, 0.01, 0.02, 0.02]),
    'alpha', [0, 1], 'MEASURED',
    'Calm water surface random-incidence absorption (125..4000 Hz)', 'high',
    { bandsHz: [125, 250, 500, 1000, 2000, 4000] }),
  entry('surface.absorption.snow_fresh', 'surface', Object.freeze([0.45, 0.75, 0.90, 0.95, 0.95, 0.95]),
    'alpha', [0, 1], 'MEASURED',
    'Freshly fallen snow (~10 cm) porous absorption (125..4000 Hz)', 'medium',
    { bandsHz: [125, 250, 500, 1000, 2000, 4000] }),

  // --- Literature-Calibrated Procedural Fluid & Fracture Bands (Farnell Designing Sound / SDT) ---
  entry('fluid.wind_resonance_hz', 'fluid', Object.freeze([120, 760]), 'Hz', [60, 1200], 'EMPIRICAL',
    'Andy Farnell Designing Sound: high-Q outdoor wind howling/moaning resonant sweep band (avoids 1-4 kHz blower hiss)', 'high'),
  entry('fluid.wind_resonance_q', 'fluid', Object.freeze([5.0, 11.0]), 'Q', [2, 20], 'EMPIRICAL',
    'Andy Farnell Designing Sound: resonant filter Q range for outdoor wind gusts', 'high'),
  entry('fluid.fire_lapping_hz', 'fluid', Object.freeze([30, 115]), 'Hz', [20, 200], 'EMPIRICAL',
    'Andy Farnell Designing Sound: low-frequency intermittent flame lapping band', 'high'),
  entry('fluid.fire_crackle_hz', 'fluid', Object.freeze([2800, 8800]), 'Hz', [1500, 14000], 'EMPIRICAL',
    'Andy Farnell Designing Sound: high-Q crisp wood-fiber snapping/crackle band', 'high'),
  entry('fluid.wave_period_sec', 'fluid', 6.5, 's', [4.0, 12.0], 'EMPIRICAL',
    'Typical coastal breaking wave period (swell -> crest -> receding wash)', 'high'),
  entry('fracture.powerlaw_exponent', 'contact', 1.65, 'alpha', [1.2, 2.4], 'THEORETICAL',
    'Sethna / SDT crumpling & fracture acoustic burst energy power-law distribution exponent', 'medium'),
  entry('fluid.jet_strouhal_peak', 'fluid', 0.20, 'St', [0.15, 0.30], 'MEASURED',
    'Tam / Viswanathan circular exhaust jet peak mixing noise Strouhal number St = f*D/U', 'high'),
  entry('fluid.jet_lss_band_hz', 'fluid', Object.freeze([120, 480]), 'Hz', [60, 900], 'EMPIRICAL',
    'Tam large-scale turbulence structure (LSS) low-mid jet roar band', 'medium'),
  entry('fluid.jet_fss_band_hz', 'fluid', Object.freeze([1200, 6200]), 'Hz', [700, 10000], 'EMPIRICAL',
    'Tam fine-scale turbulence (FSS) high-frequency jet shear noise band', 'medium'),
  entry('fluid.droplet_crater_delay_s', 'fluid', 0.016, 's', [0.008, 0.030], 'MEASURED',
    'Pumphrey & Crum / Leighton water droplet crater collapse delay between impact click and Minnaert bubble pinch-off', 'high'),
  entry('fluid.rain_mp_lambda_ref', 'fluid', 4.1, '1/mm', [1.5, 6.0], 'MEASURED',
    'Marshall & Palmer (1948) exponential raindrop size distribution slope Lambda = 4.1 * R^(-0.21) at R=1 mm/h', 'high'),
  entry('friction.creak_band_hz', 'contact', Object.freeze([12, 480]), 'Hz', [10, 800], 'MEASURED',
    'Akay / SAE low-frequency stick-slip creep groan and structural creak frequency range', 'high'),
  entry('friction.squeal_band_hz', 'contact', Object.freeze([1100, 4800]), 'Hz', [800, 10000], 'MEASURED',
    'Popp & Rudolph / SAE high-frequency friction-induced mode-coupling squeal range', 'high'),
  entry('friction.rolling_band_hz', 'contact', Object.freeze([450, 2500]), 'Hz', [150, 4000], 'MEASURED',
    'Rolling contact surface-texture excitation spectral core (tread/stone/wheel rolling)', 'medium'),
  entry('granular.rock_crunch_band_hz', 'contact', Object.freeze([250, 4000]), 'Hz', [120, 8000], 'EMPIRICAL',
    'SDT / geophysical granular rockfall and gravel cascade broadband crunch band (20-250 Hz boulders, 250-4k crunch, 4k+ chips)', 'high'),
  entry('granular.rock_contact_q', 'contact', Object.freeze([0.9, 2.2]), 'Q', [0.5, 4.0], 'EMPIRICAL',
    'Low-Q heavily damped stone-on-stone contact filter Q preventing pitched hollow popping in rubble/rockfall', 'high'),

  // --- Large-Scale Phenomena & Blast / Thunder Acoustics (v0.14.0) ---
  entry('scale.thunder_peak_band_hz', 'scale', Object.freeze([20, 125]), 'Hz', [10, 250], 'MEASURED',
    'Few (1969) / Ribner & Roy (1982) audible thunder peak spectral energy band', 'high'),
  entry('scale.thunder_nwave_ms', 'scale', 14.0, 'ms', [4, 45], 'MEASURED',
    'Typical elemental thunder N-wave duration across 0.2-2 km lightning channel propagation', 'medium'),
  entry('scale.blast_friedlander_decay', 'scale', 1.8, 'b', [0.5, 4.0], 'THEORETICAL',
    'Friedlander blast waveform decay parameter b governing positive overpressure to negative suction phase', 'high'),
  entry('scale.blast_positive_ms', 'scale', 18.0, 'ms', [2, 80], 'EMPIRICAL',
    'Game-scale large explosion Friedlander positive phase duration t+ (scales roughly with yield^(1/3))', 'medium'),
  entry('scale.seismic_band_hz', 'scale', Object.freeze([20, 95]), 'Hz', [10, 160], 'MEASURED',
    'Audible tectonic / ground-borne rumble and massive structural foundation band', 'high'),
  entry('scale.body_thud_band_hz', 'scale', Object.freeze([95, 240]), 'Hz', [60, 350], 'EMPIRICAL',
    'Farnell Designing Sound: low-mid chest-impact body band for giant footsteps and massive drops', 'high'),
  entry('scale.contrast_detail_hz', 'scale', Object.freeze([2000, 9500]), 'Hz', [1200, 14000], 'EMPIRICAL',
    'Farnell Designing Sound: high-frequency debris/rattle/rebar contrast band establishing perceived mass', 'high'),

  // --- Psychoacoustics & Game Mixing Targets ---
  entry('psycho.harshness_band_hz', 'psychoacoustic', Object.freeze([2500, 4500]), 'Hz', [2000, 5500], 'EMPIRICAL',
    'Ear-canal resonance sensitivity region where narrow peaks fatigue listeners rapidly', 'high'),
  entry('psycho.air_band_hz', 'psychoacoustic', Object.freeze([6500, 13000]), 'Hz', [5500, 16000], 'EMPIRICAL',
    'Upper sheen/air region governing perceived closeness, metallic glint and spatial openness', 'high'),
  entry('mix.bgm_rms_target_dbfs', 'mixing', -18.0, 'dBFS', [-21, -15], 'ARTISTIC',
    'Studio-balanced game BGM RMS target leaving headroom for dynamic SE bursts', 'high',
    {}, 'Validated across v0.9.0 stereo BGM experiments'),
  entry('mix.se_peak_target_dbfs', 'mixing', -3.5, 'dBFS', [-8, -1.5], 'ARTISTIC',
    'Foreground impact SE peak target prior to master safety limiter', 'high')
])

const constantIndex = new Map(acousticConstants.map(c => [c.id, c]))

export function getConstant(id) {
  const item = constantIndex.get(id)
  if (!item) throw RangeError('unknown constant: ' + id)
  return item
}

export function listConstants({ category = null, provenance = null } = {}) {
  if (provenance && !PROVENANCE.includes(provenance)) throw RangeError('unknown provenance')
  return acousticConstants.filter(c =>
    (!category || c.category === category) &&
    (!provenance || c.provenance === provenance)
  )
}

export function validateConstants(list = acousticConstants) {
  if (!Array.isArray(list) || !list.length) throw RangeError('empty constants list')
  const seen = new Set()
  for (const c of list) {
    if (!c?.id || seen.has(c.id)) throw RangeError('duplicate or missing id: ' + c?.id)
    seen.add(c.id)
    if (!PROVENANCE.includes(c.provenance)) throw RangeError('invalid provenance: ' + c.id)
    if (!c.unit || !c.source || !c.confidence) throw RangeError('missing metadata: ' + c.id)
    if (!Array.isArray(c.range) || c.range.length !== 2 || c.range[0] > c.range[1]) throw RangeError('range: ' + c.id)
    const vals = Array.isArray(c.value) ? c.value : [c.value]
    for (const v of vals) {
      if (!Number.isFinite(v) || v < c.range[0] || v > c.range[1]) throw RangeError('value out of range: ' + c.id)
    }
  }
  return list.length
}

// Derived helpers using the library constants
export function barModeFreqs(fundamentalHz, boundary = 'free-free', count = 5) {
  if (!Number.isFinite(fundamentalHz) || fundamentalHz <= 0) throw RangeError('fundamentalHz')
  const map = {
    'free-free': 'modal.bar_free_free',
    'clamped-free': 'modal.bar_clamped_free',
    'pinned-pinned': 'modal.bar_pinned_pinned'
  }
  const key = map[boundary]
  if (!key) throw RangeError('unknown boundary: ' + boundary)
  return getConstant(key).value.slice(0, count).map(r => fundamentalHz * r)
}

export function airAbsorptionDbPer100m(hz) {
  if (!Number.isFinite(hz) || hz <= 0) throw RangeError('hz')
  const ref = getConstant('air.absorption_octaves_20c_50rh')
  const bands = ref.conditions.bandsHz
  const vals = ref.value
  if (hz <= bands[0]) return vals[0] * (hz / bands[0])
  if (hz >= bands[bands.length - 1]) return vals[vals.length - 1]
  for (let i = 0; i < bands.length - 1; i++) {
    if (hz >= bands[i] && hz <= bands[i + 1]) {
      const u = Math.log2(hz / bands[i]) / Math.log2(bands[i + 1] / bands[i])
      return vals[i] * (1 - u) + vals[i + 1] * u
    }
  }
  return vals[0]
}

export function sabineRt60(volumeM3, surfaceAreaM2, avgAlpha) {
  if (!(volumeM3 > 0) || !(surfaceAreaM2 > 0) || !(avgAlpha > 0 && avgAlpha <= 1)) {
    throw RangeError('sabine inputs')
  }
  return getConstant('room.sabine_constant_20c').value * volumeM3 / (surfaceAreaM2 * avgAlpha)
}

export function minnaertFreqHz(radiusMeters) {
  if (!Number.isFinite(radiusMeters) || radiusMeters <= 0) throw RangeError('radiusMeters')
  return getConstant('fluid.minnaert_constant_1atm').value / radiusMeters
}

export function surfaceAbsorptionAtHz(surfaceKey, hz) {
  if (!Number.isFinite(hz) || hz <= 0) throw RangeError('hz')
  const id = surfaceKey.startsWith('surface.absorption.') ? surfaceKey : 'surface.absorption.' + surfaceKey
  const ref = getConstant(id)
  const bands = ref.conditions.bandsHz
  const vals = ref.value
  if (hz <= bands[0]) return vals[0]
  if (hz >= bands[bands.length - 1]) return vals[vals.length - 1]
  for (let i = 0; i < bands.length - 1; i++) {
    if (hz >= bands[i] && hz <= bands[i + 1]) {
      const u = Math.log2(hz / bands[i]) / Math.log2(bands[i + 1] / bands[i])
      return vals[i] * (1 - u) + vals[i + 1] * u
    }
  }
  return vals[0]
}
