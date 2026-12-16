import {useState, useEffect, useCallback} from 'react'
import * as XLSX from 'xlsx'
import ExcelJS from 'exceljs'
import {sb} from './supabase'

const card='bg-[#12293d] rounded-xl p-4 border border-[#e8b84a55]', btn='gold rounded-lg px-3 py-1.5 font-bold text-sm'
const fmt=d=>d?new Date(d):''

async function downloadReport(ev,emps,asg){
  const wb=new ExcelJS.Workbook(), byId=Object.fromEntries(emps.map(e=>[e.id,e]))
  const sheet=(name,cols,rows,widths)=>{const ws=wb.addWorksheet(name,{views:[{state:'frozen',ySplit:1}]})
    ws.addRow(cols);rows.forEach(r=>ws.addRow(r));ws.columns.forEach((c,i)=>c.width=widths[i]||18)
    const h=ws.getRow(1);h.eachCell(c=>{c.font={bold:true,color:{argb:'FFFFFFFF'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF0F3D2E'}};c.border={bottom:{style:'medium',color:{argb:'FFE8B84A'}}}})
    ws.autoFilter={from:{row:1,column:1},to:{row:1,column:cols.length}}
    ws.eachRow((r,i)=>{if(i>1)r.eachCell(c=>{if(c.value instanceof Date)c.numFmt='dd-mmm-yyyy hh:mm'})});return ws}
  const status=a=>a.revealed_at?'Revealed':'Pending'
  sheet('Complete Assignments',['Serial Number','Santa Employee ID','Santa Employee Name','Recipient Employee ID','Recipient Employee Name','Assignment Date','Reveal Date','Draw Status'],
    asg.map((a,i)=>[i+1,byId[a.santa_id]?.emp_code,byId[a.santa_id]?.name,a.revealed_at?byId[a.recipient_id]?.emp_code:'Locked until revealed',a.revealed_at?byId[a.recipient_id]?.name:'Locked until revealed',fmt(a.assigned_at),fmt(a.revealed_at),status(a)]),[10,18,26,24,30,20,20,14])
  sheet('Employee Master',['Employee ID','Employee Name','Email','Participation Status'],emps.map(e=>[e.emp_code,e.name,e.email||'',e.participating?'Participating':'Not participating']),[16,28,32,22])
  sheet('Draw Status',['Employee ID','Employee Name','Draw Completed','Reveal Date','Status'],
    emps.filter(e=>e.participating).map(e=>{const a=asg.find(x=>x.santa_id===e.id);return [e.emp_code,e.name,a?.revealed_at?'Yes':'No',fmt(a?.revealed_at),a?status(a):'No assignment']}),[16,28,16,20,16])
  const done=asg.filter(a=>a.revealed_at).length, parts=emps.filter(e=>e.participating).length
  const s=sheet('Event Summary',['Item','Value'],[['Event Name',ev?.name],['Total Employees',emps.length],['Total Participants',parts],['Completed Draws',done],['Pending Draws',asg.length-done],['Total Assignments',asg.length],['Event Start Date',fmt(ev?.started_at)],['Report Generation Date',new Date()]],[28,28])
  s.eachRow((r,i)=>{if(i>1)r.getCell(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFBEBB5'}}})
  const buf=await wb.xlsx.writeBuffer(), a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([buf]));a.download='Secret-Santa-Report.xlsx';a.click()}

function downloadAssignmentsCsv(ev,emps,asg){
  const byId=Object.fromEntries(emps.map(e=>[e.id,e]))
  const rows=asg.map(a=>({'Event Name':ev?.name||'', 'Santa Employee ID':byId[a.santa_id]?.emp_code||'', 'Santa Employee Name':byId[a.santa_id]?.name||'',
    'Recipient Employee ID':a.revealed_at?(byId[a.recipient_id]?.emp_code||''):'Locked until revealed', 'Recipient Employee Name':a.revealed_at?(byId[a.recipient_id]?.name||''):'Locked until revealed',
    'Assignment Date':a.assigned_at||'', 'Reveal Date':a.revealed_at||'', 'Status':a.revealed_at?'Revealed':'Pending'}))
  const csv='\uFEFF'+XLSX.utils.sheet_to_csv(XLSX.utils.json_to_sheet(rows))
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='Secret-Santa-Assignments.csv';a.click()
  URL.revokeObjectURL(a.href)
}

export default function Admin(){
  const [session,setSession]=useState(null), [cred,setCred]=useState({email:'',password:''}), [msg,setMsg]=useState(''), [showSetup,setShowSetup]=useState(false)
  const [emps,setEmps]=useState([]), [ev,setEv]=useState(null), [asg,setAsg]=useState([]), [q,setQ]=useState(''), [prev,setPrev]=useState(null), [pins,setPins]=useState([]), [evName,setEvName]=useState('Christmas Gift Challenge 2026')
  useEffect(()=>{sb.auth.getSession().then(({data})=>setSession(data.session));sb.auth.onAuthStateChange((_,s)=>setSession(s))},[])
  const currentUid=session?.user?.id
  const load=useCallback(async()=>{
    const [a,b,c]=await Promise.all([sb.from('employees').select('id,emp_code,name,email,participating').order('name'),sb.from('events').select('*').order('created_at',{ascending:false}).limit(1),sb.rpc('admin_get_assignments')])
    const failed=[a,b,c].find(result=>result.error)
    if(failed)return setMsg(`Supabase query failed: ${failed.error.message} (signed-in user ID: ${currentUid||'unknown'})`)
    setEmps(a.data);setEv(b.data?.[0]||null);setAsg(c.data||[])},[currentUid])
  useEffect(()=>{session&&load()},[session,load])
  useEffect(()=>{if(!session)return;const timer=setInterval(load,5000);return()=>clearInterval(timer)},[session,load])
  const run=async(p,ok)=>{const {data,error}=await p;setMsg(error?error.message:ok||'');await load();return data}
  const onFile=async e=>{const f=e.target.files[0];if(!f)return
    const wb=XLSX.read(await f.arrayBuffer());const raw=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{defval:''})
    const value=(row,...aliases)=>{const key=Object.keys(row).find(k=>aliases.includes(k.trim().toLowerCase()));return key?String(row[key]??'').trim():''}
    const seen=new Set(),names=new Set(),existing=new Set(emps.map(x=>x.emp_code.toLowerCase()))
    setPrev(raw.map(r=>{const name=value(r,'employee name','name'),pin=value(r,'personal pin','pin','password','employee id','id'),emp_code=value(r,'employee id','id')||pin,errs=[]
      if(!emp_code||!name||!pin)errs.push('Need Employee Name and Password/PIN (Employee ID can be used as the PIN)')
      if(seen.has(emp_code.toLowerCase()))errs.push('Duplicate ID in file'); if(names.has(name.toLowerCase()))errs.push('Duplicate name in file')
      if(existing.has(emp_code.toLowerCase()))errs.push('ID already exists (name/email will update; existing PIN stays unchanged)')
      seen.add(emp_code.toLowerCase());names.add(name.toLowerCase());return {emp_code,name,email:value(r,'email'),pin,errs}}));e.target.value=''}
  const confirm=async()=>{const rows=prev.filter(r=>!r.errs.some(x=>!x.startsWith('ID already')));const d=await run(sb.rpc('admin_upsert_employees',{rows}),`Imported ${rows.length} rows`);setPins(d||[]);setPrev(null)}
  const csv=()=>{const ws=XLSX.utils.json_to_sheet(pins),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([XLSX.utils.sheet_to_csv(ws)]));a.download='new-employee-pins.csv';a.click()}
  if(!session) return <div className="min-h-screen grid place-content-center gap-3 p-6">
    <a href="/" className="justify-self-start underline">← Back to game</a>
    <form className="grid gap-3" onSubmit={async e=>{e.preventDefault();const {error}=await sb.auth.signInWithPassword(cred);setMsg(error?.message||'')}}>
      <h1 className="display text-4xl text-[#e8b84a]">Admin sign in</h1>
      <input className="inp" type="email" placeholder="Admin email" autoComplete="username" value={cred.email} onChange={e=>setCred({...cred,email:e.target.value})} required/>
      <input className="inp" type="password" placeholder="Admin password" autoComplete="current-password" value={cred.password} onChange={e=>setCred({...cred,password:e.target.value})} required/>
      <button className="cta">Sign in</button><p className="text-red-300" role="alert">{msg}</p>
    </form>
    <button className="underline text-left" onClick={()=>setShowSetup(!showSetup)}>Need to create an admin account?</button>
    {showSetup&&<div className={card+' max-w-lg text-sm grid gap-2'}><b>Secure admin setup</b>
      <p>Create the account in Supabase: Authentication → Users → Add user. Copy its UID, then run this in SQL Editor:</p>
      <code className="block break-all rounded bg-black/30 p-2">insert into public.admin_users (user_id) values ('PASTE-USER-UUID-HERE');</code>
      <p>Sign in here with that account. Only add trusted organizers: admins can view every Secret Santa assignment. The account currently set up in your project can already sign in.</p>
    </div>}
  </div>
  const parts=emps.filter(e=>e.participating).length, done=asg.filter(a=>a.revealed_at).length
  const stats=[['Total Employees',emps.length],['Total Participants',parts],['Completed Draws',done],['Pending Draws',asg.length-done],['Total Assignments',asg.length]]
  return <div className="max-w-5xl mx-auto p-4 grid gap-4">
    <header className="flex justify-between items-center"><div><a href="/" className="text-sm underline">← Game</a><h1 className="display text-3xl text-[#e8b84a]">Secret Santa Admin</h1></div><button className={btn} onClick={()=>sb.auth.signOut()}>Sign out</button></header>
    {msg&&<p className={card}>{msg}</p>}
    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">{stats.map(([l,v])=><div key={l} className={card}><div className="text-3xl font-bold text-[#e8b84a]">{v}</div><div className="text-sm opacity-80">{l}</div></div>)}</div>
    <section className={card+' grid gap-3'}><h2 className="font-bold">Game: {ev?`${ev.name} (${ev.status})`:'no event yet'}</h2>
      <div className="flex flex-wrap gap-2">
        {!ev&&<><input className="inp !w-64" value={evName} onChange={e=>setEvName(e.target.value)}/><button className={btn} onClick={()=>run(sb.from('events').insert({name:evName}),'Event created')}>Create event</button></>}
        {ev?.status==='draft'&&<button className={btn} onClick={()=>window.confirm('Start the draw for all participants? Assignments are permanent.')&&run(sb.rpc('start_game',{p_event:ev.id}),'Draw generated')}>Start game</button>}
        {ev?.status==='started'&&<button className={btn} onClick={()=>run(sb.rpc('lock_event',{p_event:ev.id}),'Assignments locked')}>Lock assignments</button>}
        {ev&&asg.length>0&&<button className={btn} onClick={()=>downloadReport(ev,emps,asg)}>DOWNLOAD COMPLETE SECRET SANTA REPORT</button>}
        {ev&&asg.length>0&&<button className={btn} onClick={()=>downloadAssignmentsCsv(ev,emps,asg)}>DOWNLOAD ASSIGNMENTS CSV</button>}
        {ev&&<button className="bg-red-800 rounded-lg px-3 py-1.5 text-sm" onClick={()=>prompt('Type RESET to erase all assignments')==='RESET'&&run(sb.rpc('reset_event',{p_event:ev.id}),'Event reset')}>Reset event</button>}
      </div></section>
    <section className={card+' grid gap-3'}><div className="flex flex-wrap gap-2 items-center"><h2 className="font-bold mr-auto">Employees</h2>
      <input className="inp !w-48" placeholder="Search" value={q} onChange={e=>setQ(e.target.value)}/>
      <label className={btn+' cursor-pointer'}>Upload .xlsx / .csv<input type="file" accept=".xlsx,.csv" hidden onChange={onFile}/></label>
      <button className={btn} onClick={()=>{const n=prompt('Employee name'),c=prompt('Employee ID');n&&c&&run(sb.rpc('admin_upsert_employees',{rows:[{emp_code:c,name:n,email:''}]}),'').then(d=>setPins(d||[]))}}>Add</button>
      <button className={btn} onClick={()=>{const ws=XLSX.utils.aoa_to_sheet([['Employee Name','Password'],['Alex Example','EMP001']]);const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,ws,'Employees');XLSX.writeFile(w,'secret-santa-import-template.xlsx')}}>Download 2-column template</button>
      <button className={btn} onClick={()=>{const ws=XLSX.utils.json_to_sheet(emps.map(e=>({'Employee ID':e.emp_code,'Employee Name':e.name,Email:e.email})));const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,ws,'Employees');XLSX.writeFile(w,'employee-master.xlsx')}}>Download list</button></div>
      {pins.length>0&&<div className="bg-black/30 rounded p-3 text-sm">New PINs (shown once, store safely): {pins.map(p=>`${p.name}: ${p.pin}`).join(' · ')} <button className={btn} onClick={csv}>Save CSV</button></div>}
      {prev&&<div className="bg-black/30 rounded p-3 text-sm overflow-x-auto"><p className="font-bold">Preview ({prev.length} rows)</p>
        {prev.map((r,i)=><div key={i} className={r.errs.some(x=>!x.startsWith('ID already'))?'text-red-300':''}>{r.emp_code} · {r.name} {r.errs.length>0&&`— ${r.errs.join(', ')}`}</div>)}
        <button className={btn+' mt-2'} onClick={confirm}>Confirm import (valid rows)</button> <button className="ml-2 underline" onClick={()=>setPrev(null)}>Cancel</button></div>}
      <div className="overflow-x-auto"><table className="w-full text-sm"><tbody>
        {emps.filter(e=>(e.name+e.emp_code).toLowerCase().includes(q.toLowerCase())).map(e=><tr key={e.id} className="border-t border-white/10">
          <td className="py-1">{e.emp_code}</td><td>{e.name}</td><td className="hidden md:table-cell">{e.email}</td>
          <td className="text-right whitespace-nowrap">
            <button className="underline mr-3" onClick={async()=>{const p=await run(sb.rpc('admin_reset_pin',{p_emp:e.id}),'');p&&alert(`New PIN for ${e.name}: ${p}`)}}>New PIN</button>
            <button className="underline mr-3" onClick={()=>{const n=prompt('Name',e.name);n&&run(sb.from('employees').update({name:n}).eq('id',e.id),'Updated')}}>Edit</button>
            <button className="underline text-red-300" onClick={()=>window.confirm(`Delete ${e.name}?`)&&run(sb.from('employees').delete().eq('id',e.id),'Deleted')}>Delete</button></td></tr>)}
      </tbody></table></div></section>
    {ev&&asg.length>0&&<section className={card+' grid gap-3'}><h2 className="font-bold">Secret Santa assignments</h2><p className="text-sm opacity-80">Admin view: each participant and the person assigned to them.</p>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left border-b border-white/20"><th className="py-2">Employee ID</th><th>Santa</th><th>Assigned recipient</th><th>Reveal status</th></tr></thead><tbody>
        {asg.map(a=>{const santa=emps.find(e=>e.id===a.santa_id),recipient=a.revealed_at?emps.find(e=>e.id===a.recipient_id):null;return <tr key={a.id} className="border-t border-white/10"><td className="py-2">{santa?.emp_code||'—'}</td><td>{santa?.name||'—'}</td><td>{recipient?.name||<span aria-label="Locked">🔒 Locked until employee reveals</span>}</td><td>{a.revealed_at?'Revealed':'Pending'}</td></tr>})}
      </tbody></table></div></section>}
    </div>
}
