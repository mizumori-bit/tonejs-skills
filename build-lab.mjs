import {readFile,writeFile} from 'node:fs/promises'
import {designs} from './skills/tonejs-game-audio/assets/foley.mjs'
const read=path=>readFile(new URL(path,import.meta.url),'utf8')
const modules=['synth','contact','check','compare']
const code=(await Promise.all(modules.map(k=>read('skills/tonejs-game-audio/assets/'+k+'.mjs'))))
  .map(src=>src.replace(/^import .*$/gm,'').replace(/^export /gm,'')).join('\n')
const page=(await read('lab.template.html')).replace('/* INJECT */',()=>code+'\nconst previousImpact='+JSON.stringify(designs.impact)+';')
await writeFile(new URL('Contact-Lab.html',import.meta.url),page)
