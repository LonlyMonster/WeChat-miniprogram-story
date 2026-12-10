export const characterRule='角色可爱，头身和四肢比例夸张，保持各自体型和相对大小。非人类角色拟人化，动物保留原肢体；物品本体就是身体，表面另加五官、两侧另加双臂双手、底部另加双腿双脚，原有部件保留且不兼作五官四肢。普通道具和景物不拟人。'
export const subjectRule='仅画原文明确在场及前文明示仍在场的主体，数量依原文；禁止添加路人、旁观者、人群、动物或其他主体，禁止重复角色。观察视角仅属于原有角色，不能新增观看者；普通道具和景物不得变成角色。'
export const namingRule='首次设计角色时，物品名加人物称谓默认是物品本身拟人化，保留材质、结构、轮廓。称谓决定性别、年龄和可辨认的装扮，公主默认小金冠和公主裙，王子默认小金冠和王子服。以物品本体开头描述造型，五官画在主体表面，双手双脚单独长出，不把物品戴在人身上，不把原部件当脸或脚。原文明确定义为人类或已有故事已确定角色形象时沿用该设定。动物保留原物种。'
export const stagingRule='保留关键事物的数量、颜色、位置和已发生的状态。看向、发现、欣赏时结合全句和后文找出实际目标。以目标为构图中心，用观察者肩后视角，观察者在画面近处同一侧，脸和瞳孔朝向目标。回头看时躯干保持原方向。只在原文明确动作时画手势。否定、想象及画外目标按原文处理。'
export const poseRule='同场景未被原文改变的角色保持上一格的坐立姿势、位置和持物，不能跟随他人一起起身。同伴可只转头、转眼共同关注新出现的醒目目标。保持原有物品的摆放位置、数量和满空状态，直接摆放的东西不可擅自装入新容器。'

// A subsequent glance doesn't undo the preceding change in posture.
export function standingClause(text){
  const parts=text.split(/[。！？；，,]|然后|接着|随后/u)
  const index=parts.findLastIndex(s=>/站了起来|站起来了|站起身|站起来|站起$|起身|站直/.test(s))
  if(index<0||/准备|想|打算|将要|没|未|不|差点|试图|扶着|让|请|要|正在/.test(parts[index]))return ''
  if(parts.slice(index+1).some(s=>/坐|蹲|躺|跪|趴|跳|跑|摔|跌|飞/.test(s)))return ''
  return parts[index]
}

export function poseConflict(text,action){
  const clause=standingClause(text)
  if(!clause)return false
  const actor=clause.split(/突然|猛地|缓缓|慢慢|站|起身/)[0]
  return action.split(/[，,。；;]/).some(s=>
    /(?:两人|二人|双方|他们|她们|大家|都).{0,6}(?:坐着|而坐|坐在|坐姿|跪坐)/.test(s)||
    (actor&&s.includes(actor)&&/仍跪|仍坐|依旧坐|保持坐姿|单膝跪|一膝着地/.test(s)))
}

