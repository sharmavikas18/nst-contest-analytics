import {describe,expect,it} from 'vitest';
import {resolveRecontests} from '../src/recontests.ts';
import {rankStandings,type Board} from '../src/standings.ts';
import type {TrackedReview} from '../src/tracked.ts';

const record=(id:string,title:string,date:string)=>({id,title,date,subject:'ADA',url:`https://my.newtonschool.co/course/ada/assignment/${id}`,coverage:'complete' as const,people:{}});
const original=record('original','ADA Contest 2','2026-10-16T00:00:00.000Z');
const retake=record('retake','ADA Re-Contest of Contest-2 Coding','2026-11-06T00:00:00.000Z');
const repeat=record('repeat','ADA ReContest-2','2026-11-07T00:00:00.000Z');
const unknown=record('unknown','ADA Re-Exam','2026-12-01T00:00:00.000Z');
const review:TrackedReview={checkedAt:unknown.date,people:[{id:'asmitha',name:'Asmitha'},{id:'jai',name:'Jai'}],courses:[{id:'s3',name:'Semester 3',semester:'3',subjects:['ADA'],contests:[original,retake,repeat,unknown]}]};
const board=(id:string,counts:Record<string,number|null>):Board=>({id,checkedAt:unknown.date,status:'complete',rows:Object.entries(counts).map(([id,solved],i)=>({id,name:id,rank:i+1,solved}))});

describe('re-contest solve totals',()=>{
  it('uses the highest result per student and retains the original if the retake was skipped',()=>{
    const rules=resolveRecontests(review);
    expect(rules.groups[0].retakes.map(item=>item.id)).toEqual(['retake','repeat']);
    expect(rules.ignored.map(item=>item.id)).toEqual(['unknown']);
    const results=rankStandings([
      board('retake',{asmitha:5,retakeOnly:4}),board('repeat',{asmitha:2,jai:null}),
      board('original',{asmitha:3,jai:5}),board('another',{asmitha:2,jai:0}),
      board('unknown',{jai:10}),
    ],'solved',rules);
    expect(results.map(row=>[row.id,row.solved,row.standing])).toEqual([['asmitha',7,1],['jai',5,2],['retakeonly',4,3]]);
  });
  it('leaves a numbered retake unresolved if two originals share the same contest number',()=>{
    const ambiguous={...review,courses:[{...review.courses[0],contests:[original,record('other','ADA Contest 2 Coding','2026-10-18T00:00:00.000Z'),retake]}]};
    expect(resolveRecontests(ambiguous).ignored.map(item=>item.id)).toEqual(['retake']);
  });
});
