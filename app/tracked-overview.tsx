'use client';

import { useState } from 'react';
import { BookOpen, Crosshair, ExternalLink, ListChecks, Users } from 'lucide-react';
import { proximity, type TrackedContest, type TrackedReview } from '../src/tracked';
import { Avatar, displayDate, displayTime, Empty, Pill, SectionTitle, Select, Stat, number } from './ui';
import { PageHeading } from './workspace';

function contestLink(contest:TrackedContest){
  return contest.coverage==='matched'||contest.coverage==='complete'?new URL(contest.url.replace(/\/$/,'')+'/leader-board').href:contest.url;
}
export function TrackedOverview({review}:{review:TrackedReview}){
  const [courseId,setCourseId]=useState('');
  const [subject,setSubject]=useState('');
  const [reference,setReference]=useState(review.people[0].id);
  const [shown,setShown]=useState(review.people.map(person=>person.id));
  const [within,setWithin]=useState(5);
  const [common,setCommon]=useState(false);
  const course=review.courses.find(item=>item.id===courseId);
  const scopes=course?[course]:review.courses;
  const subjects=[...new Set(scopes.flatMap(item=>[...item.subjects,...item.contests.flatMap(contest=>contest.subject?[contest.subject]:[])]))].sort();
  const contests=scopes.flatMap(item=>item.contests.filter(contest=>!subject||contest.subject===subject).map(contest=>({...contest,semester:item.semester??item.name}))).sort((a,b)=>b.date.localeCompare(a.date));
  const names=review.people.filter(person=>person.id===reference||shown.includes(person.id));
  const base=review.people.find(person=>person.id===reference)!;
  const peers=names.filter(person=>person.id!==reference);
  const checked=contests.filter(contest=>['matched','complete'].includes(contest.coverage)).length;
  const rankCount=contests.filter(contest=>contest.people[reference]).length;
  const comparable=contests.filter(contest=>contest.people[reference]&&peers.some(person=>contest.people[person.id])).length;
  const visible=common?contests.filter(contest=>contest.people[reference]&&peers.some(person=>contest.people[person.id])):contests;
  return <>
    <PageHeading title={course?course.semester??course.name:'Overall contest dashboard'} subtitle={`Assignment contest performance for ${base.name} and the selected students.`} action={<Pill tone="green">Newton School standings</Pill>}/>
    <section className="panel" aria-label="Comparison selections">
      <div className="tracked-filters">
        <label>Course / semester<Select aria-label="Course or semester" value={courseId} onChange={event=>{setCourseId(event.target.value);setSubject('');}}><option value="">Overall · all courses</option>{review.courses.map(item=><option key={item.id} value={item.id}>{item.semester??item.name}</option>)}</Select></label>
        <label>Subject<Select aria-label="Subject" value={subject} onChange={event=>setSubject(event.target.value)}><option value="">All subjects</option>{subjects.map(name=><option key={name}>{name}</option>)}</Select></label>
        <label>Compare with<Select aria-label="Reference student" value={reference} onChange={event=>setReference(event.target.value)}>{review.people.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</Select></label>
        <label>Near means<Select aria-label="Rank distance threshold" value={within} onChange={event=>setWithin(Number(event.target.value))}>{[3,5,10].map(value=><option key={value} value={value}>Within {value} ranks</option>)}</Select></label>
      </div>
      <div className="tracked-people" role="group" aria-label="Students shown">{review.people.map(person=><label key={person.id} className={shown.includes(person.id)||person.id===reference?'tracked-person enabled':'tracked-person'}><input type="checkbox" checked={person.id===reference||shown.includes(person.id)} disabled={person.id===reference} onChange={event=>setShown(old=>event.target.checked?[...old,person.id]:old.filter(id=>id!==person.id))}/><span>{person.name}</span>{person.id===reference&&<Pill tone="violet">Reference</Pill>}</label>)}</div>
    </section>
    <div className="stats-grid flow">
      <Stat label="Assignment contests" value={number(contests.length)} note={course?.semester??'In the selected scope'} icon={BookOpen}/>
      <Stat label="Readable leaderboards" value={`${checked} / ${contests.length}`} note="Checked for the selected group" icon={ListChecks}/>
      <Stat label={`${base.name.split(' ')[0]}’s ranked contests`} value={number(rankCount)} note="Source rank found" icon={Crosshair}/>
      <Stat label="Shared contests" value={number(comparable)} note="Reference and at least one selected peer" icon={Users}/>
    </div>
    {!!peers.length&&<div className="tracked-peers">{peers.map(person=>{
      const metric=proximity(contests,reference,person.id,within);
      return <section className="panel peer-card" key={person.id}>
        <div className="peer-title"><Avatar name={person.name} id={person.id}/><strong>{person.name}</strong></div>
        <div className="peer-value">{metric.shared?`${metric.close} / ${metric.shared}`:'—'}</div>
        <div className="muted">Shared contests within {within} ranks</div>
        {metric.shared>0&&<dl className="peer-details"><div><dt>Median gap</dt><dd>{metric.median}</dd></div><div><dt>Ahead</dt><dd>{metric.ahead}</dd></div><div><dt>Behind</dt><dd>{metric.behind}</dd></div>{metric.tied>0&&<div><dt>Tied</dt><dd>{metric.tied}</dd></div>}</dl>}
      </section>;
    })}</div>}
    <section className="panel flow">
      <SectionTitle title="Contest-by-contest standings" detail={`Portal ranks and questions solved · Checked ${displayDate(review.checkedAt)} at ${displayTime(review.checkedAt)} IST.`}
        action={<label className="check-label tracked-shared"><input type="checkbox" checked={common} onChange={event=>setCommon(event.target.checked)}/>Shared contests only</label>}/>
      <div className="tracked-note">Rank gaps use contests where both students appear on the same leaderboard. A missing entry is left unscored.</div>
      {visible.length?<div className="table-scroll"><table className="tracked-table"><thead><tr><th>Contest</th>{names.map(person=><th key={person.id}>{person.name}</th>)}<th>Coverage</th></tr></thead><tbody>{visible.map(contest=><tr key={contest.id}>
        <td><a href={contestLink(contest)} target="_blank" rel="noreferrer">{contest.title} <ExternalLink size={12} aria-hidden/></a><small>{[contest.semester,contest.subject,displayDate(contest.date)].filter(Boolean).join(' · ')}</small></td>
        {names.map(person=>{
          const entry=contest.people[person.id],baseline=contest.people[reference];
          const gap=entry&&baseline&&person.id!==reference?entry.rank-baseline.rank:null;
          return <td key={person.id}>{entry?<><strong>#{entry.rank}</strong>{entry.solved!==null&&<small>{entry.solved} solved</small>}{gap!==null&&<small className={Math.abs(gap)<=within?'rank-near':''}>{gap===0?'Same rank':`${Math.abs(gap)} ${gap<0?'ahead':'behind'}`}</small>}</>:<span className="muted">—</span>}</td>;
        })}
        <td><Pill tone={contest.coverage==='complete'||contest.coverage==='matched'?'green':'amber'}>{contest.coverage==='complete'?'All pages':contest.coverage==='matched'?'All four found':contest.coverage==='partial'?'Partial':'Unavailable'}</Pill></td>
      </tr>)}</tbody></table></div>:<Empty title="No assignment contests in this selection">Choose another course, subject, or coverage filter.</Empty>}
    </section>
  </>;
}