// Restore visible headwear per character, never borrowing from the neighbouring role.
export function retainHeadwear(text,features,roles){
  if(/摘|取下|脱|换|丢|掉|不戴|戴上|送给|变成|拿下|扔/.test(text))return features
  const kept=[]
  for(const role of roles){
    if(!features.includes(role.name))continue
    const description=[role.identity,role.clothing].filter(s=>typeof s==='string').join('；')
    const item=description.split(/[，。；、（()）]/).find(s=>s.length<=18&&/金冠|皇冠|王冠|头冠|帽子|礼帽|贝雷帽|发箍|发带/.test(s)&&!/无|未知|不戴|没有|不是|未戴|摘下/.test(s))
    if(item)kept.push(role.name+'：'+item)
  }
  return kept.length?'保留头饰（'+kept.join('；')+'）。'+features:features
}
export const profileRule=[
  '按角色名分别记录身份、别名、性别、年龄、物种、体型、头身及四肢比例、脸型肤色、五官特别是眼睛样式和颜色、头发长短发型发色、特殊标记。记录头宽、肩宽、腹宽的相对关系、四肢粗细和躯干轮廓。能比较时以主角自然站高100记录其他角色相对高度和宽度，不凭坐姿、蹲姿、衣物或远近猜胖瘦和站高。',
  '逐项辨认帽子及方向、眼镜、耳环、口罩、项链、首饰、手表、背包、上衣、外套、下装、鞋袜的有无、款式、颜色、图案及佩戴位置。确见没有写无，遮挡写未知，不适用项省略。手持物另记名称、数量、材质、颜色、形状、位置及归属。',
  '动物补充毛发状态和颜色、花纹分布、耳尾足及物种特征。物品补充表面材质、质感、状态、花纹数量颜色位置、原有部件数量方向、另加的四肢五官的连接位置及造型。'
].join('\n')
export const placeRule='给每个地点沿用唯一明确的名称，记录室内外、墙地天空颜色、最多两个固定地标的结构数量颜色材质、相对主体的方向距离及地标之间的位置。门窗另记位置、外观、开向和开关，记录天气时间、遗留物及位置。按原文判断实到地点：离开、进入、走到、跑到新地点时更换背景，去掉旧地标；准备前往仍在原处，途中画途中，同场移动只调整视角和距离。回到、再次来到时按地点、角色、事件匹配历史场景，恢复相应地标和仍有效的门窗及物品状态。'
export const continuityRule='按原文及别名、代词匹配角色。当前原文明确变化优先，其次是仍有效的故事设定、最早已确认的固定特征和后续补充。档案 clothing 仅为首次穿着；clothingHistory 按时间记录原文 text 与成图观察 observed。从首次穿着开始逐条承接历史原文明示且已发生的换装，后续原文不必重复换装；按原文解析代词及换装者，否定、意愿、准备不能当作完成，其他角色换装不影响本角色。observed 仅作图片证据，无原文依据的后图偏差或遮挡不可覆盖性别、物种、体型、结构、相对大小及穿着。仅按原文明示换装、改变物品归属，颜色紧跟所属对象。首次出场的角色按原文自然补足可画的造型，回归时继承原档案。'
const moments=[
  [/击掌/,'两个角色各伸出一只独立的手，张开的掌心相贴，接触处无空隙。'],
  [/握手|牵手|牵着.*手/,'两人的手实际握在一起。'],
  [/喂(?!养)|(?<!好|难|小|零)吃(?!惊|亏|力|醋|饱)|咬(?!牙)/,'食物接触进食者的嘴，正在入口或被咬住。'],
  [/喝|饮水/,'嘴贴住杯口、吸管或接触水流。'],
  [/递|交给|送给|把.+给|给了|给.{1,8}[一二两三几这那][个只朵本块张件颗枚支根杯袋盒把条]/,'同一件物品同时接触给予者和接收者的手，接收者开始承托。'],
  [/接住|接过/,'接收者的手实际承托物品。'],
  [/捡|拾起/,'手握物品，物品刚离地。'],
  [/放下|放在|放到/,'物品底部接触承放表面，手正松开。'],
  [/摘.{0,5}(果|花|叶|梨|桃)/,'手握目标，果梗或花茎正在脱离枝条。'],
  [/抓|拿起|握住/,'手指实际握住物品。'],
  [/开门|关门|打开.*门|关上.*门/,'手接触门板或把手，门正沿指定方向转动。'],
  [/敲门/,'指关节实际碰到门板。'],
  [/推(?!荐|测|理)|拉(?!面|链|琴|丁)/,'施力部位碰到目标，清楚表现受力方向。'],
  [/踢|拍球/,'脚或手掌在动作发生时碰到目标。'],
  [/拥抱|抱住|亲吻|抚摸/,'明确环抱、亲吻或抚摸的具体接触部位。'],
  [/写字|画画|用.*笔画/,'笔尖贴着纸面留下笔迹。'],
  [/清洗|擦拭|洗手/,'手或清洁工具接触被清洁表面。'],
  [/穿上|戴上/,'衣物或配饰正接触穿戴部位。'],
  [/跑|跳|飞|走路/,'用迈步蹬地、摆臂或腾空表现对应的运动方向和姿态。']
]
export function hasGaze(text){
  const gaze=text.split(/[。！？；，,]|然后|接着|随后/u).findLast(s=>/看向|望向|望着|盯着|看见|看到|发现|欣赏|凝视|回头看|指向/.test(s))
  return !!gaze&&!/没|未|不|想|准备|打算|试图|差点|别/.test(gaze)
}

