'use client';
import Link from 'next/link';
import { Activity, ArrowDownUp, BookOpen, ChartNoAxesCombined, ChevronRight, CircleHelp, CloudDownload, Columns2, GraduationCap, House, Link2, Menu, Moon, RefreshCw, Settings, Sun, Trophy, UserRound, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { Workspace } from '../src/model';
import { Button, displayDate, Empty, Pill } from './ui';
import { FullStandings } from './full-standings';
import { BoardReview } from './board-review';
import { TrackedOverview } from './tracked-overview';
import { Compare, ContestExplorer, Overview, StudentAnalytics } from './analytics';
import { CloudSyncView, ConnectionView, Methodology, SettingsView, SyncView } from './operations';
import { PortalEntry } from './portal-entry';

const nav=[
  {key:'overview',label:'Overview',icon:House}, {key:'leaderboard',label:'Global Leaderboard',icon:Trophy},
  {key:'contests',label:'Contests',icon:BookOpen}, {key:'students',label:'Student Analytics',icon:ChartNoAxesCombined},
  {key:'compare',label:'Compare Students',icon:Columns2},
  {key:'methodology',label:'Ranking Methodology',icon:CircleHelp}, {key:'sync',label:'Data Synchronization',icon:CloudDownload},
  {key:'connection',label:'Newton School Connection',icon:Link2}, {key:'settings',label:'Settings',icon:Settings},
];
type Mutation=(action:string,input?:unknown)=>Promise<string>;
export const requestMutation:Mutation=async(action,input)=>{
  const response=await fetch(`/api/${action}`,{method:'POST',headers:{'Content-Type':'application/json'},body:input===undefined?undefined:JSON.stringify(input)});
  const data=await response.json() as {error?:string;message?:string};
  if(!response.ok)throw new Error(data.error??'Request failed.');
  return data.message??'Done.';
};
function Brand(){return <Link href="/" className="brand"><span className="brand-logo"><GraduationCap size={23} strokeWidth={1.8}/></span><span><strong>Newton School</strong><small>Contest Analytics</small></span></Link>;}
export function PageHeading({title,subtitle,action}:{title:string;subtitle:string;action?:ReactNode}){
  return <div className="page-heading"><div><h1>{title}</h1><p>{subtitle}</p></div>{action&&<div className="page-actions">{action}</div>}</div>;
}
function Login({done,adminEntry}:{done:()=>void;adminEntry:boolean}){
  const [error,setError]=useState('');const [busy,setBusy]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setError('');
    const fields=new FormData(event.currentTarget);
    try{await requestMutation('login',{user:fields.get('user'),password:fields.get('password')});done();}
    catch(error){setError(error instanceof Error?error.message:'Sign-in failed.');}
    finally{setBusy(false);}
  }
  return <main className="login"><Brand/><form className="panel form" onSubmit={submit}><h1>{adminEntry?'Administrator sign-in':'Sign in'}</h1><p>Use your authorized course account to access contest analytics.</p><label>Account<input name="user" autoComplete="username" required/></label><label>Password<input name="password" type="password" autoComplete="current-password" required/></label><Button disabled={busy} className="primary">{busy?'Signing in…':'Sign in'}</Button>{error&&<p role="alert" className="error">{error}</p>}</form></main>;
}
export function WorkspaceApp({view,selected,adminEntry=false,studentLogin=false}:{view:string;selected?:string;adminEntry?:boolean;studentLogin?:boolean}){
  const [workspace,setWorkspace]=useState<Workspace|null>(null);
  const [error,setError]=useState('');const [login,setLogin]=useState(false);const [mode,setMode]=useState<'light'|'dark'>('light');
  const [menu,setMenu]=useState(false);const [busy,setBusy]=useState(false);const [notice,setNotice]=useState('');
  const fullHistory=view==='students'&&Boolean(selected);
  const load=useCallback(async()=>{
    try{
      const response=await fetch(adminEntry?'/api/workspace?admin=1':fullHistory?'/api/workspace?history=full':'/api/workspace',{cache:'no-store'});
      if(response.status===401){setLogin(true);setWorkspace(null);return;}
      if(!response.ok){const body=await response.json() as {error?:string};throw new Error(body.error??'Workspace unavailable.');}
      setWorkspace(await response.json());setLogin(false);setError('');
    }catch(error){setError(error instanceof Error?error.message:'Workspace unavailable.');}
  },[adminEntry,fullHistory]);
  useEffect(()=>{void load();},[load]);
  const waiting=workspace?.connection.state==='waiting';
  const cloud=workspace?.cloud;
  const pending=workspace?.jobs.some(job=>job.status==='queued'||job.status==='running');
  useEffect(()=>{if(cloud||login)return;const timer=setInterval(()=>void load(),pending||waiting?2000:20000);return()=>clearInterval(timer);},[load,pending,waiting,cloud,login]);
  useEffect(()=>{const saved=localStorage.getItem('contest-theme');const theme=saved==='dark'||saved==='light'?saved:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';setMode(theme);document.documentElement.dataset.theme=theme;},[]);
  function toggleTheme(){const next=mode==='dark'?'light':'dark';setMode(next);document.documentElement.dataset.theme=next;localStorage.setItem('contest-theme',next);}
  async function refresh(){
    setBusy(true);setNotice('');
    try{setNotice(await requestMutation('sync'));await load();}
    catch(error){setNotice(error instanceof Error?error.message:'Refresh failed.');}
    finally{setBusy(false);}
  }
  if(login)return studentLogin?<PortalEntry enabled/>:<Login done={()=>void load()} adminEntry={adminEntry}/>;
  const connected=workspace?.connection.state==='connected';
  const updated=workspace?.data.updatedAt??'';
  const label=view==='my-standings'?'My Standings':nav.find(item=>item.key===view)?.label??'Global Leaderboard';
  return <div className="shell">
    {menu&&<button className="mobile-scrim" onClick={()=>setMenu(false)} aria-label="Close navigation"/>}
    <aside className={`sidebar ${menu?'sidebar-open':''}`}>
      <div className="brand-row"><Brand/><Button className="icon-button mobile-close" onClick={()=>setMenu(false)} aria-label="Close navigation"><X size={17}/></Button></div>
      <div className="course"><span className="course-icon"><BookOpen size={15}/></span><div><strong>Newton School Course</strong><small>{cloud?(connected?'Verified standings':'Awaiting standings'):(connected?'Course connected':'Course disconnected')}</small></div></div>
      <nav aria-label="Workspace">
        <div className="nav-label">Workspace</div>
        {workspace?.studentId&&<NavItem item={{key:'my-standings',label:'My Standings',icon:GraduationCap}} active={view==='my-standings'} close={()=>setMenu(false)}/>}
        {nav.slice(0,5).map(item=><NavItem key={item.key} item={item} active={view===item.key} close={()=>setMenu(false)}/>)}
        <div className="nav-label admin-label">Management</div>
        {nav.slice(5).map(item=><NavItem key={item.key} item={item} active={view===item.key} close={()=>setMenu(false)}/>)}
      </nav>
      <div className="sidebar-footer">
        <Link href="/sync" className="footer-sync" onClick={()=>setMenu(false)}><Activity size={16}/><span><strong>Data status</strong><small>{pending?'Synchronization in progress':updated?'Last successful sync '+displayDate(updated):'Awaiting first synchronization'}</small></span></Link>
        <div className="footer-user"><UserRound size={15}/><span>{workspace?.local?'Local workspace':workspace?.admin?'Administrator':'Course member'}</span>
          <Button className="icon-button" aria-label={`Switch to ${mode==='light'?'dark':'light'} mode`} onClick={toggleTheme}>{mode==='light'?<Moon size={16}/>:<Sun size={16}/>}</Button>
        </div>
      </div>
    </aside>
    <div className="main-shell">
      <header className="topbar">
        <Button className="icon-button mobile-toggle" aria-label="Open navigation" onClick={()=>setMenu(true)}><Menu size={20}/></Button>
        <div className="breadcrumbs"><span>Contest Analytics</span><ChevronRight size={13}/><strong>{label}</strong></div>
        <div className="header-actions">{connected&&<Pill tone="green">{cloud?'Verified Newton School data':'Newton School connected'}</Pill>}{connected&&workspace?.admin&&workspace.sourceConfigured&&<Button onClick={refresh} disabled={busy||pending}><RefreshCw size={14} className={pending?'spinning':''}/><span>{pending?'Syncing…':'Refresh data'}</span></Button>}</div>
      </header>
      <main className="main-content" id="main">
        {error&&<div className="banner error" role="alert">{error} <Button onClick={()=>void load()}>Retry</Button></div>}
        {notice&&<div className="banner notice" role="status">{notice}<Button className="icon-button" onClick={()=>setNotice('')} aria-label="Dismiss message"><X size={16}/></Button></div>}
        {!workspace&&!error&&<div className="loading" aria-label="Loading workspace"><div/><div/><div/></div>}
        {workspace&&cloud&&(view==='sync'||view==='board-review')&&<CloudSyncView workspace={workspace} reload={load}/>}
        {workspace&&!connected&&(!cloud||(view!=='sync'&&view!=='board-review'))&&<ConnectionView workspace={workspace} reload={load} refresh={refresh}/>}
        {workspace&&connected&&<>
          {view==='my-standings'&&(workspace.studentId&&workspace.tracked
            ?<FullStandings key={workspace.studentId} review={workspace.tracked} view="students" selected={workspace.studentId} personal/>
            :<Empty title="Connect your Newton School account"><Link href="/connect">Connect to Newton School</Link></Empty>)}
          {workspace.tracked&&(view==='leaderboard'||view==='compare'||view==='students'||view==='contests')&&<FullStandings key={view+':'+(selected??'')} review={workspace.tracked} view={view} selected={selected}/>}
          {!workspace.tracked&&view==='leaderboard'&&<><PageHeading title="Global Leaderboard" subtitle="Ranked by total questions solved in assignment contests."/><Empty title="Assignment solve counts are unavailable">The leaderboard will populate when reviewed assignment standings are available.</Empty></>}
          {view==='overview'&&(workspace.tracked?<TrackedOverview review={workspace.tracked}/>:<Overview workspace={workspace}/>)}
          {!workspace.tracked&&view==='contests'&&<ContestExplorer workspace={workspace} selected={selected}/>}
          {!workspace.tracked&&view==='students'&&<StudentAnalytics workspace={workspace} selected={selected}/>}
          {!workspace.tracked&&view==='compare'&&<Compare workspace={workspace} selected={selected}/>}
          {view==='methodology'&&<Methodology workspace={workspace}/>}
          {view==='sync'&&!cloud&&<SyncView workspace={workspace} reload={load} refresh={refresh}/>}
          {view==='connection'&&<ConnectionView workspace={workspace} reload={load} refresh={refresh}/>}
          {view==='board-review'&&workspace.local&&workspace.admin&&workspace.tracked&&<BoardReview review={workspace.tracked}/>}
          {view==='settings'&&<SettingsView workspace={workspace} reload={load} mode={mode} toggleTheme={toggleTheme}/>}
        </>}
        {!workspace&&error&&<Empty title="Workspace could not be loaded">Retry after checking the application’s database connection.</Empty>}
      </main>
    </div>
  </div>;
}
function NavItem({item,active,close}:{item:typeof nav[number];active:boolean;close:()=>void}){
  const Icon=item.icon;
  return <Link className={`nav-link ${active?'active':''}`} href={`/${item.key}`} aria-current={active?'page':undefined} onClick={close}><Icon size={17} strokeWidth={1.8}/>{item.label}</Link>;
}
