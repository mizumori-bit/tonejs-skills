// Optional reference path. Detect energy islands, not semantic sources.
const rate=44100
function fft(a,b){
 const N=a.length
 for(let i=1,j=0;i<N;i++){
  let k=N>>1
  while(j&k){j^=k;k>>=1}
  j^=k
  if(i<j)[a[i],a[j]]=[a[j],a[i]]
 }
 for(let n=2;n<=N;n*=2){
  const co=Math.cos(-2*Math.PI/n),si=Math.sin(-2*Math.PI/n)
  for(let i=0;i<N;i+=n){
   let c=1,s=0
   for(let j=i;j<i+n/2;j++){
    const k=j+n/2,u=c*a[k]-s*b[k],v=c*b[k]+s*a[k]
    a[k]=a[j]-u;b[k]=b[j]-v;a[j]+=u;b[j]+=v
    const next=c*co-s*si;s=s*co+c*si;c=next
   }
  }
 }
}

function peaks(x,start,end,size,low,high){
 const a=new Float64Array(size),b=new Float64Array(size)
 // Zero-pad short events, never include audio from the next island.
 const count=Math.min(size,end-start)
 for(let i=0;i<count;i++)a[i]=x[i+start]*(.5-.5*Math.cos(2*Math.PI*i/count))
 fft(a,b)
 for(let i=0;i<size/2;i++)a[i]=Math.hypot(a[i],b[i])
 const list=[]
 for(let i=1;i<size/2-1;i++){
  if(a[i]<=a[i-1]||a[i]<a[i+1]||a[i]<1e-7)continue
  const d=.5*(a[i-1]-a[i+1])/(a[i-1]-2*a[i]+a[i+1])
  const hz=Math.round((i+d)*rate/size)
  if(hz>=low&&hz<=high)list.push({hz,amp:a[i]*4/count})
 }
 return list.sort((a,b)=>b.amp-a.amp).slice(0,4).map(p=>({hz:p.hz,amp:+p.amp.toPrecision(3)}))
}

function islands(rows,hop){
 const peak=rows.reduce((v,r)=>Math.max(v,r.level),0)
 if(peak<1e-6)return []
 const gate=peak*.014,events=[]
 let first=-1,last=-1,loud=0
 const close=()=>{
  if(first<0)return
  const hits=[]
  for(let i=first;i<=last;i++){
   const v=rows[i].rise
   if(v<rows[loud].level*.09||v<(rows[i-1]?.rise??0)||v<=(rows[i+1]?.rise??0))continue
   if(hits.length&&(i-hits.at(-1))*hop<.003){
    if(v>rows[hits.at(-1)].rise)hits[hits.length-1]=i
   }else hits.push(i)
  }
  const ms=i=>Math.round(i*hop*10000)/10
  events.push({startMs:ms(first),endMs:ms(last+1),peakMs:ms(loud),
   rms:+rows[loud].level.toPrecision(4),hitsMs:hits.map(ms),rise:hits.map(i=>+rows[i].rise.toPrecision(4))})
  first=-1
 }
 for(let i=0;i<rows.length;i++){
  if(rows[i].level>=gate){
   if(first<0){first=loud=i}
   if(rows[i].level>rows[loud].level)loud=i
   last=i
  }else if(first>=0&&(i-last)*hop>.045)close()
 }
 close()
 return events
}

export function inspectAudio(x){
 if(!(x instanceof Float32Array)||!x.length||x.length>12*rate)throw RangeError('1 sample to 12 seconds of mono PCM at 44100 Hz')
 const sums=new Float64Array(x.length+1),rows=[]
 for(let i=0;i<x.length;i++){
  if(!Number.isFinite(x[i]))throw RangeError('invalid sample')
  sums[i+1]=sums[i]+x[i]*x[i]
 }
 const rms=(i,n)=>Math.sqrt((sums[Math.min(x.length,i+n)]-sums[Math.max(0,i)])/n)
 for(let i=0;i<x.length;i+=32){
  const level=rms(i,128)
  rows.push({level,rise:rms(i,32)-rms(i-256,256)})
 }
 const events=islands(rows,32/rate)
 for(const e of events){
  const first=Math.round(e.startMs*44.1),end=Math.min(x.length,Math.round(e.endMs*44.1)+128)
  e.endMs=+(end/44.1).toFixed(1)
  const top=Math.round(e.peakMs*44.1)
  const from=n=>Math.max(first,Math.min(Math.floor(top-n/3),end-n))
  e.attack=peaks(x,from(1024),end,1024,200,16000)
  e.modes=peaks(x,from(4096),end,4096,220,13000)
  e.bass=end-first>=2048?peaks(x,from(8192),end,8192,30,220):[]
 }
 return {version:2,rate,durationMs:x.length/44.1,hop:32,events}
}

// Old reports lack sub-frame measurements. Never infer a finer timestamp grid.
export function inspectLegacy(m){
 if(m?.version!==1||m.rate!==rate||m.hop!==256||!Number.isInteger(m.length)||m.length<=0||
   m.length>12*rate||!Array.isArray(m.frames)||m.frames.length!==Math.ceil(m.length/256)+1)
  throw RangeError('invalid v1 Reference.json')
 let previous=0
 const rows=m.frames.slice(0,-1).map(f=>{
  const level=f.rms
  if(!Number.isFinite(level)||level<0||!Array.isArray(f.tones))throw RangeError('invalid frame')
  const rise=level-previous;previous=level
  return {level,rise}
 })
 const events=islands(rows,256/rate)
 for(const e of events){
  e.endMs=Math.min(e.endMs,m.length/44.1)
  const f=m.frames[Math.round(e.peakMs*44.1/256)]
  e.modes=f.tones.slice(0,4).map(([hz,amp])=>{
   if(!Number.isFinite(hz)||hz<=0||!Number.isFinite(amp)||amp<0)throw RangeError('invalid peak')
   return {hz,amp}
  })
 }
 return {version:2,legacy:true,rate,durationMs:m.length/44.1,hop:256,events}
}

// Offer a starting point for a short metallic gesture only.
export function suggest(e){
 const span=(e.endMs-e.startMs)/1000
 const hits=e.hitsMs.map((ms,i)=>({ms,rise:e.rise[i]})).sort((a,b)=>b.rise-a.rise)
 const other=hits.find(h=>Math.abs(h.ms-hits[0].ms)>=12)
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
 const hz=e.modes.find(p=>p.hz>=1300&&p.hz<6500)?.hz
 return {kind:'clasp',pitch:hz?clamp(hz/3200,.56,1.7):1,
  gap:clamp(other?Math.abs(other.ms-hits[0].ms)/1000:span*.42,.012,.22),
  ring:clamp((e.endMs-e.peakMs)/4000,.009,.09),
  drag:clamp((e.peakMs-e.startMs)/180,.08,.9)}
}
