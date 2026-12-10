import test from 'node:test'
import assert from 'node:assert/strict'
import {illustrationPrompt,historyProfiles,localIllustration} from './illustration.mjs'
import {sceneFor,describeImage} from './scene.mjs'

test('快速分镜允许无角色的空特征，但不接受缺失或类型错误的字段',async t=>{
  let reply={action:'雨滴从夜空落下',features:'',background:'夜空和雨幕'}
  t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:JSON.stringify(reply)}}]}))
  for(const history of [[],[{原文:'小兔回家了'}]]){
    const scene=await sceneFor('test','夜空中下起了雨',history,null,{single:true})
    assert.equal(scene.features,'')
    assert.equal(scene.background,'夜空和雨幕')
  }
  for(const invalid of [undefined,null,{},42]){
    reply={action:'雨滴落下',features:invalid,background:'夜空'}
    await assert.rejects(sceneFor('test','夜空下雨',[],null,{single:true}),{continuity:true})
  }
  reply={action:'雨滴落下',features:'',background:''}
  await assert.rejects(sceneFor('test','夜空下雨',[],null,{single:true}),{continuity:true})
})

test('穿着档案保留有原文出处的时间线，分镜和本地提示均按剧情换装承接',async t=>{
  const frame=(text,clothing)=>({原文:text,画面描述:JSON.stringify({roles:[{name:'小满',identity:'男孩',clothing}]})})
  const history=[frame('小满穿着红衣出门','红衣'),frame('他换上蓝衣，小兔没有换衣服','蓝衣'),frame('小满走到湖边','绿衣')]
  const role=historyProfiles(history).roles[0]
  assert.equal(role.clothing,'红衣')
  assert.deepEqual(role.clothingHistory,[
    {text:history[0].原文,observed:'红衣'},
    {text:history[1].原文,observed:'蓝衣'},
    {text:history[2].原文,observed:'绿衣'}
  ])
  let messages
  t.mock.method(globalThis,'fetch',async(_,options)=>{
    messages=JSON.parse(options.body).messages
    return Response.json({choices:[{message:{content:JSON.stringify({action:'小满坐下',features:'蓝衣男孩',background:'湖边'})}}]})
  })
  await sceneFor('test','小满坐下',history,null,{single:true})
  assert.deepEqual(JSON.parse(messages[1].content).历史档案.roles[0].clothingHistory,role.clothingHistory)
  assert.match(messages[0].content,/clothing.*首次/)
  assert.match(messages[0].content,/clothingHistory.*原文/)
  const prompt=localIllustration({text:'小满坐下',history})
  assert.match(prompt,/他换上蓝衣/)
  assert.match(prompt,/首次穿着/)
})

test('限定主体同时进入分镜规则和绘图提示词，观察构图不允许添加旁观者',async t=>{
  let rule
  t.mock.method(globalThis,'fetch',async(_,opts)=>{
    rule=JSON.parse(opts.body).messages[0].content
    return Response.json({choices:[{message:{content:JSON.stringify({action:'铅笔公主站立，青蛙王子坐着',features:'红色铅笔与绿青蛙',background:'湖岸',target:'湖心一朵花'})}}]})
  })
  const text='铅笔公主看向湖心的一朵花'
  const scene=await sceneFor('test',text,[{原文:'铅笔公主和青蛙王子坐在湖边'}],null,{single:true})
  for(const value of [rule,illustrationPrompt({...scene,text}),illustrationPrompt({text:'兔子坐下',limit:800})]){
    assert.match(value,/禁止添加.*路人.*旁观者/)
    assert.match(value,/禁止.*重复/)
    assert.match(value,/原文/)
  }
})

