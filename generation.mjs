import {illustrationPrompt,localIllustration} from './illustration.mjs'
import {spawn} from 'node:child_process'
import {imageModels} from './image-models.mjs'
import {openCredential} from './credentials.mjs'

import {sceneFor,describeImage,describeStyle} from './scene.mjs'
const root='https://dashscope.aliyuncs.com/api/v1'
function problem(message){return Object.assign(new Error(message),{status:409})}
export async function unlock(cipher){
  if(cipher.startsWith('v1:'))return openCredential(cipher)
  if(process.platform!=='win32')throw Error('迁移至 Linux 后请重新保存模型密钥')
  const script="Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect($b,$null,'CurrentUser'))"
  return new Promise((resolve,reject)=>{
    const p=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{stdio:['pipe','pipe','ignore'],windowsHide:true})
    let out=''
    p.stdout.on('data',b=>out+=b)
    p.on('error',reject)
    p.stdin.on('error',reject)
    p.on('close',code=>code===0&&out.trim()?resolve(out.trim()):reject(Error('无法读取本机凭据')))
    p.stdin.end(cipher)
  })
}
async function call(path,key,body,synchronous=false){
  const headers={Authorization:'Bearer '+key,'Content-Type':'application/json'}
  if(!synchronous)headers['X-DashScope-Async']='enable'
  const response=await fetch(root+path,{method:body?'POST':'GET',headers,body:body&&JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(synchronous?240000:30000)})
  const data=await response.json()
  if(!response.ok || !data.output){
    const code=String(data.code||response.status)
    const e=Error(/^[\w.-]{1,80}$/.test(code)?code:'ServiceError')
    e.rejected=response.status>=400 && response.status<500 && response.status!==408
    throw e
  }
  return data.output
}
export function mediaType(bytes){
  const b=Buffer.from(bytes)
  if(b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return 'image/png'
  if(b[0]===255 && b[1]===216 && b[2]===255)return 'image/jpeg'
  if(b.toString('ascii',0,4)==='RIFF' && b.toString('ascii',8,12)==='WEBP')return 'image/webp'
}
async function download(url){
  const target=new URL(url)
  if(target.protocol!=='https:' || !target.hostname.endsWith('.aliyuncs.com'))throw Error('图片来源异常')
  const r=await fetch(target,{signal:AbortSignal.timeout(45000),redirect:'error'})
  if(!r.ok)throw Error('图片下载失败')
  let size=0
  const chunks=[]
  for await(const chunk of r.body){
    size+=chunk.length
    if(size>16*1024*1024)throw Error('图片过大')
    chunks.push(chunk)
  }
  const bytes=Buffer.concat(chunks)
  if(!mediaType(bytes))throw Error('未知图片格式')
  return bytes
}
export function frameDescriptions(q,cell,first){
  return q(`SELECT c.id,c.text AS 原文,c.scene_description AS 画面描述,
    CASE WHEN c.scene_description IS NULL AND c.version=0 THEN (
      SELECT CASE WHEN r.appearance_error IS NULL THEN r.prompt END FROM scene_requests r JOIN image_jobs j ON j.id=r.job
      WHERE j.cell=c.id AND j.is_candidate=0 AND j.status='done' ORDER BY j.id DESC LIMIT 1
    ) END AS legacy_prompt FROM cells c
    WHERE c.story=(SELECT story FROM cells WHERE id=?) AND c.id BETWEEN ? AND ? ORDER BY c.id`).all(cell,first,cell).map(frame=>({原文:frame.原文,画面描述:frame.画面描述 ||
    (frame.legacy_prompt?.includes('\n本格原文：') && (/^(?:彩色)?儿童绘本单格简笔画|^一幅完整的彩色插画/.test(frame.legacy_prompt))
      ? frame.legacy_prompt.match(/\n连续特征：([\s\S]+)$/)?.[1]
      : frame.legacy_prompt?.match(/(?:^|\n|。)本格画面：([\s\S]*?)(?:\n连续性校对：|\n本格原文：|$)/)?.[1]) || null}))
}
async function prepareIllustration(q,key,job){
  if(job.fast){
    const history=frameDescriptions(q,job.cell,0)
    const current=history.pop()
    const {style}=q('SELECT style_description AS style FROM cells WHERE story=(SELECT story FROM cells WHERE id=?) ORDER BY id LIMIT 1').get(job.cell)
    const original=job.is_candidate?current:null
    const draft=localIllustration({text:job.text,history,original,style})
    const scene=await sceneFor(key,job.text,history,original,{single:true,draft})
    return {prompt:illustrationPrompt({...scene,text:job.text,style}),readings:scene.readings??null}
  }
  const first=q('SELECT id,text,art,scene_description,style_description FROM cells WHERE story=(SELECT story FROM cells WHERE id=?) ORDER BY id LIMIT 1').get(job.cell)
  if(first.art && !first.scene_description){
    let appearance
    try{appearance=await describeImage(key,first.art,mediaType(first.art),first.text)}
    catch{throw Object.assign(Error('暂未读到首格外观，请重试'),{continuity:true})}
    const saved=q('UPDATE cells SET scene_description=? WHERE id=? AND art=? AND scene_description IS NULL').run(appearance,first.id,first.art)
    if(!saved.changes)throw problem('首格已更新，请重试')
  }
  const descriptions=frameDescriptions(q,job.cell,0)
  const current=descriptions.pop()
  const scene=await sceneFor(key,job.text,descriptions,job.is_candidate?current:null)
  let style=first.style_description
  if(first.art && !style){
    style=await describeStyle(key,first.art,mediaType(first.art))
    q('UPDATE cells SET style_description=? WHERE id=? AND art=?').run(style,first.id,first.art)
  }
  const limit=imageModels[job.model]?.promptLimit || 1600
  return {prompt:illustrationPrompt({...scene,text:job.text,style,limit}),readings:scene.readings??null}
}
export function generation(db,clock,readCredential=unlock){
  const q=sql=>db.prepare(sql)
  db.exec(`CREATE TABLE IF NOT EXISTS story_references(story TEXT REFERENCES stories(id) ON DELETE CASCADE,
    name TEXT,description TEXT NOT NULL,art BLOB NOT NULL,PRIMARY KEY(story,name));
    CREATE TABLE IF NOT EXISTS scene_requests(cell INTEGER REFERENCES cells(id) ON DELETE CASCADE,
    job INTEGER PRIMARY KEY,prompt TEXT NOT NULL,reference_names TEXT NOT NULL);`)
  if(!q("SELECT name FROM pragma_table_info('scene_requests') WHERE name='solo_character'").get())
    db.exec('ALTER TABLE scene_requests ADD COLUMN solo_character TEXT')
  if(!q("SELECT name FROM pragma_table_info('scene_requests') WHERE name='paper_cell'").get())
    db.exec('ALTER TABLE scene_requests ADD COLUMN paper_cell INTEGER; ALTER TABLE scene_requests ADD COLUMN paper_version INTEGER')
  db.exec(`CREATE TABLE IF NOT EXISTS image_jobs(id INTEGER PRIMARY KEY,cell INTEGER,uid INTEGER,month TEXT,model TEXT,cents INTEGER,status TEXT,task TEXT,error TEXT,next INTEGER,created INTEGER);
  CREATE INDEX IF NOT EXISTS image_jobs_cell ON image_jobs(cell);
  CREATE INDEX IF NOT EXISTS image_jobs_due ON image_jobs(status,next);`)
  if(!q("SELECT name FROM pragma_table_info('image_jobs') WHERE name='review_started'").get())
    db.exec('ALTER TABLE image_jobs ADD COLUMN review_started INTEGER')
  if(!q("SELECT name FROM pragma_table_info('image_jobs') WHERE name='is_candidate'").get())
    db.exec('ALTER TABLE image_jobs ADD COLUMN is_candidate INTEGER NOT NULL DEFAULT 0')
  if(!q("SELECT name FROM pragma_table_info('image_jobs') WHERE name='fast'").get())
    db.exec('ALTER TABLE image_jobs ADD COLUMN fast INTEGER NOT NULL DEFAULT 0')
  if(!q("SELECT name FROM pragma_table_info('cells') WHERE name='art_job'").get())
    db.exec('ALTER TABLE cells ADD COLUMN art_job INTEGER')
  if(!q("SELECT name FROM pragma_table_info('scene_requests') WHERE name='style_description'").get())
    db.exec('ALTER TABLE scene_requests ADD COLUMN style_description TEXT')
  if(!q("SELECT name FROM pragma_table_info('cells') WHERE name='version'").get())
    db.exec('ALTER TABLE cells ADD COLUMN version INTEGER NOT NULL DEFAULT 0')
  db.exec(`CREATE TABLE IF NOT EXISTS candidates(job INTEGER PRIMARY KEY REFERENCES image_jobs(id),cell INTEGER NOT NULL REFERENCES cells(id) ON DELETE CASCADE,
    base INTEGER NOT NULL,request TEXT NOT NULL,text TEXT NOT NULL,art BLOB,UNIQUE(cell,request))`)
  // Expired drafts can release row IDs while a provider request is still in flight.
  db.exec(`CREATE TRIGGER IF NOT EXISTS detach_cell_jobs BEFORE DELETE ON cells BEGIN
    UPDATE image_jobs SET cell=NULL,status=CASE WHEN status='queued' THEN 'failed' ELSE status END
    WHERE cell=OLD.id;
  END`)
  // An interrupted submission may already have been billed. Never submit it again automatically.
  q("UPDATE image_jobs SET status='unknown',error='提交中断，需核对供应商账单' WHERE status='sending'").run()
  // A queued legacy job has no provider task yet. Release its old reservation for an explicit retry.
  q("UPDATE image_jobs SET status='failed',error='原模型已升级，请重试本格' WHERE status='queued' AND model IN ('wan2.7-image','wan2.2-t2i-flash')").run()
  function reserve(cell,uid,mini=false){
    if(!q("SELECT name FROM sqlite_master WHERE type='table' AND name='model_settings'").get())return
    const cfg=q('SELECT model,budget_cents,quota,credential IS NOT NULL AS configured FROM model_settings WHERE id=1').get()
    if(!cfg?.configured)return
    const month=new Date(clock()+8*3600000).toISOString().slice(0,7)
    const cents=imageModels[cfg.model]?.cents
    if(!cents)throw problem('模型价格未配置')
    const used=q("SELECT coalesce(sum(cents),0) AS total,count(CASE WHEN uid=? THEN 1 END) AS count FROM image_jobs WHERE month=? AND status!='failed'").get(uid,month)
    if(used.total+cents>cfg.budget_cents || used.count>=cfg.quota)throw problem('本月生成额度已用完')
    const fast=Number(mini && cfg.model==='qwen-image-2.1-turbo')
    return Number(q("INSERT INTO image_jobs(cell,uid,month,model,cents,status,next,created,fast) VALUES(?,?,?,?,?,'queued',?,?,?)").run(cell,uid,month,cfg.model,cents,clock(),clock(),fast).lastInsertRowid)
  }
  for(const table of ['cells','scene_requests']){
    if(!q("SELECT name FROM pragma_table_info(?) WHERE name='readings'").get(table))
      db.exec('ALTER TABLE '+table+' ADD COLUMN readings TEXT')
    if(!q("SELECT name FROM pragma_table_info(?) WHERE name='scene_description'").get(table))
      db.exec('ALTER TABLE '+table+' ADD COLUMN scene_description TEXT')
  }
  if(!q("SELECT name FROM pragma_table_info('scene_requests') WHERE name='appearance_error'").get())
    db.exec('ALTER TABLE scene_requests ADD COLUMN appearance_error TEXT')
  if(!q("SELECT name FROM pragma_table_info('cells') WHERE name='style_description'").get())
    db.exec('ALTER TABLE cells ADD COLUMN style_description TEXT')
  db.exec('CREATE TRIGGER IF NOT EXISTS clear_changed_style AFTER UPDATE OF art ON cells BEGIN UPDATE cells SET style_description=NULL WHERE id=NEW.id; END')
  let closed=false,cachedCipher,cachedKey
  const running=new Set(),listeners=new Map()
  function credential(){
    const cipher=q('SELECT credential FROM model_settings WHERE id=1').get()?.credential
    if(!cipher)throw Error('未设置凭据')
    if(cipher!==cachedCipher||!cachedKey){
      cachedCipher=cipher
      const pending=Promise.resolve(readCredential(cipher))
      cachedKey=pending
      pending.catch(()=>{if(cachedKey===pending)cachedKey=null})
    }
    return cachedKey
  }
  if(readCredential===unlock && process.platform==='win32' && q("SELECT 1 FROM sqlite_master WHERE name='model_settings'").get()
    && q('SELECT credential FROM model_settings WHERE id=1').get()?.credential)credential().catch(()=>{})
  function wake(){
    setImmediate(()=>tick().catch(()=>console.error('生成队列暂不可用')))
  }
  function wait(id,res){
    return new Promise(resolve=>{
      if(!listeners.has(id))listeners.set(id,new Set())
      const group=listeners.get(id)
      function finish(){
        clearTimeout(timeout)
        res.off('close',finish)
        group.delete(finish)
        if(!group.size)listeners.delete(id)
        resolve()
      }
      const timeout=setTimeout(finish,8000)
      res.once('close',finish)
      group.add(finish)
    })
  }
  async function observe(job,key,bytes){
    let appearance=null,error=null
    try{
      const prompt=q('SELECT prompt FROM scene_requests WHERE job=?').get(job.id)?.prompt
      const design=prompt?.match(/\n连续特征：([\s\S]*?)(?:\n当前场景：|$)/)?.[1]||''
      appearance=await describeImage(key,bytes,mediaType(bytes),job.text,design)
    }catch(e){
      error=e.status?'HTTP '+e.status:e.name==='SyntaxError'?'视觉返回格式异常':e.name==='TimeoutError'?'视觉调用超时':'视觉调用失败'
    }
    if(closed)return
    q('UPDATE scene_requests SET scene_description=?,appearance_error=? WHERE job=?').run(appearance,error,job.id)
    if(appearance)q('UPDATE cells SET scene_description=? WHERE id=? AND art_job=? AND scene_description IS NULL').run(appearance,job.cell,job.id)
  }
  async function recordStyle(job,key,bytes){
    if(!q('SELECT 1 FROM cells WHERE id=? AND id=(SELECT min(id) FROM cells WHERE story=(SELECT story FROM cells WHERE id=?))').get(job.cell,job.cell))return
    const style=await describeStyle(key,bytes,mediaType(bytes))
    if(closed)return
    q('UPDATE scene_requests SET style_description=? WHERE job=?').run(style,job.id)
    q('UPDATE cells SET style_description=? WHERE id=? AND art_job=?').run(style,job.cell,job.id)
  }
  async function tick(){
    if(closed||running.size>=4)return
    const exclude=running.size?' AND j.id NOT IN ('+[...running].map(()=>'?').join(',')+')':''
    const job=q(`SELECT j.*,coalesce(v.text,c.text) AS text FROM image_jobs j JOIN cells c ON c.id=j.cell LEFT JOIN candidates v ON v.job=j.id
      WHERE (j.is_candidate=0 OR v.job IS NOT NULL) AND status IN ('queued','poll') AND next<=?${exclude} ORDER BY next,j.id LIMIT 1`).get(clock(),...running)
    if(!job)return
    running.add(job.id)
    let sending=false
    try{
      const key=await credential()
      if(closed)return
      if(job.status==='queued'){
        const previous=q(`SELECT p.id,p.art IS NOT NULL AS ready FROM cells c JOIN cells p ON p.story=c.story AND p.id<c.id
          WHERE c.id=? ORDER BY p.id DESC LIMIT 1`).get(job.cell)
        if(previous && !previous.ready && q("SELECT 1 FROM image_jobs WHERE cell=? AND status IN ('queued','sending','poll')").get(previous.id)){
          q('UPDATE image_jobs SET next=? WHERE id=?').run(clock()+3000,job.id)
          return
        }
        const {prompt,readings}=await prepareIllustration(q,key,job)
        if(closed)return
        if(!q("UPDATE image_jobs SET status='sending' WHERE id=? AND status='queued'").run(job.id).changes)return
        sending=true
        q("INSERT INTO scene_requests(cell,job,prompt,reference_names,readings) VALUES(?,?,?,'[]',?)").run(job.cell,job.id,prompt,readings)
        const input={messages:[{role:'user',content:[{text:prompt}]}]}
        const parameters={size:'1024*1024',n:1,prompt_extend:false,watermark:false}
        let task
        if(job.model==='wanx2.0-t2i-turbo'){
          const result=await call('/services/aigc/text2image/image-synthesis',key,{model:job.model,input:{prompt},parameters})
          task=result.task_id
        }else{
          const drawing=call('/services/aigc/multimodal-generation/generation',key,{model:job.model,input,parameters},true)
          const result=await drawing
          task=result.choices?.[0]?.message?.content?.find(part=>part.image)?.image
        }
        if(typeof task!=='string'||!task)throw Error('缺少生成结果')
        if(!closed)q("UPDATE image_jobs SET status='poll',task=?,next=? WHERE id=? AND status='sending'").run(task,clock(),job.id)
        if(!job.fast||closed)return
        job.status='poll'
        job.task=task
        sending=false
      }
      const hasImageUrl=job.task?.startsWith('https://')
      const out=hasImageUrl?{task_status:'SUCCEEDED',results:[{url:job.task}]}:await call('/tasks/'+encodeURIComponent(job.task),key)
      if(closed)return
      if(out.task_status==='SUCCEEDED'){
        const bytes=await download(out.results?.[0]?.url)
        if(closed)return
        if(!job.fast)await observe(job,key,bytes)
        if(closed)return
        db.exec('BEGIN IMMEDIATE')
        try{
          if(job.is_candidate)q('UPDATE candidates SET art=? WHERE job=?').run(bytes,job.id)
          else q('UPDATE cells SET art=?,art_job=?,(scene_description,readings)=(SELECT scene_description,readings FROM scene_requests WHERE job=?) WHERE id=(SELECT cell FROM image_jobs WHERE id=?)').run(bytes,job.id,job.id,job.id)
          q("UPDATE image_jobs SET status='done',error=NULL,task=CASE WHEN ? THEN NULL ELSE task END WHERE id=?").run(Number(hasImageUrl),job.id)
          db.exec('COMMIT')
        }catch(e){db.exec('ROLLBACK');throw e}
        if(job.fast&&q('SELECT 1 FROM scene_requests WHERE job=?').get(job.id)){
          observe(job,key,bytes).catch(()=>console.error('记录插画外观失败'))
          recordStyle(job,key,bytes).catch(()=>console.error('记录首格画风失败'))
        }
      }else if(['FAILED','CANCELED'].includes(out.task_status)){
        q("UPDATE image_jobs SET status='failed',error=? WHERE id=?").run(String(out.code||'出图失败').slice(0,80),job.id)
      }else if(out.task_status==='UNKNOWN')throw Error('供应商任务状态未知')
      else q('UPDATE image_jobs SET next=? WHERE id=?').run(clock()+4000,job.id)
    }catch(e){
      if(closed)return
      if(e.review){
        q('UPDATE image_jobs SET status=?,error=? WHERE id=?').run(job.status==='poll'?'withheld':'failed',e.message,job.id)
        return
      }
      const status=sending?(e.rejected?'failed':'unknown'):job.status==='queued'?'failed':clock()-(job.review_started??job.created)<900000?'poll':'unknown'
      const detail=e.continuity || (sending && e.rejected)?e.message:status==='unknown'?'结果待核对，请勿重复提交':'服务暂不可用'
      q('UPDATE image_jobs SET status=?,error=?,next=? WHERE id=?').run(status,detail,clock()+10000,job.id)
    }finally{
      running.delete(job.id)
      if(!closed){
        for(const finish of listeners.get(job.id)||[])finish()
        if(job.fast)wake()
      }
    }
  }
  return {reserve,tick,wake,wait,close(){closed=true;cachedKey=null}}
}