// Only carry static arrangements, never copy the observers' old actions or poses.
export function gazeDetails(text,history,result){
  if(!hasGaze(text))return {}
  const details={}
  const clauses=text.split(/[，,。！？；]/).map(s=>s.trim()).filter(Boolean)
  const index=clauses.findLastIndex(hasGaze)
  const next=clauses[index+1]||''
  const target=typeof result.target==='string'?result.target.trim():''
  if(target)details.target=target
  else if(index>=0 && /^(?:[^，。]{1,8})(?:中间|中央|心|上|里|旁|下|处|边)(?:正|有|开|出现|飞|长|浮|站|挂|停)/.test(next)&&!/[没未不]/.test(next)){
    details.target=next
  }
  if(!history.length||/离开|来到|走到|跑到|进入|回到|搬|收起|收走|拿走|吃|喝|用完|取走|移|扔|打翻|消失|带走|换/.test(text))return details
  const last=historyProfiles(history.slice(-1))
  const place=last.places[0]
  if(!place?.state||!result.background?.includes(place.name))return details
  const props=place.state.split(/[；。]/).filter(s=>
    /置于|位于|摆在|摆满|放在|放于|铺在|铺于|平铺|摆放|盛有|摆着/.test(s)&&
    !last.roles.some(role=>s.includes(role.name))&&!/站|跪|蹲|坐|抬手|伸手|视线/.test(s))
  if(props.length)details.foreground=props.join('；')
  return details
}

function actionMoment(text){
  if(hasGaze(text))return '目标完整无遮挡，观察者侧脸和瞳孔朝向目标。'+(/指向|指着/.test(text)?'指尖对准目标。':'')
  const clause=text.split(/[。！？；，,]|然后|接着|随后/u).filter(s=>s.trim()).at(-1)||''
  if(/准备|想要|想去|打算|将要|即将|想吃|想喝|还没|没有|不想|别|不要|差点|试图|想和|想跟|想把|想给|计划/.test(clause))return '仅画原文中的意愿、准备或未遂状态，不能提前完成动作。'
  if(/完了|之后|以后|已经|吃完|喝完|放好了|结束|关好了|刚才/.test(clause))return '按原文实际完成阶段画结果，保持物品最后归属。'
  const found=moments.filter(([pattern])=>pattern.test(clause))
  return found.length===1?found[0][1]:'根据语义画出核心动作成立的一瞬，接触动作的接触点清楚可见，感知或静态情节不强加接触。'
}

export function momentRule(text){
  const moment=actionMoment(text)
  const standing=standingClause(text)
  return standing?'“'+clip(standing,24)+'”已经完成，起身者双脚着地、双腿伸直、全身站立，画出从头到脚的完整轮廓。'+moment:moment
}

// Fold only adopted frames. Legacy free-text descriptions still travel with history.
export function historyProfiles(history){
  const roles=new Map(),places=new Map()
  for(const {画面描述:description,原文:text=''} of history){
    if(!description)continue
    const [raw,state='']=description.split('\n情节状态：')
    let profile
    try{profile=JSON.parse(raw.replace(/^稳定外观：/,''))}catch{continue}
    if(Array.isArray(profile?.roles))for(const role of profile.roles){
      if(typeof role?.name!=='string'||!role.name)continue
      const first=roles.get(role.name)
      const clothingHistory=[...(first?.clothingHistory||[]),{text,observed:role.clothing||''}]
      roles.set(role.name,{name:role.name,identity:first?.identity||role.identity,clothing:first?.clothing||role.clothing,clothingHistory})
    }
    const place=profile?.place
    if(typeof place?.name==='string'&&place.name){
      const first=places.get(place.name)
      const landmarks=Array.isArray(place.landmarks)?place.landmarks.slice(0,2):[]
      places.set(place.name,{...(first||place),landmarks:first?.landmarks.length?first.landmarks:landmarks,state:state||first?.state})
    }
  }
  return {roles:[...roles.values()],places:[...places.values()]}
}

function clip(s,n){
  const chars=Array.from(s)
  if(chars.length<=n)return s
  const head=Math.ceil((n-1)/2)
  return chars.slice(0,head).join('')+'…'+chars.slice(head+1-n).join('')
}

