// Glass Harbor • original miniature for Tone.js 15.1.22. All times in seconds except score beats.
export const cues = {
  // cooldown, then layers [wave, delay, Hz start, Hz end, attack, length, peak]
  focus:   [0.055, ['sine',0,960,850,.003,.047,.105]],
  accept:  [0.12, ['sine',0,660,660,.003,.14,.16], ['sine',.064,990,990,.004,.22,.13],
           ['sine',.065,1980,1980,.002,.08,.028]],
  back:    [0.12, ['triangle',0,530,440,.004,.09,.10], ['sine',.055,330,330,.005,.16,.15]],
  deny:    [0.18, ['triangle',0,184,155,.006,.11,.14], ['triangle',.09,180,146,.005,.14,.14]],
  step:    [0.07, ['noise',0,2100,430,.002,.083,.24], ['sine',.008,137,77,.006,.095,.14]],
  dash:    [0.14, ['noise',0,5300,350,.045,.32,.22], ['sine',.024,230,55,.036,.24,.12]],
  impact:  [0.08, ['noise',0,6800,500,.001,.17,.16], ['sine',0,208,48,.002,.28,.18],
           ['triangle',.008,865,710,.001,.09,.036]],
  reward:  [0.35, ...[659,988,1318,1661].map((hz,i)=>['sine',i*.075,hz,hz,.003,.45,.115])]
}

function voice(T, [wave,delay,from,to,attack,length,peak], at, ratio, seed) {
  const t = at + delay, end = t + length
  const env = new T.Gain(0).toDestination()
  env.gain.setValueAtTime(0,t)
  env.gain.linearRampToValueAtTime(peak,t+attack)
  env.gain.exponentialRampToValueAtTime(.0001,end-.002)
  env.gain.linearRampToValueAtTime(0,end)
  let src, pitch
  if (wave === 'noise') {
    const ctx = T.getContext()
    const b = ctx.createBuffer(1,Math.ceil(length*ctx.sampleRate),ctx.sampleRate)
    const x = b.getChannelData(0)
    for (let i=0;i<x.length;i++) {
      seed = (Math.imul(1664525,seed)+1013904223) >>> 0
      x[i] = seed / 2147483648 - 1
    }
    const filter = new T.Filter({type:'lowpass',frequency:from,Q:.65}).connect(env)
    src = new T.ToneBufferSource({url:b}).connect(filter)
    pitch = filter.frequency
  } else {
    src = new T.Oscillator(from*ratio,wave).connect(env)
    pitch = src.frequency
  }
  pitch.setValueAtTime(from*ratio,t)
  if (to !== from) pitch.exponentialRampToValueAtTime(to*ratio,end)
  src.start(t).stop(end)
}

export function effect(T, id, variant=0) {
  const [, ...layers] = cues[id]
  const duration = Math.max(...layers.map(l=>l[1]+l[5]))+.025
  return T.Offline(()=>{
    layers.forEach((l,i)=>voice(T,l,0,[1,.965,1.041][variant],731+i+variant*97))
  },duration,1,44100)
}

// 8 bars • Dm9 / Bbmaj7 / Fadd9 / C / Dm9 / Gm9 / Bbmaj7 / Asus4 → A
export const harmony = [
  [38,53,60,64,69], [34,53,57,62,65], [41,53,57,60,67], [36,52,55,60,64],
  [38,53,60,64,69], [31,53,58,62,69], [34,53,57,62,65], [33,52,57,62,64]
]
export const motif = [
  [76,74,69,72], [null,69,65,64], [67,69,72,76], [74,null,67,null],
  [76,74,69,77], [null,74,70,69], [65,69,72,74], [76,null,73,null]
]
export const stems = ['bed','signal','drive']
export function stem(T, name, bpm=112) {
  if (!stems.includes(name) || !(bpm>=70 && bpm<=170)) throw RangeError('stem or bpm')
  const beat = 60/bpm
  const frames = Math.round(32*beat*44100)
  return T.Offline(()=>{
    harmony.forEach(([root,...chord],bar)=>{
      const start = bar*4*beat
      function note(midi,pos,beats,level,shape='sine',attack=.008) {
        const hz = T.Frequency(midi,'midi').toFrequency()
        voice(T,[shape,0,hz,hz,attack,beats*beat,level],start+pos*beat,1,0)
      }
      if (name==='bed') {
        note(root,0,3.96,.105,'triangle',.048)
        chord.forEach((n,i)=>note(n,i*.04,3.8,.055,'sine',.18))
        if (bar===7) note(61,2,1.9,.047)
      }
      if (name==='signal') motif[bar].forEach((n,i)=>{
        if (n===null) return
        const p = [0,.75,1.5,2.75][i]
        note(n,p,1.18,.089,'triangle')
        note(n+12,p,.45,.021)
        note(n,p+.375,.8,.022)
      })
      if (name==='drive') {
        for (let i=0;i<8;i++) {
          note(chord[[0,2,1,3,0,1,2,1][i]],i/2,.42,i%2?.042:.067,'triangle')
          voice(T,['noise',0,7900,3800,.002,.075,i%2?.052:.028],start+i*.5*beat,1,201+i+bar)
        }
        for (const p of [0,1.5,2.5,bar%2?3.25:3.5])
          voice(T,['sine',0,130,44,.002,.44*beat,.19],start+p*beat,1,0)
        for (const p of [1,3]) {
          voice(T,['noise',0,5400,900,.002,.18,.19],start+p*beat,1,34+bar)
          note(50,p,.33,.077,'triangle')
        }
      }
    })
  },frames/44100,1,44100)
}
