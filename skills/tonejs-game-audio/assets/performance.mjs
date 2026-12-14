import {rng} from './synth.mjs'
import {motif} from './score.mjs'

export const instruments={harbor:'tine',ruins:'flute',transit:'strings'}
const sampleRate=44100
const tau=2*Math.PI
const unit=x=>Math.min(1,Math.max(0,x))
const gates=[.97,.56,.85,1.12,.72,.38,.94,1.21]
const accents=[.93,.62,.72,.56,1,.71,.84,.52]
const dynamics=[.88,.73,.91,.68,.99,.88,1,.62]

// All note starts are derived from the original grid, never from the previous start.
export function phrasing(style,bpm,expressive=true) {
  if(!Object.hasOwn(instruments,style)||!(bpm>=70 && bpm<=170)) throw RangeError('style or tempo')
  const beat=60/bpm, events=[]
  motif.forEach((bar,b)=>bar.forEach((midi,i)=>{
    if(midi===null) return
    const grid=4*b+[0,.75,1.5,2.75][i]
    const offset=expressive && grid ? [0,.009,-.004,.014,.002,.006,-.007,.011][(b%2)*4+i] : 0
    events.push({midi,grid,at:grid*beat+offset,bar:b,i})
  }))
  return events.map((e,j)=>{
    const {i,bar}=e, idx=(bar%2)*4+i
    const gap=(events[j+1]?.at??32*beat)-e.at
    const slur=expressive && style!=='harbor' && j>0 &&
      e.grid-events[j-1].grid<=.8 && Math.abs(events[j-1].midi-e.midi)<=4
    const length=expressive?Math.min(gap*.94,beat*gates[idx]*(style==='transit'?.84:1)):.58*beat
    const velocity=expressive?accents[idx]*dynamics[bar]:[.75,.47,.62,.57][i]
    return {...e,length,velocity,slide:slur?events[j-1].midi-e.midi:0,
      vibrato:expressive && length>Math.max(.29,.5*beat),seed:expressive?310+j:310}
  })
}

// Independent partials for hammer, tine and pickup. Air and bow use a slowly
// varying pressure envelope and small amounts of filtered excitation noise.
export function soloVoice(kind,hz,{length,velocity,slide=0,vibrato=false,seed=310}) {
  if(!['flute','strings','tine'].includes(kind)||!(hz>=40 && hz<=1800)||
     !(length>0 && length<=8)||!(velocity>0 && velocity<=1)) throw RangeError('voice')
  const key=kind==='tine', flute=kind==='flute', v=velocity
  const release=key?.38:flute?.116:.16
  const x=new Float32Array(Math.ceil(sampleRate*(length+release)))
  const noise=rng(seed)
  let phase=0, lp=0, slow=0
  for(let i=0;i<x.length;i++){
    const t=i/sampleRate, off=unit((t-length)/release)
    const vibr=vibrato?unit((t-.14)/.24)*Math.sin(tau*t*(flute?5.15:5.7)):0
    const cents=slide*100*Math.exp(-t/.012)+(key?2:flute?15:11)*vibr+
      (key?4*v:-13)*Math.exp(-t/.026)
    phase+=tau*hz*2**(cents/1200)/sampleRate
    const p=phase
    lp+=.62*(noise()*2-1-lp)
    slow+=.13*(lp-slow)
    const grain=lp-slow
    let y
    if(key){
      const a=Math.exp(-t*2.48)
      const tine=Math.sin(p+.52*v*Math.sin(2.004*p)*Math.exp(-9*t))
      const bark=.51*v*Math.sin(2.006*p)*Math.exp(-t*5.3)+
        .29*v*v*Math.sin(4.016*p)*Math.exp(-t*11)
      const hammer=(grain*.21+Math.sin(6.81*p)*.16)*Math.exp(-t*91)
      y=(tine*a+.21*Math.sin(.997*p)*a+bark+hammer)*unit(t/.003)
    }else{
      const attack=slide?.012:flute?.053:.062
      const swell=.84+.16*Math.sin(Math.PI*unit(t/length))
      const breath=(flute?.11:.057)*grain*(1+2.5*Math.exp(-t/.045))
      if(flute) y=Math.sin(p)+.25*v*Math.sin(2*p)+.12*Math.sin(3*p)
      else {
        y=0
        for(let n=1;n<=9;n++){
          const weight=(n===1?1:(.49+.6*v)/n)*(n===3?1.35:1)
          y+=weight*(Math.sin(n*p)+.5*Math.sin(n*p*1.0032)+.35*Math.sin(n*p*.996))
        }
      }
      y=(y*swell*(1+.058*vibr)+breath)*unit(t/attack)
    }
    x[i]=y*v*(1-off)**2
  }
  x[x.length-1]=0
  return x
}

// Fractional delay, two-point damping and pick-position comb. The delay
// compensates for half a sample of group delay in the averaging filter.
export function pluckBass(hz,seconds,velocity=.8,seed=11){
  if(!(hz>=30 && hz<=500) || !(seconds>.1 && seconds<=8) ||
     !(velocity>0 && velocity<=1)) throw RangeError('bass')
  const x=new Float32Array(Math.ceil(seconds*sampleRate)), noise=rng(seed)
  const delay=sampleRate/hz-.5, n=Math.floor(delay), frac=delay-n
  const exc=Float32Array.from({length:n+1},()=>noise()*2-1)
  const pick=Math.round(n*(.16+.11*(1-velocity)))
  let prev=0, low=0
  for(let j=0;j<x.length;j++){
    const impulse=j<n?(exc[j]-exc[(j+n-pick)%n])*.45:0
    const delayed=j>n?x[j-n]*(1-frac)+x[j-n-1]*frac:0
    x[j]=impulse+(delayed+prev)*.5*(.979+.012*velocity)
    prev=delayed
  }
  for(let j=0;j<x.length;j++){
    const t=j/sampleRate,p=tau*hz*t
    low+=(.044+.05*velocity)*(x[j]-low)
    const fundamental=Math.sin(p+.16*Math.sin(p)*Math.exp(-t*14))+.32*Math.sin(2*p)
    x[j]=velocity*(1.55*low+fundamental*Math.exp(-t*1.38))*
      unit(t/.005)*unit((x.length-1-j)/(.095*sampleRate))
  }
  return x
}

// Keep the downbeat stable. Only offbeats and backbeats move.
export function groove(bar,step,part) {
  const tail=bar%4===3 && step>=5
  if(part==='kick') return {shift:0,level:step===0?1:.84}
  if(part==='rim') return {shift:bar%2?.004:.008,level:step===2?.88:1.08}
  return {shift:step%2?.009:0,level:(tail?.67:1)*[1,.59,.82,.63,.93,.68,.84,.54][step]}
}
