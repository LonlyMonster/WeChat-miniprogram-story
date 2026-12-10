import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {runInNewContext} from 'node:vm'
import {annotate} from './pronunciation.mjs'

const source=file=>readFileSync(new URL('./miniprogram/'+file+'.ts',import.meta.url),'utf8')
  .replace(/^import .*$/gm,'').replace(/^export /gm,'')
const title=annotate('小满长大了')
const cells=count=>Array.from({length:count},(_,i)=>({units:annotate('小兔长高。'),path:'image'+i}))

function setup(){
  const pages=[],saved=[],removed=[],progress=[]
  let page,token='family',hidden=false
  const ctx={
    measureText(text){return {width:Array.from(text).length*parseFloat(this.font)*.82}},
    fillRect(...rect){page={rect,background:this.fillStyle,images:[],text:[]};pages.push(page)},
    drawImage(image,...position){page.images.push([image.path,...position])},
    fillText(...args){page.text.push(args)}
  }
  const canvas={getContext:()=>ctx,createImage:()=>({width:1024,height:1024,set src(path){this.path=path;this.onload()}})}
  const query={in(){return this},select(){return this},node(cb){cb({node:canvas});return this},exec(){}}
  const wx={
    async authorize({scope}){assert.equal(scope,'scope.writePhotosAlbum')},
    createSelectorQuery:()=>query,
    showLoading({title}){progress.push(title)},hideLoading(){hidden=true},
    async canvasToTempFilePath({fileType,destWidth,destHeight}){
      assert.deepEqual([fileType,destWidth,destHeight],['png',2480,3508])
      assert.deepEqual([canvas.width,canvas.height],[2480,3508])
      return {tempFilePath:pages.length+'.png'}
    },
    async saveImageToPhotosAlbum({filePath}){saved.push(filePath)},
    getFileSystemManager:()=>({unlink({filePath}){removed.push(filePath)}})
  }
  const code=stripTypeScriptTypes(source('reading')+'\n'+source('print'))
  const saveBook=runInNewContext(code+'\n;saveBook',{wx,session:()=>token})
  return {saveBook,wx,canvas,pages,saved,removed,progress,hidden:()=>hidden,switchUser:()=>{token='other'}}
}

test('按四格一页依次保存高清 PNG，末页留白，每页有带拼音标题且无编号或页码',async()=>{
  const {saveBook,pages,saved,removed,progress,hidden,canvas}=setup()
  assert.equal(await saveBook({},title,cells(9)),3)
  assert.deepEqual(saved,['1.png','2.png','3.png'])
  assert.deepEqual(removed,saved)
  assert.deepEqual(pages.map(p=>p.images.map(([path])=>path)),[
    ['image0','image1','image2','image3'],['image4','image5','image6','image7'],['image8']])
  for(const {text,rect,background} of pages){
    assert.deepEqual(rect,[0,0,2480,3508])
    assert.equal(background,'white')
    assert.ok(text.some(([s])=>s==='满')&&text.some(([s])=>s==='mǎn'))
    assert.ok(text.every(([s])=>!/[0-9第格页/]/.test(s)))
  }
  const [a,b,c,d]=pages[0].images
  assert.ok(a[1]<b[1]&&a[2]===b[2]&&a[2]<c[2]&&c[1]===a[1]&&d[1]===b[1])
  assert.deepEqual(pages[2].images[0].slice(1),a.slice(1))
  assert.ok(progress.some(s=>s.includes('保存')&&s.includes('2/3')))
  assert.ok(hidden())
  assert.equal(canvas.width,1)
})

test('100 字正文、人工纠音和手动换行均不越界，拼音和对应汉字始终同列',async()=>{
  const {saveBook,pages}=setup()
  const input=cells(4)
  input[0].units=annotate('行'+'双'.repeat(99),'{"0":"háng"}')
  input[1].units=annotate('兔\n'.repeat(49)+'兔')
  await saveBook({},title,input)
  const {images,text}=pages[0]
  assert.equal(text.filter(([s])=>s==='双').length,99)
  assert.equal(text.filter(([s])=>s==='兔').length,52)
  assert.ok(text.every(([,x,y])=>x>0&&x<2480&&y>0&&y<3508))
  assert.ok(text.some(([s])=>s==='háng'))
  for(const [i,[s,x,y]] of text.entries()){
    if(s==='双'||s==='行'){
      assert.ok(x<1240&&y<images[2][2]&&y>images[0][2]+images[0][4])
      assert.equal(text[i-1][1],x)
      assert.ok(text[i-1][2]<y)
    }
  }
  assert.equal(new Set(images.map(i=>i[3])).size,1)
})

test('授权失败、部分保存失败与切换账号时提示准确并释放资源',async()=>{
  const denied=setup()
  denied.wx.authorize=async()=>{throw {errMsg:'authorize:fail auth deny'}}
  await assert.rejects(denied.saveBook({},title,cells(1)),/允许.*相册/)
  assert.equal(denied.pages.length,0)
  const partial=setup()
  partial.wx.saveImageToPhotosAlbum=async({filePath})=>{
    if(filePath==='2.png')throw {errMsg:'save:fail'}
    partial.saved.push(filePath)
  }
  await assert.rejects(partial.saveBook({},title,cells(9)),/已保存 2 张，1 张保存失败/)
  assert.deepEqual(partial.saved,['1.png','3.png'])
  assert.deepEqual(partial.removed,['1.png','2.png','3.png'])
  assert.ok(partial.hidden())
  const changed=setup()
  const make=changed.wx.canvasToTempFilePath
  changed.wx.canvasToTempFilePath=opts=>{changed.switchUser();return make(opts)}
  await assert.rejects(changed.saveBook({},title,cells(1)),/停止保存/)
  assert.deepEqual(changed.removed,['1.png'])
  assert.equal(changed.saved.length,0)
})

test('阅读页下载不打开预览，不重复执行，结束后恢复按钮',async()=>{
  let page,finish,calls=0
  const toasts=[]
  runInNewContext(stripTypeScriptTypes(source('pages/read/index')),{
    Page:def=>{page=def},wx:{showToast:({title})=>toasts.push(title)},
    saveBook:async()=>{calls++;return new Promise(resolve=>{finish=resolve})}
  })
  page.setData=values=>Object.assign(page.data,values)
  page.setData({title:'小满长大了',titleUnits:title,cells:cells(6)})
  const first=page.download()
  await page.download()
  assert.equal(calls,1)
  assert.equal(page.data.viewing,false)
  assert.equal(page.data.exporting,true)
  finish(2)
  await first
  assert.equal(page.data.exporting,false)
  assert.deepEqual(toasts,['已保存 2 张图片到相册'])
})
