import {palette} from './skills/tonejs-game-audio/assets/palette.mjs'
import {render} from './skills/tonejs-game-audio/assets/synth.mjs'
import {measure} from './skills/tonejs-game-audio/assets/check.mjs'

let variants=0,maxPeak=0,maxSecondsError=0
for(const [name,[,seconds,,,,def]] of Object.entries(palette)){
  for(let seed=0;seed<4;seed++){
    const x=render(def,{seed}), {peak,first}=measure(x)
    if(peak>1||first<0) throw Error(name+' '+seed)
    maxPeak=Math.max(maxPeak,peak)
    if(!seed) maxSecondsError=Math.max(maxSecondsError,Math.abs(seconds-x.length/44100))
    variants++
  }
}
console.log({variants,maxPeak,maxSecondsError})
if(variants!==1212||maxSecondsError>.0051) throw Error('catalog mismatch')
