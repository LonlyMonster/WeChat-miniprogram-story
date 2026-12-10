import {groups,Unit} from '../../reading'
import {request,notify} from '../../api'

Component({
  properties:{
    units:{type:Array,value:[],observer(value:Unit[]){this.setData({groups:groups(value||[])})}},
    text:String,story:String,cell:Number,version:Number,variant:String,disabled:Boolean
  },
  data:{groups:[]},
  methods:{
    async correct(event:any){
      const {units,story:id,cell,version,text,disabled}=this.data
      const index=Number(event.currentTarget.dataset.index)
      const unit=units[index]
      if(!id||disabled||!unit?.options)return
      const options=unit.options as string[]
      let offset=0
      while(true){
        const more=options.length-offset>6
        const list=options.slice(offset,offset+(more?5:6))
        const items=list.map(py=>py===unit.py?'✓ '+py:py)
        if(more)items.push('更多读音')
        let choice
        try{choice=await wx.showActionSheet({alertText:'选择“'+unit.char+'”的读音',itemList:items})}
        catch{return}
        if(choice.tapIndex===list.length){offset+=5;continue}
        const py=list[choice.tapIndex]
        if(!py||py===unit.py)return
        try{
          const result=await request('pronunciation',{id,cell,version,text,index,py})
          this.triggerEvent('corrected',{id,cell,version,text,units:result.units})
          wx.showToast({title:'读音已保存',icon:'success'})
        }catch(error){notify(error)}
        return
      }
    }
  }
})
