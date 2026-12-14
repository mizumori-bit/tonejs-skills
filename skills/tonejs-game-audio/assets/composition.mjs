// Glass Harbor / Second Tide. One line per 4/4 bar.
// Notes are [offset in beats, MIDI pitch, gate in beats, optional velocity].
// Chords are [bass, four ordered upper voices]. Durations exclude release.
function bar(name,voicing,energy,lead,answer=[]){
  return {name,voicing,energy,lead,answer}
}
export const sections=[
  {label:'主題',detail:'ミ・レ・ラ・ド。低い声部が空白に応える。'},
  {label:'変奏',detail:'同じ出だしを裏拍へ移し、低音を一段ずつ上げる。'},
  {label:'展開',detail:'低い音域から上昇。打楽器を一度引き、最高音へ向かう。'},
  {label:'回帰',detail:'主題が戻り、最後に導音から次の周へつなぐ。'}
]
export const tide=[
  bar('Dm9',[38,53,57,60,64],.77,
    [[0,76,.63],[.75,74,.46],[1.5,69,.83],[2.75,72,.82]]),
  bar('B♭maj7',[34,53,57,62,65],.69,
    [[.75,69,.55],[1.5,65,.86],[2.75,64,.56]],[[0,62,.52],[2.5,57,.39],[3,60,.37],[3.5,62,.36]]),
  bar('Fadd9/A',[33,53,57,60,67],.81,
    [[0,67,.57],[.75,69,.52],[1.5,72,.95],[2.75,76,.78]]),
  bar('Cadd9',[36,52,55,62,67],.6,
    [[0,74,1.26],[1.5,67,.62]],[[2,64,.38],[2.5,62,.37],[3,60,.71]]),

  bar('Dm9',[38,53,57,60,64],.86,
    [[.5,76,.33],[1,74,.34],[1.5,69,.69],[2.5,72,.34],[3,77,.86]],[[0,57,.82],[2,60,.48]]),
  bar('C/E',[40,52,55,60,64],.8,
    [[0,76,.82],[1.25,72,.34],[1.75,67,1.03]],[[2.75,60,.36],[3.25,62,.31],[3.625,64,.28]]),
  bar('Fmaj7',[41,52,57,60,65],.92,
    [[0,69,.37],[.5,72,.4],[1,76,.86],[2.25,77,.41],[2.75,76,.37],[3.25,72,.49]],[[0,65,1.38],[2,60,1.31]]),
  bar('A7',[33,52,55,61,64],.64,
    [[0,73,.72],[1,76,.34],[1.5,79,1.13]],[[2.75,64,.32],[3.25,61,.42]]),

  bar('Gm9',[31,53,57,58,62],.53,
    [[0,70,1.28],[1.75,69,.4],[2.25,67,1.25]],[[1,62,.41],[3.5,65,.4]]),
  bar('Dm/F',[41,53,57,62,65],.7,
    [[.25,69,.53],[1,74,1.34],[2.75,77,.75]],[[0,62,.75],[1.75,60,.39],[2.25,57,.74]]),
  bar('B♭maj9',[34,53,57,60,62],.94,
    [[0,74,.42],[.5,77,.4],[1,81,1.34,1],[2.5,79,.34],[3,77,.74]],[[0,65,.74],[1,62,.84],[2,60,.78],[3,57,.69]]),
  bar('A7(♭9)',[33,52,55,58,61],.85,
    [[0,76,.72],[1,73,.41],[1.5,70,.42],[2,69,.58]],[[2.75,61,.42],[3.25,64,.46]]),

  bar('Dm9',[38,53,57,60,64],1,
    [[0,76,.64],[.75,74,.43],[1.5,69,.75],[2.75,72,.78]],[[0,57,.61],[1,60,.38],[2,62,.65],[3,64,.38]]),
  bar('Gm9',[31,53,57,58,62],.83,
    [[0,77,1.02],[1.5,74,.77],[2.75,70,.67]],[[1,62,.43],[2,65,.57],[3,67,.64]]),
  bar('B♭maj7',[34,53,57,62,65],.77,
    [[0,69,.37],[.5,70,.37],[1,74,1.1],[2.5,72,.44],[3,69,.68]],[[1.5,65,.72],[2.5,62,.55]]),
  bar('A7',[33,52,55,61,64],.54,
    [[0,76,.92],[1.5,73,.88],[3.5,74,.36,.53]],[[0,61,.61],[1,64,.47],[2,57,.55]])
]

// A reusable check before spending time on synthesis.
export function validateScore(score){
  if(!Array.isArray(score)||score.length<1||score.length>64) throw RangeError('bar count')
  const pitch=n=>Number.isInteger(n)&&n>=36&&n<=92
  for(const [i,b] of score.entries()){
    const v=b.voicing
    if(!b.name||!Array.isArray(v)||v.length!==5||!Number.isInteger(v[0])||
       v[0]<24||v[0]>55||!v.slice(1).every((n,j)=>pitch(n)&&n>v[j])||
       !Number.isFinite(b.energy)||b.energy<=0||b.energy>1) throw RangeError('voicing or energy at bar '+(i+1))
    for(const part of ['lead','answer']){
      let edge=0
      if(!Array.isArray(b[part])) throw RangeError(part)
      for(const [offset,n,len,vel=.7] of b[part]){
        if(![offset,len,vel].every(Number.isFinite)||!pitch(n)||offset<edge||len<=0||
           offset+len>4 || vel<=0||vel>1) throw RangeError(part+' at bar '+(i+1))
        edge=offset+len
      }
    }
  }
  if(!score.some(b=>b.lead.length)) throw RangeError('empty melody')
  return score.length*4
}

export function lineEvents(score,part,style,bpm){
  const beat=60/bpm, events=[]
  for(const [i,b] of score.entries()){
    for(const [off,midi,duration,velocity] of b[part]){
      const grid=i*4+off, prev=events.at(-1)
      const shift=off===0?0:part==='answer'?.012:off%1===.5?.006:0
      const at=grid*beat+shift
      const length=duration*beat
      const join=style!=='harbor'&&prev && at-(prev.at+prev.length)<.092 &&
        Math.abs(prev.midi-midi)<=4
      events.push({midi,grid,at,length,velocity:velocity??(off===0?.95:off%1===0?.84:.72)*(.42+.58*b.energy),
        slide:join?prev.midi-midi:0,vibrato:length>Math.max(.29,.5*beat),seed:820+events.length})
    }
  }
  return events
}
