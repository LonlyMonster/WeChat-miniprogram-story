import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {runInNewContext} from 'node:vm'
import {annotate} from './pronunciation.mjs'

function script(file){
  return readFileSync(new URL('./miniprogram/'+file+'.ts',import.meta.url),'utf8')
    .replace(/^import .*$/gm,'').replace(/^export /gm,'')
}

test('上一格出图时点击生成或结束先提示等待，保留下一格文字且不弹舍弃对话框',async()=>{
  let page
  const warnings=[]
  runInNewContext(stripTypeScriptTypes(script('pages/write/index')),{
    Page:value=>{page=value},voiceControls:{},notify:e=>warnings.push(e.message),
    request:()=>assert.fail('等待时不发请求')
  })
  page.data.cells=[{ready:0,error:null}]
  page.data.text='下一格文字'
  for(const action of ['cell','finish'])await page.submit({currentTarget:{dataset:{action}}})
  assert.equal(page.data.text,'下一格文字')
  assert.equal(warnings.length,2)
  for(const msg of warnings)assert.match(msg,/上一格.*等待/)
})

test('生成按钮等候成图，长轮询唤醒后先加载小图，放大才取原图',async()=>{
  let page,scheduled
  const calls=[],downloads=[]
  runInNewContext(stripTypeScriptTypes(script('pages/write/index')),{
    Page:v=>{page=v},voiceControls:{},clearTimeout(){},setTimeout(fn){scheduled=fn;return 1},
    notify:e=>{throw e},request:async route=>{
      calls.push(route)
      return {state:'draft',cells:[{id:9,version:0,text:'第一格',ready:route.endsWith('?wait=9')}]}
    },
    media:async(id,candidate,preview)=>{downloads.push([id,!!preview]);return preview?'small':'original'}
  })
  page.setData=function(data,done){Object.assign(this.data,data);done?.()}
  page.onLoad({id:'book'})
  page.active=true
  await page.refresh()
  assert.equal(page.data.generating,true)
  page.editText({detail:{value:'第二格文字'}})
  await scheduled()
  assert.deepEqual(calls,['story/book','story/book?wait=9'])
  assert.equal(page.data.generating,false)
  assert.equal(page.data.text,'第二格文字')
  assert.equal(page.data.cells[0].path,'small')
  page.openImage({currentTarget:{dataset:{cell:9}}})
  assert.deepEqual(downloads,[[9,true],[9,false]])
  assert.match(script('pages/write/index'),/上一格图片还未生成完成，请等待/)
  const ui=readFileSync(new URL('./miniprogram/pages/write/index.wxml',import.meta.url),'utf8')
  assert.match(ui,/data-action="cell" disabled="[^"]*generating/)
  assert.doesNotMatch(ui,/data-action="finish" disabled="[^"]*generating/)
})

test('长按多音字提交原文字位，换行不拆拼音、汉字与句末标点',async()=>{
  const units=annotate('🌳长高。\n大树')
  let component,update,emitted
  const api={
    Component(value){component=value},
    wx:{showActionSheet:async({itemList})=>({tapIndex:itemList.indexOf('cháng')}),showToast(){}},
    request:async(route,params)=>{update={route,...params};return {units:annotate(params.text,'{"1":"cháng"}')}}
  }
  runInNewContext(stripTypeScriptTypes(script('reading')+'\n'+script('components/phonetic/index')),api)
  const instance={data:{text:'🌳长高。\n大树',units,story:'book',cell:7,version:1},setData(values){Object.assign(this.data,values)},
    triggerEvent(name,value){emitted={name,...value}}}
  component.properties.units.observer.call(instance,units)
  const rows=instance.data.groups
  assert.equal(rows[1].items[0].py,'zhǎng')
  assert.equal(rows[2].items.map(u=>u.char).join(''),'高。')
  assert.equal(rows[3].breakLine,true)
  assert.equal(rows[4].items[0].offset,5)
  await component.methods.correct.call(instance,{currentTarget:{dataset:{index:rows[1].items[0].offset}}})
  assert.deepEqual(update,{route:'pronunciation',id:'book',cell:7,version:1,text:instance.data.text,index:1,py:'cháng'})
  assert.equal(emitted.name,'corrected')
  assert.equal(emitted.units[1].py,'cháng')
})

test('草稿编辑只更新所选画格，保留下一格输入、录音转写标记和未变图片',async()=>{
  let page,url,downloads=[]
  const cells=[{id:7,text:'第一格',version:0,ready:true},{id:9,text:'第二格',version:0,ready:true}]
  const calls=[]
  runInNewContext(stripTypeScriptTypes(script('pages/write/index')),{
    Page:value=>{page=value},voiceControls:{},clearTimeout,notify:e=>{throw e},
    wx:{navigateTo:opts=>{url=opts.url}},media:async id=>{downloads.push(id);return 'path'+downloads.length},
    request:async(route,data)=>{
      if(route==='story/book')return {state:'draft',cells}
      calls.push(route)
      assert.equal(data.cell,7)
      cells[0].version++
      cells[0].text=data.text
      return {version:cells[0].version,units:annotate(data.text)}
    }
  })
  page.setData=function(values,done){Object.assign(this.data,values);done?.()}
  page.onLoad({id:'book'})
  page.active=true
  page.setData({text:'下一格还没提交',spoken:true})
  await page.refresh()
  const first={currentTarget:{dataset:{cell:7}}}
  page.openImage(first)
  assert.equal(page.data.viewing,true)
  page.closeViewer()
  page.toggleCell(first)
  page.editCaption(first)
  await page.saveCaption({detail:{value:'改过的第一格'}})
  assert.equal(page.data.cells[0].text,'改过的第一格')
  assert.equal(page.data.cells[0].path,'path1')
  assert.deepEqual(calls,['caption'])
  page.openImage(first)
  assert.equal(url,'/pages/edit/index?id=book&cell=7')
  cells[0].version++
  await page.refresh()
  assert.equal(page.data.cells[0].path,'path3')
  assert.equal(page.data.cells[1].path,'path2')
  assert.deepEqual(downloads,[7,9,7])
  assert.equal(page.data.text,'下一格还没提交')
  assert.equal(page.data.spoken,true)
})
