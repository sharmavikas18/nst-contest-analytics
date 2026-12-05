'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { BarChart, Bar, CartesianGrid, LineChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import { Activity, CalendarDays, ChartNoAxesCombined, ChevronRight, ExternalLink, Medal, Search, Target, Trophy, Users } from 'lucide-react';
import { pastContestsUrl, type Contest, type Dataset, type Workspace } from '../src/model';
import { comparableRank, methods, percentage, rank, scoreGap, type Method, type RankingRow } from '../src/ranking';
import { Avatar, Button, displayDate, Empty, Modal, Movement, number, percent, Pill, SectionTitle, Select, signed, Stat } from './ui';
import { Explanation, mean, MethodSelect, optionsFor, snapshotRanks } from './leaderboard';
import { PageHeading } from './workspace';

const colors=['#487b61','#aa5d37','#577d9b','#79658b','#a47b20'];
type Point=Record<string,string|number|null>;
type Series={key:string;label:string};
function Plot({data,series,kind='line',reversed=false,domain}:{data:Point[];series:Series[];kind?:'line'|'bar';reversed?:boolean;domain?:[number|string,number|string]}){
  if(!data.length)return <Empty title="No chart data available"/>;
  const Chart=kind==='bar'?BarChart:LineChart;
  return <div className="plot"><ResponsiveContainer width="100%" height={254} minWidth={1}><Chart data={data} margin={{top:15,left:-15,right:18,bottom:6}}>
    <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="4 4"/>
    <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{fill:'var(--muted)',fontSize:11}} tickMargin={10} minTickGap={12}/>
    <YAxis reversed={reversed} domain={domain} tickLine={false} axisLine={false} tick={{fill:'var(--muted)',fontSize:11}}/>
    <Tooltip contentStyle={{background:'var(--panel)',border:'1px solid var(--line)',borderRadius:8,color:'var(--text)'}} itemStyle={{color:'var(--text)'}} labelStyle={{color:'var(--text)'}} formatter={value=>number(typeof value==='number'?value:null)}/>
    {series.length>1&&<Legend wrapperStyle={{fontSize:12,paddingTop:12}}/>}
    {series.map(({key,label},index)=>kind==='bar'?<Bar key={key} dataKey={key} name={label} fill={colors[index%colors.length]} radius={[4,4,0,0]} isAnimationActive={false} maxBarSize={64}/>:<Line key={key} type="linear" dataKey={key} name={label} stroke={colors[index%colors.length]} strokeWidth={2.3} dot={{r:3}} activeDot={{r:5}} connectNulls={false} isAnimationActive={false}/>)}
  </Chart></ResponsiveContainer></div>;
}
function ChartPanel({title,detail,data,series,kind,reversed,domain}:{title:string;detail?:string;data:Point[];series:Series[];kind?:'line'|'bar';reversed?:boolean;domain?:[number|string,number|string]}){
  return <section className="panel"><SectionTitle title={title} detail={detail}/><Plot data={data} series={series} kind={kind} reversed={reversed} domain={domain}/></section>;
}
function distribution(values:number[]){
  if(!values.length)return [];
  return [0,20,40,60,80].map(start=>({label:`${start}–${start===80?100:start+19}%`,count:values.filter(value=>value>=start&&(start===80?value<=100:value<start+20)).length}));
}
function contestStats(data:Dataset,contest:Contest){
  const results=data.results.filter(row=>row.contestId===contest.id);
  const scored=results.filter(row=>row.status==='scored').sort((a,b)=>Number(b.marks)-Number(a.marks)||(a.rank??Infinity)-(b.rank??Infinity));
  const values=scored.map(row=>Number(row.marks));
  const mid=Math.floor(values.length/2);
  return {results,scored,values,median:values.length?values.length%2?values[mid]:(values[mid-1]+values[mid])/2:null,highest:values[0]??null,average:mean(values)};
}
function currentRank(workspace:Workspace){return rank(workspace.data,optionsFor(workspace));}
function provisional(rows:RankingRow[]){return rows.some(row=>row.provisional);}
function InitialTag({row}:{row:RankingRow}){return <Link href={`/students/${encodeURIComponent(row.student.id)}`} className="student-cell"><Avatar id={row.student.id} name={row.student.name}/><span><strong>{row.student.name}</strong><small>{row.student.batch??row.student.id}</small></span></Link>;}

