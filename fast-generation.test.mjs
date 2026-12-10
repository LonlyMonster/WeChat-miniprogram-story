import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {createApp} from './server.mjs'

test('小程序快速出图拦截并发新格和结束，识别未完成可续写，过期识别不能覆盖新版',async t=>{
  process.env.STORY_INITIAL_ADMIN_PASSWORD=randomUUID()
  const dir=await mkdtemp(join(tmpdir(),'story-fast-')),file=join(dir,'test.sqlite')
  const app=createApp(file,Date.now,async()=>'test')
  await new Promise(r=>app.listen(0,'127.0.0.1',r))
  const db=new DatabaseSync(file)
  const drawing=Promise.withResolvers(),vision=Promise.withResolvers()
  t.after(async()=>{drawing.resolve();vision.resolve();await new Promise(r=>app.close(r));db.close();await rm(dir,{recursive:true,force:true})})
  db.exec("UPDATE model_settings SET model='qwen-image-2.1-turbo',credential='fake',quota=10,budget_cents=500")
  const http=fetch,prompts=[],rules=[]
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    url=String(url)
    if(url.endsWith('/chat/completions')){
      const {messages}=JSON.parse(opts.body)
      rules.push(messages[0].content)
      if(Array.isArray(messages[1].content))await vision.promise
      return Response.json({choices:[{message:{content:JSON.stringify(Array.isArray(messages[1].content)?{appearance:'旧外观',style:'墨线'}:{
        action:'铅笔公主双腿伸直，青蛙王子坐在垫子上，水果摆满垫子',
        features:'铅笔公主是红色笔杆物品拟人化，青蛙王子绿色',
        target:'湖中间开了一朵五彩花',background:'森林湖岸',readings:{}
      })}}]})
    }
    if(url.endsWith('/generation')){
      prompts.push(JSON.parse(opts.body).input.messages[0].content[0].text)
      await drawing.promise
      return Response.json({output:{choices:[{message:{content:[{image:'https://test.aliyuncs.com/art'}]}}]}})
    }
    return new Response(Buffer.from('89504e470d0a1a0a0'+prompts.length,'hex'))
  })
  let token=''
  async function api(route,data,status=200){
    const r=await http('http://127.0.0.1:'+app.address().port+'/api/mini/'+route,{method:data?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data)})
    const value=await r.json()
    assert.equal(r.status,status,route+' '+JSON.stringify(value.error))
    return value
  }
  token=(await api('register',{username:'family',password:'test123'})).token
  const {id}=await api('start',{})
  const first={id,text:'铅笔公主和青蛙王子坐在森林湖边的垫子上，垫子上摆满了水果',requestId:'one'}
  const second={id,text:'铅笔公主突然站了起来，她看向湖边，湖中间开了一朵五彩花',requestId:'two'}
  await api('cell',first)
  await api('cell',first)
  for(const [route,data] of [['cell',second],['finish',{id}]]){
    assert.match((await api(route,data,409)).error,/上一格.*等待/)
  }
  assert.equal(db.prepare('SELECT count(*) n FROM image_jobs').get().n,1)
  const book=()=>api('story/'+id)
  const cell=(await book()).cells[0].id
  const ready=api('story/'+id+'?wait='+cell)
  await delay(30)
  assert.equal(prompts.length,1)
  drawing.resolve()
  assert.equal((await ready).cells[0].ready,1)
  await api('cell',second)
  const next=(await book()).cells[1].id
  assert.equal((await api('story/'+id+'?wait='+next)).cells[1].ready,1)
  assert.match(prompts[0],/物品.*拟人/)
  assert.match(prompts[1],/青蛙王子/)
  assert.match(prompts[1],/画面主角：湖中间开了一朵五彩花/)
  assert.match(prompts[1],/双腿伸直/)
  assert.ok(!rules.some(rule=>rule.includes('matches')))
  assert.equal(rules.filter(rule=>rule.includes('focus')).length,2)
  const data={id,cell,version:0,text:'新角色来了',requestId:'candidate'}
  const {job}=await api('candidate',data)
  const status=await api('candidate-status',{id,cell,job,wait:true})
  assert.equal(status.status,'done')
  await api('adopt',{id,cell,job})
  db.prepare("UPDATE cells SET scene_description='新外观' WHERE id=?").run(cell)
  vision.resolve()
  await delay(60)
  assert.equal(db.prepare('SELECT scene_description FROM cells WHERE id=?').get(cell).scene_description,'新外观')
  assert.equal(db.prepare('SELECT scene_description FROM cells WHERE id=?').get(next).scene_description,'旧外观')
  await api('finish',{id})
})
