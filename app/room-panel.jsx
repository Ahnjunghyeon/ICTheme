import {Rooms} from './rooms'
import {sound} from './sound'

export function RoomPanel({call,state,inline=false,close}){
  return <Rooms paths={state.paths} onClose={close} session={inline?0:state.panelSession} pointer={inline?.5:state.pointer} inline={inline}
    onOpen={async key=>{
      if(state.appearance.sound)sound('threshold')
      if(await call('open',key))close()
    }}/>
}

