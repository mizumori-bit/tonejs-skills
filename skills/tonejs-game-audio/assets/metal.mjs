// Short interface and foley contacts. All times in seconds, mono at 44100 Hz.
export const gestures={
 clasp:{title:'金具を留める',pitch:1,gap:.082,ring:.022,drag:.44},
 key:{title:'小さな鍵の束',pitch:1.46,gap:.047,ring:.057,drag:.14},
 case:{title:'重いケースの留め具',pitch:.63,gap:.114,ring:.014,drag:.66}
}

export function metal({kind='clasp',seed=7,pitch,gap,ring,drag}={}){
 if(!Object.hasOwn(gestures,kind)||!Number.isInteger(seed))throw RangeError('unknown gesture or seed')
 const preset=gestures[kind]
 pitch??=preset.pitch;gap??=preset.gap;ring??=preset.ring;drag??=preset.drag
 for(const [v,min,max] of [[pitch,.45,1.8],[gap,.012,.22],[ring,.008,.12],[drag,0,1]])
  if(!Number.isFinite(v)||v<min||v>max)throw RangeError('contact parameter')
 const sr=44100,y=new Float32Array(Math.ceil((.143+gap+6*ring)*sr))
 const rand=()=>((seed=Math.imul(seed,1664525,seed)+1013904223>>>0)/2147483648)-1
 const detune=pitch*(1+.009*rand())
 // Short surface chatter builds before the two contacts.
 let low=0,mid=0
 const n=Math.round((gap+.028)*sr)
 for(let i=0;i<n;i++){
  const u=i/n,t=i/sr
  low+=.12*(rand()-low);mid+=.36*(low-mid)
  const rub=(.6+.25*Math.sin(371*t)+.15*Math.sin(793*t))
  y[i]=drag*3.1*(mid+.67*(low-mid))*Math.sin(Math.PI*u)*rub*(.65+.35*Math.cos(12*u))
 }
 const modes=[[476,.32,.59],[994,.32,.57],[1516,.24,.74],[2280,.19,.83],
  [3648,.24,1],[3773,.17,.85],[6130,.12,.46],[8513,.063,.31]]
 function strike(time,strength,bright){
  const start=Math.round(time*sr)
  let last=0,body=0
  for(let j=0;j<sr*.016;j++){
   const x=rand()
   y[start+j]+=strength*.47*(x-.62*last)*Math.exp(-j/(sr*.0012))*Math.min(1,j/6)
   body+=.17*(x-body)
   y[start+j]+=strength*.81*body*Math.exp(-j/(sr*.006))*Math.min(1,j/12)
   last=x
  }
  for(const [freq,level,decay] of modes){
   const w=2*Math.PI*freq*detune*(1+.004*rand())/sr
   const tau=sr*ring*decay*(bright?1:.53)
   const a=strength*level*(kind==="key"?.47:.28)*(bright&&freq<1100?.54:!bright&&freq>3000?.52:1)
   for(let j=0;j<tau*6&&j+start<y.length;j++)
    y[start+j]+=a*Math.sin(w*j)*Math.exp(-j/tau)*Math.min(1,j/12)
  }
 }
 const t=.025
 strike(t,.79,false);strike(t+.004+.0007*rand(),.27,true)
 strike(t+gap,1,true);strike(t+gap+.007+.001*rand(),.41,false)
 strike(t+gap+.018,.18,true)
 if(kind==='key')strike(t+gap+.058,.46,true)
 let peak=.001
 for(let i=0;i<y.length;i++){
  y[i]=Math.tanh(1.28*y[i])*Math.min(1,(y.length-i-1)/180)
  peak=Math.max(peak,Math.abs(y[i]))
 }
 return y.map(v=>v*.22/peak)
}
