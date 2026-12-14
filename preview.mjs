import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
const assets='skills/tonejs-game-audio/assets/'
const routes=new Map([['/','index.html'],['/materials',assets+'Material-Lab.html'],['/detail','detail.html'],['/Break-AB-v07.wav','examples/Break-AB-v07.wav'],['/Reference-Lab.html','examples/Reference-Lab.html'],['/Contact-Lab.html','Contact-Lab.html'],['/Tone.js','node_modules/tone/build/Tone.js'],
  ...['game','score','check','arrange','foley','synth','palette','space','compare','contact','performance','composition','mixing','metal','reference','materials','material-bank'].map(k=>['/'+k+'.mjs',assets+k+'.mjs'])])
createServer(async(req,res)=>{
  const path=routes.get(req.url)
  if(!path) return res.writeHead(404).end()
  try {
    const body=await readFile(new URL(path,import.meta.url))
    res.writeHead(200,{'Cache-Control':'no-store','Content-Type':(path.endsWith('.wav')?'audio/wav':path.endsWith('html')?'text/html':'text/javascript')+'; charset=utf-8'})
    res.end(body)
  } catch { res.writeHead(500).end('Run npm install first') }
}).listen(4173,'127.0.0.1',()=>console.log('http://127.0.0.1:4173'))
