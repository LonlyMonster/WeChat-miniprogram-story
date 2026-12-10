import { request, media, notify } from '../../api'

import {voiceControls} from '../../voice'

Page({
  data: { id:'', state: '', generating:false, editingCell:0, editingCaption:0, viewing:false, current:0, previews:[] as any[], loadFailed:false, confirmingFinish:false, cells: [] as any[], text: '', busy: false, voice:'', spoken:false, voiceError:'', editJob:0, editCell:0, editWords:'' },
  ...voiceControls, voiceRevision:0,
  id: '', revision: 0, active: false, timer: 0, retryKey: '', retryText: '',
  paths: {} as Record<string, string>, startedAt:0, timedCell:0,
  onLoad(options: any) { this.id = options.id; this.setData({id:this.id}); this.paths = {} },
  onShow() { this.active = true; this.refresh() },
  onHide() { this.stop() },
  onUnload() { this.stop() },
  stop() {
    this.active = false; this.revision++; clearTimeout(this.timer)
    this.stopVoice()
  },
  async refresh(waitCell=0) {
    clearTimeout(this.timer)
    const revision = ++this.revision
    try {
      const story = await request('story/' + encodeURIComponent(this.id)+(typeof waitCell==='number'&&waitCell?'?wait='+waitCell:''))
      if(!this.active||revision!==this.revision)return
      if(this.startedAt&&!this.timedCell)this.timedCell=story.cells[story.cells.length-1]?.id||0
      const cells = await Promise.all(story.cells.map(async (cell: any) => {
        const cacheKey=cell.id+':'+cell.version
        let path=this.paths[cacheKey]
        let preview=!!this.data.cells.find((old:any)=>old.id===cell.id&&old.path===path)?.preview
        if(cell.ready && !path){
          preview=cell.id===waitCell||cell.id===this.timedCell
          path=await media(cell.id,false,preview)
          if(!path&&preview){preview=false;path=await media(cell.id)}
        }
        return {...cell,path:path||'',preview}
      }))
      if (!this.active || revision !== this.revision) return
      this.paths={}
      for(const cell of cells)if(cell.path)this.paths[cell.id+':'+cell.version]=cell.path
      const enteringNaming = story.state === 'ended' && this.data.state !== 'ended'
      const pending=cells.find(cell=>!cell.ready&&!cell.error)
      if(cells.some(cell=>cell.id===this.timedCell&&cell.error)){this.startedAt=0;this.timedCell=0}
      this.setData({ state: story.state, cells, generating:!!pending, loadFailed:false }, () => {
        if (enteringNaming && this.active) wx.pageScrollTo({scrollTop:0, duration:0})
      })
      if(this.data.editJob && !cells.some(cell=>cell.retryJob===this.data.editJob))this.cancelRetry()
      if(story.state==='draft'&&pending)
        this.timer=setTimeout(()=>this.refresh(pending.id),waitCell?200:20)
    } catch (error) { if (this.active && revision === this.revision) {
      this.setData({ loadFailed:true }); notify(error)
      if(waitCell||this.startedAt)this.timer=setTimeout(()=>this.refresh(),1500)
    } }
  },
  imageLoaded(event:any){
    const id=event.currentTarget.dataset.cell
    if(!this.startedAt||id!==this.timedCell||!this.active)return
    console.info('提交至插画加载完成（毫秒）',Date.now()-this.startedAt)
    this.startedAt=0;this.timedCell=0
    if(!this.data.text&&!this.data.voice&&!this.data.viewing&&!this.data.editingCaption)
      wx.pageScrollTo({selector:'#frame-'+id,duration:0})
  },
  async imageFailed(event:any){
    const id=event.currentTarget.dataset.cell
    const index=this.data.cells.findIndex((cell:any)=>cell.id===id)
    const cell=this.data.cells[index]
    if(!cell?.preview)return
    const path=await media(id)
    if(this.active&&path&&this.data.cells[index]===cell){
      this.paths[id+':'+cell.version]=path
      this.setData({['cells['+index+'].path']:path,['cells['+index+'].preview']:false})
    }
  },
  toggleCell(event:any){
    if(this.data.busy||this.data.voice||this.data.editJob)return
    const id=event.currentTarget.dataset.cell
    this.setData({editingCell:this.data.editingCell===id?0:id})
  },
  openImage(event:any){
    if(this.data.busy||this.data.voice||this.data.editJob)return
    const id=event.currentTarget.dataset.cell
    if(id===this.data.editingCell){
      wx.navigateTo({url:'/pages/edit/index?id='+encodeURIComponent(this.id)+'&cell='+id})
      return
    }
    const previews=this.data.cells.filter((cell:any)=>cell.path)
    this.setData({viewing:true,previews,current:previews.findIndex((cell:any)=>cell.id===id)})
    this.loadOriginal()
  },
  async loadOriginal(){
    const index=this.data.current
    const cell=this.data.previews[index]
    if(!cell?.preview)return
    const path=await media(cell.id)
    if(!path||!this.active||this.data.previews[index]!==cell)return
    this.setData({['previews['+index+'].path']:path,['previews['+index+'].preview']:false})
  },
  closeViewer(){this.setData({viewing:false,previews:[]})},
  slide(event:any){this.setData({current:event.detail.current});this.loadOriginal()},
  editCaption(event:any){
    const cell=event.currentTarget.dataset.cell
    if(cell===this.data.editingCell&&!this.data.busy&&!this.data.voice){
      clearTimeout(this.timer)
      this.revision++
      this.setData({editingCaption:cell})
    }
  },
  async saveCaption(event:any){
    const cell=this.data.cells.find((item:any)=>item.id===this.data.editingCaption)
    this.setData({editingCaption:0,busy:true})
    try{
      const text=event.detail.value.trim()
      if(!cell||text===cell.text)return
      if(!text||Array.from(text).length>100)throw Error('本格文字须为 1 到 100 字')
      const result=await request('caption',{id:this.id,cell:cell.id,version:cell.version,text})
      // Caption saves advance the version without replacing the illustration.
      if(cell.path)this.paths[cell.id+':'+result.version]=cell.path
      if(this.active){
        const index=this.data.cells.findIndex((item:any)=>item.id===cell.id&&item.version===cell.version)
        if(index>=0)this.setData({['cells['+index+']']:{...cell,text,version:result.version,units:result.units}})
      }
    }catch(error){notify(error)}
    finally{
      if(this.active)await this.refresh()
      this.setData({busy:false})
    }
  },
  corrected(event:any){
    const {cell,version,units}=event.detail
    for(const field of ['cells','previews']){
      const index=this.data[field].findIndex((c:any)=>c.id===cell&&c.version===version)
      if(index>=0)this.setData({[field+'['+index+'].units']:units})
    }
    if(!this.data.editingCaption)this.refresh()
  },
  editText(event: any) { this.setData({ text: event.detail.value }) },
  openRetry(event:any) {
    if(this.data.busy || this.data.voice || this.data.editJob || this.data.editingCaption)return
    const cell=this.data.cells[event.currentTarget.dataset.index]
    if(cell?.retryJob)this.setData({editingCell:0,editJob:cell.retryJob,editCell:cell.id,editWords:cell.text})
  },
  editRetry(event:any) { this.setData({editWords:event.detail.value}) },
  cancelRetry() { this.setData({editJob:0,editCell:0,editWords:''}) },
  async retryCell() {
    if(this.data.busy || this.data.voice || !this.data.editJob)return
    if(this.data.generating)return notify(Error('上一格图片还未生成完成，请等待'))
    const text=this.data.editWords.trim()
    if(!text || Array.from(text).length>100)return notify(Error('请填写 1 到 100 字的本格文字'))
    this.setData({busy:true})
    try {
      this.startedAt=Date.now();this.timedCell=this.data.editCell
      await request('retry-cell',{id:this.id,cell:this.data.editCell,retryJob:this.data.editJob,text})
      this.cancelRetry()
    } catch(error) { notify(error) }
    finally { if(this.active) await this.refresh(); this.setData({busy:false}) }
  },
  async submit(event: any) {
    if (this.data.busy || this.data.voice) return
    const action = event.currentTarget.dataset.action
    if((action==='cell'||action==='finish')&&(this.data.generating||this.data.cells.some((cell:any)=>!cell.ready&&!cell.error))){
      if(this.data.loadFailed)this.refresh()
      return notify(Error('上一格图片还未生成完成，请等待'))
    }
    const data: any = { id: this.id }
    if (action === 'finish' && this.data.text.trim()) {
      await new Promise<void>(resolve=>this.setData({confirmingFinish:true},resolve))
      const choice = await this.selectComponent('#confirmation').ask({title:'结束故事？',content:'当前格文字尚未生成漫画，结束将舍弃这段文字。'})
      this.setData({confirmingFinish:false})
      if (!choice.confirm) return
    }
    if (action === 'cell') {
      data.text = this.data.text.trim()
      if (!data.text) return notify(Error('请输入本格文字'))
      if (Array.from(data.text).length > 100) return notify(Error('请将本格文字缩短到 100 字以内'))
      if (!this.retryKey || this.retryText !== data.text) {
        this.retryText = data.text
        this.retryKey = Date.now() + '-' + Math.random().toString(36).slice(2)
      }
      data.requestId = this.retryKey
    }
    if (action === 'save') {
      data.title = event.detail.value.title.trim()
      if (!data.title) return notify(Error('请填写故事名称'))
    }
    this.setData({ busy: true })
    try {
      const start=Date.now()
      await request(action, data)
      if (action === 'save') { wx.navigateBack(); return }
      if (action === 'cell') { this.startedAt=start;this.timedCell=0;this.retryKey = ''; this.setData({ generating:true,text: '', spoken:false, voiceError:'' }) }
      await this.refresh()
    } catch (error) { notify(error) }
    finally { this.setData({ busy: false }) }
  }
})
