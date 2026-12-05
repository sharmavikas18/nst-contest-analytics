'use client';
import {useState,type FormEvent} from 'react';
import type {TrackedReview} from '../src/tracked';
import {PageHeading} from './workspace';
import {Button,SectionTitle} from './ui';

export function BoardReview({review}:{review:TrackedReview}){
  const [status,setStatus]=useState('');
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const field=new FormData(event.currentTarget).get('boards');
    setStatus('Saving…');
    try{
      const response=await fetch('/api/standings',{method:'POST',headers:{'Content-Type':'application/json'},body:String(field)});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error);
      setStatus(`Saved ${result.received} board reviews. ${result.readable} complete leaderboards available.`);
    }catch(error){setStatus(error instanceof Error?error.message:'Could not save leaderboard reviews.');}
  }
  return <><PageHeading title="Assignment leaderboard review" subtitle="Save published leaderboard rows in this private local workspace."/>
    <section className="panel"><SectionTitle title="Save reviewed leaderboards"/>
      <form onSubmit={save} className="within form"><label>Reviewed leaderboard JSON<textarea aria-label="Reviewed leaderboard JSON" name="boards" rows={4} required/></label><Button type="submit" className="primary">Save reviewed leaderboards</Button><p role="status">{status}</p></form>
    </section>
    <section className="panel flow"><SectionTitle title="Assignment catalog"/>
      <div className="row-list">{review.courses.flatMap(course=>course.contests.map(contest=><div key={contest.id}><a className="catalog-assignment" data-contest-id={contest.id} href={contest.url}>{contest.title}</a><span>{course.semester??course.name}</span></div>))}</div>
    </section></>;
}
