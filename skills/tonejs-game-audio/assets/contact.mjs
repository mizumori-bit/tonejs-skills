// Game-scale modal synthesis. Artist-tuned archetypes, not measured material constants.
import {render,rng} from './synth.mjs'
const SR=44100
export const surfaces={
  steel:{label:'鋼板',hz:273,t60:1.42,loss:.13,grit:.23,ratios:[1,1.462,2.137,2.541,3.24,4.73,5.91,7.63,10.52,13.21,17.4]},
  wood:{label:'木箱',hz:198,t60:.31,loss:.37,grit:.45,ratios:[1,1.87,2.76,4.14,5.39,8.9,12.8]},
  stone:{label:'石床',hz:336,t60:.215,loss:.29,grit:.84,ratios:[1,1.38,1.91,3.58,4.62,6.34,9.45,11.6]},
  glass:{label:'ガラス',hz:831,t60:1.83,loss:.095,grit:.09,ratios:[1,1.006,2.32,2.344,4.08,6.41,8.86,11.52]},
  rubber:{label:'ゴム',hz:122,t60:.155,loss:.72,grit:.16,ratios:[1,1.75,2.49,4.1]}
}
export const actions={hit:'衝突',bounce:'跳ね返り',land:'大型機の着地'}
export const contactDefaults={material:'steel',action:'hit',size:1,speed:3,hardness:.78,damping:.2,point:.29,seed:0}
export const landingDefaults={...contactDefaults,action:'land',material:'stone',size:2.1,speed:5,hardness:.68}
const clamp01=v=>Math.max(0,Math.min(1,v))
function validated(input){
  const o={...contactDefaults,...input}
  if(!Object.hasOwn(surfaces,o.material)||!Object.hasOwn(actions,o.action)) throw RangeError('material or action')
  for(const [key,lo,hi] of [['size',.5,3],['speed',0,8],['hardness',0,1],['damping',0,1],['point',.01,.99],['seed',0,65535]]){
    if(!Number.isFinite(o[key])||o[key]<lo||o[key]>hi) throw RangeError(key)
  }
  if(!Number.isInteger(o.seed)) throw RangeError('seed')
  return o
}

export function contactPlan(input={}) {
  const o=validated(input), m=surfaces[o.material], random=rng(1987+o.seed)
  const {size,speed,point,hardness}=o
  const base=m.hz/size
  const atPoint=clamp01(point+(o.seed?(random()-.5)*.046:0))
  const duration=(.000135+.00265*(1-hardness)**2)*Math.sqrt(size)/(1+.065*speed)
  const modes=m.ratios.map((r,j)=>({
    freq:base*r,
    seconds:m.t60*Math.sqrt(size)/((1+m.loss*(r-1))*(1+5*o.damping**2)),
    weight:(.09+.91*Math.abs(Math.sin(Math.PI*(j+1)*atPoint)))/r**.53
  })).filter(v=>v.freq<SR*.43)
  const contacts=[{at:0,gain:1}]
  if(o.action==='bounce'){
    const restitution={steel:.57,stone:.43,wood:.49,glass:.52,rubber:.73}[o.material]
    let v=speed,at=0
    for(let i=0;i<7;i++){
      v*=restitution
      if(v<.16) break
      at+=2*v/9.81
      contacts.push({at,gain:(v/speed)**.92})
    }
  }
  return {o,modes,duration,contacts}
}

// Excite each damped mode with a unit-area half sine. The recurrence keeps
// the bandwidth effect of contact time, without a long convolution.
function excite(dst,start,mode,width,amount) {
  const n=Math.max(3,Math.round(width*SR))
  const w=2*Math.PI*mode.freq/SR
  const r=Math.exp(-Math.log(1000)/(SR*mode.seconds))
  const a=2*r*Math.cos(w), b=r*r
  const g=amount*mode.weight*Math.sin(w)*Math.tan(Math.PI/(2*n))
  const len=Math.min(dst.length-start,Math.ceil(mode.seconds*SR)+n)
  let y1=0,y2=0
  for(let i=0;i<len;i++){
    const y=a*y1-b*y2+(i<n?g*Math.sin(Math.PI*i/n):0)
    dst[start+i]+=y*Math.min(1,(len-1-i)/96)
    y2=y1
    y1=y
  }
}

