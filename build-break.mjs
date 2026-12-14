// Run node build-break.mjs from the project root. Use the original procedural
// composition from the frozen v0.6 example. No reference recording required.
import {readFile,writeFile} from 'node:fs/promises'
import {metal} from './skills/tonejs-game-audio/assets/metal.mjs'
import {wav} from './skills/tonejs-game-audio/assets/check.mjs'
const html=await readFile('examples/Break.html','utf8')
const src=html.slice(html.indexOf('const rate=44100'),html.indexOf('function wav('))
const ref=Function('"use strict";'+src+';return render()')()
const recipes=[
 {pitch:.87,gap:.081,ring:.025,drag:.7738888888888898,seed:3},
 {pitch:1.16,gap:.069,ring:.029,drag:.4838888888888909,seed:4}
]
const next=ref.slice(),out=new Float32Array(6*44100)
for(let i=0;i<44100;i++)next[i]*=.63
for(const [i,t] of [.17,.55].entries()){
 const y=metal(recipes[i])
 for(let j=0;j<y.length;j++)next[Math.round(t*44100)+j]+=y[j]*1.35
}
const power=x=>x.subarray(0,44100).reduce((s,v)=>s+v*v,0)
const g=Math.sqrt(power(ref)/power(next))
for(let i=0;i<44100;i++)next[i]*=g
if(!next.subarray(44100).every((v,i)=>v===ref[i+44100]))throw Error('unchanged section drifted')
out.set(ref.subarray(0,44100))
out.set(next.subarray(0,44100),52920)
out.set(next.subarray(0,3*44100),110250)
await writeFile('examples/Break-AB-v07.wav',wav(out))
