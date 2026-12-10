export type Unit = {char:string,py:string,options?:string[]}

// Keep each syllable with its character and closing punctuation with its word.
export function groups(units:Unit[]){
  const rows:{start:number,items:(Unit & {offset:number})[],breakLine:boolean}[]=[]
  units.forEach((value,index)=>{
    const unit={...value,offset:index}
    const last=rows[rows.length-1]
    const breakLine=unit.char==='\n'
    if(last && !last.breakLine && !breakLine && (/[，。！？；：、）》】”’…,.!?]/.test(unit.char) || /[（《【“‘]/.test(last.items[last.items.length-1].char))){
      last.items.push(unit)
    }else rows.push({start:index,items:[unit],breakLine})
  })
  return rows
}
