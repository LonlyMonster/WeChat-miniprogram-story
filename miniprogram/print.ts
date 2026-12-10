import {groups,Unit} from './reading'
import {session} from './api'

type Cell={path:string,units:Unit[]}
type Context=WechatMiniprogram.CanvasRenderingContext.CanvasRenderingContext2D
type Canvas=WechatMiniprogram.Canvas
type Picture=WechatMiniprogram.Image
type PageOwner=WechatMiniprogram.Page.TrivialInstance & {leaving:boolean}
type Glyph={char:string,py:string,width:number}
type Line={glyphs:Glyph[],width:number}

const width=2480,height=3508,picture=1050
const syllableSize=(size:number)=>Math.round(size*.53)

function typeset(ctx:Context,units:Unit[],size:number,available:number){
  const lines:Line[]=[]
  let line:Line={glyphs:[],width:0}
  const next=()=>{
    if(line.glyphs.length)lines.push(line)
    line={glyphs:[],width:0}
  }
  const blocks=groups(units).map(group=>{
    const glyphs=group.items.map(({char,py})=>{
      ctx.font=size+'px sans-serif'
      const letter=ctx.measureText(char).width
      ctx.font=syllableSize(size)+'px sans-serif'
      const sound=py?ctx.measureText(py).width:0
      return {char,py,width:Math.ceil(Math.max(letter,sound)+size*.13)}
    })
    return {glyphs,breakLine:group.breakLine,width:glyphs.reduce((n,g)=>n+g.width,0)}
  })
  // Prefer a natural pause if a short sentence fits on two lines.
  const total=blocks.reduce((n,b)=>n+b.width,0)
  let split=-1
  if(total>available&&total<=available*2&&!blocks.some(b=>b.breakLine)){
    let used=0,best=Infinity
    blocks.forEach((block,i)=>{
      used+=block.width
      if(used>available||total-used>available)return
      const pause=block.glyphs.some(g=>/[，。！？、；,]/.test(g.char))
      const score=Math.abs(total/2-used)-(pause?size*2.5:0)
      if(score<best){split=i;best=score}
    })
  }
  blocks.forEach((block,i)=>{
    if(block.breakLine){next();return}
    if(line.width+block.width>available)next()
    for(const glyph of block.glyphs){
      if(line.width+glyph.width>available)next()
      line.glyphs.push(glyph)
      line.width+=glyph.width
    }
    if(i===split)next()
  })
  next()
  return lines
}

function lettering(ctx:Context,units:Unit[],size:number,cx:number,top:number,w:number,h:number){
  // Collapse excessive manual breaks before shrinking a paragraph to fit its fixed slot.
  if(units.filter(u=>u.char==='\n').length>5){
    units=units.map(u=>u.char==='\n'?{char:' ',py:''}:u)
  }
  let lines=typeset(ctx,units,size,w)
  while(lines.length*size*2.05>h&&size>12){
    size-=2
    lines=typeset(ctx,units,size,w)
  }
  for(const line of lines){
    let x=cx-line.width/2
    for(const glyph of line.glyphs){
      const center=x+glyph.width/2
      if(glyph.py){
        ctx.fillStyle='#554e42'
        ctx.font=syllableSize(size)+'px sans-serif'
        ctx.fillText(glyph.py,center,top+size*.59)
      }
      ctx.fillStyle='#21261e'
      ctx.font=size+'px sans-serif'
      ctx.fillText(glyph.char,center,top+size*1.68)
      x+=glyph.width
    }
    top+=size*2.05
  }
}

async function drawPage(ctx:Context,title:Unit[],cells:Cell[],load:(path:string)=>Promise<Picture>){
  ctx.fillStyle='white'
  ctx.fillRect(0,0,width,height)
  ctx.textAlign='center'
  ctx.textBaseline='alphabetic'
  lettering(ctx,title,86,width/2,66,width-240,200)
  for(let i=0;i<cells.length;i++){
    const cx=i%2?1820:660
    const top=290+Math.floor(i/2)*1550
    const image=await load(cells[i].path)
    const scale=picture/Math.max(image.width,image.height)
    const w=image.width*scale,h=image.height*scale
    ctx.drawImage(image,cx-w/2,top+(picture-h)/2,w,h)
    lettering(ctx,cells[i].units,60,cx,top+picture+28,1090,440)
  }
}

function getCanvas(owner:PageOwner){
  return new Promise<Canvas>((resolve,reject)=>{
    wx.createSelectorQuery().in(owner).select('#printCanvas').node(result=>{
      if(result?.node)resolve(result.node as Canvas)
      else reject(Error('当前设备无法创建画布'))
    }).exec()
  })
}

function loadImage(canvas:Canvas,path:string){
  return new Promise<Picture>((resolve,reject)=>{
    const image=canvas.createImage()
    image.onload=()=>resolve(image)
    image.onerror=()=>reject(Error('插图读取失败，请重新打开故事'))
    image.src=path
  })
}

export async function saveBook(owner:PageOwner,title:Unit[],cells:Cell[]){
  if(!title?.length||!cells.length||cells.some(c=>!c.path||!c.units?.length))
    throw Error('请等待故事图文加载完成后再下载')
  const token=session()
  const stopped=()=>owner.leaving||!token||token!==session()
  const permission='请在设置中允许保存到相册'
  try{await wx.authorize({scope:'scope.writePhotosAlbum'})}
  catch{throw Error(permission)}
  if(stopped())throw Error('已停止保存')
  const canvas=await getCanvas(owner)
  const count=Math.ceil(cells.length/4)
  let saved=0
  try{
    canvas.width=width
    canvas.height=height
    const ctx=canvas.getContext('2d')
    // A single full-resolution canvas is reused. Never keep a second page in memory.
    for(let page=0;page<count;page++){
      if(stopped())throw Error('已停止保存')
      wx.showLoading({title:'正在生成图片…',mask:true})
      const slice=cells.slice(page*4,page*4+4)
      await drawPage(ctx,title,slice,path=>loadImage(canvas,path))
      if(stopped())throw Error('已停止保存')
      const file=await wx.canvasToTempFilePath({canvas,width,height,destWidth:width,destHeight:height,fileType:'png'},owner)
      try{
        if(stopped())throw Error('已停止保存')
        wx.showLoading({title:'正在保存第 '+(page+1)+'/'+count+' 张…',mask:true})
        await wx.saveImageToPhotosAlbum({filePath:file.tempFilePath})
        saved++
      }catch(error){
        if(stopped())throw Error('已停止保存')
        if(/auth|denied|permission/i.test((error as {errMsg?:string}).errMsg||''))throw Error(permission)
        // A failure saving one image should not discard the remaining pages.
      }finally{
        wx.getFileSystemManager().unlink({filePath:file.tempFilePath,fail:()=>{}})
      }
    }
    if(saved<count)throw Error((count-saved)+' 张保存失败')
    return saved
  }catch(error){
    const reason=error instanceof Error?error.message:'图片生成失败，请重试'
    throw Error((saved?'已保存 '+saved+' 张，':'')+reason)
  }finally{
    canvas.width=canvas.height=1
    wx.hideLoading()
  }
}
