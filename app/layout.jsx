import './globals.css'
import './rooms.css'
export const metadata = { title:'무한성', icons:{icon:'/mon.png'} }
export default function Layout({children}) {
  return <html lang="ko"><body>{children}</body></html>
}
