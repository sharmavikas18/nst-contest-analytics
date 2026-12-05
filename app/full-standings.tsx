'use client';
import Link from 'next/link';
import {useEffect,useMemo,useState} from 'react';
import {CheckCheck, ChevronLeft, ChevronRight, Search, Users, ListChecks, Trophy, X} from 'lucide-react';
import {filteredContests,rankStandings,standingsMethods,type Board,type StandingsMethod} from '../src/standings';
import {resolveRecontests} from '../src/recontests';
import {type TrackedReview,proximity} from '../src/tracked';
import {Avatar,Button,displayDate,Empty,number,Pill,SectionTitle,Select,Stat} from './ui';
import {PageHeading} from './workspace';

type View='leaderboard'|'compare'|'students'|'contests';
const score=(n:number|null|undefined)=>n==null?'—':new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}).format(n);
function useBoards(supplied?:Board[]){
  const [boards,setBoards]=useState<Board[]|null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    if(supplied)return;
    let cancelled=false;
    async function load(){
      try{
        const response=await fetch('/api/standings',{cache:'no-store'});
        if(!response.ok)throw new Error('Could not load the reviewed standings.');
        const payload=await response.json() as {boards:Board[]};
        if(!cancelled){setBoards(payload.boards);setError('');}
      }catch(error){if(!cancelled){setBoards(null);setError(error instanceof Error?error.message:'Could not load the reviewed standings.');}}
    }
    void load();const timer=setInterval(()=>void load(),20000);
    return()=>{cancelled=true;clearInterval(timer);};
  },[supplied]);
  return supplied?{boards:supplied,error:''}:{boards,error};
}

