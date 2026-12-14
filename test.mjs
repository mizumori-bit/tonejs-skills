import {materials,motions,materialPlan,materialSound} from './skills/tonejs-game-audio/assets/materials.mjs'
import {stereoRooms,voiceModes,createStereo,mixMonoPan,mixPanSweep,applyLoopReverb,applyOneShotReverb,applyPingPongDelay,shapeStereoTone,finalizeStereoSe,meterStereo,stereoToAudioBuffer,synthVoiceStereo,pluckHarp} from './skills/tonejs-game-audio/assets/stereo.mjs'
import {PROVENANCE,acousticConstants,getConstant,listConstants,validateConstants,barModeFreqs,airAbsorptionDbPer100m,sabineRt60,minnaertFreqHz,surfaceAbsorptionAtHz} from './skills/tonejs-game-audio/assets/constants.mjs'
import {LAYERS,validateRecipe,createPipeline} from './skills/tonejs-game-audio/assets/pipeline.mjs'
import {synthesizeTransient,transientLayer} from './skills/tonejs-game-audio/assets/transient.mjs'
import {residualPresets,synthesizeResidual,residualLayer,synthesizeGranularRubble} from './skills/tonejs-game-audio/assets/residual.mjs'
import {deriveModes,createModalBody,coupledCollision,modalLayer} from './skills/tonejs-game-audio/assets/modal.mjs'
import {mechanicalTypes,createMechanicalEngine,synthesizeMechanical,mechanicalLayer} from './skills/tonejs-game-audio/assets/mechanical.mjs'
import {frictionMotions,pairProperties,synthesizeFriction,frictionLayer} from './skills/tonejs-game-audio/assets/friction.mjs'
import {fluidTypes,synthesizeFluid,fluidLayer} from './skills/tonejs-game-audio/assets/fluid.mjs'
import {validateTimeline,resolveTimeline,renderTimeline,timelineLayer} from './skills/tonejs-game-audio/assets/timeline.mjs'
import {scaleTypes,mechLandingTimeline,synthesizeLargeScale,scaleLayer} from './skills/tonejs-game-audio/assets/scale.mjs'
import {materialBuffers} from './skills/tonejs-game-audio/assets/material-bank.mjs'
import {metal,gestures} from './skills/tonejs-game-audio/assets/metal.mjs'
import {inspectAudio,inspectLegacy,suggest} from './skills/tonejs-game-audio/assets/reference.mjs'
import {masterBank,printMix,meter,matchStereo,replaceSteps,listenStereo} from './skills/tonejs-game-audio/assets/mixing.mjs'
import {validateScore,tide,lineEvents} from './skills/tonejs-game-audio/assets/composition.mjs'
import {repeatReference,mix} from './skills/tonejs-game-audio/assets/compare.mjs'
import {instruments,phrasing,soloVoice,pluckBass,groove} from './skills/tonejs-game-audio/assets/performance.mjs'
import {matchVersions,performancePlayer} from './skills/tonejs-game-audio/assets/compare.mjs'
import {contact,contactPlan,landingDefaults,actions,surfaces} from './skills/tonejs-game-audio/assets/contact.mjs'
import {contactBuffers} from './skills/tonejs-game-audio/assets/foley.mjs'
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
  createGain(){return {connect(){},disconnect(){},gain:{
    setTargetAtTime(v,t){events.push(["target",v,t])},
    cancelScheduledValues(t){events.push(['cancel',t])},
    setValueAtTime(v,t){events.push(['set',v,t])},
    linearRampToValueAtTime(v,t){events.push(['fade',v,t])}
  }}},
  createBufferSource(){
    const s={connect(){},disconnect(){},start(t,offset){this.at=t;this.offset=offset},stop(t){this.end=t}}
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

const reference=contact(),contactCopy=contact()
assert(reference.every((v,i)=>v===contactCopy[i]),'fixed seed')
assert(contactPlan({size:2}).modes[0].freq*2===contactPlan().modes[0].freq,'size scaling')
assert(contactPlan({hardness:1}).duration<contactPlan({hardness:0}).duration,'force pulse')
assert(contactPlan({damping:1}).modes[0].seconds<contactPlan({damping:0}).modes[0].seconds,'damping')
assert(measure(contact({speed:1})).rms<measure(contact({speed:5})).rms,'impact speed')
assert(measure(contact({speed:0})).peak===0,'stationary')
assert(contactPlan({point:.5}).modes[1].weight<contactPlan({point:.25}).modes[1].weight,'strike node')
const hops=contactPlan({material:'rubber',action:'bounce'}).contacts
assert(hops.length>3 && hops.slice(2).every(({at,gain},i)=>
  at-hops[i+1].at<hops[i+1].at-hops[i].at && gain<hops[i+1].gain),'rebound')
for(const invalid of [{speed:NaN},{material:'toString'},{action:'unknown'},{size:0},{seed:-1},{point:2}]){
  let failed=false
  try{contact(invalid)}catch(e){failed=e instanceof RangeError}
  assert(failed,'invalid contact')
}
for(const material of Object.keys(surfaces)) for(const action of Object.keys(actions)){
  const options={...(action==='land'?landingDefaults:{}),material,action}
  const buffers=contactBuffers(pcm,options)
  check({music:bank.music,sounds:{hit:buffers}})
  assert(buffers.length===4 && buffers[0].getChannelData(0).some((v,i)=>v!==buffers[1].getChannelData(0)[i]),'four takes')
  for(const speed of [.2,8]){
    const hit=contact({...options,speed,size:speed===8?3:.5,hardness:speed===8?1:0})
    const m=measure(hit)
    assert(m.first>=0 && m.peak<=.229 && m.seam<.0001,'bounds')
  }
}
const spatialGame=createGame(ctx,{...bank,sounds:{land:contactBuffers(pcm,landingDefaults)}})
assert(!spatialGame.se('land',pos,0) && spatialGame.se('land',pos,.5),'physical trigger')
sources.at(-1).onended()
spatialGame.dispose()

for(const style of Object.keys(instruments)){
  for(const bpm of [70,112,170]){
    const grid=phrasing(style,bpm,false), perf=phrasing(style,bpm)
    assert(grid.length===perf.length && grid.length===26,'note count')
    assert(grid.every((e,i)=>e.midi===perf[i].midi && e.grid===perf[i].grid &&
      Math.abs(e.at-perf[i].at)<.015),'bounded timing and shared score')
    assert(perf.every((e,i)=>e.at+e.length<(perf[i+1]?.at??32*60/bpm)),'gate duration')
    assert(perf.some(e=>e.vibrato) && perf.some(e=>!e.vibrato),'articulation contrast')
    assert(perf.some(e=>e.slide)!==(style==='harbor'),'slur routing')
  }
  const event=phrasing(style,112)[0]
  const one=soloVoice(instruments[style],440,event)
  const two=soloVoice(instruments[style],440,event)
  assert(one.every((v,i)=>v===two[i]) && measure(one).first>=0 && one.at(-1)===0,'seed and release')
}
const plucked=pluckBass(73.42,1.5)
assert(plucked.at(-1)===0 && measure(plucked).rms>.01,'bass')
assert(groove(2,0,'kick').shift===0 && groove(2,1,'hat').shift>0,'groove')
const three=matchVersions([x,x.map(v=>v*.3),x.map(v=>v*.5)])
assert(three.every(v=>Math.abs(measure(v).rms-.038)<.000001),'three matched')
ctx.createBuffer=pcm.createBuffer
const gains=[]
ctx.createGain=()=>({connect(){},disconnect(){},gain:{setTargetAtTime(value){gains.push(value)}}})
const player=performancePlayer(ctx,three,Float32Array.of(.14))
assert(sources.slice(-4).every(s=>s.at===ctx.currentTime+.04 && s.loop),'common start')
player.choose(2,true)
assert(gains.join()==='0,0,1,1','land and C')
player.choose(0,false)
assert(gains.slice(-4).join()==='1,0,0,0','back to A')
player.stop()
player.stop()
assert(sources.slice(-4).every(s=>s.end>ctx.currentTime),'fade and stop')

assert(validateScore(tide)===64,'16 bars')
assert(tide[0].lead.map(x=>x[1]).join()===tide[12].lead.map(x=>x[1]).join(),'return')
for(const bad of [{lead:[[0,60,2],[1,62,.5]]},{answer:[[3.9,62,.4]]},
  {voicing:[38,52,52,62,67]},{energy:0},{lead:[[NaN,65,1]]}]){
  let rejected=false
  try {validateScore([{...tide[0],...bad}])} catch(e){rejected=e instanceof RangeError}
  assert(rejected,'invalid score')
}
for(const part of ['lead','answer']) for(const bpm of [70,86,112,144,170]){
  const notes=lineEvents(tide,part,'ruins',bpm)
  assert(notes.length>20 && notes.every((e,i)=>e.at>=0 && e.at+e.length<=64*60/bpm &&
    (!i||e.at>notes[i-1].at)),'note bounds')
}
assert(repeatReference(x,8)[5]===x[1] && repeatReference(x,7).length===7,'reference repeat')
const music5={...bank.music,answer:buf}, compositionBank={music:music5,bars:16,sounds:{}}
const seekCtx={...ctx,currentTime:0,createGain(){return {connect(){},gain:{
 setValueAtTime(){},linearRampToValueAtTime(){},cancelScheduledValues(){},setTargetAtTime(){}}}}}
const session=createGame(seekCtx,compositionBank)
assert(session.start(8) && session.position()===8,'seek to development')
assert(sources.slice(-4).every(s=>s.offset===8 && s.at===.035),'synchronous fourth stem')
seekCtx.currentTime=.4
assert(Math.abs(session.battle(true)-1.035)<1e-6,'boundary is one bar')
assert(session.response(false) && session.response(true),'answer mute')
seekCtx.currentTime=8.04
assert(session.position()===0,'wrap')
session.dispose()
assert(session.position()===null,'stopped')
assert(mix(compositionBank,'battle')[1]>mix(compositionBank,'battle',false)[1],'answer in mix')

const targets=[]
const stereoCtx={...ctx,createBuffer(numberOfChannels,length,sampleRate){
  const data=Array.from({length:numberOfChannels},()=>new Float32Array(length))
  return {numberOfChannels,length,sampleRate,duration:length/sampleRate,getChannelData:i=>data[i]}
},createGain(){return {connect(){},disconnect(){},gain:{cancelScheduledValues(){},
  setTargetAtTime(v,t){targets.push([v,t])},setValueAtTime(){},linearRampToValueAtTime(){}}}}}
const tone=stereoCtx.createBuffer(1,4410,44100)
tone.getChannelData(0).forEach((_,i,a)=>a[i]=.24*Math.sin(2*Math.PI*i/100))
const original={bars:16,music:Object.fromEntries(Object.keys(music5).map(k=>[k,tone])),
  sounds:{accept:[buf],land:[buf],impact:[buf]}}
const hall=masterBank(stereoCtx,original)
assert(hall.sounds.accept[0]===buf && hall.sounds.land[0].length>4,'dry UI and room tail')
assert(masterBank(stereoCtx,hall,'dry')===original,'bypass')
replaceSteps(stereoCtx,hall,[buf])
assert(hall.sounds.step[0]!==buf && original.sounds.step[0]===buf,'floor')
for(let c=0;c<2;c++)for(let i=0;i<tone.length;i++)
  assert(Object.values(hall.music).reduce((n,b)=>n+Math.abs(b.getChannelData(c)[i]),0)<.77001,'stem budget')
const [before,after]=matchStereo(printMix(original),printMix(hall))
assert(Math.abs(meter(before).rms-meter(after).rms)<1e-7 && meter(after).correlation<1,'matched stereo')
const pcm16=new DataView(wav([Float32Array.of(1,0),Float32Array.of(-1,.5)]).buffer)
assert(pcm16.getUint16(22,true)===2 && pcm16.getInt16(46,true)===-32767 &&
  pcm16.getInt16(50,true)===16384 && pcm16.byteLength===52,'interleaving')
const ab=listenStereo(stereoCtx,before,after)
ab.switchTo(1)
ab.stop()
const live=createGame(stereoCtx,hall)
live.se('land')
live.se('impact')
assert(targets.at(-2)[0]===.66 && targets.at(-1)[1]===stereoCtx.currentTime+.14,'retain deeper duck')
live.ducking(false)
assert(targets.at(-1)[0]===1,'restore')
live.dispose()

for(const kind of Object.keys(gestures)){
 const y=metal({kind}),again=metal({kind}),other=metal({kind,seed:9})
 assert(measure(y).peak<=.22001 && y.at(-1)===0,'metal peak and tail')
 assert(y.every((v,i)=>v===again[i]) && y.some((v,i)=>v!==other[i]),'seeded contacts')
 assert(metal(suggest(inspectAudio(y).events[0])).length>0,'optional recipe')
}
const ticks=new Float32Array(9000)
ticks[441]=ticks[706]=ticks[7056]=1
const groups=inspectAudio(ticks).events
assert(groups.length===2 && groups[0].hitsMs.length===2,'separate clicks and islands')
assert(Math.abs(groups[0].hitsMs[1]-groups[0].hitsMs[0]-6)<.8,'timing')
assert(inspectAudio(new Float32Array(99)).events.length===0,'silence')
const wave=Float32Array.from({length:13230},(_,i)=>.1*Math.sin(2*Math.PI*440*i/44100))
assert(Math.abs(inspectAudio(wave).events[0].modes[0].hz-440)<2,'resonance')
const legacyReport=inspectLegacy({version:1,length:256,hop:256,rate:44100,
 frames:[{rms:.2,tones:[[440,.1]]},{rms:0,tones:[]}]})
assert(legacyReport.hop===256 && legacyReport.events[0].modes[0].hz===440,'legacy grid')
for(const fn of [()=>metal({gap:-1}),()=>metal({pitch:NaN}),()=>inspectLegacy({}),()=>inspectAudio(Float32Array.of(NaN))]){
 let caught=false
 try{fn()}catch{caught=true}
 assert(caught,'reject invalid settings')
}

for(const material of Object.keys(materials))for(const motion of Object.keys(motions)){
 const opts={material,motion},y=materialSound(opts),m=measure(y)
 assert(m.peak<=.22301&&m.peak>.01&&m.seam===0,'material levels '+material+motion)
 const plan=materialPlan(opts)
 assert(plan.frames===y.length && plan.hits.every((h,i)=>!i||
  (h.at>plan.hits[i-1].at && h.strength<plan.hits[i-1].strength)),'impact timing')
}
const pluck=materialSound(),same=materialSound(),variation=materialSound({seed:1})
assert(pluck.every((v,i)=>v===same[i])&&variation.some((v,i)=>v!==pluck[i]),'material seeds')
assert(materialSound({force:0}).every(v=>v===0),'zero force')
assert(measure(materialSound({force:.2})).rms<measure(pluck).rms,'force dynamics')
assert(materialPlan({damping:.9}).decay<materialPlan().decay,'damping')
const objects=materialBuffers(stereoCtx,{material:'glass',seed:65535},'hall')
assert(objects.length===4&&objects.every(b=>measure(b.getChannelData(0)).peak<.23),'room levels')
const objectPlayer=createGame(stereoCtx,{...hall,sounds:{object:objects}})
assert(objectPlayer.se('object')&&!objectPlayer.se('object'),'object playback throttle')
objectPlayer.dispose()
for(const bad of [{motion:'roll'},{material:'toString'},{force:Infinity},{damping:-1},{point:2},{size:0},{seed:.4}]){
 let failed=false
 try{materialSound(bad)}catch{failed=true}
 assert(failed,'invalid material input')
}

// v0.9.0 stereo DSP, FDN reverb, role-separated voices and oscillation-safe harp
for(const mode of voiceModes){
 const a=synthVoiceStereo({hz:440,length:.25,release:.12,velocity:.8,mode,seed:19})
 const b=synthVoiceStereo({hz:440,length:.25,release:.12,velocity:.8,mode,seed:19})
 const m=meterStereo(a)
 assert(m.peak>.01 && m.peak<=1.5 && a[0].at(-1)===0 && a[1].at(-1)===0,'stereo voice '+mode)
 assert(a[0].every((v,i)=>v===b[0][i]) && a[1].every((v,i)=>v===b[1][i]),'stereo voice seed '+mode)
}
for(const hz of [196,523.25,1046.5,1568,2637]){
 const h=pluckHarp(hz,.35,.85,31), mh=measure(h)
 assert(mh.first>=0 && mh.peak<1 && h.at(-1)===0,'oscillation-safe harp '+hz)
}
const sweepTest=createStereo(8820)
mixPanSweep(sweepTest,pluckHarp(523.25,.18,.8,7),0,.8,-.7,.7)
assert(meterStereo(sweepTest).correlation<.95,'pan sweep stereo spread')
const ping=applyPingPongDelay(sweepTest,.06,.25,.3,3600,false)
assert(meterStereo(ping).rms>.01 && ping[0].some((v,i)=>i>3000 && Math.abs(v-sweepTest[0][i])>1e-4),'ping-pong delay tap')
for(const room of Object.keys(stereoRooms)){
 const wet=applyOneShotReverb(sweepTest,room,.45,.25)
 const m=meterStereo(wet)
 assert(wet[0].length>sweepTest[0].length && m.correlation<.95 && m.monoRatio>.65,'fdn room '+room)
 const loop=applyLoopReverb(sweepTest,room,.4)
 assert(loop[0].length===sweepTest[0].length && meterStereo(loop).correlation<.98,'loop fdn '+room)
}
const dryPass=applyLoopReverb(sweepTest,'dry',.5)
assert(dryPass[0].every((v,i)=>v===sweepTest[0][i]),'dry reverb bypass')
const shaped=shapeStereoTone(sweepTest,{hpHz:30,lowDb:2,airDb:2.5,monoBelowHz:140,width:1.15})
const fin=finalizeStereoSe(shaped,{targetPeak:.62,maxRms:.14,softDrive:1.15})
const fm=meterStereo(fin)
assert(fm.peak<=.62001 && fm.rms<=.14001 && fm.seam===0,'finalize stereo se bounds')
const abuf=stereoToAudioBuffer(stereoCtx,fin)
assert(abuf.numberOfChannels===2 && abuf.length===fin[0].length,'stereo buffer conversion')
const monoPanBuf=createStereo(4410)
mixMonoPan(monoPanBuf,pluckHarp(440,.08,.8,3),0,1,0,true)
assert(Math.abs(monoPanBuf[0][100]-monoPanBuf[1][100])<1e-6,'center pan equal L/R')
for(const fn of [
 ()=>createStereo(0),
 ()=>applyLoopReverb(sweepTest,'unknown'),
 ()=>synthVoiceStereo({hz:440,length:.2,mode:'unknown'}),
 ()=>synthVoiceStereo({hz:NaN,length:.2,mode:'pad'}),
 ()=>pluckHarp(20,.3),
 ()=>pluckHarp(440,.3,0)
]){
 let failed=false
 try{fn()}catch(e){failed=e instanceof RangeError}
 assert(failed,'reject invalid stereo input')
}

// v0.9.1 finalizeStereoSe short-buffer (1-45ms), boundary, NaN/Inf, raw & dynamic regression tests
const makeSineStereo=(ms,amp=.8,hz=440)=>{
 const n=Math.max(1,Math.round(44100*ms/1000))
 const l=new Float32Array(n),r=new Float32Array(n)
 for(let i=0;i<n;i++){const v=amp*Math.sin(2*Math.PI*hz*i/44100);l[i]=v;r[i]=v}
 return [l,r]
}
for(const ms of [1,2,5,10,20,35,44,45,100]){
 const input=makeSineStereo(ms,.8,440), copyL=input[0].slice()
 const out=finalizeStereoSe(input,{targetPeak:.64,maxRms:.16,softDrive:1.15})
 const m=meterStereo(out)
 assert(out[0].length<=input[0].length && out[0].length===out[1].length,'short len bound '+ms)
 assert(m.rms<=.16001 && m.peak<=.64001,'short rms/peak bound '+ms+' rms='+m.rms)
 assert(out[0][0]===0 && out[0].at(-1)===0 && out[1][0]===0 && out[1].at(-1)===0,'short fade endpoints '+ms)
 assert(input[0].every((v,i)=>v===copyL[i]),'non-destructive input '+ms)
}
for(const n of [1,2,3,4]){
 const l=new Float32Array(n).fill(.5),r=new Float32Array(n).fill(-.5)
 const out=finalizeStereoSe([l,r],{targetPeak:.64,maxRms:.16})
 assert(out[0].length===n && out[0][0]===0 && out[0].at(-1)===0,'tiny boundary n='+n)
}
const silentOut=finalizeStereoSe([new Float32Array(400),new Float32Array(400)])
assert(meterStereo(silentOut).peak===0,'silent input stays silent')
const softRaw=finalizeStereoSe(makeSineStereo(60,.1,440),{normalize:false})
const loudRaw=finalizeStereoSe(makeSineStereo(60,.5,440),{normalize:false})
assert(meterStereo(loudRaw).rms>meterStereo(softRaw).rms*4,'normalize:false preserves level ratio')
const clipRaw=finalizeStereoSe(makeSineStereo(60,2.5,440),{normalize:false,ceiling:.9})
assert(meterStereo(clipRaw).peak<=.90001,'raw mode enforces ceiling')
const softDyn=finalizeStereoSe(makeSineStereo(60,.08,440),{mode:'dynamic',targetPeak:.64,maxRms:.25})
const loudDyn=finalizeStereoSe(makeSineStereo(60,.45,440),{mode:'dynamic',targetPeak:.64,maxRms:.25})
assert(meterStereo(loudDyn).rms>meterStereo(softDyn).rms*2 && meterStereo(loudDyn).rms<=.25001,'dynamic mode preserves contrast & ceiling')
for(const bad of [
 ()=>finalizeStereoSe([new Float32Array(0),new Float32Array(0)]),
 ()=>finalizeStereoSe([new Float32Array(10),new Float32Array(8)]),
 ()=>finalizeStereoSe([Float32Array.of(0,NaN,0),Float32Array.of(0,0,0)]),
 ()=>finalizeStereoSe([Float32Array.of(0,Infinity,0),Float32Array.of(0,0,0)]),
 ()=>finalizeStereoSe(makeSineStereo(20),{mode:'unknown'}),
 ()=>finalizeStereoSe(makeSineStereo(20),{maxRms:0})
]){
 let failed=false
 try{bad()}catch(e){failed=e instanceof RangeError}
 assert(failed,'reject invalid finalizeStereoSe input')
}

// v0.10.0 acoustic constants library and 9-layer common pipeline
assert(validateConstants(acousticConstants)>=30,'constants validated')
assert(PROVENANCE.every(p=>listConstants({provenance:p}).length>=1),'all 5 provenance classes represented')
assert(Math.abs(getConstant('air.speed_of_sound_20c').value-343.2)<1e-6,'speed of sound')
const freeBar=barModeFreqs(200,'free-free',4)
assert(freeBar.length===4 && Math.abs(freeBar[1]-551.2)<.1,'euler-bernoulli free bar')
assert(airAbsorptionDbPer100m(8000)>airAbsorptionDbPer100m(1000) && airAbsorptionDbPer100m(1000)>airAbsorptionDbPer100m(250),'air absorption monotonic')
assert(Math.abs(sabineRt60(100,140,.2)-.575)<.005,'sabine rt60')
assert(Math.abs(minnaertFreqHz(.001)-3260)<1,'minnaert bubble resonance')
for(const bad of [
 ()=>getConstant('missing.id'),
 ()=>listConstants({provenance:'FAKE'}),
 ()=>barModeFreqs(0,'free-free'),
 ()=>barModeFreqs(200,'fixed'),
 ()=>airAbsorptionDbPer100m(-5),
 ()=>sabineRt60(100,100,0),
 ()=>minnaertFreqHz(0)
]){
 let failed=false
 try{bad()}catch(e){failed=e instanceof RangeError}
 assert(failed,'reject invalid constant query')
}

assert(LAYERS.length===9 && LAYERS[0]==='excitation' && LAYERS[8]==='mixing','9-layer architecture')
const pipe=createPipeline({
 excitation:({stereo,params,rand})=>{
  const amp=params.amp??.5
  for(let i=0;i<Math.min(stereo[0].length,200);i++){
   const v=amp*(rand()*2-1)*Math.exp(-i/50)
   stereo[0][i]+=v; stereo[1][i]+=v
  }
  return stereo
 },
 propagation:({stereo,params})=>applyOneShotReverb(stereo,params.room??'open',params.send??.3,.15),
 mixing:({stereo,params})=>finalizeStereoSe(stereo,params)
})
const recipe={id:'test-hit',durationSec:.1,seed:7,layers:{
 excitation:{amp:.6},
 propagation:{room:'open',send:.35},
 mixing:{targetPeak:.55,maxRms:.14}
}}
assert(validateRecipe(recipe),'valid recipe')
const rFull=pipe.render(recipe,{inspect:true})
const rAgain=pipe.render(recipe)
assert(rFull.trace.length===3 && rFull.metrics.peak<=.55001 && rFull.metrics.seam===0,'pipeline inspect & bounds')
assert(rFull.stereo[0].every((v,i)=>v===rAgain.stereo[0][i]),'pipeline determinism')
const rDry=pipe.render(recipe,{bypass:['propagation']})
assert(rDry.stereo[0].length<rFull.stereo[0].length,'pipeline layer bypass')
for(const bad of [
 ()=>validateRecipe({}),
 ()=>validateRecipe({id:'x',durationSec:0,layers:{}}),
 ()=>validateRecipe({id:'x',durationSec:.2,layers:{bogus:{}}}),
 ()=>createPipeline({bogus:()=>{}})
]){
 let failed=false
 try{bad()}catch(e){failed=e instanceof RangeError}
 assert(failed,'reject invalid pipeline recipe')
}

// v0.11.0 transient, procedural residual and advanced coupled modal synthesis
const trSoft=synthesizeTransient({velocity:.25,hardness:.8,seed:5})
const trHard=synthesizeTransient({velocity:.92,hardness:.8,seed:5})
const trSame=synthesizeTransient({velocity:.92,hardness:.8,seed:5})
assert(measure(trHard).rms>measure(trSoft).rms && trHard.at(-1)===0 && trHard[0]===0,'transient velocity & fade')
assert(trHard.every((v,i)=>v===trSame[i]),'transient determinism')
assert(synthesizeTransient({velocity:0}).every(v=>v===0),'zero velocity transient')
for(const bad of [()=>synthesizeTransient({velocity:2}),()=>synthesizeTransient({microHits:0}),()=>synthesizeTransient({hardness:-1})]){
 let failed=false; try{bad()}catch(e){failed=e instanceof RangeError}; assert(failed,'reject invalid transient')
}

for(const preset of Object.keys(residualPresets)){
 const monoR=synthesizeResidual({preset,durationSec:.25,seed:7})
 assert(measure(monoR).first>=0 && monoR[0]===0 && monoR.at(-1)===0,'residual mono '+preset)
 const stR=synthesizeResidual({preset,durationSec:.25,stereoWidth:.75,seed:7})
 const sm=meterStereo(stR)
 assert(sm.rms>.001 && sm.correlation<.85 && sm.seam===0,'residual stereo '+preset)
}
const resA=synthesizeResidual({preset:'stone_grit',durationSec:.2,seed:1})
const resB=synthesizeResidual({preset:'stone_grit',durationSec:.2,seed:2})
assert(resA.some((v,i)=>v!==resB[i]),'residual seed variation')
for(const bad of [()=>synthesizeResidual({preset:'none'}),()=>synthesizeResidual({density:2})]){
 let failed=false; try{bad()}catch(e){failed=e instanceof RangeError}; assert(failed,'reject invalid residual')
}

const shortBar=deriveModes({material:'steel',shape:'bar',boundary:'free-free',lengthM:.2,thicknessM:.008})
const longBar=deriveModes({material:'steel',shape:'bar',boundary:'free-free',lengthM:.55,thicknessM:.008})
const clampedBar=deriveModes({material:'steel',shape:'bar',boundary:'clamped-free',lengthM:.2,thicknessM:.008})
assert(longBar.fundamentalHz<shortBar.fundamentalHz,'longer bar lowers fundamental')
assert(clampedBar.fundamentalHz<shortBar.fundamentalHz,'clamped-free lowers fundamental vs free-free')

const bodyRing=createModalBody({material:'brass',shape:'shell',lengthM:.12,thicknessM:.004,damping:.08,seed:3})
const doubleHit=bodyRing.renderStrikes([{atSec:0,velocity:.7},{atSec:.045,velocity:.65}],.35)
assert(measure(doubleHit).first>=0 && doubleHit.at(-1)===0,'stateful re-excitation')

const pairZero=coupledCollision({coupling:0,strikerPan:-.5,targetPan:.5,durationSec:.3,seed:9})
const pairCoupled=coupledCollision({coupling:.35,strikerPan:-.5,targetPan:.5,durationSec:.3,seed:9})
assert(measure(pairCoupled.strikerPcm).rms>.001 && measure(pairCoupled.targetPcm).rms>.001,'both bodies resonate')
assert(pairCoupled.targetPcm.some((v,i)=>Math.abs(v-pairZero.targetPcm[i])>1e-5),'coupling transfers striker energy')
assert(meterStereo(pairCoupled.stereo).correlation<.99,'two-body stereo separation')

const realismPipe=createPipeline({
 transient:transientLayer,
 resonator:modalLayer,
 residual:residualLayer,
 propagation:({stereo,params})=>applyOneShotReverb(stereo,params.room??'open',params.send??.35,.25),
 mixing:({stereo,params})=>finalizeStereoSe(stereo,params)
})
const realismOut=realismPipe.render({
 id:'steel-on-concrete',durationSec:.5,seed:14,
 layers:{
  transient:{velocity:.88,hardness:.9,roughness:.4,microHits:4,gain:.8},
  resonator:{striker:{material:'steel',shape:'bar',lengthM:.24,thicknessM:.009},target:{material:'concrete',shape:'plate',lengthM:.9,thicknessM:.06},coupling:.24},
  residual:{preset:'stone_grit',durationSec:.42,gain:.48,stereoWidth:.65},
  propagation:{room:'open',send:.32},
  mixing:{targetPeak:.66,maxRms:.15}
 }
},{inspect:true})
assert(realismOut.trace.length===5 && realismOut.metrics.peak<=.66001 && realismOut.metrics.seam===0,'v0.11.0 9-layer integration')
for(const bad of [()=>deriveModes({material:'unobtainium'}),()=>deriveModes({shape:'sphere'}),()=>coupledCollision({coupling:.9})]){
 let failed=false; try{bad()}catch(e){failed=e instanceof RangeError}; assert(failed,'reject invalid modal input')
}

// v0.12.0 continuous mechanical sound synthesis (all 9 mechanisms + glitch-free sweep)
for(const mechanism of mechanicalTypes){
 const st=synthesizeMechanical({mechanism,rpm:1800,load:.7,torque:.65,clearance:.18,wear:.2,durationSec:.25,seed:42})
 const m=meterStereo(st)
 assert(m.rms>.003 && m.peak<=.7 && m.seam===0,'mechanical render '+mechanism)
}
// Continuous rpm/load jump across consecutive 128-sample blocks must stay glitch-free (no step jump)
const eng=createMechanicalEngine({mechanism:'motor',rpm:600,load:.2,torque:.3,clearance:.15,wear:.15,seed:42})
const b1L=new Float32Array(256),b1R=new Float32Array(256),b2L=new Float32Array(256),b2R=new Float32Array(256)
eng.process(b1L,b1R)
eng.setParams({rpm:4200,load:.95,torque:.9,acceleration:.8})
eng.process(b2L,b2R)
assert(Math.abs(b2L[0]-b1L[255])<.25 && Number.isFinite(b2L[255]),'continuous smooth transition across rpm/load jump')
const swept=synthesizeMechanical({
 mechanism:'servo',rpm:400,load:.5,durationSec:.4,seed:42,
 curve:(_t,u)=>({rpm:400+2800*u,acceleration:u<.5?.6:-.6})
})
const sweptAgain=synthesizeMechanical({
 mechanism:'servo',rpm:400,load:.5,durationSec:.4,seed:42,
 curve:(_t,u)=>({rpm:400+2800*u,acceleration:u<.5?.6:-.6})
})
assert(swept[0].every((v,i)=>v===sweptAgain[0][i]),'mechanical curve determinism')
const mechPipe=createPipeline({excitation:mechanicalLayer,mixing:({stereo,params})=>finalizeStereoSe(stereo,params)})
const mechOut=mechPipe.render({id:'gear-box',durationSec:.3,seed:9,layers:{excitation:{mechanism:'gear',rpm:2100,teeth:24,clearance:.2},mixing:{targetPeak:.6,maxRms:.16}}})
assert(mechOut.metrics.peak<=.60001 && mechOut.metrics.seam===0,'mechanical pipeline integration')
for(const bad of [()=>createMechanicalEngine({mechanism:'laser'}),()=>createMechanicalEngine({rpm:-10}),()=>createMechanicalEngine({teeth:2}),()=>synthesizeMechanical({durationSec:0})]){
 let failed=false; try{bad()}catch(e){failed=e instanceof RangeError}; assert(failed,'reject invalid mechanical input')
}

// v0.13.0 two-material friction (stick-slip) and fluid/aerodynamic synthesis
const rubberAsphalt=pairProperties('rubber','asphalt')
const woodWood=pairProperties('wood','wood')
assert(rubberAsphalt.mu>woodWood.mu && rubberAsphalt.stickiness>0,'canonical material pair properties')
for(const motion of frictionMotions){
 const f=synthesizeFriction({object:'steel',surface:'concrete',motion,speed:.7,pressure:.75,durationSec:.3,seed:17})
 const fm=meterStereo(f)
 assert(fm.rms>.002 && fm.peak<=.7 && fm.seam===0,'friction motion '+motion)
}
const fZero=synthesizeFriction({speed:0,durationSec:.2})
assert(meterStereo(fZero).peak===0,'zero speed friction silent')
const fA=synthesizeFriction({object:'wood',surface:'wood',motion:'creak',durationSec:.25,seed:5})
const fB=synthesizeFriction({object:'wood',surface:'wood',motion:'creak',durationSec:.25,seed:5})
assert(fA[0].every((v,i)=>v===fB[0][i]),'friction determinism')
for(const bad of [()=>pairProperties('lava','wood'),()=>synthesizeFriction({motion:'fly'}),()=>synthesizeFriction({pressure:2})]){
 let failed=false; try{bad()}catch(e){failed=e instanceof RangeError}; assert(failed,'reject invalid friction input')
}

for(const type of fluidTypes){
 const fl=synthesizeFluid({type,intensity:.75,size:1,durationSec:.35,seed:23})
 const m=meterStereo(fl)
 assert(m.rms>.001 && m.peak<=.75 && m.seam===0,'fluid render '+type)
}
const dropSmall=synthesizeFluid({type:'droplet',size:.5,durationSec:.25,seed:9})
const dropLarge=synthesizeFluid({type:'droplet',size:2.0,durationSec:.25,seed:9})
assert(dropSmall[0].some((v,i)=>v!==dropLarge[0][i]),'droplet size changes Minnaert response')
const natPipe=createPipeline({excitation:frictionLayer,residual:fluidLayer,mixing:({stereo,params})=>finalizeStereoSe(stereo,params)})
const natOut=natPipe.render({id:'wet-skid',durationSec:.35,seed:12,layers:{
 excitation:{object:'rubber',surface:'asphalt',motion:'skid',speed:.8,pressure:.8,gain:.7},
 residual:{type:'rain',intensity:.6,gain:.45},
 mixing:{targetPeak:.65,maxRms:.16}
}})
assert(natOut.metrics.peak<=.65001 && natOut.metrics.seam===0,'friction+fluid pipeline integration')
for(const bad of [()=>synthesizeFluid({type:'plasma'}),()=>synthesizeFluid({intensity:2}),()=>synthesizeFluid({durationSec:.01})]){
 let failed=false; try{bad()}catch(e){failed=e instanceof RangeError}; assert(failed,'reject invalid fluid input')
}

// v0.13.1 ISO 354 / ASTM C423 octave-band surface absorption + Farnell/SDT constants + wind/fire/waves tuning
assert(surfaceAbsorptionAtHz('carpet_heavy',2000)>surfaceAbsorptionAtHz('concrete_smooth',2000),'carpet absorbs more high frequencies than concrete')
assert(surfaceAbsorptionAtHz('snow_fresh',1000)>surfaceAbsorptionAtHz('water',1000),'fresh snow absorbs far more than water')
assert(surfaceAbsorptionAtHz('surface.absorption.wood_floor',500)>0 && surfaceAbsorptionAtHz('wood_floor',4000)<=1,'full or short surface id interpolation')
for(const id of ['fluid.wind_resonance_hz','fluid.wind_resonance_q','fluid.fire_lapping_hz','fluid.fire_crackle_hz','fluid.wave_period_sec','fracture.powerlaw_exponent']){
 assert(getConstant(id).id===id,'v0.13.1 acoustic constant present: '+id)
}
{
 let failed=false; try{surfaceAbsorptionAtHz('obsidian_unknown',1000)}catch(e){failed=e instanceof RangeError}
 assert(failed,'reject unknown surface absorption key')
}
// Full-cycle ocean waves & outdoor wind/fire check (verifies non-silent, bounded peak, zero seam)
for(const [type,dur] of [['wind',1.2],['gust',1.2],['fire',1.2],['waves',4.2]]){
 const st=synthesizeFluid({type,intensity:.78,size:1,turbulence:.6,durationSec:dur,seed:31})
 const m=meterStereo(st)
 assert(m.rms>.008 && m.peak<=.72 && m.seam===0,'v0.13.1 tuned fluid '+type)
}

// v0.13.2 literature-calibrated granular rockfall, remaining fluids & friction checks
for(const id of [
 'fluid.jet_strouhal_peak','fluid.jet_lss_band_hz','fluid.jet_fss_band_hz',
 'fluid.droplet_crater_delay_s','fluid.rain_mp_lambda_ref',
 'friction.creak_band_hz','friction.squeal_band_hz','friction.rolling_band_hz',
 'granular.rock_crunch_band_hz','granular.rock_contact_q'
]){
 assert(getConstant(id).id===id,'v0.13.2 literature constant present: '+id)
}
const rubbleA=synthesizeGranularRubble({intensity:.85,size:1,density:.75,dryness:.9,durationSec:.8,seed:41})
const rubbleB=synthesizeGranularRubble({intensity:.85,size:1,density:.75,dryness:.9,durationSec:.8,seed:41})
const rubbleM=meterStereo(rubbleA)
assert(rubbleM.rms>.02 && rubbleM.peak<=.75 && rubbleM.seam===0 && rubbleM.correlation<.92,'granular rockfall stereo & dry bounds')
assert(rubbleA[0].every((v,i)=>v===rubbleB[0][i]),'granular rockfall determinism')
for(const bad of [()=>synthesizeGranularRubble({intensity:2}),()=>synthesizeGranularRubble({durationSec:.05}),()=>synthesizeGranularRubble({dryness:-.1})]){
 let failed=false; try{bad()}catch(e){failed=e instanceof RangeError}; assert(failed,'reject invalid granular rubble input')
}
// Verify remaining 7 tuned fluid types & all 4 tuned friction motions at realistic audition durations
for(const [type,dur] of [['whoosh',.8],['jet',1.0],['vortex',1.0],['water_flow',1.0],['droplet',.45],['bubbles',1.0],['rain',1.0]]){
 const st=synthesizeFluid({type,intensity:.75,size:1,turbulence:.6,durationSec:dur,seed:37})
 const m=meterStereo(st)
 assert(m.rms>.005 && m.peak<=.72 && m.seam===0,'v0.13.2 tuned fluid '+type)
}
for(const [obj,surf,mot] of [['wood','wood','creak'],['rubber','asphalt','skid'],['concrete','concrete','roll'],['steel','concrete','slide']]){
 const st=synthesizeFriction({object:obj,surface:surf,motion:mot,speed:.7,pressure:.78,durationSec:.65,seed:29})
 const m=meterStereo(st)
 assert(m.rms>.005 && m.peak<=.68 && m.seam===0,'v0.13.2 tuned friction '+mot)
}

// v0.14.0 causal event timeline & large-scale sound synthesis
const testTl={
 events:[
  {at:-.24,id:'pre',source:'tone',intensity:.6},
  {at:0,id:'hit',source:'tone',intensity:1.0},
  {at:.08,from:'hit',transfer:.5,source:'tone',propagate:({state})=>({freq:state.hitFreq*2})}
 ]
}
const resolvedTl=resolveTimeline(testTl)
assert(Math.abs(resolvedTl.anchorOffsetSec-.24)<1e-6 && resolvedTl.events[0].shiftedAt===0,'timeline shifts negative anticipation')
const tlReg={
 tone:({intensity,params})=>{
  const len=Math.round(.06*44100), buf=new Float32Array(len), hz=params.freq??220
  for(let i=0;i<len;i++) buf[i]=Math.sin(2*Math.PI*hz*i/44100)*Math.exp(-i/(.02*44100))*intensity*.5
  return {audio:buf,state:{hitFreq:hz}}
 }
}
const tlOut=renderTimeline(testTl,tlReg,{intensity:.8,inspect:true})
assert(tlOut.trace.length===3 && Math.abs(tlOut.trace[2].intensity-.4)<1e-3,'causal intensity propagation')
assert(meterStereo(tlOut.stereo).seam===0 && tlOut.anchorOffsetSec===.24,'timeline stereo & anchor')
for(const bad of [
 ()=>validateTimeline({events:[]}),
 ()=>validateTimeline({events:[{at:0,from:'ghost',source:'tone'}]}),
 ()=>resolveTimeline({events:[{at:0,from:'late',source:'tone'},{at:.2,id:'late',source:'tone'}]})
]){
 let failed=false; try{bad()}catch(e){failed=e instanceof RangeError}; assert(failed,'reject invalid timeline')
}

// All 10 large-scale phenomena render cleanly with causal trace & realistic bounds
for(const type of scaleTypes){
 const res=synthesizeLargeScale({type,intensity:.85,scale:1.0,distanceM:220,durationSec:type==='mech_landing'||type==='mech_footstep'||type==='heavy_drop'?null:1.1,seed:101,inspect:type==='mech_landing'})
 const m=meterStereo(res.stereo)
 assert(m.rms>.008 && m.peak<=.8801 && m.seam===0,'large-scale render '+type)
 if(type==='mech_landing'){
  assert(res.anchorOffsetSec===.26 && res.trace.length===mechLandingTimeline.events.length,'mech_landing causal timeline trace')
 }
}
const thNear=synthesizeLargeScale({type:'thunder',distanceM:120,durationSec:1.1,seed:77})
const thFar=synthesizeLargeScale({type:'thunder',distanceM:1800,durationSec:1.1,seed:77})
assert(thNear.stereo[0].some((v,i)=>Math.abs(v-thFar.stereo[0][i])>1e-3),'thunder distance changes N-wave & air absorption')
const scaleDetA=synthesizeLargeScale({type:'large_explosion',durationSec:.9,seed:55})
const scaleDetB=synthesizeLargeScale({type:'large_explosion',durationSec:.9,seed:55})
assert(scaleDetA.stereo[0].every((v,i)=>v===scaleDetB.stereo[0][i]),'large-scale determinism')
const scalePipe=createPipeline({structure:scaleLayer,mixing:({stereo,params})=>finalizeStereoSe(stereo,params)})
const scalePipeOut=scalePipe.render({id:'mech-step-pipe',durationSec:1.1,seed:19,layers:{
 structure:{type:'mech_footstep',intensity:.85,scale:1.0,gain:.9},
 mixing:{targetPeak:.74,maxRms:.18}
}})
assert(scalePipeOut.metrics.peak<=.74001 && scalePipeOut.metrics.seam===0,'scaleLayer pipeline integration')
for(const bad of [()=>synthesizeLargeScale({type:'supernova'}),()=>synthesizeLargeScale({scale:0}),()=>synthesizeLargeScale({distanceM:5})]){
 let failed=false; try{bad()}catch(e){failed=e instanceof RangeError}; assert(failed,'reject invalid scale input')
}
