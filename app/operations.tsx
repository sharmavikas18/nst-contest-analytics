'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Activity, BookOpen, CloudUpload, Copy, ExternalLink, Link2, RefreshCw, ShieldCheck, Unplug } from 'lucide-react';
import { activationUrl, courseId, pastContestsUrl, type Job, type Workspace } from '../src/model';
import { methods } from '../src/ranking';
import { Button, displayDate, displayTime, Empty, Pill, SectionTitle } from './ui';
import { PageHeading, requestMutation } from './workspace';

const tone=(status:string)=>status==='succeeded'||status==='connected'?'green':status==='failed'||status==='partial'||status==='expired'?'amber':'neutral';
function Jobs({jobs}:{jobs:Job[]}){
  if(!jobs.length)return <Empty title="No synchronization jobs yet"/>;
  return <div className="table-scroll"><table><thead><tr><th>Job</th><th>State</th><th>Started</th><th>Finished</th><th>Detail</th></tr></thead><tbody>{jobs.map(job=><tr key={job.id}><td>{job.kind==='sync'?'Refresh':'File import'}</td><td><Pill tone={tone(job.status)}>{job.status}</Pill></td><td>{displayDate(job.createdAt)} · {displayTime(job.createdAt)}</td><td>{job.finishedAt?`${displayDate(job.finishedAt)} · ${displayTime(job.finishedAt)}`:'—'}</td><td className="job-detail">{job.detail??'—'}</td></tr>)}</tbody></table></div>;
}
function Progress({workspace,importOnly=false}:{workspace:Workspace;importOnly?:boolean}){
  const job=workspace.jobs.find(job=>!importOnly||job.kind==='import');
  const status=job?.status??'No jobs';
  const captions={discovered:'Contests discovered',synchronized:'Contests synchronized',students:'Students discovered',results:'Results validated',failed:'Failed requests',incomplete:'Incomplete leaderboards'};
  return <section className="panel flow"><SectionTitle title="Synchronization progress" detail={job?.detail} action={<Pill tone={tone(status)}>{status}</Pill>}/>
    <div className="comparison-metrics progress-metrics">{Object.entries(captions).map(([key,label])=><div key={key}><span>{label}</span><strong>{job?.progress?.[key as keyof NonNullable<Job['progress']>]??'—'}</strong></div>)}</div>
  </section>;
}
function Notice({message,error}:{message:string;error:boolean}){return message?<div className={`banner ${error?'error':'notice'}`} role={error?'alert':'status'}>{message}</div>:null;}
function useOperation(reload:()=>Promise<void>){
  const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState(false);
  async function run(action:()=>Promise<string>){
    setBusy(true);setMessage('');setError(false);
    try{setMessage(await action());await reload();}
    catch(error){setMessage(error instanceof Error?error.message:'The operation failed.');setError(true);}
    finally{setBusy(false);}
  }
  return {message,busy,error,run};
}
async function fileBody(file:File){
  if(!/\.(csv|json)$/i.test(file.name))throw new Error('Choose a CSV or JSON export.');
  if(file.size>5_000_000)throw new Error('The export exceeds 5 MB. Import smaller complete batches.');
  return {format:file.name.toLowerCase().endsWith('.csv')?'csv':'json',text:await file.text()};
}
export function SyncView({workspace,reload,refresh}:{workspace:Workspace;reload:()=>Promise<void>;refresh:()=>Promise<void>}){
  const op=useOperation(reload);
  function upload(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const file=new FormData(event.currentTarget).get('file');
    if(file instanceof File&&file.size)void op.run(async()=>requestMutation('import',await fileBody(file)));
  }
  return <><PageHeading title="Data Synchronization" subtitle="Manage imports, authorized refreshes, and synchronization history." action={<><Button asChild><Link href="/connection"><Link2 size={16}/> Newton School connection</Link></Button>{workspace.local&&workspace.admin&&workspace.tracked&&<Button asChild><a href="/api/snapshot" download>Download private snapshot</a></Button>}{workspace.admin&&workspace.sourceConfigured&&<Button className="primary" onClick={()=>void refresh()}><RefreshCw size={15}/> Sync contests</Button>}</>}/>
    <Notice message={op.message} error={op.error}/>
    <div className="split-grid">
      <section className="panel"><SectionTitle title="Source health" action={<Activity size={18} className="subtle-icon"/>}/><div className="simple-details"><p><span>Last successful synchronization</span><strong>{displayDate(workspace.data.updatedAt)} {displayTime(workspace.data.updatedAt)}</strong></p><p><span>Course</span><strong>{courseId}</strong></p><p><span>Live adapter</span><Pill tone={workspace.sourceConfigured?'green':'neutral'}>{workspace.sourceConfigured?'Configured':'Unavailable'}</Pill></p><p><span>Schedule</span><strong>{workspace.settings.scheduleMinutes&&workspace.backgroundSync?`Every ${workspace.settings.scheduleMinutes} minutes`:'Manual'}</strong></p></div></section>
      {workspace.admin&&<section className="panel"><SectionTitle title="Import contest records" detail="Upload an authorized course CSV or JSON export."/><form className="form within" onSubmit={upload}><label>Export file<input type="file" name="file" accept=".csv,.json" required/></label><label className="check-label"><input type="checkbox" required/> I am authorized to transfer this export into this workspace.</label><Button className="primary" disabled={op.busy}><CloudUpload size={15}/> Queue import</Button></form></section>}
    </div>
    <Progress workspace={workspace}/>
    <section className="panel flow"><SectionTitle title="Job history" detail="Retry a failed refresh with Sync contests, or re-upload a corrected export."/><Jobs jobs={workspace.jobs}/></section>
  </>;
}
export function CloudSyncView({workspace,reload}:{workspace:Workspace;reload:()=>Promise<void>}){
  const op=useOperation(reload);
  function upload(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const file=new FormData(event.currentTarget).get('snapshot');
    if(file instanceof File&&file.size)void op.run(async()=>{
      if(file.size>4_000_000)throw new Error('The snapshot exceeds 4 MB.');
      return requestMutation('cloud-snapshot',JSON.parse(await file.text()));
    });
  }
  const reviewed=workspace.data.updatedAt;
  return <><PageHeading title="Data Synchronization" subtitle="Review when the assignment standings were last updated." action={workspace.admin&&reviewed&&<Button asChild><a href="/api/snapshot" download>Download private snapshot</a></Button>}/>
    <Notice message={op.message} error={op.error}/>
    <div className="split-grid">
      <section className="panel"><SectionTitle title="Newton School source"/>
        <div className="simple-details"><p><span>Last verified review</span><strong>{reviewed?`${displayDate(reviewed)} · ${displayTime(reviewed)}`:'Awaiting first import'}</strong></p><p><span>Friday refresh</span><Pill>Portal access required</Pill></p></div>
        <p className="within muted">Publish a verified review after the Newton School assignment leaderboards are updated on Friday at 3 p.m. IST.</p>
      </section>
      {workspace.admin&&<section className="panel"><SectionTitle title="Publish verified standings"/><form className="form within" onSubmit={upload}>
        <label>Newton School dashboard export<input type="file" name="snapshot" accept="application/json,.json" required/></label>
        <Button className="primary" disabled={op.busy}><CloudUpload size={15}/> Publish standings</Button>
      </form></section>}
    </div>
  </>;
}
export function ConnectionView({workspace,reload,refresh}:{workspace:Workspace;reload:()=>Promise<void>;refresh:()=>Promise<void>}){
  const op=useOperation(reload);
  const [copied,setCopied]=useState(false);
  const {connection}=workspace;
  const connected=connection.state==='connected';
  if(workspace.cloud)return <><PageHeading title="Newton School Connection" subtitle="Source and access for the published assignment standings."/>
    <section className="panel"><SectionTitle title={connection.course?.name??'Newton School'} action={<Pill tone={connected?'green':'neutral'}>{connected?'Verified standings':'Awaiting verified standings'}</Pill>}/>
      <div className="within prose"><p>{connected?'This workspace shows standings reviewed from the signed-in Newton School portal.':'An administrator can publish a verified Newton School review to open the dashboard.'}</p>
        <p>Automatic refresh requires a Newton School provider approved for unattended class-wide leaderboard access.</p>
        <p><Link href="/sync">Data synchronization</Link></p><a className="text-link" href={pastContestsUrl} target="_blank" rel="noreferrer">Open past contests <ExternalLink size={14}/></a></div>
    </section></>;
  const waiting=connection.state==='waiting';
  const state={not_connected:'Not connected',waiting:'Waiting for approval',connected:'Connected',expired:'Connection expired',failed:'Connection failed',denied:'Course access denied',unavailable:'Connection unavailable'}[connection.state];
  async function connect(){
    setCopied(false);
    await op.run(async()=>{
      const response=await fetch('/api/newton-connect',{method:'POST'});
      if(!response.ok)throw new Error('Could not start Newton School authorization.');
      const started=await response.json() as Workspace['connection'];
      if(started.state==='waiting')return '';
      return started.detail??'';
    });
  }
  return <><PageHeading title="Connect to Newton School" subtitle="Approve the connection on Newton School to unlock your course dashboard."/>
    <Notice message={op.message} error={op.error}/>
    <div className="split-grid">
      <section className="panel"><SectionTitle title="Course connection" detail={connection.course?.name??'Newton School'} action={<Pill tone={tone(connection.state)}>{state}</Pill>}/>
        <div className="simple-details"><p><span>Course ID</span><strong>{courseId}</strong></p>{connected&&<p><span>Contest marks</span><strong>{connection.markFeed==='configured'?'Source configured':'Class-wide marks unavailable'}</strong></p>}</div>
        {connection.detail&&<p className="within muted" role="status">{connection.detail}</p>}
        {workspace.admin&&<div className="within connection-actions">
          {!connected&&!waiting&&<Button className="primary" disabled={op.busy} onClick={()=>void connect()}><Link2 size={15}/>{connection.state==='not_connected'?'Connect to Newton School':'Reconnect'}</Button>}
          {waiting&&<Button disabled={op.busy} onClick={()=>void op.run(()=>requestMutation('newton-disconnect'))}>Cancel</Button>}
          {connected&&<Button onClick={()=>void op.run(()=>requestMutation('newton-disconnect'))}><Unplug size={15}/> Disconnect</Button>}
          {connected&&workspace.sourceConfigured&&<Button onClick={()=>void refresh()}><RefreshCw size={15}/> Sync contest marks</Button>}
        </div>}
        {waiting&&connection.code&&<div className="code-box within"><div><span>Newton School verification code</span><code>{connection.code}</code></div><Button onClick={()=>void navigator.clipboard.writeText(connection.code!).then(()=>setCopied(true)).catch(()=>setCopied(false))}><Copy size={15}/> {copied?'Copied':'Copy code'}</Button></div>}
        {waiting&&<div className="within connection-actions">
          <Button className="primary" asChild><a href={activationUrl} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open Newton School activation</a></Button>
          <span role="status" className="muted">{connection.code?'The dashboard checks for approval automatically.':'Requesting a verification code…'}</span>
        </div>}
      </section>
      <section className="panel"><SectionTitle title={connected?'Available course data':'How to connect'} action={<ShieldCheck size={20} className="subtle-icon"/>}/>
        {connected?<div className="within prose"><p>{connection.markFeed==='configured'?'Authorized contest marks appear after successful synchronization.':'The official Newton School connection exposes your course and contest information. It does not provide the class-wide marks needed to calculate contest rankings.'}</p><a className="text-link" href={pastContestsUrl} target="_blank" rel="noreferrer">Open past contests <ExternalLink size={14}/></a></div>:workspace.local?<ol className="instructions"><li>Select <strong>Connect to Newton School</strong>.</li><li>Copy the generated code and open Newton School activation.</li><li>Sign in on Newton School if prompted, enter the code, and approve access.</li><li>Return here. The app verifies enrollment before showing course data.</li></ol>:<div className="within prose"><p>The hosted workspace requires a configured, authorized data provider.</p></div>}
      </section>
    </div>
    {connected&&Boolean(connection.contestNames?.length)&&<section className="panel flow"><SectionTitle title="Contests returned by Newton School" detail="Live course catalog from the signed-in account."/><div className="row-list">{connection.contestNames?.map(name=><div key={name}><strong>{name}</strong></div>)}</div></section>}
  </>;
}
const methodDescriptions={
  marks:'Adds recorded marks, so every earned mark has equal value. This is the default.',
  normalized:'Compares total earned marks with the corresponding known maximums.',
  equal:'Averages contest percentages so each counted contest contributes equally.',
  weighted:'Averages contest percentages with administrator-defined weights. A zero weight excludes a contest.',
};
export function Methodology({workspace}: {workspace:Workspace}){
  if(workspace.tracked)return <><PageHeading title="Ranking Methodology" subtitle="How assignment contest results contribute to the global leaderboard."/>
    <section className="panel flow"><SectionTitle title="Total questions solved"/><div className="within prose"><ul>
      <li>Rank is based solely on the total questions solved in assignment contests in the selected semester and subject.</li>
      <li>For a verified original and re-contest pair, the higher solve count is used once. If a student entered only one of the pair, that attempt supplies the solve count.</li>
      <li>Quiz results and unavailable assignment boards do not contribute. Students with equal totals share a rank.</li>
    </ul></div></section></>;
  return <><PageHeading title="Ranking Methodology" subtitle="Formulas, eligibility, and the evidence behind each published rank."/>
    <div className="split-grid">{Object.entries(methods).map(([key,method])=><section className="panel" key={key}><SectionTitle title={method.label}/><div className="within prose"><code className="formula">{method.formula}</code><p>{methodDescriptions[key as keyof typeof methodDescriptions]}</p></div></section>)}</div>
    <section className="panel flow"><SectionTitle title="Rules for inclusion"/><div className="within prose"><ul>
      <li>Cancelled, filtered-out, and ineligible contests are excluded. Pending or partially synchronized contest data stays outside current scores; the cohort is marked provisional.</li>
      <li>Confirmed eligible absences count as zero. Unknown eligibility, pending results, and unavailable results stay missing.</li>
      <li>When maximum marks are unknown, cumulative marks can still use recorded marks. Percentage methods exclude that contest and the ranking is provisional.</li>
      <li>Students with equal exact scores share the same rank using standard competition ranking. For example, 1, 2, 2, 4.</li>
      <li>Historical movement uses the previous saved dataset under the same method, weights, batch, and selected contest IDs. Movement is unavailable when the selected contest set did not exist.</li>
    </ul></div></section>
    <section className="panel flow"><SectionTitle title="Worked example"/><div className="within prose"><p>For results of 85/100, 40/50, and 70/100, cumulative marks are <strong>195</strong>. Normalized overall performance is <strong>78%</strong>. Equal contest weight yields exactly <strong>235/3%</strong>, displayed as <strong>78.33%</strong>.</p></div></section>
  </>;
}