// A title alone often makes the model draw a human holding the named object.
// Use the same concrete silhouette until an adopted drawing supplies its own.
function namedBodies(context,roles){
  const cast=new Map()
  const titles=/(铅笔|蜡笔|毛笔|钢笔|茶壶|水壶|茶杯|杯子|勺子|叉子|盘子|桌子|椅子|闹钟|钟表|书包|尺子|橡皮擦?|书本|雨伞|气球|汽车|火车|飞机|机器人|苹果|香蕉|草莓|西瓜|南瓜|胡萝卜|面包|蛋糕|石头|月亮|太阳|星星|云朵|大树|花朵|青蛙|兔子|小兔|小熊|小猫|小狗|狐狸|松鼠|小鸟|大象|老虎|狮子|熊猫|鸭子|小猪|小羊|小鹿|小鱼)(公主|王子|国王|皇后|女王|先生|女士|小姐|爷爷|奶奶|婆婆|哥哥|姐姐|弟弟|妹妹|爸爸|妈妈|老师|叔叔|阿姨|伯伯|将军|博士|医生|警长)/gu
  for(const [name,noun,title] of context.matchAll(titles)){
    if(cast.has(name)||/人类|小女孩|小男孩|变成|变回/.test(context))continue
    const role=roles.find(r=>r.name===name)
    if(role?.identity){
      cast.set(name,clip(typeof role.identity==='string'?role.identity:JSON.stringify(role.identity),70))
      continue
    }
    const color=/[红黄蓝绿紫白黑橙粉]色?/.test(context)?'':'红色'
    const body=noun==='铅笔'?'一支木头铅笔，修长'+color+'笔杆就是整个头和身体，黑色圆眼和笑嘴直接画在笔杆上，两侧长出独立小手，底部长出双脚':
      noun==='青蛙'?'一只绿色青蛙本体，头宽身窄，浅黄肚皮，细短蛙腿，头顶两只大圆蛙眼':
      noun+'本体拟人，完整保留'+noun+'的外形和原有结构，在表面添加表情'
    const outfit=title==='公主'?'，顶部小金冠，红色蓬蓬裙':title==='王子'?'，顶部小金冠，蓝色金边短上衣':''
    cast.set(name,body+outfit)
  }
  return cast
}

function locationCues(context){
  const scene=[]
  if(/湖边|湖水|湖中|湖心|湖面|湖畔|湖岸/.test(context))scene.push('清晰开阔的蓝色湖水和湖岸')
  if(/树林|森林|林间/.test(context))scene.push('成片高大的树木和茂密的树冠')
  return scene.length?'背景铺满画布，画出'+scene.join('、')+'。':''
}