test('快速连写时先明确物品和动物的本体，换景不带入旧同伴，旧档案优先',()=>{
  const text='铅笔公主和青蛙王子在森林湖边坐着'
  const history=[{原文:text}]
  for(const prompt of [localIllustration({text,history:[]}),localIllustration({text:'她站起来，望向湖心的花',history})]){
    const lead=prompt.split('本格原文：')[0]
    assert.match(lead,/铅笔公主.*笔杆/)
    assert.match(lead,/青蛙王子.*青蛙本体/)
  }
  const moved=localIllustration({text:'茶壶先生走到花园',history})
  assert.match(moved.split('本格原文：')[0],/茶壶本体/)
  assert.doesNotMatch(moved.split('本格原文：')[0],/青蛙王子/)
  const old={原文:text,画面描述:JSON.stringify({roles:[{name:'铅笔公主',identity:'蓝色短发的小女孩'}]})}
  const saved=localIllustration({text:'铅笔公主跑回家',history:[old]})
  assert.match(saved,/蓝色短发/)
  assert.doesNotMatch(saved,/红色笔杆/)
  const picnic='铅笔公主和青蛙王子准备在森林湖边一起吃早饭，他们都坐在垫子上，垫子上摆满了水果'
  const first=localIllustration({text:picnic,history:[]})
  assert.match(first,/背景.*湖水.*树木/)
  assert.match(first,/必画重点：.*垫子上摆满了水果/)
  assert.doesNotMatch(first,/直立的木头铅笔/)
  const next=localIllustration({text:'铅笔公主突然站了起来，她看向湖边，湖中间开了一朵花',history:[{原文:picnic}]})
  assert.doesNotMatch(next,/一起吃早饭/)
  assert.match(next,/青蛙王子.*坐/)
  assert.match(next,/垫子上摆满了水果/)
  assert.ok(Array.from(next).length<=1600)
})

test('短提示词上限下保留接触关系、不同角色的身份与换景，准备动作不提前执行',()=>{
  const input={text:'小满和壶壶在家击掌',style:'细墨线'.repeat(45),features:'小满男孩；壶壶半高，另有双手。'+'🐇'.repeat(700),
    action:'小满蹲下，掌心相贴。'+'微笑'.repeat(300),background:'回到家，绿门关着',limit:800}
  const prompt=illustrationPrompt(input)
  assert.ok(prompt.isWellFormed()&&Array.from(prompt).length<=800)
  for(const token of [input.text,'小满男孩','壶壶半高','小满蹲下','掌心',input.background])assert.ok(prompt.includes(token))
  assert.doesNotMatch(illustrationPrompt({...input,text:'他们准备击掌',action:''}),/掌心相贴/)
  assert.match(illustrationPrompt({...input,text:'小满吃苹果',action:''}),/食物.*嘴/)
  assert.match(illustrationPrompt({...input,text:'他把苹果递给壶壶',action:''}),/接收者/)
  assert.match(illustrationPrompt({...input,text:'小满给壶壶一个苹果',action:''}),/接收者/)
  assert.doesNotMatch(illustrationPrompt({...input,text:'小满觉得拉面很好吃',action:''}),/食物接触|施力部位/)
  const longest=illustrationPrompt({...input,text:'兔'.repeat(100),background:'绿'.repeat(100)})
  assert.ok(Array.from(longest).length<=800&&longest.includes('当前场景：绿'))
})

test('场景按名称恢复最近状态，首次确认比例和人物身份不会被错误成图覆盖',()=>{
  const frame=(name,look,state)=>({画面描述:'稳定外观：'+JSON.stringify({roles:[{name:'小满',identity:look}],place:{name,landmarks:['木桌','木门','多余地标']}})+'\n情节状态：'+state})
  const profiles=historyProfiles([frame('家','男孩，身高100','开门'),frame('果园','女孩','摘苹果'),frame('家','女孩','关门')])
  assert.equal(profiles.roles[0].identity,'男孩，身高100')
  assert.equal(profiles.places[0].state,'关门')
  assert.equal(profiles.places[0].landmarks.length,2)
})

test('分镜输出独立场景和读音，过滤候选以外的模型注音',async t=>{
  t.mock.method(globalThis,'fetch',async(_,options)=>{
    const {messages}=JSON.parse(options.body)
    const result=messages[0].content.includes('matches')?{matches:true}:
      {action:'小满走进家门',features:'男孩',background:'绿门打开',readings:{0:'随意',2:'zhǎng'}}
    return Response.json({choices:[{message:{content:JSON.stringify(result)}}]})
  })
  const scene=await sceneFor('test','小满长大后回到了家')
  assert.equal(scene.background,'绿门打开')
  assert.deepEqual(JSON.parse(scene.readings),{2:'zhǎng'})
})

