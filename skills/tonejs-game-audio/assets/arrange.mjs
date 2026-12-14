import {tide,validateScore,lineEvents} from './composition.mjs'
import {instruments,phrasing,soloVoice,pluckBass,groove} from './performance.mjs'
import {harmony,motif} from './score.mjs'
import {render} from './synth.mjs'
import {toBuffer} from './foley.mjs'
import {measure} from './check.mjs'

export const styles={
  harbor:{title:'港の夜景',bpm:112,ratio:2.01,index:1.45,air:.16,swing:.012},
  ruins:{title:'石造りの回廊',bpm:86,ratio:5.98,index:2.35,air:.33,swing:.026},
  transit:{title:'夜間高速線',bpm:144,ratio:1.005,index:3.1,air:.08,swing:0}
}
const rate=44100
// Place complete envelopes on a circular timeline, including delays and room tails.
function mixInto(dst,x,at,level) {
  const start=Math.round(at*rate)
  for(let i=0;i<x.length;i++) dst[(start+i)%dst.length]+=x[i]*level
}
function colour(x,bpm,air) {
  const y=x.slice()
  for (const [t,g] of [[.017,.25],[.039,.17],[.063,.12],[45/bpm,.67],[90/bpm,.31],[135/bpm,.17]])
    mixInto(y,x,t,air*g)
  return y
}
export async function arrange(T,style='harbor',bpm=styles[style]?.bpm,mode='composed',score=tide) {
  const composed=mode==='composed', old=mode==='v03', played=composed||mode==='played'
  if(!['v03','tone','played','composed'].includes(mode)||!Object.hasOwn(styles,style)) throw RangeError('mode or style')
  const cfg=styles[style]
  if(!cfg||!(bpm>=70 && bpm<=170)) throw RangeError('style or bpm')
  const beats=composed?validateScore(score):32
  const beat=60/bpm, frames=Math.round(beats*beat*rate)
  const ruins=style==='ruins', fast=style==='transit'
  const bed=new Float32Array(frames), drive=bed.slice()
  const hz=n=>T.Frequency(n,'midi').toFrequency()
  const notes=[]
  const cache=new Map()
  function strike(dst,pos,key,layers,gain) {
    if(!cache.has(key)) cache.set(key,render({layers}))
    mixInto(dst,cache.get(key),pos*beat,gain)
  }
  for (let bar=0;bar<beats/4;bar++){
    const line=composed?score[bar]:null
    const [root,...chord]=line?line.voicing:harmony[bar], p=bar*4
    const energy=line?.energy??1
    const thin=line && energy<.63
    const cadence=line && bar%4===3
    const f=hz(root)
    if(old) strike(bed,p,'bass'+root,[
      {freq:f,wave:'sine',fm:[1,.77,4],a:.014,h:beat*1.6,d:beat*2.6},
      {freq:f*2.004,wave:'triangle',a:.021,lp:460,d:beat*3.5,gain:.35}
    ],.46)
    else {
      const effort=line?.energy??(played?[.86,.71,.81,.68,.96,.78,.82,.64][bar]:.8)
      const key='bass'+root+'-'+effort+'-'+(bar%4===3)
      if(!cache.has(key)) cache.set(key,pluckBass(f,(played && bar%4===3?2.98:3.76)*beat,effort))
      mixInto(bed,cache.get(key),p*beat,.54)
    }
    chord.forEach((n,i)=>{
      const freq=hz(n)
      strike(bed,p+.037*i,'pad'+n,[
        {freq,wave:'sine',a:.18,h:1.74*beat,d:beat*3.5,vib:[.45,.06]},
        {freq:freq*1.004,wave:'saw',a:.28,lp:ruins?650:1050,lpTo:350,d:beat*4.5,gain:.41},
        {freq:freq*.997,wave:'triangle',a:.31,d:beat*4,gain:.39}
      ],.126*(line?.energy??(played?[.93,.85,.94,.82,1.13,.98,1.05,.71][bar]:1)))
    })
    if(old) motif[bar].forEach((n,i)=>{
      if(n!==null) notes.push([n,p+[0,.75,1.5,2.75][i],[.75,.47,.62,.57][i]])
    })
    const pattern=ruins?[0,3,6]:fast?[0,1,2,3,4,5,6,7]:[0,2,3,5,6,7]
    for (const j of pattern){
      if(line ? ((cadence && j>4) || (thin && j%2)) : bar===7 && j>5) continue
      const accent=played?groove(bar,j,'hat'):{shift:0,level:1}
      if(line) accent.level*=.43+.64*energy
      const pos=p+j*.5+(j%2?cfg.swing:0)+accent.shift/beat
      const n=fast?root+(j%3===0?12:0):chord[[0,2,1,3,0,1,2,1][j]]
      strike(drive,pos,'pulse'+n,[
        {wave:fast?'saw':'triangle',freq:hz(n),lp:fast?1600:970,lpTo:240,drive:.55,a:.004,d:.56*beat},
        {wave:'sine',freq:hz(n)*2.003,fm:[2,.7,25],a:.002,d:.35*beat,gain:.3}
      ],(j%2?.19:.26)*accent.level)
      strike(drive,pos,'hat'+j,[
        {wave:ruins?'pink':'metal',freq:507,hp:4400,a:.002,d:j===5?.19:.075},
        {wave:'noise',bp:7900,a:.001,d:.054,gain:.43}
      ],(j%2?.14:.078)*accent.level)
    }
    for (const k of (fast?[0,1,2,3]:ruins?[0,2.5]:[0,1.5,2.5,bar%2?3.25:3.5])){
      if(line && ((cadence&&k>2)||(thin&&k>0))) continue
      strike(drive,p+k,'kick',[
        {freq:157,to:48,sweep:.118,curve:3.7,drive:.65,d:.34,shape:-5},
        {wave:'pink',bp:2400,d:.024,gain:.44}
      ],(k===0?.74:.57)*energy*(played?groove(bar,k*2,'kick').level:1))
    }
    for(const k of (thin?[]:cadence?[1]:ruins?[2]:[1,3])) strike(drive,p+k+.009+(played?groove(bar,k*2,'rim').shift/beat:0),'rim',[
      {wave:'noise',bp:2400,bpTo:1250,d:.17,shape:-4},
      {wave:'noise',at:.013,bp:4300,d:.15,gain:.6},
      {wave:'modal',freq:ruins?265:188,d:.28,modes:[1,1.59,2.13,2.91],gain:.72}
    ],.34*energy*(played?groove(bar,k*2,'rim').level:1))
  }
  // Render one isolated FM key per pitch; reuse it for repeated notes and wrap tails.
  const signal=new Float32Array(frames), samples=new Map()
  if(!old){
    for(const event of (composed?lineEvents(score,'lead',style,bpm):phrasing(style,bpm,played))){
      const x=soloVoice(instruments[style],hz(event.midi),event)
      mixInto(signal,x,event.at,1)
    }
  }
  for(const [n,pos,v] of notes){
    if(!samples.has(n)){
      const key=await T.Offline(()=>{
        new T.FMSynth({
          harmonicity:cfg.ratio,modulationIndex:cfg.index,
          oscillator:{type:'sine'},modulation:{type:'sine'},
          envelope:{attack:.006,decay:.44,sustain:.14,release:.77},
          modulationEnvelope:{attack:.002,decay:.137,sustain:.018,release:.25}
        }).toDestination().triggerAttackRelease(hz(n),.58*beat,0,.8)
      },.58*beat+1.1,1,rate)
      samples.set(n,key.getChannelData(0))
    }
    mixInto(signal,samples.get(n),pos*beat,v)
  }
  const ctx=T.getContext(), music={}
  if(composed && score.some(b=>b.answer.length)){
    const answer=new Float32Array(frames)
    const kind=ruins||fast?'tine':'flute'
    for(const ev of lineEvents(score,'answer',style,bpm)){
      mixInto(answer,soloVoice(kind,hz(ev.midi),ev),ev.at,1)
    }
    const y=colour(answer,bpm,cfg.air*.74)
    const gain=.014/measure(y).rms
    for(let i=0;i<frames;i++)y[i]=.12*Math.tanh(y[i]*gain/.12)
    music.answer=toBuffer(ctx,y,.12)
  }
  for(const [id,x,level] of [['bed',colour(bed,bpm,cfg.air*.45),.043],
      ['signal',colour(signal,bpm,cfg.air*1.68),.031],['drive',colour(drive,bpm,.059),.04]]){
    const gain=level/measure(x).rms
    for(let j=0;j<x.length;j++) x[j]=.236*Math.tanh(x[j]*gain/.236)
    music[id]=toBuffer(ctx,x,.24)
  }
  return music
}
