import {palette} from './skills/tonejs-game-audio/assets/palette.mjs'
import {render} from './skills/tonejs-game-audio/assets/synth.mjs'
import {floors,footsteps,designs} from './skills/tonejs-game-audio/assets/foley.mjs'
import {matched} from './skills/tonejs-game-audio/assets/compare.mjs'
import {cameraListener,pointSource} from './skills/tonejs-game-audio/assets/space.mjs'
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

assert(Object.keys(palette).length===303 && floors.length===12,'palette size')
const pcm={createBuffer(_,length,sampleRate){
  const data=new Float32Array(length)
  return {numberOfChannels:1,length,sampleRate,getChannelData:()=>data}
}}
for(const id of floors) {
  const buffers=footsteps(pcm,id)
  assert(buffers.length===4 && buffers[0].length!==buffers[1].length,'variants '+id)
  check({music:bank.music,sounds:{step:buffers}})
}
for(const def of Object.values(designs)){
  const y=render(def),z=render(def)
  assert(y.every((v,i)=>v===z[i]),'repeatability')
}
const [ma,mb]=matched(x,Float32Array.of(.7,0,-.4))
assert(ma.length===mb.length && Math.abs(measure(ma).rms-measure(mb).rms)<1e-6,'A/B level')
const pos={x:2,y:1,z:-1}
ctx.createPanner=()=>({connect(){},disconnect(){},positionX:{},positionY:{},positionZ:{}})
const pan=pointSource(ctx,ctx.destination,pos)
assert(pan.positionX.value===2 && pan.positionZ.value===-1 && pan.distanceModel==='inverse','space')
const vec=()=>({clone:vec,set(x,y,z){Object.assign(this,{x,y,z});return this},applyQuaternion(){return this}})
const camera={position:vec(),quaternion:vec(),getWorldPosition(v){v.set(1,2,3)},getWorldQuaternion(){}}
let xyz,axes
ctx.listener={setPosition(...values){xyz=values},setOrientation(...values){axes=values}}
cameraListener(ctx,camera)()
assert(xyz.join()==='1,2,3' && axes.join()==='0,0,-1,0,1,0','camera')
