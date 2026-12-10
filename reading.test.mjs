import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createApp} from './server.mjs'

test('草稿只编辑本人已出图画格，纠音按字保存，采用候选图和改字时按正文保留或重置', async t=>{
  process.env.STORY_INITIAL_ADMIN_PASSWORD=randomUUID()
  const dir=await mkdtemp(join(tmpdir(),'story-reading-')),file=join(dir,'test.sqlite')
  const app=createApp(file)
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve))
  const db=new DatabaseSync(file)
  t.after(async()=>{await new Promise(resolve=>app.close(resolve));db.close();await rm(dir,{recursive:true,force:true})})
  let token=''
  async function api(action,data,status=200,auth=token){
    const res=await fetch('http://127.0.0.1:'+app.address().port+'/api/mini/'+action,{
      method:data?'POST':'GET',headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify(data)})
    const value=await res.json()
    assert.equal(res.status,status,action+' '+JSON.stringify(value.error))
    return value
  }
  const other=(await api('register',{username:'neighbor',password:'abc'})).token
  token=(await api('register',{username:'小满_1',password:'abc'})).token
  const {id}=await api('start',{})
  const book=()=>api('story/'+id)
  await api('cell',{id,text:'小兔长大了',requestId:'one'})
  const cell=(await book()).cells[0].id
  const caption={id,cell,version:0,text:'🌳小兔子长大了，ABC'}
  await api('caption',caption,409)
  db.prepare('UPDATE cells SET art=? WHERE id=?').run(Buffer.from('picture'),cell)
  await api('caption',caption,404,other)
  await api('caption',caption)
  const current=async()=> (await book()).cells[0]
  const first=await current()
  assert.equal(first.units.map(u=>u.char).join(''),caption.text)
  assert.equal(first.units[3].py,'zi')
  assert.equal(first.units[4].py,'zhǎng')
  assert.ok(first.units.slice(7).every(u=>!u.py))
  const correction={id,cell,text:caption.text,index:4,py:'cháng',version:1}
  await api('pronunciation',correction,404,other)
  await api('pronunciation',{...correction,py:'fake'},400)
  await api('pronunciation',correction)
  assert.equal((await current()).units[4].py,'cháng')
  db.exec("UPDATE model_settings SET credential='mock'")
  const args={id,cell,version:1,text:caption.text,requestId:'new'}
  await api('candidate',args,404,other)
  const {job}=await api('candidate',args)
  db.prepare("UPDATE image_jobs SET status='done' WHERE id=?").run(job)
  db.prepare('UPDATE candidates SET art=? WHERE job=?').run(Buffer.from('new'),job)
  await api('adopt',{id,cell,job})
  assert.equal((await current()).units[4].py,'cháng')
  db.exec('UPDATE model_settings SET credential=NULL')
  await api('caption',{...caption,version:2,text:'🌳小兔子长高了'})
  await api('pronunciation',correction,409)
  assert.equal((await current()).units[4].py,'zhǎng')
  await api('finish',{id})
  await api('save',{id,title:'长大'})
  await api('pronunciation',{id,cell:0,text:'长大',index:0,py:'cháng'})
  assert.equal((await api('shelf')).books[0].titleUnits[0].py,'cháng')
  await api('rename',{id,title:'长高'})
  assert.equal((await book()).titleUnits[0].py,'zhǎng')
})

test('旧数据库升级后可登录并直接阅读，旧图、正文、标题和版本不变',async t=>{
  process.env.STORY_INITIAL_ADMIN_PASSWORD=randomUUID()
  const dir=await mkdtemp(join(tmpdir(),'story-upgrade-')),file=join(dir,'old.sqlite')
  let app
  const start=async()=>{
    app=createApp(file)
    await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve))
  }
  const stop=()=>new Promise(resolve=>app.close(resolve))
  const api=async(action,data,token='')=>{
    const response=await fetch('http://127.0.0.1:'+app.address().port+'/api/mini/'+action,{
      method:data?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data)})
    assert.equal(response.status,200,action)
    return response.json()
  }
  t.after(async()=>{if(app?.listening)await stop();await rm(dir,{recursive:true,force:true})})
  await start()
  const account={username:'old_family-1',password:'abc'}
  await api('register',account)
  await stop()
  const db=new DatabaseSync(file)
  try{
    for(const table of ['stories','cells','scene_requests'])db.exec('ALTER TABLE '+table+' DROP COLUMN readings')
    db.exec(`INSERT INTO stories(id,uid,state,title,saved) SELECT 'old',id,'saved','小兔长大了',123 FROM users WHERE name='old_family-1';
      INSERT INTO cells(story,text,version,art) VALUES('old','小兔长高了。',4,X'010203')`)
    await start()
    const {token}=await api('login',account)
    const story=await api('story/old',undefined,token)
    assert.equal(story.title,'小兔长大了')
    assert.equal(story.titleUnits[2].py,'zhǎng')
    assert.equal(story.cells[0].units[2].py,'zhǎng')
    const cell=db.prepare("SELECT text,version,hex(art) AS art FROM cells WHERE story='old'").get()
    assert.deepEqual({...cell},{text:'小兔长高了。',version:4,art:'010203'})
  }finally{db.close()}
})
