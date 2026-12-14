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

export async function prepare(T,bpm,style='harbor',floor='step-stone',mode='played') {
  if (style!=='classic') {
    const music=await arrange(T,style,bpm??styles[style]?.bpm,mode)
    return {music,sounds:foley(T.getContext(),floor)}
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
  const master=bus(output,.78), fx=bus(master,.53), music=bus(master,.48)
  const drive=bus(music,0)
  const active=new Set(), loops=[], last=new Map(), next=new Map()
  const bar=bank.music.bed.duration/8
  let epoch, pending, from=false, closed=false, target=false
  function play(buffer,out,time,loop=false,position) {
    const s=ctx.createBufferSource()
    s.buffer=buffer
    s.loop=loop
    const p=position?pointSource(ctx,out,position):null
    s.connect(p??out)
    s.onended=()=>{active.delete(s);s.disconnect();p?.disconnect()}
    s.start(time)
    return s
  }
  function start() {
    if (closed || loops.length) return false
    epoch=ctx.currentTime+.035
    for (const key of stems) loops.push(play(bank.music[key],key==='drive'?drive:music,epoch,true))
    return true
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
  return {start,battle,se,dispose}
}
