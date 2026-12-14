import {materialSound} from './materials.mjs'
import {worldSound,rooms} from './mixing.mjs'

// Prepare during loading. Preserve the top end of the direct signal around the room path.
export function materialBuffers(ctx,options={},space='dry'){
 if(options.force===0)throw RangeError('skip stationary contacts')
 if(space!=='dry'&&!Object.hasOwn(rooms,space))throw RangeError('unknown room')
 return Array.from({length:4},(_,i)=>{
  const seed=options.seed??0
  const x=materialSound({...options,seed:i===0?seed:(seed+i)%65536})
  const dry=ctx.createBuffer(1,x.length,44100)
  dry.getChannelData(0).set(x)
  if(space==='dry')return dry
  const wet=worldSound(ctx,dry,'impact',rooms[space]),y=wet.getChannelData(0)
  for(let j=0;j<y.length;j++)y[j]=.54*(x[j]??0)+.46*y[j]
  return wet
 })
}
