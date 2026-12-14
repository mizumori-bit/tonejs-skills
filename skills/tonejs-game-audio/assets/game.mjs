import {masterBank,duckEvents,mixLevels} from './mixing.mjs'
import {tide} from './composition.mjs'
import {pointSource} from './space.mjs'
import {foley} from './foley.mjs'
import {arrange,styles} from './arrange.mjs'
import {cues,effect,stem,stems} from './score.mjs'

// Prepare once, serially, during loading. Tone.Offline temporarily swaps the default context.
function ceiling(buffer,limit) {
  const x=buffer.getChannelData(0)
  let peak=0
  for (const v of x) peak=Math.max(peak,Math.abs(v))
  if (!Number.isFinite(peak) || peak<.00001) throw Error('Silent or invalid render')
  if (peak>limit) for(let i=0;i<x.length;i++) x[i]*=limit/peak
  return buffer
}

export async function prepare(T,bpm,style='harbor',floor='step-stone',mode='composed',score=tide,space='hall') {
  if (style!=='classic') {
    const music=await arrange(T,style,bpm??styles[style]?.bpm,mode,score)
    const bars=mode==='composed'?score.length:8
    const dry={music,bars,sounds:foley(T.getContext(),floor)}
    return mode==='composed'?masterBank(T.getContext(),dry,space):dry
  }
  bpm??=112
  const music = {}, sounds = {}
  for (const id of stems) music[id] = ceiling((await stem(T,id,bpm)).get(),.24)
  for (const id of Object.keys(cues)) {
    sounds[id] = []
    const count = ['step','dash','impact'].includes(id) ? 3 : 1
    for (let i=0;i<count;i++) sounds[id].push(ceiling((await effect(T,id,i)).get(),.23))
  }
  return {music,sounds}
}

// Use the same audio clock as Tone. No global Transport changes.
export function createGame(ctx, bank, output=ctx.destination) {
  const bus = (out,value)=>{
    const node=ctx.createGain()
    node.gain.value=value
    node.connect(out)
    return node
  }
  const master=bus(output,mixLevels.master), fx=bus(master,mixLevels.fx)
  const duckBus=bus(master,1), music=bus(duckBus,mixLevels.music)
  let duckUntil=0,duckLevel=1,enabled=!!bank.space
  function ducking(on){
    enabled=Boolean(on)&&!!bank.space
    if(!enabled && bank.space){
      duckUntil=0;duckLevel=1
      duckBus.gain.cancelScheduledValues(ctx.currentTime)
      duckBus.gain.setTargetAtTime(1,ctx.currentTime,.075)
    }
  }
  function duck(id,strength,now){
    if(!enabled || !Object.hasOwn(duckEvents,id)) return
    const [level,hold]=duckEvents[id]
    const target=1-(1-level)*Math.min(1,strength)
    duckLevel=now<duckUntil?Math.min(duckLevel,target):target
    duckUntil=Math.max(duckUntil,now+hold)
    const g=duckBus.gain
    g.cancelScheduledValues(now)
    g.setTargetAtTime(duckLevel,now,.009)
    g.setTargetAtTime(1,duckUntil,.105)
  }
  const drive=bus(music,0)
  const active=new Set(), loops=[], last=new Map(), next=new Map()
  const answer=bus(music,1)
  const bar=bank.music.bed.duration/(bank.bars??8)
  let epoch, startTime, pending, from=false, closed=false, target=false
  function play(buffer,out,time,loop=false,position,offset=0) {
    const s=ctx.createBufferSource()
    s.buffer=buffer
    s.loop=loop
    const p=position?pointSource(ctx,out,position):null
    s.connect(p??out)
    s.onended=()=>{active.delete(s);s.disconnect();p?.disconnect()}
    s.start(time,offset)
    return s
  }
  function start(firstBar=0) {
    if (closed || loops.length) return false
    if(!Number.isInteger(firstBar)||firstBar<0||firstBar>=(bank.bars??8)) throw RangeError('bar')
    const when=ctx.currentTime+.035, offset=firstBar*bar
    epoch=when-offset
    startTime=when
    if(firstBar){
      music.gain.setValueAtTime(0,when)
      music.gain.linearRampToValueAtTime(.48,when+.012)
    }
    for (const key of stems) loops.push(play(bank.music[key],key==='drive'?drive:music,when,true,null,offset))
    if(bank.music.answer) loops.push(play(bank.music.answer,answer,when,true,null,offset))
    return true
  }
  function response(on){
    if(closed || !bank.music.answer) return false
    answer.gain.setTargetAtTime(on?1:0,ctx.currentTime,.012)
    return true
  }
  function position(){
    if(closed || !loops.length) return null
    return Math.floor((Math.max(ctx.currentTime,startTime)-epoch)/bar+1e-9)%(bank.bars??8)
  }
  function battle(on) {
    if (closed || !loops.length || target===!!on) return false
    const now=ctx.currentTime
    const edge=epoch+Math.max(0,Math.ceil((now+.015-epoch)/bar))*bar
    // Retain a fade already under way. Replace only the next boundary.
    if (pending!==edge) from=target
    pending=edge
    target=!!on
    drive.gain.cancelScheduledValues(edge)
    drive.gain.setValueAtTime(from?1:0,edge)
    drive.gain.linearRampToValueAtTime(target?1:0,edge+bar/4)
    return edge
  }
  function se(id,position,strength=1) {
    const list=bank.sounds[id], now=ctx.currentTime
    if (!Number.isFinite(strength)||strength<=0||closed || !Array.isArray(list) || active.size>=6 ||
        now-(last.get(id)??-Infinity)<(cues[id]?.[0]??.19)) return false
    const i=next.get(id)??0
    const trim=strength<1?bus(fx,strength):null
    const s=play(list[i],trim??fx,now,false,position)
    if(trim){
      const end=s.onended
      s.onended=()=>{end();trim.disconnect()}
    }
    duck(id,strength,now)
    active.add(s)
    next.set(id,(i+1)%list.length)
    last.set(id,now)
    return true
  }
  function dispose() {
    if (closed) return
    closed=true
    const t=ctx.currentTime
    master.gain.setValueAtTime(master.gain.value,t)
    master.gain.linearRampToValueAtTime(0,t+.025)
    for (const s of [...loops,...active]) s.stop(t+.03)
    loops.length=0
    active.clear()
  }
  return {start,battle,se,dispose,response,position,ducking}
}