function mechanisms(size,speed,random) {
  const k=Math.sqrt(size), t=.027*k, level=.64+speed*.063
  // The second foot pad, frame strain, suspension, pressure release and return stop.
  const layers=[
    {wave:'noise',at:.008,bp:1780,bpTo:530,d:.084,drive:1,gain:.53},
    {wave:'modal',at:.009,freq:320/k,modes:[1,1.69,2.77,4.18,6.44],d:.65,gain:.47},
    {freq:125/k,to:54/k,sweep:.16,at:.016,a:.013,d:.64,shape:-4,drive:1.28,gain:.88},
    {wave:'brown',at:t,a:.022,lp:480,lpTo:109,h:.044,d:.48,drive:1.7,gain:1.19},
    {wave:'saw',at:t+.014,freq:255/k,to:61/k,lp:810,lpTo:210,a:.018,d:.24,drive:1.35,gain:.29},
    {wave:'pink',at:t+.053,bp:4150,bpTo:750,q:1.21,a:.031,h:.039,d:.52,gain:.78},
    {wave:'noise',at:t+.065,bp:6300,bpTo:2800,a:.024,d:.29,gain:.18},
    {wave:'modal',at:t+.164,freq:427/k,modes:[1,1.6,2.45,3.99],d:.28,gain:.32},
    {wave:'pink',at:t+.163,lp:1300,d:.083,drive:1.4,gain:.69},
    {wave:'saw',at:t+.18,freq:91,to:196,lp:460,a:.03,d:.23,gain:.13}
  ]
  for(let j=0;j<7;j++) layers.push({wave:'modal',freq:520+random()*1860,
    at:.16+random()*.32,d:.052+.11*random(),gain:.018+.067*random()})
  return {layers,verb:[.35,.13],gain:level}
}

export function contact(input={}) {
  const {o,modes,duration,contacts}=contactPlan(input)
  const {size,speed,material,action,hardness,seed}=o
  if(!speed) return new Float32Array(441)
  const m=surfaces[material], random=rng(925+seed)
  const tail=Math.max(.32,modes[0].seconds+.02,action==='land'?1.58:0)
  const x=new Float32Array(Math.ceil((contacts.at(-1).at+tail)*SR))
  function add(y,start,level){
    for(let i=0;i<y.length && i+start<x.length;i++) x[start+i]+=y[i]*level
  }
  for(const [i,{at,gain}] of contacts.entries()){
    const start=Math.round(at*SR)
    const body=action==='land'?.53:material==='steel'?.75:1
    for(const mode of modes) excite(x,start,mode,duration/gain**.17,gain*body*.48)
    const y=render({layers:[
      {wave:'pink',lp:530+hardness*4800,lpTo:290,d:.024+.018*size,a:.001,shape:-5,drive:.85,gain:.56},
      {wave:'noise',bp:530+hardness*2640,bpTo:540,d:.036,shape:-5,gain:m.grit},
      {wave:'brown',lp:220,d:.142*size,drive:.63,gain:.46},
      {freq:147/Math.sqrt(size),to:61/Math.sqrt(size),d:.152*size,sweep:.093,shape:-4,gain:.27}
    ]},{seed:seed+13*i})
    add(y,start,gain)
    // Local surface detail follows each hit, not the global reverb.
    const colour=hardness*gain
    if(material==='steel'){
      const fizz=render({layers:[
        {wave:'metal',freq:590/Math.sqrt(size),hp:1600,d:.087,gain:.4},
        {wave:'noise',bp:831,bpTo:217,d:.12,drive:1.3,gain:.75},
        {wave:'modal',freq:411/size,at:.018,modes:[1,1.89,3.2,5.07],d:.37,gain:.22}
      ]},{seed:seed+7*i})
      add(fizz,start,colour)
    }
    if(material==='stone'||material==='wood'){
      const stone=material==='stone'
      const layers=Array.from({length:stone?7:3},(_,j)=>({
        wave:stone?'noise':'pink',bp:(stone?1600:440)+random()*(stone?2700:760),
        at:.003+j*.008*random(),d:.02+random()*.042,a:.001,gain:stone?.22:.38
      }))
      add(render({layers},{seed:seed+i}),start,colour)
    }
  }
  if(action==='land') add(render(mechanisms(size,speed,random),{seed}),0,1)
  // Preserve speed dynamics; do not peak-normalize each hit.
  const drive=(action==='land'?.91:1.32)*(speed/4)**.79
  for(let i=0;i<x.length;i++) x[i]=.228*Math.tanh(x[i]*drive)*Math.min(1,i/12,(x.length-1-i)/220)
  return x
}