// The image model receives the user's words verbatim. Earlier poses are context only.
export function localIllustration({text,history,original,style,limit=1600}){
  const profiles=historyProfiles(original?[...history,original]:history)
  const last=history.at(-1)
  const previous=last?historyProfiles([last]).places[0]:null
  const back=/回到|回去|返回|再次来到/.test(text)
  const moving=/离开|来到|走到|跑到|进入|到了|飞到|回到|返回/.test(text)&&!/准备|想要|打算|还没/.test(text)
  const matched=profiles.places.findLast(p=>text.includes(p.name))
  const place=matched || (back?profiles.places.findLast(p=>Array.from(p.name).some((c,i)=>i&&text.includes(p.name.slice(i-1,i+1)))):moving?null:previous)
  const background=place?[place.name,place.environment,...place.landmarks,place.state].filter(Boolean).join('；'):''
  const context=[text,original?.原文,moving?'':last?.原文].join(' ')
  const bodies=namedBodies(context,profiles.roles)
  const cast=[...bodies].map(([name,body])=>name+'是'+body).join('。')
  const setting=locationCues([text,moving?'':last?.原文].join(' '))
  const names=[...bodies.keys()]
  const shared=last&&!moving?last.原文:text
  const pair=bodies.size===2&&names.some((name,i)=>['和','与','跟'].some(word=>shared.startsWith(name+word+names[1-i])))
    && !/独自|只有|离开|走了|不见|消失|又来|另外|还有|变成|告别|一个人|男孩|女孩|孩子|朋友|小孩|人们|、|小[猫狗兔鸟熊羊鹿]|第三/.test(context)
    && (!last||hasGaze(text))&&(!last||names.some(name=>text.includes(name))||/^[他她它]/.test(text))
  const seating=/都坐在|一起坐在/.test(text)&&!/没|想|准备坐/.test(text)
  const seated=standingClause(text)&&!moving&&/都坐在|一起坐在/.test(last?.原文||'')
  const companion=seated&&[...bodies.keys()].find(name=>!standingClause(text).includes(name))
  const arrangements=s=>s.split(/[，。；,]/).filter(part=>/摆满|铺满|摆着|放满|放着|盛满/.test(part)).join('，')
  const props=arrangements(text)||(last&&!moving&&!/收起|拿走|吃完|搬走|打翻|带走|消失/.test(text)?arrangements(last.原文):'')
  const focus=[
    props?'画面前景清楚呈现：'+props+'，不可遮挡或遗漏。':'',
    pair?'全画面仅有'+names.join('和')+'，各一位，同在近景，远景只有风景。':'',
    seating?'全部角色坐下，臀部落在承坐面，双腿屈膝向前伸。':'',
    companion?companion+'仍然坐在原处。':'',
    pair&&hasGaze(text)?names.join('与')+'均从背面取景，脸朝画面深处，目光汇聚于同一目标。':''
  ].join('')
  const selected=profiles.roles.filter(r=>context.includes(r.name))
  const roles=selected.length?selected:profiles.roles.slice(-3)
  const field=x=>typeof x==='string'?x:JSON.stringify(x||'')
  const size=Math.max(60,Math.floor(550/Math.max(1,roles.length)))
  const features=roles.map(r=>r.name+'：'+clip(field(r.identity),size)+
    '；首次穿着：'+field(r.clothing)+'；后续原文按顺序承接已发生的换装（忽略无依据的成图偏差）：'+
    r.clothingHistory.map(entry=>entry.text).filter(Boolean).join(' → ')).join('；')
  const legacy=(original||last)?.画面描述?.split('\n情节状态：')[0]
  const detail=features||(!profiles.places.length&&legacy?clip(legacy,240):'')
  const instructions=[
    '只画本格原文，准备或打算的事不可画成已发生。按原文变化更新姿势、服饰、持物及地点。历史仅供辨认，未在场者不画。',
    last&&!(pair&&seated&&props&&setting)?'上格原文（仅作承接）：'+last.原文:'',
    moving?'实到新地点更换背景，回到旧地点恢复原地标和门窗状态。':last&&!companion?poseRule:'',
    hasGaze(text)&&!pair?stagingRule:'',
    cast?'物品本体拟人化，物品自身就是角色。':/公主|王子|国王|皇后|先生|女士|小姐|爷爷|奶奶|婆婆|哥哥|姐姐|弟弟|妹妹|爸爸|妈妈|老师|叔叔|阿姨|伯伯/.test(context)?namingRule:'',
    detail?'沿用最早确认的角色体型、相对大小与头饰，穿着承接历史原文明示且已发生的换装。':''
  ].filter(Boolean).join('\n')
  return illustrationPrompt({text,limit,style,cast:setting+cast,focus,action:instructions,background,
    features:retainHeadwear(text,detail,roles),...gazeDetails(text,history,{background})})
}
export function illustrationPrompt({text,style,cast='',features='',background='',action='',focus='',target='',foreground='',limit=1600}){
  const composition='一幅完整的彩色插画，一个场景铺满整张画布，镜头只呈现一个瞬间，四周没有分隔线。'
  const prefix=style?composition+'画面无文字。首格画风：'+clip(style,100)
    :composition+'儿童绘本简笔画风格，细墨线勾形，主体和道具填满清晰的纯色色块，背景简洁浅色。动作略夸张，画面无文字。'
  const parts=[prefix]
  parts.push(subjectRule)
  if(cast)parts.push(clip(cast,limit>=1600?360:120))
  if(target)parts.push('画面主角：'+clip(target,55)+'。在指定位置醒目展示，约占画宽四分之一。镜头位于观察者身后，所有观察者朝前看向该目标，画出背影与小半边侧脸。')
  parts.push('本格原文：'+clip(text,100),'原文中在场主体、物品、背景及动作必须全部可见，保持原物品摆放关系。')
  if(focus)parts.push('必画重点：'+clip(focus,limit>=1600?180:90))
  parts.push('动作要求：'+momentRule(text))
  // Reserve space for each field before allocating any spare characters.
  const fields=[['本格画面：',action,110],['前景保留：',clip(foreground,90),60],['连续特征：',features,135],['当前场景：',background,48]].filter(([,value])=>value)
  const rules=(target&&features?'沿用角色体型、头饰和独立四肢，普通景物不拟人。':characterRule)+'无拼音、无水印。'
  let budget=limit-Array.from(parts.join('\n')+'\n'+rules).length
  for(const field of fields){
    field[2]=Math.min(field[2],Array.from(field[1]).length)
    budget-=1+Array.from(field[0]).length+field[2]
  }
  for(let i=fields.length-1;i>=0 && budget<0;i--){
    const trim=Math.min(-budget,Math.max(0,fields[i][2]-24))
    fields[i][2]-=trim
    budget+=trim
  }
  const details=[]
  for(const [label,value,min] of fields){
    const count=Math.min(Array.from(value).length,min+Math.max(0,budget))
    if(label==='本格画面：'||label==='前景保留：')parts.push(label+clip(value,count))
    else details.push(label+clip(value,count))
    budget-=count-min
  }
  return [...parts,rules,...details].join('\n')
}
