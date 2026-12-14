import {createGame} from './skills/tonejs-game-audio/assets/game.mjs'
import {measure,wav,check} from './skills/tonejs-game-audio/assets/check.mjs'
import {cues,stems} from './skills/tonejs-game-audio/assets/score.mjs'

function assert(ok,msg) { if (!ok) throw Error(msg) }
const events=[], sources=[]
const ctx={
  currentTime:0, destination:{},
  createGain(){return {connect(){},gain:{
    cancelScheduledValues(t){events.push(['cancel',t])},
    setValueAtTime(v,t){events.push(['set',v,t])},
    linearRampToValueAtTime(v,t){events.push(['fade',v,t])}
  }}},
  createBufferSource(){
    const s={connect(){},disconnect(){},start(t){this.at=t},stop(t){this.end=t}}
    sources.push(s)
    return s
  }
}
const x=Float32Array.of(0,.1,-.2,0)
const buf={length:4,numberOfChannels:1,duration:16,sampleRate:44100,getChannelData:()=>x}
const bank={music:Object.fromEntries(stems.map(k=>[k,buf])),
  sounds:Object.fromEntries(Object.keys(cues).map(k=>[k,[buf]]))}
assert(Object.keys(check(bank)).length===11,'bank')
assert(measure(x).first===1 && measure(x).last===2,'bounds')
assert(wav(x).length===52 && new DataView(wav(x).buffer).getUint32(24,true)===44100,'wav')
for (const bad of [NaN,Infinity,1.1]) {
  let rejected=false
  try { wav([bad]) } catch { rejected=true }
  assert(rejected,'invalid PCM')
}
const game=createGame(ctx,bank)
assert(game.start()&&!game.start()&&sources.length===3,'start once')
assert(sources.every(s=>s.at===.035 && s.loop),'sync')
ctx.currentTime=.6
assert(game.battle(true)===2.035,'next bar')
game.battle(false)
assert(events.at(-2)[1]===0 && events.at(-1)[1]===0,'withdraw pending fade')
assert(game.se('step')&&!game.se('step'),'cooldown')
ctx.currentTime=.8
assert(game.se('step'),'retrigger')
for (const id of ['focus','accept','back','impact']) assert(game.se(id),id)
assert(!game.se('deny'),'voice cap')
sources[3].onended()
assert(game.se('deny'),'recycle')
game.dispose()
game.dispose()
assert(!game.start()&&!game.se('focus')&&sources.at(-1).end>.8,'dispose')
