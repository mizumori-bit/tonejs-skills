import {readFile,writeFile} from 'node:fs/promises'
import {materials,materialSound} from './skills/tonejs-game-audio/assets/materials.mjs'
import {wav} from './skills/tonejs-game-audio/assets/check.mjs'
const dir='skills/tonejs-game-audio/assets/'
const read=path=>readFile(path,'utf8')
const template=await read('materials.template.html')
const engine=(await read(dir+'materials.mjs')+'\n'+await read(dir+'check.mjs')).replace(/^export /gm,'')
await writeFile(dir+'Material-Lab.html',template.replace('/* MATERIAL_ENGINE */',()=>engine))

// Ten default taps. Then contrasting slide and drop gestures.
for(const [motion,keys,interval] of [
 ['tap',Object.keys(materials),1.25],
 ['slide',['steel','wood','stone','glass','rubber'],1.1],
 ['drop',['glass','wood','plastic','rubber'],1.75]
]){
 const step=Math.round(interval*44100)
 const out=new Float32Array(step*keys.length)
 keys.forEach((material,j)=>{
  const x=materialSound({material,motion})
  for(let i=0;i<Math.min(x.length,step);i++)
   out[step*j+i]=1.75*x[i]*Math.min(1,(step-1-i)/800)
 })
 await writeFile('examples/Materials-'+motion+'-v08.wav',wav(out))
}