export function Overview({workspace}:{workspace:Workspace}){
  const {data}=workspace; const options=optionsFor(workspace);
  const rows=currentRank(workspace);const before=snapshotRanks(workspace,options);
  const contests=data.contests.filter(c=>c.state!=='cancelled').sort((a,b)=>a.date.localeCompare(b.date));
  const counts=new Map<string,number>();
  for(const result of data.results)if(result.status==='scored')counts.set(result.contestId,(counts.get(result.contestId)??0)+1);
  const improvements=rows.flatMap(row=>{
    const old=before.get(row.student.id);
    return old!=null&&row.rank!==null&&old>row.rank?[{row,change:old-row.rank}]:[];
  }).sort((a,b)=>b.change-a.change).slice(0,5);
  const last=workspace.jobs[0];
  if(!data.results.length)return <><PageHeading title="Overview" subtitle={workspace.connection.course?.name??'Newton School'} action={<Button asChild><a href={pastContestsUrl} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Open past contests</a></Button>}/><OfficialCatalog workspace={workspace}/></>;
  return <>
    <PageHeading title="Overview" subtitle="Course performance, contest activity, and data health." action={<Button asChild className="primary"><Link href="/leaderboard"><Trophy size={15}/> Global Leaderboard</Link></Button>}/>
    <div className="stats-grid">
      <Stat icon={Users} label="Total students" value={number(data.students.length)} note="Unique roster IDs"/>
      <Stat icon={Trophy} label="Total contests" value={number(contests.length)} note="Excluding cancelled contests"/>
      <Stat icon={Target} label="Available marks" value={number(contests.reduce((sum,row)=>sum+Number(row.max??0),0))} note="Total known contest maximums"/>
      <Stat icon={Activity} label="Class performance" value={percent(mean(rows.map(row=>row.overall)))} note="Mean overall percentage"/>
    </div>
    {provisional(rows)&&<div className="banner warning">Course standings are provisional because selected contest data is incomplete.</div>}
    <div className="split-grid">
      <ChartPanel title="Performance distribution" detail="Students by overall percentage." data={distribution(rows.flatMap(row=>row.overall===null?[]:[row.overall]))} series={[{key:'count',label:'Students'}]} kind="bar"/>
      <ChartPanel title="Contest participation" detail="Scored students per contest." data={contests.map(row=>({label:displayDate(row.date).replace(/ \d{4}$/,''),students:counts.get(row.id)??0}))} series={[{key:'students',label:'Students'}]}/>
      <section className="panel"><SectionTitle title="Top five students" detail="Cumulative marks." action={<Link className="text-link" href="/leaderboard">Standings <ChevronRight size={15}/></Link>}/>
        {rows.some(row=>row.rank!==null)?<div className="row-list">{rows.filter(row=>row.rank!==null).slice(0,5).map(row=><div key={row.student.id}><span className="list-rank">#{row.rank}</span><InitialTag row={row}/><strong className="row-value">{number(row.marks)}</strong></div>)}</div>:<Empty title="No ranked students"/>}</section>
      <section className="panel"><SectionTitle title="Recent contests" action={<Link href="/contests" className="text-link">All contests <ChevronRight size={15}/></Link>}/>
        {contests.length?<div className="row-list">{contests.slice(-5).reverse().map(contest=><div key={contest.id}><span className="stat-icon"><CalendarDays size={16}/></span><Link href={`/contests/${contest.id}`}><strong>{contest.name}</strong><small>{displayDate(contest.date)} · {contest.subject??'Subject unavailable'}</small></Link><Pill tone={contest.state==='complete'?'green':'amber'}>{contest.state}</Pill></div>)}</div>:<Empty title="No contests available"/>}</section>
      <section className="panel"><SectionTitle title="Biggest rank improvements" detail="Since the previous comparable results snapshot."/>
        {improvements.length?<div className="row-list">{improvements.map(({row,change})=><div key={row.student.id}><InitialTag row={row}/><Movement value={change}/></div>)}</div>:<Empty title="No recorded improvements">Changes appear when two comparable snapshots exist.</Empty>}</section>
      <section className="panel"><SectionTitle title="Synchronization health" action={<Link href="/sync" className="text-link">Sync activity <ChevronRight size={15}/></Link>}/>
        <div className="simple-details"><p><span>Last successful sync</span><strong>{displayDate(data.updatedAt)}</strong></p><p><span>Latest job</span><Pill tone={last?.status==='succeeded'?'green':'neutral'}>{last?.status??'No jobs'}</Pill></p><p><span>Incomplete contests</span><strong>{contests.filter(c=>c.state!=='complete').length}</strong></p></div></section>
    </div>
  </>;
}

function OfficialCatalog({workspace}:{workspace:Workspace}){
  const names=workspace.connection.contestNames??[];
  return <section className="panel"><SectionTitle title="Live course contests" detail="Information returned by your approved Newton School account."/>
    {names.length?<div className="row-list">{names.map(name=><div key={name}><strong>{name}</strong></div>)}</div>:<Empty title="No contest records are available in this dashboard"><a className="text-link" href={pastContestsUrl} target="_blank" rel="noreferrer">View the past contest catalog on Newton School <ExternalLink size={14}/></a></Empty>}
  </section>;
}

export function ContestExplorer({workspace,selected}:{workspace:Workspace;selected?:string}){
  const {data}=workspace; const [query,setQuery]=useState('');const [page,setPage]=useState(0);
  const contest=data.contests.find(row=>row.id===selected);
  const index=useMemo(()=>{
    const grouped=new Map<string,Dataset['results']>();
    for(const row of data.results){const items=grouped.get(row.contestId)??[];items.push(row);grouped.set(row.contestId,items);}
    return new Map(data.contests.map(row=>[row.id,contestStats({...data,results:grouped.get(row.id)??[]},row)]));
  },[data]);
  if(selected&&!contest)return <><PageHeading title="Contest unavailable" subtitle="This contest does not exist in the current workspace."/><Button asChild><Link href="/contests">Browse contests</Link></Button></>;
  if(contest){
    const stats=index.get(contest.id)!;const roster=new Map(data.students.map(student=>[student.id,student]));
    const group=[...stats.scored,...stats.results.filter(row=>row.status!=='scored')];
    return <>
      <PageHeading title={contest.name} subtitle={`${displayDate(contest.date)} · ${contest.subject??'Subject unavailable'}`} action={<><Button asChild><Link href="/contests"><ChevronRight size={15}/> All contests</Link></Button>{contest.source&&<Button asChild><a href={contest.source} target="_blank" rel="noreferrer"><ExternalLink size={15}/> Original source</a></Button>}</>}/>
      {contest.state!=='complete'&&<div className="banner warning">Contest status is {contest.state}. The contest is excluded from current scoring while incomplete or cancelled.</div>}
      <div className="stats-grid"><Stat icon={Target} label="Maximum marks" value={number(contest.max?Number(contest.max):null)} note="Contest score limit"/><Stat icon={Users} label="Participants" value={number(stats.scored.length)} note="Students with scored results"/><Stat icon={Activity} label="Average score" value={number(stats.average)} note={`Median ${number(stats.median)} marks`}/><Stat icon={Medal} label="Highest score" value={number(stats.highest)} note={`Source status · ${contest.state}`}/></div>
      <ChartPanel title="Score distribution" detail="Scored participants by contest percentage." data={distribution(stats.values.flatMap(value=>contest.max?[percentage(value,Number(contest.max))!]:[]))} series={[{key:'count',label:'Participants'}]} kind="bar"/>
      <section className="panel flow"><SectionTitle title="Contest leaderboard" detail="Marks contribute directly to cumulative ranking when this contest is included. Source rank is shown when available."/>
        {group.length?<><div className="table-scroll"><table><thead><tr><th>Source rank</th><th>Student</th><th>Marks</th><th>Percentage</th><th>Problems solved</th><th>Time</th><th>Status</th></tr></thead><tbody>{group.slice(page*20,page*20+20).map(row=><tr key={row.studentId}><td>{row.rank??'—'}</td><td><Link href={`/students/${encodeURIComponent(row.studentId)}`}>{roster.get(row.studentId)?.name??row.studentId}</Link></td><td>{row.marks??(row.status==='absent'?'0':'—')}</td><td>{row.marks&&contest.max?percent(percentage(Number(row.marks),Number(contest.max))):'—'}</td><td>{row.solved??'—'}</td><td>{row.seconds===undefined?'—':`${number(row.seconds/60)} min`}</td><td><Pill tone={row.status==='scored'?'green':'neutral'}>{row.submissionStatus??row.status.replaceAll('_',' ')}</Pill></td></tr>)}</tbody></table></div><div className="table-footer"><span>{group.length} result records</span><div><Button disabled={page===0} onClick={()=>setPage(page-1)}>Previous</Button><Button disabled={(page+1)*20>=group.length} onClick={()=>setPage(page+1)}>Next</Button></div></div></>:<Empty title="No contest results available"/>}
      </section>
    </>;
  }
  if(!data.contests.length)return <><PageHeading title="Contests" subtitle="Contest information from your connected course."/><OfficialCatalog workspace={workspace}/></>;
  const list=[...data.contests].filter(row=>`${row.name} ${row.subject??''}`.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>b.date.localeCompare(a.date));
  return <><PageHeading title="Contests" subtitle="Explore contest results, distribution, and contribution to the course leaderboard."/>
    <section className="panel"><SectionTitle title="Contest explorer" detail={`${list.length} contests found`}/><div className="toolbar"><label className="search"><Search size={16}/><input placeholder="Search contests…" aria-label="Search contests" value={query} onChange={event=>setQuery(event.target.value)}/></label></div>
    {list.length?<div className="table-scroll"><table><thead><tr><th>Contest</th><th>Date</th><th>Maximum</th><th>Participants</th><th>Average</th><th>Median</th><th>Highest</th><th>Status</th></tr></thead><tbody>{list.map(row=>{const stats=index.get(row.id)!;return <tr key={row.id}><td><Link className="text-link" href={`/contests/${row.id}`}>{row.name}</Link><small className="block muted">{row.subject??'—'}</small></td><td>{displayDate(row.date)}</td><td>{row.max??'—'}</td><td>{stats.scored.length}</td><td>{number(stats.average)}</td><td>{number(stats.median)}</td><td>{number(stats.highest)}</td><td><Pill tone={row.state==='complete'?'green':row.state==='cancelled'?'neutral':'amber'}>{row.state}</Pill></td></tr>;})}</tbody></table></div>:<Empty title="No contests found"/>}</section></>;
}
function StudentChoice({workspace,value,onChange,label}:{workspace:Workspace;value:string;onChange:(value:string)=>void;label:string}){
  const students=[...workspace.data.students].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
  return <Select aria-label={label} value={value} onChange={event=>onChange(event.target.value)}><option value="">{label}</option>{students.map(student=><option key={student.id} value={student.id}>{student.name} · {student.id}</option>)}</Select>;
}
export function StudentAnalytics({workspace,selected}:{workspace:Workspace;selected?:string}){
  const {data}=workspace;const [query,setQuery]=useState('');const [show,setShow]=useState(false);
  const options=optionsFor(workspace);
  const rows=currentRank(workspace);const row=rows.find(row=>row.student.id===selected);
  if(!row){
    const matches=rows.filter(item=>`${item.student.name} ${item.student.id}`.toLowerCase().includes(query.toLowerCase()));
    return <><PageHeading title="Student Analytics" subtitle={selected?'Student not found. Browse the course roster below.':'Choose a student to review contest performance and ranking history.'}/>
      <section className="panel"><SectionTitle title="Course roster"/><div className="toolbar"><label className="search"><Search size={16}/><input aria-label="Search roster" placeholder="Search roster…" value={query} onChange={event=>setQuery(event.target.value)}/></label></div>{matches.length?<div className="roster-grid">{matches.map(item=><InitialTag key={item.student.id} row={item}/>)}</div>:<Empty title="No students found"/>}</section></>;
  }
  const scored=row.trace.filter(line=>line.contribution!==null&&line.percentage!==null&&line.status==='scored');
  const ordered=[...scored].sort((a,b)=>b.percentage!-a.percentage!);
  const performance=row.trace.filter(line=>line.contest.state!=='cancelled').map(line=>{
    const cohort=workspace.data.results.filter(result=>result.contestId===line.contest.id&&result.status==='scored');
    return {label:displayDate(line.contest.date).replace(/ \d{4}$/,''),student:line.contribution===null?null:line.percentage,cohort:line.contest.max&&line.contest.state==='complete'?mean(cohort.map(result=>percentage(Number(result.marks),Number(line.contest.max)))):null};
  });
  let cumulative=0;
  const progress=row.trace.filter(line=>line.contest.state!=='cancelled').map(line=>({label:displayDate(line.contest.date).replace(/ \d{4}$/,''),marks:line.contribution===null?null:(cumulative+=line.marks??0)}));
  const history=[...workspace.history,workspace.data].flatMap(snapshot=>{
    const index=comparableRank(snapshot,options);
    const entry=index?.find(student=>student.student.id===row.student.id);
    return snapshot.capturedAt&&entry?[{label:displayDate(snapshot.capturedAt),rank:entry.rank}]:[];
  });
  const subjects=[...new Set(scored.flatMap(line=>line.contest.subject?[line.contest.subject]:[]))].map(subject=>({subject,average:mean(scored.filter(line=>line.contest.subject===subject).map(line=>line.percentage))})).sort((a,b)=>(b.average??0)-(a.average??0));
  return <><PageHeading title={row.student.name} subtitle={`${row.student.id}${row.student.batch?` · ${row.student.batch}`:''}`} action={<><Button asChild><Link href={`/compare/${row.student.id}`}>Compare student</Link></Button><Button className="primary" onClick={()=>setShow(true)}>How is this calculated?</Button></>}/>
    {row.provisional&&<div className="banner warning">Current overall rank is provisional.</div>}
    <div className="stats-grid"><Stat label="Overall rank" value={row.rank===null?'—':`#${row.rank}`} icon={Trophy} note="Cumulative marks"/><Stat label="Total marks" value={number(row.marks)} icon={Target} note={`${number(row.max)} known maximum marks`}/><Stat label="Average performance" value={percent(row.average)} icon={Activity} note="Mean contest percentage"/><Stat label="Participation" value={`${row.participated} / ${row.eligible}`} icon={CalendarDays} note="Scored / confirmed eligible"/></div>
    <div className="split-grid">
      <ChartPanel title="Contest performance" detail="Student percentage and class mean among scored results." data={performance} series={[{key:'student',label:row.student.name},{key:'cohort',label:'Class mean'}]} domain={[0,100]}/>
      <ChartPanel title="Cumulative marks" data={progress} series={[{key:'marks',label:'Cumulative marks'}]}/>
      <ChartPanel title="Rank progression" detail="Comparable historical snapshots under cumulative ranking." data={history.length>1?history:[]} series={[{key:'rank',label:'Rank'}]} reversed domain={[1,'dataMax']}/>
      <section className="panel"><SectionTitle title="Performance highlights"/><div className="simple-details"><p><span>Best contest</span><strong>{ordered.length?`${ordered[0].contest.name} · ${percent(ordered[0].percentage)}`:'—'}</strong></p><p><span>Lowest contest</span><strong>{ordered.length?`${ordered.at(-1)!.contest.name} · ${percent(ordered.at(-1)!.percentage)}`:'—'}</strong></p>{subjects.map(subject=><p key={subject.subject}><span>{subject.subject}</span><strong>{percent(subject.average)}</strong></p>)}</div></section>
    </div>
    <section className="panel flow"><SectionTitle title="Participation history"/><div className="table-scroll"><table><thead><tr><th>Contest</th><th>Date</th><th>Marks</th><th>Percentage</th><th>Rank</th><th>Status</th></tr></thead><tbody>{row.trace.map(line=><tr key={line.contest.id}><td><Link href={`/contests/${line.contest.id}`}>{line.contest.name}</Link></td><td>{displayDate(line.contest.date)}</td><td>{number(line.marks)} / {line.contest.max??'—'}</td><td>{percent(line.percentage)}</td><td>{line.rank??'—'}</td><td>{line.status.replaceAll('_',' ')}{line.reason&&<small className="block muted">{line.reason}</small>}</td></tr>)}</tbody></table></div></section>
    <Modal open={show} onOpenChange={setShow} title="How is this calculated?" description={row.student.name}><Explanation row={row} workspace={workspace} options={options}/></Modal>
  </>;
}

export function Compare({workspace,selected}:{workspace:Workspace;selected?:string}){
  const [method,setMethod]=useState<Method>('marks');
  const [choices,setChoices]=useState<string[]>([selected??'','']);
  const ids=[...new Set(choices.filter(Boolean))];
  const options=optionsFor(workspace,method);
  const ranking=rank(workspace.data,options);
  const marksRank=method==='marks'?ranking:currentRank(workspace);
  const chosen=ids.flatMap(id=>{const row=ranking.find(entry=>entry.student.id===id);return row?[row]:[];});
  const first=chosen[0];const opponents=chosen.slice(1);
  const running:Record<string,number>={};
  const progression=first?.trace.filter(line=>line.contest.state!=='cancelled').map(line=>{
    const point:Point={label:displayDate(line.contest.date).replace(/ \d{4}$/,'')};
    chosen.forEach(row=>{const key=row.student.id;const value=row.trace.find(item=>item.contest.id===line.contest.id)?.contribution??null;point[key]=value===null?null:(running[key]=(running[key]??0)+value);});
    return point;
  })??[];
  const chartNames=chosen.map(row=>({key:row.student.id,label:`${row.student.name} (${row.student.id})`}));
  return <><PageHeading title="Compare Students" subtitle="See exactly which contests account for the gap between students."/>
    <section className="panel"><SectionTitle title="Build a comparison" detail="Choose a baseline student and up to four peers."/>
      <div className="comparison-inputs">{choices.map((value,i)=><div key={i}><StudentChoice workspace={workspace} value={value} onChange={value=>setChoices(choices.map((item,index)=>index===i?value:item))} label={i===0?'Select baseline student':`Select student ${i+1}`}/>{i>1&&<Button onClick={()=>setChoices(choices.filter((_,index)=>index!==i))}>Remove</Button>}</div>)}<MethodSelect method={method} setMethod={setMethod}/>{choices.length<5&&<Button onClick={()=>setChoices([...choices,''])}>Add student</Button>}</div></section>
    {opponents.length?<><div className="flow"><ChartPanel title={method==='marks'?'Cumulative marks progression':'Cumulative ranking contribution'} detail="Chronological sum of the selected method’s final-score contributions." data={progression} series={chartNames}/></div>
      {opponents.map(other=>{
        const gap=scoreGap(first,other);const markLeft=marksRank.find(row=>row.student.id===first.student.id);const markRight=marksRank.find(row=>row.student.id===other.student.id);
        const marks=markLeft&&markRight?scoreGap(markLeft,markRight):null;
        const unit=method==='marks'?'marks':'percentage points';
        const lead=gap===null?'A ranking gap is unavailable.':gap.gap===0?'The students are tied under this method.':`${gap.gap>0?first.student.name:other.student.name} is ahead by ${number(Math.abs(gap.gap))} ${unit} (exact ${gap.exact.replace(/^-/,'')}).`;
        const chart=first.trace.filter(line=>line.contest.state!=='cancelled').map(line=>({label:displayDate(line.contest.date).replace(/ \d{4}$/,''),left:line.contribution===null||line.status!=='scored'?null:line.percentage,right:other.trace.find(right=>right.contest.id===line.contest.id&&right.contribution!==null&&right.status==='scored')?.percentage??null}));
        return <div key={other.student.id} className="compare-pair flow">
          <ChartPanel title="Head-to-head contest performance" detail="Observed contest percentages for both students." data={chart} series={[{key:'left',label:first.student.name},{key:'right',label:other.student.name}]} kind="bar" domain={[0,100]}/>
          <section className="panel"><SectionTitle title={`${first.student.name} vs ${other.student.name}`} detail={lead}/>
            {(first.provisional||other.provisional)&&<div className="banner warning within">The comparison is provisional.</div>}
            <div className="comparison-metrics"><div><span>Rank difference</span><strong>{first.rank!==null&&other.rank!==null?number(Math.abs(first.rank-other.rank)):'—'}</strong></div><div><span>Marks gap</span><strong title={marks?.exact}>{signed(marks?.gap)}</strong></div><div><span>Overall % gap</span><strong>{first.overall!==null&&other.overall!==null?`${signed(first.overall-other.overall)} pp`:'—'}</strong></div><div><span>Participation gap</span><strong>{signed(first.participated-other.participated)}</strong></div></div>
            <div className="table-scroll"><table><thead><tr><th>Contest</th><th>{first.student.name}</th><th>{other.student.name}</th><th>Baseline advantage</th></tr></thead><tbody>{first.trace.filter(line=>line.contest.state!=='cancelled').map(line=>{
              const peer=other.trace.find(item=>item.contest.id===line.contest.id);
              const term=gap?.terms.find(term=>term.contest.id===line.contest.id);
              return <tr key={line.contest.id}><td>{line.contest.name}</td><td>{number(line.marks)} / {line.contest.max??'—'}<small className="block muted">{line.status.replaceAll('_',' ')}</small></td><td>{number(peer?.marks)} / {line.contest.max??'—'}<small className="block muted">{peer?.status.replaceAll('_',' ')}</small></td><td title={term?.exact??undefined}>{signed(term?.gap)}{term?.gap? <small className="block muted">Favours {term.gap>0?first.student.name:other.student.name}</small>:null}</td></tr>;
            })}</tbody></table></div>
            {gap&&<div className="calculation within"><h3>Exact reconciliation</h3><code>{gap.terms.flatMap(term=>term.exact===null?[]:[`(${term.exact})`]).join(' + ')} = {gap.exact} {unit}</code></div>}
          </section>
        </div>;
      })}</>:<Empty title="Select at least two different students">Their score gap and contest-by-contest contributions will appear here.</Empty>}
  </>;
}