test('聚餐：新角色按物品本体设计，原文不改，湖心花、视线和同伴坐姿进入绘图与校对',async t=>{
  const text='铅笔公主突然站了起来，她看向湖边，湖中间开了一只美丽的五彩斑斓的花朵'
  const focus='湖心盛开一朵五彩斑斓的花，花瓣完全展开，无遮挡'
  const action='铅笔公主站起，青蛙王子仍坐在原处，二人侧身看向花朵。'
  const features='铅笔本体的公主和瘦长的绿青蛙'
  const calls=[]
  t.mock.method(globalThis,'fetch',async(_,options)=>{
    const {messages}=JSON.parse(options.body)
    calls.push({rule:messages[0].content,body:JSON.parse(messages[1].content)})
    const result=calls.length===1?{action,features,focus,target:'湖心一朵盛开的五彩花',background:'森林湖岸'}:{matches:true}
    return Response.json({choices:[{message:{content:JSON.stringify(result)}}]})
  })
  const scene=await sceneFor('test',text,[{原文:'铅笔公主和青蛙王子同坐',画面描述:'公主是铅笔，王子坐在垫子上'}])
  assert.match(calls[0].rule,/物品名.*人物称谓/)
  assert.match(calls[0].rule,/明确.*人类/)
  assert.match(calls[0].rule,/未被原文改变的角色/)
  assert.equal(calls[1].body.视觉焦点,focus)
  assert.equal(calls[1].body.注视目标,'湖心一朵盛开的五彩花')
  const prompt=illustrationPrompt({...scene,text,limit:800,style:'画'.repeat(100),background:'树'.repeat(500)})
  assert.ok(prompt.includes(text)&&prompt.includes(focus)&&prompt.includes(action))
  assert.ok(prompt.indexOf(focus)<prompt.indexOf(features))
  assert.match(prompt,/瞳孔/)
  assert.match(prompt,/画面主角：湖心一朵盛开的五彩花/)
  assert.doesNotMatch(prompt,/指尖|指向/)
  assert.ok(Array.from(prompt).length<=800)
  assert.doesNotMatch(illustrationPrompt({text:'她没看见那朵花',limit:800}),/瞳孔/)
})

test('成图提取只记录可见事实，核对设计差异，不根据角色名猜测体型或装饰',async t=>{
  let messages
  t.mock.method(globalThis,'fetch',async(_,options)=>{
    messages=JSON.parse(options.body).messages
    return Response.json({choices:[{message:{content:'{"appearance":"红色扁圆帽"}'}}]})
  })
  await describeImage('test',Buffer.from('image'),'image/png','铅笔公主','红色小帽，青蛙四肢修长')
  assert.match(messages[0].content,/禁止根据角色名/)
  assert.match(messages[0].content,/腹宽/)
  assert.match(messages[0].content,/容器.*材质/)
  assert.match(messages[1].content[0].text,/红色小帽，青蛙四肢修长/)
})

test('校对发现缺失的主体、背景或动作时，即使返回通过也要修订分镜',async t=>{
  const text='铅笔公主和青蛙王子坐在森林湖边的垫子上，垫子上摆满水果'
  const drafts=[]
  t.mock.method(globalThis,'fetch',async(_,options)=>{
    const {messages}=JSON.parse(options.body)
    const input=JSON.parse(messages[1].content)
    const check=messages[0].content.includes('matches')
    if(!check)drafts.push(input)
    const result=check?{matches:true,missing:drafts.length===1?['湖岸与树林缺失','没有坐下']:[]}:
      {action:drafts.length===1?'一起吃水果':'两人同坐垫上',features:'铅笔公主是长铅笔，青蛙王子是绿蛙',focus:'垫子铺满水果',background:'森林湖边'}
    return Response.json({choices:[{message:{content:JSON.stringify(result)}}]})
  })
  const result=await sceneFor('test',text)
  assert.equal(result.action,'两人同坐垫上')
  assert.match(drafts[1].修订意见,/湖岸与树林缺失.*没有坐下/)
})

test('校对未通过时，回退分镜仍保留必画目标及原文指定的背景',async t=>{
  const focus='湖心盛开的花',background='森林湖岸'
  const replies=[{action:'忘记目标'},{matches:false},{action:'错误方向'},{matches:false},
    {resolved:true,features:'长铅笔与青蛙',focus,background,state:'二人望向湖中心'}]
  t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:JSON.stringify(replies.shift())}}]}))
  const scene=await sceneFor('test','她站起来望向湖中心的花',[{原文:'坐在岸边',画面描述:'长铅笔与青蛙'}])
  assert.equal(scene.focus,focus)
  assert.equal(scene.background,background)
})

