import {pinyin,polyphonic,customPinyin} from 'pinyin-pro'

customPinyin({'长高':'zhǎng gāo'})

// All offsets refer to Unicode code points, including punctuation and emoji.
export function annotate(text,stored=null){
  if(!text)return []
  const chars=Array.from(text)
  const words=pinyin(text,{type:'array',toneSandhi:false})
  const sounds=polyphonic(text,{type:'array'})
  const overrides=stored?JSON.parse(stored):{}
  return chars.map((char,i)=>{
    if(!/\p{Script=Han}/u.test(char) || !words[i] || words[i]===char)return {char,py:''}
    const options=[...new Set([words[i],...sounds[i]])]
    const py=options.includes(overrides[i])?overrides[i]:words[i]
    return options.length>1?{char,py,options}:{char,py}
  })
}

export function ambiguous(text){
  return annotate(text).flatMap(({char,options},index)=>options?[{index,char,options}]:[])
}

export function validReadings(text,choices){
  if(!choices || typeof choices!=='object')return null
  const selected={}
  for(const {index,options} of ambiguous(text)){
    if(options.includes(choices[index]))selected[index]=choices[index]
  }
  return Object.keys(selected).length?JSON.stringify(selected):null
}
