// Material studies. Game-scale, ear-tuned parameters, not measured constants.
// label, root Hz, T60 seconds, upper loss, edge brightness, grain, rebound,
// friction centre Hz, relative modes, body mix, modal gain
const profiles={
 steel:['薄い鋼板',317,1.14,.16,.89,.32,.57,3160,[1,1.47,2.13,2.58,3.28,4.77,6.1,7.68,10.43,13.2,17.4],.33,.73],
 iron:['厚い鋳鉄',173,.64,.23,.65,.46,.31,1390,[1,1.74,2.11,2.93,3.69,5.33,7.21,9.69,12.6],.86,.74],
 aluminum:['アルミ',612,.48,.24,.97,.23,.48,4450,[1,1.71,2.81,3.09,4.67,5.11,6.35,8.29,11.36],.28,.65],
 brass:['真鍮',464,1.31,.12,.74,.17,.44,2400,[1,1.012,2.01,2.68,3.55,4.33,5.81,7.66,9.84,13.32],.34,.77],
 glass:['ガラス',1054,1.46,.095,1,.07,.52,6240,[1,1.007,2.32,2.35,4.08,6.4,8.86,11.51],.13,.72],
 ceramic:['陶器',786,.57,.3,.84,.27,.35,3450,[1,1.53,2.47,3.14,4.36,5.24,7.29,9.1],.42,.61],
 wood:['木箱',215,.235,.43,.42,.63,.39,880,[1,1.83,2.78,4.13,5.42,8.91,12.74],.84,.71],
 stone:['石',392,.148,.34,.72,.96,.29,2190,[1,1.37,1.96,2.69,3.51,4.73,6.28,9.61,11.53],.68,.49],
 plastic:['硬質樹脂',526,.126,.55,.64,.34,.61,1640,[1,1.37,2.09,2.85,3.3,4.18,6.29],.39,.68],
 rubber:['ゴム',119,.107,.74,.13,.12,.76,560,[1,1.78,2.46,4.14],.9,.54]
}
export const materials=Object.fromEntries(Object.entries(profiles).map(([key,[label,hz,t60,loss,edge,grain,rebound,friction,ratios,body,gain]])=>
 [key,{label,hz,t60,loss,edge,grain,rebound,friction,ratios,body,gain}]))
export const motions={tap:'打つ',drop:'落とす',slide:'擦る'}
const sr=44100,twopi=2*Math.PI
export function materialPlan(options={}){
 const o={material:'wood',motion:'tap',size:1,force:.72,damping:.12,point:.31,seed:0,...options}
 if(!Object.hasOwn(materials,o.material)||!Object.hasOwn(motions,o.motion))throw RangeError('material or motion')
 for(const [key,a,b] of [['size',.5,2.5],['force',0,1],['damping',0,1],['point',.01,.99],['seed',0,65535]]){
  if(!Number.isFinite(o[key])||o[key]<a||o[key]>b)throw RangeError(key)
 }
 if(!Number.isInteger(o.seed))throw RangeError('seed')
 const m=materials[o.material],slide=o.motion==='slide',scale=Math.sqrt(o.size)
 const hits=[{at:0,strength:1}]
 if(o.motion==='drop'&&o.force>0){
  let t=0,s=1
  for(let i=0;i<8;i++){
   s*=m.rebound
   if(s<.055)break
   t+=s*(.15+.34*o.force)
   hits.push({at:t,strength:s**.91})
  }
 }
 const length=slide?.49+.22*scale:0
 const decay=m.t60*scale/(1+7*o.damping**1.5)*(slide?.48:1)
 return {o,m,hits,length,decay,frames:Math.ceil(sr*(length+hits.at(-1).at+Math.max(.28,decay+.036)))}
}