test('明确站起后看向目标时排除旧坐姿，为同场角色保留各自头饰',async t=>{
  const text='铅笔公主突然站了起来，她看向湖边，湖中间开了一只美丽的五彩斑斓的花朵'
  const history=[{原文:'两人野餐',画面描述:'稳定外观：'+JSON.stringify({roles:[
    {name:'铅笔公主',identity:'细长铅笔，头顶小金冠'},
    {name:'青蛙王子',identity:'绿蛙，头顶小金冠（三尖，顶部圆珠）'}]})+'\n情节状态：两人坐在垫子上。'}]
  const features='铅笔公主：头顶小金冠，红裙；青蛙王子：绿色青蛙，蓝色小靴。'
  const replies=[{action:'公主左腿仍跪于垫子，两人相对而坐',features,focus:'铅笔公主站起'},
    {matches:true},{action:'公主站直，王子坐着，一起看向花',features,focus:'湖心盛开的花'},{matches:true}]
  t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:JSON.stringify(replies.shift())}}]}))
  const result=await sceneFor('test',text,history)
  const prompt=illustrationPrompt({...result,text})
  assert.doesNotMatch(prompt,/仍跪|相对而坐/)
  assert.match(prompt,/双脚.*站/)
  assert.match(prompt,/瞳孔/)
  assert.match(prompt,/青蛙王子[^；。\n]*金冠/)
  assert.doesNotMatch(illustrationPrompt({text:'她想站起来看向窗外'}),/双脚.*站/)
})

test('观看目标和未动的物品保留在同一场景，换地点或明确收起时不带入旧布置',async t=>{
  const history=[{原文:'一起野餐',画面描述:'稳定外观：'+JSON.stringify({
    roles:[{name:'铅笔公主'},{name:'青蛙王子'}],place:{name:'森林湖边草地'}
  })+'\n情节状态：铅笔公主跪坐于垫子左侧；青蛙王子蹲坐在右侧；果盘置于米黄色编织垫中央，内有红苹果、香蕉和葡萄；垫子平铺草地。'}]
  t.mock.method(globalThis,'fetch',async(_,opts)=>{
    const {messages}=JSON.parse(opts.body)
    const value=messages[0].content.includes('matches')?{matches:true}:
      {action:'铅笔公主站立，青蛙王子坐着',features:'铅笔公主和青蛙王子',background:'森林湖边草地，湖水清澈'}
    return Response.json({choices:[{message:{content:JSON.stringify(value)}}]})
  })
  const draw=async text=>illustrationPrompt({text,...await sceneFor('test',text,history),limit:800})
  const prompt=await draw('铅笔公主突然站了起来，她看向湖边，湖中间开了一只美丽的五彩斑斓的花朵')
  assert.match(prompt,/画面主角：湖中间.*花朵/)
  assert.match(prompt,/果盘置于米黄色编织垫中央.*香蕉/)
  assert.doesNotMatch(prompt,/跪坐/)
  assert.doesNotMatch(await draw('她收起果盘后看向湖边，湖上开了花'),/果盘置于/)
  assert.doesNotMatch(await draw('她走到花园，望向前面的花'),/果盘置于/)
})

test('注视同一目标时，纠正分镜擅自添加的指点和看向同伴，不删除原文明示的手势',async t=>{
  const inputs=[]
  t.mock.method(globalThis,'fetch',async(_,opts)=>{
    const {messages}=JSON.parse(opts.body)
    const body=JSON.parse(messages[1].content)
    let result={matches:true}
    if(!messages[0].content.includes('matches')){
      inputs.push(body)
      const action=body.修订意见?'二人转头看向彩虹':'小猫抬起右手指向天空，小狗转头望向小猫'
      result={target:'远处的彩虹',action,features:'小猫、小狗'}
    }
    return Response.json({choices:[{message:{content:JSON.stringify(result)}}]})
  })
  const both=await sceneFor('test','小猫小狗一起看向天空中的彩虹')
  assert.equal(both.action,'二人转头看向彩虹')
  assert.match(inputs[1].修订意见,/手势/)
  const point=await sceneFor('test','小猫指向天空中的彩虹，小狗转头望向小猫')
  assert.match(point.action,/右手指向/)
})

test('百炼将角色与地点放在顶层时保留真实外观和陈设，空档案仍然报错',async t=>{
  const roles=[{name:'铅笔公主',identity:'红白铅笔，头戴金冠'}],place={name:'森林湖边草地'}
  const state='果盘为白色圆瓷盘，盛有苹果和葡萄；垫子位于草地上'
  const replies=[{roles,place,state},{roles:[],place:{},state}]
  t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:JSON.stringify(replies.shift())}}]}))
  const description=await describeImage('test',Buffer.from('image'),'image/png')
  const profiles=historyProfiles([{画面描述:description}])
  assert.equal(profiles.roles[0].identity,roles[0].identity)
  assert.equal(profiles.places[0].state,state)
  await assert.rejects(describeImage('test',Buffer.from('image'),'image/png'),/缺少稳定外观/)
})
