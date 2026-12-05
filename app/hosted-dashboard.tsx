'use client';

import Link from 'next/link';
import { BarChart3, BookOpen, CircleHelp, ExternalLink, LayoutDashboard, Trophy, Upload, Users } from 'lucide-react';
import { createContext, useContext, useState, type ChangeEvent, type ReactNode } from 'react';
import { dashboardSnapshot,type DashboardSnapshot } from '../src/snapshot';
import { FullStandings } from './full-standings';
import { TrackedOverview } from './tracked-overview';
import { Button,displayDate,Pill,SectionTitle } from './ui';

type HostedSession={snapshot:DashboardSnapshot|null;setSnapshot:(snapshot:DashboardSnapshot|null)=>void};
const SnapshotContext=createContext<HostedSession|null>(null);

export function HostedSnapshotProvider({children}:{children:ReactNode}){
  const [snapshot,setSnapshot]=useState<DashboardSnapshot|null>(null);
  return <SnapshotContext.Provider value={{snapshot,setSnapshot}}>{children}</SnapshotContext.Provider>;
}

const navigation=[
  {id:'overview',label:'Overview',href:'/',icon:LayoutDashboard},
  {id:'leaderboard',label:'Global Leaderboard',href:'/leaderboard',icon:Trophy},
  {id:'contests',label:'Contests',href:'/contests',icon:BookOpen},
  {id:'students',label:'Student Analytics',href:'/students',icon:BarChart3},
  {id:'compare',label:'Compare Students',href:'/compare',icon:Users},
];

export function HostedDashboard({view,selected}:{view:string;selected?:string}){
  const context=useContext(SnapshotContext);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(false);
  const [menu,setMenu]=useState(false);
  const snapshot=context?.snapshot;
  async function load(event:ChangeEvent<HTMLInputElement>){
    const file=event.currentTarget.files?.[0];
    if(!file||!context)return;
    setError('');
    if(file.size>24_000_000){setError('That snapshot is too large.');return;}
    setLoading(true);
    try{context.setSnapshot(dashboardSnapshot.parse(JSON.parse(await file.text())));}
    catch{setError('Choose a valid dashboard snapshot exported from the local app.');}
    finally{setLoading(false);}
  }
  const supported=view==='leaderboard'||view==='contests'||view==='students'||view==='compare';
  return <div className="shell">
    {menu&&<button className="mobile-scrim" onClick={()=>setMenu(false)} aria-label="Close navigation"/>}
    <aside className={`sidebar ${menu?'sidebar-open':''}`}>
      <div className="brand-row"><Link href="/" className="brand"><span className="brand-logo"><Trophy size={21}/></span><span><strong>Contest Analytics</strong><small>Newton School</small></span></Link><Button className="icon-button mobile-close" onClick={()=>setMenu(false)} aria-label="Close navigation">×</Button></div>
      <nav aria-label="Workspace">{navigation.map(item=><Link key={item.id} href={item.href} aria-current={view===item.id?'page':undefined} className={`nav-link ${view===item.id?'active':''}`} onClick={()=>setMenu(false)}><item.icon size={17}/>{item.label}</Link>)}</nav>
    </aside>
    <div className="main-shell"><header className="topbar">
      <Button className="icon-button mobile-toggle" onClick={()=>setMenu(!menu)} aria-label="Open navigation">☰</Button>
      <div className="breadcrumbs">Contest Analytics</div>
      <div className="header-actions">{snapshot&&<Pill tone="green">Snapshot · {displayDate(snapshot.exportedAt)}</Pill>}{snapshot&&<Button onClick={()=>context?.setSnapshot(null)}>Close snapshot</Button>}</div>
    </header><main className="main-content" id="main">
      {!snapshot&&<>
        <div className="page-heading"><div><h1>Open a contest snapshot</h1><p>View assignment standings and student comparisons in this browser.</p></div></div>
        <section className="panel"><SectionTitle title="Open your private results" detail="Choose the JSON snapshot you exported from the local Contest Analytics app."/>
          <div className="form within"><label><span>Contest snapshot</span><input type="file" accept=".json,application/json" disabled={loading} onChange={load}/></label>
            {loading&&<p role="status">Reading snapshot…</p>}
            {error&&<p role="alert" className="error">{error}</p>}
          </div>
        </section>
        <section className="panel flow"><SectionTitle title="Where to get a snapshot" action={<CircleHelp size={18}/>}/>
          <ol className="instructions"><li>On the Mac that collects Newton School results, open Data Synchronization in the local dashboard.</li><li>Choose <strong>Download private snapshot</strong>.</li><li>Open that file here. This tab reads it locally and clears it when the tab is closed or refreshed.</li></ol>
          <div className="within"><Button asChild><a href="http://127.0.0.1:4100/sync" target="_blank" rel="noreferrer"><Upload size={15}/> Open local data synchronization <ExternalLink size={14}/></a></Button></div>
        </section>
      </>}
      {snapshot&&view==='overview'&&<TrackedOverview review={snapshot.review}/>}
      {snapshot&&supported&&<FullStandings key={view+':'+(selected??'')} review={snapshot.review} view={view} selected={selected} suppliedBoards={snapshot.boards}/>}
      {snapshot&&view!=='overview'&&!supported&&<section className="panel"><SectionTitle title="Snapshot loaded" detail="Open the overview or leaderboard to see the exported results."/><div className="within"><Button asChild><Link href="/leaderboard">Open Global Leaderboard</Link></Button></div></section>}
    </main></div>
  </div>;
}