// Excitation and direct contact are separate from the ringing body.
export function materialSound(options={}){
 const {o,m,hits,length,decay,frames}=materialPlan(options)
 const out=new Float32Array(frames)
 if(o.force===0)return out
 let state=o.seed+91762
 const noise=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/2147483648)-1
 const detune=(1+noise()*.009)/o.size,point=o.point+.014*noise()
 const excite=new Float32Array(frames),scale=Math.sqrt(o.size),edge=m.edge
 function grain(at,amp,width){
  const start=Math.round(at*sr),n=Math.max(3,Math.round(sr*width))
  for(let j=0;j<n;j++)excite[start+j]+=amp*Math.sin(Math.PI*j/n)*1.57/n
 }
 if(length){
  // Pressure and slip rate change during the stroke. Small impacts excite the same modes.
  let p=0,lo=0,bp=0
  const w=twopi*m.friction/(sr*scale),k=2*Math.sin(w/2)
  const rubber=o.material==='rubber'
  for(let i=0;i<sr*length;i++){
   const t=i/sr,u=t/length,pressure=Math.sin(Math.PI*u)**.68
   const slip=.47+.53*Math.sin(Math.PI*u)+.13*Math.sin(38*t)
   lo+=k*bp;bp+=k*(noise()-lo-.38*bp)
   p+=twopi*(rubber?715:2350)*detune*(.6+.4*slip+.06*Math.sin(63*t)+(rubber?.16*bp+.068*Math.sin(307*t):0))/sr
   const squeak=rubber?.16:.046*(1-m.grain)
   out[i]=pressure*(.48*bp*((rubber?.92:.32)+m.grain)*slip*(1+m.grain*(.26*Math.sin(128*t)+.25*Math.sin(87*t)))+
    squeak*Math.sin(p+1.35*Math.sin(2*p)+(rubber?2.2:.32)*bp)*Math.max(0,Math.sin(t*27))**.45)
  }
  for(let t=.004;t<length;t+=(.0012+.007*m.grain)*(1+.7*noise())){
   const u=t/length
   grain(t,noise()*(.045+.25*m.grain)*Math.sin(Math.PI*u),(.00017+.00068*(1-edge))*scale)
  }
 }else{
  for(const {at,strength:s} of hits){
   const width=(.000098+.00195*(1-edge)**2)*scale/(.73+.36*o.force)/s**.16
   grain(at,s,width)
   grain(at+.0019+.0012*noise(),s*.19,width*1.4)
   const start=Math.round(at*sr),n=Math.round(sr*.135*scale)
   let lp=0,phase=0
   const cut=1-Math.exp(-twopi*(380+10200*edge**2)*Math.sqrt(s)/sr)
   for(let i=0;i<n;i++){
    const t=i/sr,attack=Math.min(1,i/(5+45*(1-edge)))
    lp+=cut*(noise()-lp)
    phase+=twopi*(84+Math.min(300,m.hz)*.51*Math.exp(-t/.009))/scale/sr
    const thud=m.body*Math.sin(phase)*Math.exp(-t/(.018*scale))
    out[start+i]+=s*attack*(thud+.95*lp*Math.exp(-t/(.002+.008*m.grain)))
   }
   // Secondary contacts and cavity noise distinguish short, heavily damped surfaces.
   if(o.material==='plastic'){
    grain(at+.009+.001*noise(),.54*s,width*.64)
    grain(at+.013,.21*s,width*.85)
   }
   if(o.material==='wood'){
    const hz=384/scale
    for(let i=0;i<sr*.11;i++){
     const t=i/sr
     out[start+i]+=s*.56*(Math.sin(twopi*hz*t)+.58*Math.sin(twopi*hz*.51*t))*
      Math.min(1,t/.002)*Math.exp(-t/.024)
    }
    grain(at+.006,.31*s,width*.61)
   }
   if(['stone','iron','steel','aluminum','wood','plastic'].includes(o.material)){
    const [count,hz,level,span]={
     stone:[18,3200,.56,.058],iron:[9,1610,.49,.048],steel:[6,4570,.33,.033],
     aluminum:[5,6570,.44,.014],wood:[6,1150,.32,.02],plastic:[4,2700,.54,.013]
    }[o.material]
    for(let j=0;j<count;j++){
     const v=.5+.5*noise(),offset=start+Math.round(sr*(.0009+span*v*v))
     const w=twopi*hz*(1+.54*noise())/scale/sr
     let phase=0
     for(let k=0;k<590;k++){
      phase+=w
      out[offset+k]+=s*level*(1-.71*v)*Math.min(1,k/9)*Math.exp(-k/118)*
       (.5*Math.sin(phase)+.82*noise())
     }
    }
   }
   for(let j=0;j<Math.round(2+12*m.grain);j++){
    const u=(1+noise())*.5
    grain(at+.003+.046*u*m.grain,s*m.grain*.33*(1-u)*noise(),width*.76)
   }
  }
 }
 for(const [j,ratio] of m.ratios.entries()){
  const hz=m.hz*ratio*detune
  if(hz>.43*sr)continue
  const w=twopi*hz/sr
  const radius=Math.exp(-Math.log(1000)*(1+m.loss*(ratio-1))/(sr*decay))
  const a=2*radius*Math.cos(w),b=radius*radius
  const g=Math.sin(w)*m.gain*(.12+.88*Math.abs(Math.sin(Math.PI*(j+1)*point)))/ratio**.44
  let h=0,v=0
  for(let i=0;i<frames;i++){
   const z=a*h-b*v+g*excite[i];v=h;h=z
   out[i]+=z
  }
 }
 const gain=1.11*o.force**.77*({glass:.74,brass:.83,steel:.9,plastic:1.27,stone:1.21,aluminum:1.17}[o.material]??1)
 let dc=0
 for(let i=0;i<frames;i++){
  dc+=.00285*(out[i]-dc)
  out[i]=.223*Math.tanh((out[i]-dc)*gain)*Math.min(1,i/6,(frames-1-i)/240)
 }
 return out
}