export function SettingsView({workspace,reload,mode,toggleTheme}:{workspace:Workspace;reload:()=>Promise<void>;mode:string;toggleTheme:()=>void}){
  const op=useOperation(reload);
  function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const fields=new FormData(event.currentTarget);
    const weights=Object.fromEntries(workspace.data.contests.flatMap(row=>{
      const weight=fields.get(`weight:${row.id}`);
      return typeof weight==='string'&&weight!==''?[[row.id,weight]]:[];
    }));
    void op.run(()=>requestMutation('settings',{scheduleMinutes:Number(fields.get('interval')??0),weights}));
  }
  return <><PageHeading title="Settings" subtitle="Manage appearance, contest weights, and synchronized access."/>
    <Notice message={op.message} error={op.error}/>
    <section className="panel"><SectionTitle title="Appearance"/><div className="within flex-row"><div><strong>Theme</strong><p className="muted">Current theme is {mode}.</p></div><Button onClick={toggleTheme}>Use {mode==='light'?'dark':'light'} mode</Button></div></section>
    {workspace.admin&&!workspace.cloud&&<form onSubmit={save} className="panel flow" key={JSON.stringify(workspace.settings)}>
      <SectionTitle title="Synchronization and contest weights" detail="Weights apply to the custom weighted ranking method."/>
      <div className="form within">{workspace.backgroundSync?<label>Synchronization interval in minutes<input name="interval" type="number" min="0" max="10080" defaultValue={workspace.settings.scheduleMinutes} required/><small>Set 0 for manual sync. Scheduled intervals must be at least 5 minutes.</small></label>:<p className="muted">Scheduled sync requires an authorized provider that supports unattended access.</p>}
      <div className="weights">{workspace.data.contests.map(contest=><label key={contest.id}>{contest.name}<input name={`weight:${contest.id}`} defaultValue={workspace.settings.weights[contest.id]??''} placeholder="1" inputMode="decimal" pattern="[0-9]{1,9}(\.[0-9]{1,6})?"/></label>)}</div><Button className="primary" disabled={op.busy}>Save settings</Button></div>
    </form>}
    {!workspace.local&&<section className="panel flow"><SectionTitle title="Session"/><div className="within"><Button onClick={()=>void op.run(()=>requestMutation('logout'))}>Sign out</Button></div></section>}
  </>;
}
