import {useState, useEffect, useRef} from 'react'
import {motion, AnimatePresence} from 'framer-motion'
import confetti from 'canvas-confetti'
import {sb} from './supabase'
import Admin from './Admin.jsx'

const Snow = () => <>{Array.from({length:45},(_,i)=><i key={i} className="flake" style={{left:`${(i*37)%100}%`,width:3+i%4,height:3+i%4,animationDuration:`${6+i%7}s`,animationDelay:`${-i%9}s`}}/>)}</>

let ctx
function jingle(mute){ if(mute) return
  ctx ||= new (window.AudioContext||window.webkitAudioContext)()
  ;[880,1175,1568,1318].forEach((f,i)=>{const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=f;o.type='sine'
    g.gain.setValueAtTime(.15,ctx.currentTime+i*.14);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+i*.14+.6)
    o.connect(g).connect(ctx.destination);o.start(ctx.currentTime+i*.14);o.stop(ctx.currentTime+i*.14+.7)})}

function celebrate(){
  const o={particleCount:70,spread:70,colors:['#b3202a','#e8b84a','#0f3d2e','#fff']}
  ;[[0,1,60],[1,1,120],[0,0,-60],[1,0,-120]].forEach(([x,y,a])=>confetti({...o,origin:{x,y},angle:Math.abs(a)}))
  const end=Date.now()+2500;(function f(){confetti({particleCount:25,startVelocity:30,spread:360,origin:{x:Math.random(),y:Math.random()*.5}})
    if(Date.now()<end) requestAnimationFrame(f)})()}

