// Mix once at load time. All filter state is local, PCM is 44.1 kHz.
const SR=44100
export const rooms={
  open:{title:'屋外',cut:2350,delay:1.25,feedback:.27,returnLevel:.34},
  hall:{title:'格納庫',cut:1940,delay:1,feedback:.69,returnLevel:.82},
  cabin:{title:'機内',cut:1620,delay:.36,feedback:.31,returnLevel:.44}
}
// gain, high-band pan, send, low shelf, high shelf, highpass Hz
const channels={
  bed:[.98,-.12,.48,1.11,.84,27],
  signal:[1.08,.14,.31,.89,1.09,108],
  answer:[1.11,-.53,.49,.78,1.12,132],
  drive:[.97,.06,.17,1.06,.94,32]
}
const sends={step:.23,dash:.32,impact:.43,land:.55,piston:.37}
const pole=hz=>1-Math.exp(-2*Math.PI*hz/SR)
export const mixLevels={master:.78,music:.48,fx:.53}
export const duckEvents={land:[.66,.14],impact:[.77,.085],reward:[.71,.26]}

function stereo(ctx,frames){return ctx.createBuffer(2,frames,SR)}

// Parallel early reflections and four damped delay lines. Decorrelate only
// the room return. Roll off both sub-bass and the top before the delays.
function roomProcessor(room){
  const early=new Float32Array(4096)
  const taps=[.017,.031,.046,.067].map(t=>Math.round(t*room.delay*SR))
  const delays=[.0391,.0473,.0557,.0613].map(t=>new Float32Array(Math.round(t*room.delay*SR)))
  let cursor=0,lo=0,hi=0
  const air=pole(room.cut),bass=pole(185)
  const weightsL=[.36,-.24,.28,.17],weightsR=[-.22,.31,.18,-.35]
  const frame=new Float64Array(2)
  return x=>{
    lo+=bass*(x-lo)
    hi+=air*(x-lo-hi)
    early[cursor&4095]=hi
    const a=early[(cursor-taps[0])&4095],b=early[(cursor-taps[1])&4095]
    const c=early[(cursor-taps[2])&4095],d=early[(cursor-taps[3])&4095]
    let l=.84*a-.47*c+.16*d,r=.82*b+.41*d-.22*a
    for(let j=0;j<4;j++){
      const line=delays[j],i=cursor%line.length
      const v=line[i]
      line[i]=hi+room.feedback*(v*.72+line[(i+1)%line.length]*.28)
      l+=v*weightsL[j]
      r+=v*weightsR[j]
    }
    cursor++
    frame[0]=l*room.returnLevel
    frame[1]=r*room.returnLevel
    return frame
  }
}
function musicTrack(ctx,input,id,room){
  const x=input.getChannelData(0), n=x.length
  const [level,pan,send,bottom,top,hz]=channels[id]
  const buffer=stereo(ctx,n),l=buffer.getChannelData(0),r=buffer.getChannelData(1)
  const roomTick=roomProcessor(room), hp=pole(hz), low=pole(170), high=pole(2300)
  const warm=Math.ceil(1.9*SR)
  let dc=0,base=0,mid=0
  for(let i=-warm;i<n;i++){
    const v=x[i<0?(i%n+n)%n:i]
    dc+=hp*(v-dc)
    const clean=v-dc
    base+=low*(clean-base)
    mid+=high*(clean-mid)
    const upper=(mid-base)+(clean-mid)*top
    const core=base*bottom, wet=roomTick(core+upper)
    if(i<0) continue
    l[i]=level*(core+upper*(1-pan)+wet[0]*send)
    r[i]=level*(core+upper*(1+pan)+wet[1]*send)
  }
  return buffer
}

// Linked gain from the full arrangement; never compress left and right
// independently. Bound every possible combination of stem fades as well.
function link(music){
  const tracks=Object.values(music).map(b=>[b.getChannelData(0),b.getChannelData(1)])
  const n=tracks[0][0].length, attack=pole(27), release=pole(1.3)
  let envelope=0,maxReduction=0
  for(let i=-SR;i<n;i++){
    const j=i<0?(i%n+n)%n:i
    let left=0,right=0,boundL=0,boundR=0
    for(const track of tracks){
      const a=track[0][j],b=track[1][j]
      left+=a;right+=b;boundL+=Math.abs(a);boundR+=Math.abs(b)
    }
    const peak=Math.max(Math.abs(left),Math.abs(right))
    envelope+=(peak-envelope)*(peak>envelope?attack:release)
    if(i<0) continue
    const ratio=envelope>.154?Math.sqrt(.154/envelope):1
    const gain=Math.min(1.12*ratio,.77/Math.max(1e-8,boundL,boundR))
    maxReduction=Math.max(maxReduction,20*Math.log10(1.12/gain))
    for(const track of tracks){track[0][j]*=gain;track[1][j]*=gain}
  }
  return maxReduction
}

// Keep world effects mono for PannerNode. UI bypasses both the room and EQ.
export function worldSound(ctx,source,id,room){
  const send=Object.hasOwn(sends,id)?sends[id]:0
  if(!send) return source
  const x=source.getChannelData(0)
  const n=x.length+Math.round(SR*(room.feedback>.5?.88:.31))
  const b=ctx.createBuffer(1,n,SR), y=b.getChannelData(0), wet=roomProcessor(room)
  let dc=0,low=0,post=0
  const hp=pole(22),lo=pole(190),lp=pole(id==='step'?5700:4350)
  for(let i=0;i<n;i++){
    const v=x[i]??0
    dc+=hp*(v-dc)
    low+=lo*(v-dc-low)
    const sum=.96*(v-dc)+.25*low
    post+=lp*(Math.tanh(2.22*sum)/2.1-post)
    const tail=wet(post)
    const val=post+send*.5*(tail[0]+tail[1])
    y[i]=.229*Math.tanh(val/.229)*Math.min(1,(n-i-1)/240)
  }
  return b
}

