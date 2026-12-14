export function measure(x) {
  if(!x.length) throw Error('empty')
  let peak=0, energy=0, first=-1, last=-1
  for(let i=0;i<x.length;i++) {
    const v=Math.abs(x[i])
    if(!Number.isFinite(v)) throw Error('non-finite sample')
    if(v>.001) { if(first<0) first=i;last=i }
    peak=Math.max(peak,v)
    energy+=v*v
  }
  return {peak,rms:Math.sqrt(energy/x.length),first,last,seam:Math.abs(x[0]-x.at(-1))}
}

export function check(bank) {
  const rows={}
  const frames=bank.music.bed.length
  for (const [key,list] of Object.entries({...bank.sounds,...Object.fromEntries(
    Object.entries(bank.music).map(([k,b])=>[k,[b]]))})) {
    list.forEach((b,i)=>{
      const m=measure(b.getChannelData(0))
      const music=Object.hasOwn(bank.music,key)
      if(music && bank.space){
        if(b.numberOfChannels!==2||b.sampleRate!==44100||b.length!==frames) throw Error('invalid stereo stem')
        const right=measure(b.getChannelData(1))
        if([m,right].some(v=>v.first<0||v.peak>.77001||v.seam>.008)) throw Error('invalid stereo '+key)
        rows[key+'-'+i]={left:m,right}
        return
      }
      if (b.sampleRate!==44100 || b.numberOfChannels!==1 || m.first<0 ||
          m.peak>(key==='answer'?.12001:music?.24001:.23001) || m.seam>.002 ||
          (music && b.length!==frames)) throw Error('Audio QA failed '+key+' '+i)
      rows[key+'-'+i]=m
    })
  }
  return rows
}

// PCM16 mono or [left,right], uncompressed, no normalization.
export function wav(x,rate=44100) {
  const tracks=Array.isArray(x)&&x[0] instanceof Float32Array?x:[x]
  const count=tracks.length,n=tracks[0].length
  if(count>2||!n||tracks.some(t=>t.length!==n)) throw RangeError('invalid PCM length')
  const bytes=new Uint8Array(44+n*count*2), d=new DataView(bytes.buffer)
  const tag=(offset,s)=>[...s].forEach((c,i)=>d.setUint8(offset+i,c.charCodeAt(0)))
  const u32=(p,v)=>d.setUint32(p,v,true), u16=(p,v)=>d.setUint16(p,v,true)
  tag(0,'RIFF');u32(4,bytes.length-8);tag(8,'WAVE');tag(12,'fmt ')
  u32(16,16);u16(20,1);u16(22,count);u32(24,rate);u32(28,rate*2*count)
  u16(32,2*count);u16(34,16);tag(36,'data');u32(40,n*count*2)
  for(let c=0;c<count;c++)tracks[c].forEach((v,i)=>{
    if (!Number.isFinite(v) || Math.abs(v)>1) throw Error('Invalid PCM')
    d.setInt16(44+(i*count+c)*2,Math.round(v*32767),true)
  })
  return bytes
}
