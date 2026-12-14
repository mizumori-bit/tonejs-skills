import {printMix} from './mixing.mjs'
import {measure} from './check.mjs'

export function mix(bank,mode='battle',includeAnswer=true){
  if(bank.space){
    const [left,right]=printMix(bank,mode==='battle',includeAnswer)
    return left.map((v,i)=>(v+right[i])*.5)
  }
  const {bed,signal,drive}=bank.music
  const x=bed.getChannelData(0),y=signal.getChannelData(0),z=drive.getChannelData(0)
  const reply=includeAnswer && bank.music.answer?.getChannelData(0)
  return x.map((v,i)=>.48*.78*(v+y[i]+(reply?reply[i]:0)+(mode==='battle'?z[i]:0)))
}

// Equal energy in the same time window. Keep a common peak margin.
// Short sounds are zero-padded; A and B share the same loop period.
export function matched(a,b){
  const n=Math.max(a.length,b.length)
  const pair=[a,b].map(x=>{
    const y=new Float32Array(n)
    y.set(x)
    const {peak,rms}=measure(y)
    if(!rms) throw Error('Silent reference')
    return {y,peak,rms}
  })
  const target=Math.min(.038,...pair.map(p=>.42*p.rms/p.peak))
  return pair.map(p=>p.y.map(v=>v*target/p.rms))
}

export function audition(ctx,a,b,loop=false) {
  const pair=matched(a,b)
  const at=ctx.currentTime+.04
  const tracks=pair.map((x,i)=>{
    const src=ctx.createBufferSource(), g=ctx.createGain()
    src.buffer=ctx.createBuffer(1,x.length,44100)
    src.buffer.getChannelData(0).set(x)
    src.loop=loop
    src.connect(g)
    g.connect(ctx.destination)
    g.gain.value=loop?1-i:.8
    src.onended=()=>{src.disconnect();g.disconnect()}
    src.start(at+(loop?0:i*(x.length/44100+.36)))
    return {src,g}
  })
  return {
    switchTo(index){
      if(loop) tracks.forEach(({g},i)=>g.gain.setTargetAtTime(i===index?1:0,ctx.currentTime,.009))
    },
    stop(){
      const t=ctx.currentTime
      for(const {src,g} of tracks){
        g.gain.cancelScheduledValues(t)
        g.gain.setTargetAtTime(0,t,.006)
        src.stop(t+.04)
      }
    }
  }
}

// Matched excerpts retain the same dynamics within each arrangement.
export function matchVersions(clips) {
  if(clips.length!==3 || clips.some(x=>x.length!==clips[0].length))
    throw RangeError('need three aligned tracks')
  const levels=clips.map(x=>measure(x))
  if(levels.some(m=>!m.rms)) throw Error('empty arrangement')
  const target=Math.min(.038,...levels.map(p=>.42*p.rms/p.peak))
  return clips.map((x,i)=>x.map(v=>v*target/levels[i].rms))
}

// One clock for all versions. A shared fourth track keeps landings identical.
export function performancePlayer(ctx,clips,landing) {
  const aligned=matchVersions(clips)
  const fx=new Float32Array(clips[0].length)
  for(const pos of [1,5]){
    const start=Math.round(fx.length*pos/8)
    for(let j=0;j<landing.length;j++) fx[(start+j)%fx.length]+=landing[j]*.56
  }
  const nodes=[...aligned,fx].map((x,i)=>{
    const src=ctx.createBufferSource(), gain=ctx.createGain()
    src.buffer=ctx.createBuffer(1,x.length,44100)
    src.buffer.getChannelData(0).set(x)
    src.loop=true
    gain.gain.value=i===0?1:0
    src.connect(gain)
    gain.connect(ctx.destination)
    src.onended=()=>{src.disconnect();gain.disconnect()}
    return {src,gain}
  })
  const start=ctx.currentTime+.04
  nodes.forEach(({src})=>src.start(start))
  let closed=false
  return {
    choose(index,withLanding=false) {
      if(closed||![0,1,2].includes(index)) return
      const now=ctx.currentTime
      nodes.forEach(({gain},i)=>gain.gain.setTargetAtTime(
        i===index || (i===3 && withLanding)?1:0,now,.012))
    },
    stop(){
      if(closed) return
      closed=true
      const t=ctx.currentTime
      nodes.forEach(({src,gain})=>{
        gain.gain.setTargetAtTime(0,t,.007)
        src.stop(t+.05)
      })
    }
  }
}

// Repeat the short reference exactly twice on the longer loop's frame grid.
export function repeatReference(short,frames){
  if(!short.length||Math.abs(2*short.length-frames)>1) throw RangeError('incompatible loop lengths')
  const out=new Float32Array(frames)
  for(let i=0;i<frames;i++) out[i]=short[i%short.length]
  return out
}