export function masterBank(ctx,source,space='hall'){
  const dry=source.dry??source
  if(space==='dry') return dry
  if(!Object.hasOwn(rooms,space)) throw RangeError('unknown room')
  const room=rooms[space],music={},sounds={}
  for(const [id,b] of Object.entries(dry.music)){
    if(b.sampleRate!==SR || b.numberOfChannels!==1 || b.length!==dry.music.bed.length)
      throw RangeError('expected aligned mono stems')
    music[id]=musicTrack(ctx,b,id,room)
  }
  const reductionDb=link(music)
  for(const [id,list] of Object.entries(dry.sounds))
    sounds[id]=list.map(s=>worldSound(ctx,s,id,room))
  return {dry,music,sounds,bars:dry.bars,space,reductionDb}
}

export function replaceSteps(ctx,bank,steps){
  if(bank.dry){
    bank.dry.sounds.step=steps
    bank.sounds.step=steps.map(s=>worldSound(ctx,s,'step',rooms[bank.space]))
  }else bank.sounds.step=steps
}

export function printMix(bank,battle=true,answer=true){
  const n=bank.music.bed.length
  const result=[new Float32Array(n),new Float32Array(n)]
  for(const [key,b] of Object.entries(bank.music)){
    if((key==='drive'&&!battle)||(key==='answer'&&!answer)) continue
    for(let c=0;c<2;c++){
      const x=b.getChannelData(c%b.numberOfChannels),y=result[c]
      for(let i=0;i<n;i++)y[i]+=x[i]*mixLevels.master*mixLevels.music
    }
  }
  return result
}

export function meter([l,r]){
  if(!l?.length||l.length!==r?.length) throw Error('invalid stereo length')
  let ll=0,rr=0,lr=0,peak=0
  for(let i=0;i<l.length;i++){
    ll+=l[i]*l[i];rr+=r[i]*r[i];lr+=l[i]*r[i]
    peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]))
  }
  if(!Number.isFinite(peak)) throw Error('invalid sample')
  const rms=Math.sqrt((ll+rr)/(2*l.length))
  return {peak,rms,correlation:lr/Math.max(1e-20,Math.sqrt(ll*rr)),
    monoRms:Math.sqrt(Math.max(0,ll+rr+2*lr)/(4*l.length))}
}

// Equal stereo RMS, one common gain per pair. No independent L/R normalization.
export function matchStereo(first,second){
  if(first[0].length!==second[0].length) throw RangeError('unequal comparison lengths')
  const stats=[meter(first),meter(second)]
  if(stats.some(s=>s.rms<1e-8)) throw Error('silent comparison')
  const target=Math.min(.042,...stats.map(s=>.60*s.rms/s.peak))
  return [first,second].map((pair,i)=>pair.map(x=>x.map(v=>v*target/stats[i].rms)))
}

// A fixed test reel. The same cue timing and sound variants are used in both prints.
// This offline envelope matches the one-shot target time constants in game.mjs.
export function scene(bank,duck=true){
  const out=printMix(bank), sr=44100
  const bar=out[0].length/(bank.bars??16)
  const events=[[.5,'dash'],[1,'land'],[1.8,'accept'],[2.5,'impact'],[3,'piston'],[3.5,'reward']]
  for(const [at,id] of events){
    if(!duck || !bank.space || !Object.hasOwn(duckEvents,id)) continue
    const [depth,hold]=duckEvents[id],start=Math.round(at*bar)
    for(let i=start;i<Math.min(out[0].length,start+sr);i++){
      const t=(i-start)/sr
      const g=1-(1-depth)*(1-Math.exp(-Math.min(t,hold)/.009))*Math.exp(-Math.max(0,t-hold)/.105)
      out[0][i]*=g;out[1][i]*=g
    }
  }
  for(const [at,id] of events){
    const sample=bank.sounds[id]?.[0]
    if(!sample) continue
    const x=sample.getChannelData(0), start=Math.round(at*bar)
    for(let i=0;i<x.length && i+start<out[0].length;i++){
      const v=x[i]*mixLevels.fx*mixLevels.master
      out[0][i+start]+=v;out[1][i+start]+=v
    }
  }
  return out
}

export function listenStereo(ctx,first,second){
  const streams=matchStereo(first,second).map((pair,i)=>{
    const s=ctx.createBufferSource(),g=ctx.createGain()
    s.buffer=ctx.createBuffer(2,pair[0].length,44100)
    pair.forEach((x,c)=>s.buffer.getChannelData(c).set(x))
    s.loop=true
    g.gain.value=1-i
    s.connect(g);g.connect(ctx.destination)
    s.onended=()=>{s.disconnect();g.disconnect()}
    return {s,g}
  })
  const t=ctx.currentTime+.04
  streams.forEach(({s})=>s.start(t))
  return {
    switchTo(index){
      const now=ctx.currentTime
      streams.forEach(({g},i)=>g.gain.setTargetAtTime(i===index?1:0,now,.009))
    },
    stop(){
      const now=ctx.currentTime
      for(const {s,g} of streams){
        g.gain.setTargetAtTime(0,now,.006)
        s.stop(now+.04)
      }
    }
  }
}
