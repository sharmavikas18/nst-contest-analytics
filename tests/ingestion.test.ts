import { describe, expect, it } from 'vitest';
import { empty, type Import } from '../src/model.ts';
import { ingestFile, merge, synchronize, type DataSource } from '../src/ingestion.ts';
const now='2026-01-10T00:00:00.000Z';
const base:Import={students:[{id:'a',name:'A'},{id:'b',name:'A'}],contests:[{id:'c',name:'Contest',date:'2026-01-01',max:'20',state:'complete'}],results:[{studentId:'a',contestId:'c',marks:'19',status:'scored'}]};
describe('authorized ingestion',()=>{
  it('deduplicates exact rows, rejects conflicts, and updates corrected scores',()=>{
    const previous=merge(empty(),{...base,contests:[base.contests[0],base.contests[0]],results:[base.results[0],base.results[0]]},now);
    const correction={...base,results:[{...base.results[0],marks:'20'}]};
    expect(previous.contests).toHaveLength(1);
    expect(previous.results).toHaveLength(1);
    expect(merge(previous,correction,now).results[0].marks).toBe('20');
    expect(previous.results[0].marks).toBe('19');
    expect(()=>merge(previous,{...base,results:[...base.results,{...base.results[0],marks:'18'}]},now)).toThrow('Conflicting duplicate result');
    expect(()=>merge(previous,{...base,contests:[...base.contests,{...base.contests[0],max:'50'}]},now)).toThrow('Conflicting duplicate contest');
  });
  it('parses quoted and multiline CSV and validates JSON',()=>{
    const text='student_id,student_name,contest_id,contest_name,contest_date,contest_state,status,eligible,marks,maximum_marks\r\na,"A, Student",c,"Contest ""One""",2026-01-01,complete,scored,true,17,20';
    expect(ingestFile('csv',text)).toMatchObject({students:[{name:'A, Student'}],contests:[{name:'Contest "One"'}],results:[{marks:'17'}]});
    expect(ingestFile('json',JSON.stringify(base))).toMatchObject(base);
    expect(()=>ingestFile('csv','student_id,x')).toThrow('CSV headers');
  });
  it('rejects unjustified absence, invalid reference, wrong course, and above-maximum score',()=>{
    expect(()=>merge(empty(),{...base,courseId:'other'},now)).toThrow('different course');
    expect(()=>merge(empty(),{...base,results:[{...base.results[0],marks:'21'}]},now)).toThrow('exceed maximum');
    expect(()=>merge(empty(),{...base,results:[{studentId:'missing',contestId:'c',status:'absent',eligible:true}]},now)).toThrow('unknown student');
    expect(()=>merge(empty(),{...base,results:[{studentId:'a',contestId:'c',status:'absent'}]},now)).toThrow('Confirm eligibility');
  });
  it('paginates discovery and results, then passes a checkpoint to the next run',async()=>{
    const calls:string[]=[];
    const source:DataSource={
      contests:async({cursor})=>cursor?{items:[],checkpoint:'v2'}:{items:base.contests,next:'page2'},
      results:async({cursor})=>{calls.push(cursor??'first');return cursor?{items:[]}:{items:[{student:base.students[0],result:base.results[0]}],next:'row2'};},
    };
    const result=await synchronize(empty(),source,now);
    expect(calls).toEqual(['first','row2']);
    expect(result.data.cursor).toBe('v2');
    expect(result.data.results).toHaveLength(1);
    await synchronize(result.data,{...source,contests:async({since})=>{expect(since).toBe('v2');return {items:[]};}},now);
  });
  it('discards incomplete result pages, preserves history, and does not advance a failed checkpoint',async()=>{
    const current={...merge(empty(),base,now),cursor:'v1'};
    const source:DataSource={
      contests:async()=>({items:base.contests,checkpoint:'v2'}),
      results:async({cursor})=>{if(cursor)throw new Error('Permission denied');return {items:[{student:base.students[0],result:{...base.results[0],marks:'18'}}],next:'2'};},
    };
    const next=await synchronize(current,source,'2026-01-12T00:00:00.000Z');
    expect(next.data).toMatchObject({updatedAt:now,cursor:'v1',contests:[{state:'partial'}],results:[{marks:'19'}]});
    expect(next.warnings).toEqual(['c: Permission denied']);
  });
});