export function FullStandings({review,view,selected,suppliedBoards,personal=false}:{review:TrackedReview;view:View;selected?:string;suppliedBoards?:Board[];personal?:boolean}){
  const {boards,error}=useBoards(suppliedBoards);
  const [course,setCourse]=useState('');
  const [subject,setSubject]=useState('');
  const [method,setMethod]=useState<StandingsMethod>(personal?'solved':'percentile');
  const activeMethod=view==='leaderboard'?'solved':method;
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(0);
  const [reference,setReference]=useState(selected??review.people[0].id);
  const [peers,setPeers]=useState(review.people.slice(1).map(person=>person.id));
  const [peerSearch,setPeerSearch]=useState('');
  const [within,setWithin]=useState(5);
  const [retakeStudent,setRetakeStudent]=useState(review.people[0].id);
  const [onlyShared,setOnlyShared]=useState(true);
  const at=review.courses.find(item=>item.id===course);
  const subjects=[...new Set((at?[at]:review.courses).flatMap(item=>[...item.subjects,...item.contests.flatMap(c=>c.subject?[c.subject]:[])]))].sort();
  const contests=useMemo(()=>filteredContests(review,course,subject).sort((a,b)=>b.date.localeCompare(a.date)),[review,course,subject]);
  const boardIndex=useMemo(()=>new Map(boards?.map(board=>[board.id,board])),[boards]);
  const selectedBoards=useMemo(()=>contests.flatMap(contest=>{const board=boardIndex.get(contest.id);return board?[board]:[];}),[boardIndex,contests]);
  const complete=selectedBoards.filter(board=>board.status==='complete').length;
  const recontests=useMemo(()=>resolveRecontests(review),[review]);
  const standings=useMemo(()=>rankStandings(selectedBoards,activeMethod,recontests),[selectedBoards,activeMethod,recontests]);
  const people=useMemo(()=>rankStandings(boards??[],'played').sort((a,b)=>a.name.localeCompare(b.name)),[boards]);
  const identity=(id:string)=>review.people.find(person=>person.id===id)??people.find(person=>person.id===id);
  const pinned=review.people.map(person=>({person,result:standings.find(row=>row.id===person.id)}));
  const filtered=standings.filter(row=>`${identity(row.id)?.name??row.name} ${row.id}`.toLowerCase().includes(search.trim().toLowerCase()));
  const pageCount=Math.max(1,Math.ceil(filtered.length/25));
  const index=Math.min(pageCount-1,page);
  const show=filtered.slice(index*25,index*25+25);
  const matchup=peers.filter(id=>id!==reference);
  const visibleIds=view==='students'?[reference]:[reference,...matchup];
  const comparisonData=contests.flatMap(contest=>{
    const board=boardIndex.get(contest.id);
    if(board?.status!=='complete')return [];
    const people=Object.fromEntries(board.rows.filter(row=>visibleIds.includes(row.id.toLowerCase())).map(row=>[row.id.toLowerCase(),{rank:row.rank,solved:row.solved}]));
    return [{...contest,people}];
  });
  const rowsByContest=comparisonData.filter(contest=>view==='students'?contest.people[reference]:!onlyShared||contest.people[reference]&&matchup.some(id=>contest.people[id]));
  const scopedIds=new Set(contests.map(contest=>contest.id));
  const scopedRecontests=recontests.groups.filter(group=>scopedIds.has(group.original.id));
  const unresolved=recontests.ignored.filter(contest=>scopedIds.has(contest.id));
  function attempt(id:string){
    const board=boardIndex.get(id);
    return board?.status==='complete'?(board.rows.find(row=>row.id===retakeStudent)?.solved??null):null;
  }
  const selectedContest=contests.find(contest=>contest.id===selected);
  const chosenBoard=selectedContest&&boardIndex.get(selectedContest.id);
  const title=personal?'My Standings':view==='compare'?'Compare Students':view==='students'?'Student Analytics':view==='contests'?'Assignment Contests':'Global Leaderboard';
  const scope=at?.semester??at?.name??'All semesters';
  const resetPage=()=>setPage(0);

  return <>
    <PageHeading title={title} subtitle={personal?'Your published assignment contest results.':view==='leaderboard'?'Students ranked by total questions solved in the selected assignment contests.':view==='compare'?'Compare any students using the same semester, subject, and contest standings.':view==='students'?'Inspect an individual student’s contest-by-contest results.':'Open individual contest results and inspect the original portal standings.'} action={<Pill tone="green">Newton School · assignment contests</Pill>}/>
    <section className="panel" aria-label="Leaderboard selections">
      <div className="tracked-filters">
        <label>Semester / course<Select aria-label="Semester or course" value={course} onChange={event=>{setCourse(event.target.value);setSubject('');resetPage();}}>
          <option value="">Overall · all semesters</option>{review.courses.map(item=><option key={item.id} value={item.id}>{item.semester??item.name}</option>)}
        </Select></label>
        <label>Subject<Select aria-label="Subject" value={subject} onChange={event=>{setSubject(event.target.value);resetPage();}}><option value="">All subjects</option>{subjects.map(item=><option key={item}>{item}</option>)}</Select></label>
        {(view==='compare'||view==='students')&&<label>Ranking method<Select aria-label="Ranking method" value={method} onChange={event=>{setMethod(event.target.value as StandingsMethod);resetPage();}}>{Object.entries(standingsMethods).map(([id,label])=><option key={id} value={id}>{label}</option>)}</Select></label>}
        {view==='leaderboard'&&<label>Find a student<span className="search"><Search size={15}/><input value={search} placeholder="Name or username" aria-label="Find a student" onChange={event=>{setSearch(event.target.value);resetPage();}}/></span></label>}
      </div>
    </section>
    {error&&<div className="banner error flow" role="alert">{error}</div>}
    {!boards&&!error&&<p className="within flow" role="status">Loading published standings…</p>}
    {boards&&<>
      <div className="stats-grid flow">
        <Stat icon={Users} label="Students with published ranks" value={number(standings.length)} note={scope}/>
        <Stat icon={ListChecks} label="Verified leaderboards" value={`${complete} / ${contests.length}`} note={subject||'All subjects in this selection'}/>
        <Stat icon={Trophy} label="Ranking method" value={view==='contests'?'Portal rank':activeMethod==='percentile'?'Percentile':activeMethod==='solved'?'Questions solved':activeMethod==='rank'?'Average rank':activeMethod==='topTen'?'Top 10':'Participation'} note="Based on reviewed assignment contests"/>
        <Stat icon={CheckCheck} label="Latest reviewed contest" value={complete?displayDate(contests.find(contest=>boardIndex.get(contest.id)?.status==='complete')?.date??''): '—'} note="Contest date"/>
      </div>
      {view==='leaderboard'&&<>
        <div className="tracked-peers">{pinned.map(({person,result})=><section key={person.id} className="panel peer-card">
          <div className="peer-title"><Avatar id={person.id} name={person.name}/><Link href={`/students/${person.id}`}><strong>{person.name}</strong></Link></div>
          <div className="peer-value">{result?.standing==null?'—':`#${result.standing}`}</div>
          <div className="muted">{result?`${score(result.solved)} solved · ${result.played} contests`:'No published result in this scope'}</div>
        </section>)}</div>
        <section className="panel flow"><SectionTitle title={`${scope} standings`} detail={`Total questions solved · ${filtered.length} ${filtered.length===1?'student':'students'}`}/>
          <p className="tracked-note">The highest total ranks first. A matched original and re-contest count once per student, using their highest recorded solve count. Equal totals share a rank.</p>
          {show.length?<div className="table-scroll"><table className="tracked-table scoreboard"><thead><tr><th>Standing</th><th>Student</th><th scope="col" aria-sort="descending">Total solved</th><th>Contests</th><th>Average portal rank</th><th>Average percentile</th><th>Top 10</th></tr></thead>
            <tbody>{show.map(row=><tr key={row.id}><td><strong>{row.standing==null?'—':`#${row.standing}`}</strong></td><td><Link className="student-cell" href={`/students/${row.id}`}><Avatar id={row.id} name={row.name}/><span><strong>{identity(row.id)?.name??row.name}</strong><small>{row.id}</small></span></Link></td><td><strong>{score(row.solved)}</strong></td><td>{row.played}</td><td>{score(row.rank)}</td><td>{score(row.percentile)}%</td><td>{row.topTen}</td></tr>)}</tbody>
          </table></div>:<Empty title="No standings in this selection">Try another semester, subject, or student name.</Empty>}
          {pageCount>1&&<div className="table-footer"><span>Page {index+1} of {pageCount}</span><div><Button aria-label="Previous page" disabled={index===0} onClick={()=>setPage(index-1)}><ChevronLeft size={16}/></Button><Button aria-label="Next page" disabled={index+1>=pageCount} onClick={()=>setPage(index+1)}><ChevronRight size={16}/></Button></div></div>}
        </section>
        {!!(scopedRecontests.length||unresolved.length)&&<details className="panel flow"><summary className="within flow"><strong>Originals and re-contests</strong> · {scopedRecontests.length} matched groups</summary>
          <div className="tracked-filters"><label>Student for attempt breakdown<Select aria-label="Student for attempt breakdown" value={retakeStudent} onChange={event=>setRetakeStudent(event.target.value)}>
            {people.map(person=><option key={person.id} value={person.id}>{identity(person.id)?.name??person.name}</option>)}
          </Select></label></div>
          <div className="table-scroll"><table><thead><tr><th>Original assignment</th><th>Original solved</th><th>Re-contest solved</th><th>Counted</th></tr></thead><tbody>{scopedRecontests.map(group=>{
            const original=attempt(group.original.id);
            const results=group.retakes.map(retake=>({retake,solved:attempt(retake.id)}));
            const measured=[original,...results.map(result=>result.solved)].filter(value=>value!==null);
            return <tr key={group.original.id}><td><Link href={`/contests/${group.original.id}`}>{group.original.title}</Link></td><td>{score(original)}</td><td>{results.map(({retake,solved})=><div key={retake.id}><Link href={`/contests/${retake.id}`}>{retake.title}</Link> · {solved===null?'No recorded result':score(solved)}</div>)}</td><td><strong>{measured.length?Math.max(...measured):'—'}</strong></td></tr>;
          })}</tbody></table></div>
          {!!unresolved.length&&<p className="tracked-note flow">{unresolved.length} re-exam or re-test entries need a confirmed original before their solve counts can be included.</p>}
        </details>}
      </>}
      {(view==='compare'||view==='students')&&<>
        {!personal&&<section className="panel"><SectionTitle title={view==='students'?'Select a student':'Choose your comparison group'} detail="Select any student with a published result. The four tracked students are preselected for comparisons."/>
          <div className="tracked-filters"><label>{view==='students'?'Student':'Reference student'}<Select aria-label={view==='students'?'Student':'Reference student'} value={reference} onChange={event=>setReference(event.target.value)}>{people.map(person=><option value={person.id} key={person.id}>{identity(person.id)?.name??person.name} · {person.id}</option>)}</Select></label>
          {view==='compare'&&<><label>Add students<input aria-label="Find students to compare" placeholder="Search name or username" value={peerSearch} onChange={event=>setPeerSearch(event.target.value)}/></label>
            <label>Near means<Select aria-label="Rank distance threshold" value={within} onChange={event=>setWithin(Number(event.target.value))}>{[3,5,10].map(value=><option key={value} value={value}>Within {value} ranks</option>)}</Select></label></>}</div>
          {view==='compare'&&<><div className="tracked-people">{matchup.map(id=><Button key={id} aria-label={`Remove ${identity(id)?.name??id}`} onClick={()=>setPeers(old=>old.filter(item=>item!==id))}>{identity(id)?.name??id} <X size={13}/></Button>)}</div>
            {peerSearch.trim()&&<div className="tracked-people">{people.filter(person=>!visibleIds.includes(person.id)&&`${identity(person.id)?.name??person.name} ${person.id}`.toLowerCase().includes(peerSearch.trim().toLowerCase())).slice(0,12).map(person=><Button key={person.id} onClick={()=>{setPeers(old=>[...old,person.id]);setPeerSearch('');}}>Add {identity(person.id)?.name??person.name}</Button>)}</div>}</>}
        </section>}
        <div className="tracked-peers flow">{visibleIds.map(id=>{const row=standings.find(row=>row.id===id);const stats=id===reference?null:proximity(comparisonData,reference,id,within);return <section className="panel peer-card" key={id}>
          <div className="peer-title"><Avatar id={id} name={identity(id)?.name??id}/><strong>{identity(id)?.name??id}</strong>{id===reference&&<Pill tone="violet">{personal?'You':'Reference'}</Pill>}</div>
          <div className="peer-value">{row?.standing==null?'—':`#${row.standing}`}</div>
          <div className="muted">{row?`${row.played} contests · ${score(row.solved)} solved`:'No ranked result in this scope'}</div>
          {stats&&<dl className="peer-details"><div><dt>Within {within} ranks</dt><dd>{stats.close} / {stats.shared}</dd></div><div><dt>Median gap</dt><dd>{score(stats.median)}</dd></div><div><dt>Ahead</dt><dd>{stats.ahead}</dd></div><div><dt>Behind</dt><dd>{stats.behind}</dd></div></dl>}
        </section>;})}</div>
        <section className="panel flow"><SectionTitle title="Contest-by-contest ranks" detail="Rank gaps compare students on the same leaderboard." action={view==='compare'?<label className="check-label"><input type="checkbox" checked={onlyShared} onChange={e=>setOnlyShared(e.target.checked)}/>Shared contests only</label>:undefined}/>
          {rowsByContest.length?<div className="table-scroll"><table className="tracked-table"><thead><tr><th>Contest</th>{visibleIds.map(id=><th key={id}>{identity(id)?.name??id}</th>)}</tr></thead><tbody>{rowsByContest.map(contest=><tr key={contest.id}>
          <td><Link href={`/contests/${contest.id}`}>{contest.title}</Link><small>{contest.subject} · {displayDate(contest.date)}</small></td>
          {visibleIds.map(id=>{const row=contest.people[id],base=contest.people[reference];const gap=row&&base&&id!==reference?row.rank-base.rank:null;return <td key={id}>{row?<><strong>#{row.rank}</strong>{row.solved!==null&&<small>{row.solved} solved</small>}{gap!==null&&<small className={Math.abs(gap)<=within?'rank-near':''}>{gap===0?'Same rank':`${Math.abs(gap)} ${gap<0?'ahead':'behind'}`}</small>}</>:<span className="muted">—</span>}</td>;})}
          </tr>)}</tbody></table></div>:<Empty title="No comparable ranks in this selection"/>}
        </section>
      </>}
      {view==='contests'&&<section className="panel"><SectionTitle title={selectedContest?.title??'Reviewed contest boards'} detail={selectedContest?.subject??scope} action={selectedContest?<Button asChild><a href={selectedContest.url} target="_blank" rel="noreferrer">Open in Newton School</a></Button>:undefined}/>
        {selectedContest?(chosenBoard?.status==='complete'?<div className="table-scroll"><table><thead><tr><th>Portal rank</th><th>Student</th><th>Questions solved</th></tr></thead><tbody>{chosenBoard.rows.map(row=><tr key={row.id}><td>#{row.rank}</td><td><Link href={`/students/${row.id}`}>{identity(row.id)?.name??row.name}</Link></td><td>{score(row.solved)}</td></tr>)}</tbody></table></div>:<Empty title="The complete leaderboard is unavailable"/>):
          <div className="row-list">{contests.map(contest=><div key={contest.id}><Link href={`/contests/${contest.id}`}><strong>{contest.title}</strong><small>{contest.subject} · {displayDate(contest.date)}</small></Link><Pill tone={boardIndex.get(contest.id)?.status==='complete'?'green':'amber'}>{boardIndex.get(contest.id)?.status??'unreviewed'}</Pill></div>)}</div>}
      </section>}
    </>}
  </>;
}