export default function App(){
  const [showAdmin,setShowAdmin]=useState(location.hash==='#admin')
  useEffect(()=>{const sync=()=>setShowAdmin(location.hash==='#admin');window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync)},[])
  if(showAdmin) return <Admin/>
  const [f,setF]=useState({name:'',pin:''}), [step,setStep]=useState('login'), [err,setErr]=useState(''), [busy,setBusy]=useState(false)
  const [me,setMe]=useState(''), [to,setTo]=useState(''), [mute,setMute]=useState(false), [open,setOpen]=useState(false), [ready,setReady]=useState(false)
  const [giftDelivered,setGiftDelivered]=useState(false)
  const call=async(fn)=>{setBusy(true);setErr('');const {data,error}=await sb.rpc(fn,{p_name:f.name,p_pin:f.pin});setBusy(false)
    if(error||data?.error){setErr(error?.message||data.error);return null} return data}
  const login=async e=>{e.preventDefault();const d=await call('employee_login');if(d){setMe(d.name);setReady(d.started);setStep('welcome');jingle(mute)}}
  const reveal=async()=>{const d=await call('employee_reveal');if(!d)return;setOpen(true);jingle(mute)
    setTimeout(()=>{setTo(d.recipient);setGiftDelivered(false);setStep('reveal')
      setTimeout(()=>{setGiftDelivered(true);celebrate();jingle(mute)},1900)},900)}
  return <div className="min-h-screen relative overflow-hidden grid md:grid-cols-2 items-center gap-6 p-5"
    style={{background:'radial-gradient(circle at 20% 80%,#17503c,#0b1d2e 70%)'}}>
    <Snow/>
    <a href="#admin" className="fixed top-3 left-3 z-20 rounded-full border border-[#e8b84a] bg-[#0b1d2e]/85 px-4 py-2 text-sm font-bold text-[#e8b84a] shadow-lg">Admin</a>
    <button onClick={()=>setMute(!mute)} className="fixed top-3 right-3 z-20 text-2xl" aria-label="Toggle sound">{mute?'🔇':'🔔'}</button>
    <div className="relative z-10 text-center md:text-left">
      <motion.div animate={{y:[0,-10,0]}} transition={{repeat:Infinity,duration:3}} className="text-[7rem] md:text-[12rem] leading-none">🎅</motion.div>
      <h1 className="display text-5xl md:text-7xl text-[#e8b84a] drop-shadow-lg">SECRET SANTA</h1>
      <div className="inline-block gold px-5 py-1 rounded-sm display text-xl my-2">Christmas Gift Challenge</div>
      <p className="opacity-90">Spread Happiness, Share Gifts, Celebrate Together!</p>
      <div className="text-3xl mt-2">🎄🎁🏮🎄</div>
    </div>
    <div className="board relative z-10 p-6 md:p-8 max-w-md w-full mx-auto min-h-[22rem] grid content-center text-center">
      <AnimatePresence mode="wait"><motion.div key={step} initial={{opacity:0,y:20}} animate={{opacity:1,y:0}} exit={{opacity:0}}>
      {step==='login'&&<form onSubmit={login} className="grid gap-3 text-left">
        <label className="display text-xl text-[#e8b84a]">Enter Your Name<input className="inp mt-1 font-sans text-base" value={f.name} onChange={e=>setF({...f,name:e.target.value})} autoComplete="off" required/></label>
        <label className="display text-xl text-[#e8b84a]">Employee ID / PIN<input className="inp mt-1 font-sans text-base" type="password" autoComplete="off" value={f.pin} onChange={e=>setF({...f,pin:e.target.value})} required/></label>
        {err&&<p role="alert" className="text-red-200 bg-black/30 rounded p-2 text-sm">{err}</p>}
        <button className="cta" disabled={busy}>{busy?'Checking…':'Become a Secret Santa'}</button></form>}
      {step==='welcome'&&<div className="grid gap-4">
        <h2 className="display text-3xl text-[#e8b84a]">Ho Ho Ho! Welcome, {me}!</h2>
        <motion.div animate={open?{rotate:[0,-15,15,0],scale:[1,1.4,0]}:{y:[0,-8,0]}} transition={open?{duration:1.2}:{repeat:Infinity,duration:1.6}} className="text-8xl">🎁</motion.div>
        {ready?<button className="cta" onClick={reveal} disabled={busy||open}>REVEAL MY SECRET GIFT</button>
          :<p className="bg-black/30 rounded p-3">The draw hasn't started yet. Come back once your admin starts the game.</p>}
        {err&&<p role="alert" className="text-red-200 text-sm">{err}</p>}</div>}
      {step==='reveal'&&<div className="grid gap-3">
        <h2 className="display text-4xl text-[#e8b84a]">{giftDelivered?`Ho Ho Ho, ${me}!`:'Santa is on the way!'}</h2>
        <div className="relative mx-auto h-32 w-full max-w-sm overflow-hidden" aria-label="Santa brings a gift">
          <motion.div initial={{x:-260,opacity:0,rotate:-12}} animate={{x:0,opacity:1,rotate:0}} transition={{duration:1.25,ease:'easeOut'}} className="absolute left-1/4 top-3 text-7xl">🎅</motion.div>
          <motion.div initial={{x:-150,y:38,opacity:0,scale:.35}} animate={{x:85,y:5,opacity:1,scale:1.15}} transition={{delay:.75,duration:.7,type:'spring',bounce:.55}} className="absolute left-1/2 top-10 text-6xl">🎁</motion.div>
        </div>
        {giftDelivered?<><p className="text-lg">You’re the Secret Santa for:</p>
          <motion.div initial={{scale:0,opacity:0}} animate={{scale:1,opacity:1}} transition={{type:'spring'}} className="display text-5xl gold rounded-lg py-4 px-2 break-words">{to}</motion.div>
          <p className="font-bold">Keep it SECRET. Make their Christmas SPECIAL!</p></>
          :<p className="bg-black/30 rounded p-3">A special Christmas surprise is arriving…</p>}
        <button className="cta" onClick={celebrate}>🎉 Celebrate again</button></div>}
      </motion.div></AnimatePresence>
    </div></div>
}
