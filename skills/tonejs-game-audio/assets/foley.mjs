import {contact,landingDefaults} from './contact.mjs'
import {palette} from './palette.mjs'
import {render} from './synth.mjs'

const preset = id => palette[id][5]
const pick = (id,index,patch={}) => ({...preset(id).layers[index],...patch})
const body = (freq,to,d,gain,at=0) => ({wave:'sine',freq,to,d,gain,at,a:.003,sweep:d*.44,shape:-5})
const ring = (freq,d,gain,at=0) => ({
  wave:'modal',modes:[1,1.51,2.37,3.84,5.2],freq,d,gain,at,a:.0015,shape:-3
})

// Reuse CC0 layer definitions. Gains here are relative, before bank trim.
export const designs = {
  focus:{layers:[pick('click',0,{gain:.28}),ring(970,.085,.34),body(710,510,.043,.18)]},
  accept:{verb:[.16,.12],layers:[
    pick('click',0,{gain:.24}),ring(660,.28,.4),ring(990,.39,.32,.056),
    {wave:'sine',freq:495,fm:[2.01,.85,28],a:.004,d:.24,gain:.35}
  ]},
  back:{layers:[ring(644,.15,.28),body(490,294,.18,.4,.028),pick('click',3,{at:.042,gain:.24})]},
  deny:{layers:[0,.097].flatMap(at=>[
    {wave:'saw',freq:156,to:123,lp:1200,lpTo:380,d:.13,a:.004,gain:.32,at},
    body(211,167,.14,.27,at),pick('click',0,{at,gain:.19})])},
  reward:{verb:[.38,.21],echo:[.142,.22,.14],layers:
    [659.25,987.77,1318.51,1661.22].flatMap((freq,i)=>[
      ring(freq,.54,.3,.075*i),{wave:'sine',freq:freq/2,at:.075*i,d:.43,fm:[3,.74,18],gain:.23}])},
  dash:{vary:.55,varyF:1,verb:[.18,.12],layers:[
    pick('gear-shift',1,{at:0,d:.036,gain:.48}),body(140,48,.34,.54,.012),
    {wave:'saw',freq:79,to:384,sweep:.19,lp:320,lpTo:1370,drive:1.1,a:.025,d:.34,gain:.21},
    {wave:'pink',bp:480,bpTo:4900,q:1.15,a:.035,d:.18,gain:.89},
    {wave:'noise',bp:3400,bpTo:370,at:.073,a:.048,d:.43,gain:.62},
    ring(345,.18,.12,.228)
  ]},
  impact:{vary:.65,varyF:1.3,varyG:1.6,verb:[.26,.19],layers:[
    pick('metal-clang',0,{gain:.92}),body(149,43,.46,.84,.003),
    {wave:'noise',bp:1050,bpTo:310,q:.72,a:.001,d:.13,drive:1.05,gain:.81},
    {wave:'metal',freq:414,hp:2400,at:.012,d:.098,gain:.43},
    pick('metal-clang',1,{freq:327,d:.83,gain:.32}),
    {wave:'brown',lp:740,lpTo:130,a:.003,d:.39,drive:2,gain:.83},
    ring(487,.35,.15,.042),ring(810,.23,.12,.094)
  ]},
  piston:{vary:.35,varyG:1,verb:[.22,.13],layers:[
    pick('gear-shift',0),pick('gear-shift',1),pick('gear-shift',2),
    {wave:'saw',freq:167,to:470,at:.04,a:.044,h:.13,d:.136,sweep:.26,bp:680,bpTo:1600,q:2,gain:.24},
    {wave:'noise',bp:3700,bpTo:800,at:.156,a:.024,d:.38,gain:.21},
    ring(282,.32,.44,.306),body(112,49,.22,.72,.307)
  ]}
}
export const floors=Object.keys(palette).filter(k=>k.startsWith('step-'))
export function toBuffer(ctx,x,limit=.23) {
  let peak=0
  for (const v of x) peak=Math.max(peak,Math.abs(v))
  if (!Number.isFinite(peak)||peak<1e-6) throw Error('invalid sound')
  const buf=ctx.createBuffer(1,x.length,44100), y=buf.getChannelData(0)
  const scale=Math.min(1,limit/peak)
  for(let i=0;i<x.length;i++) y[i]=x[i]*scale
  return buf
}
export function footsteps(ctx,floor) {
  if(!floors.includes(floor)) throw RangeError('floor')
  return Array.from({length:4},(_,seed)=>toBuffer(ctx,render(preset(floor),{seed})))
}
export function foley(ctx, floor='step-stone') {
  const out={step:footsteps(ctx,floor),impact:contactBuffers(ctx),land:contactBuffers(ctx,landingDefaults)}
  for(const [k,s] of Object.entries(designs)){
    if(k==='impact') continue // v0.2 reference stays available via designs.impact
    const count=['dash','piston'].includes(k)?4:1
    out[k]=Array.from({length:count},(_,seed)=>toBuffer(ctx,render(s,{seed}),k==='focus'?.115:.23))
  }
  return out
}

export function contactBuffers(ctx,options={}) {
  if(options.speed===0) throw RangeError('skip a stationary contact')
  return Array.from({length:4},(_,seed)=>toBuffer(ctx,contact({...options,seed})))
}
