import {measure} from './check.mjs'

export function mix(bank,mode='battle'){
  const {bed,signal,drive}=bank.music
  const x=bed.getChannelData(0),y=signal.getChannelData(0),z=drive.getChannelData(0)
  return x.map((v,i)=>.48*.78*(v+y[i]+(mode==='battle'?z[i]:0)))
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
