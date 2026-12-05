import { describe, expect, it } from 'vitest';
import { comparableRank, rank, scoreGap, type Method } from '../src/ranking.ts';
import { empty, type Dataset, type Result } from '../src/model.ts';

const contests=[{id:'one',name:'Contest 1',date:'2026-01-01',max:'100',state:'complete' as const},{id:'two',name:'Contest 2',date:'2026-01-02',max:'50',state:'complete' as const},{id:'three',name:'Contest 3',date:'2026-01-03',max:'100',state:'complete' as const}];
const ids=contests.map(contest=>contest.id);
const student=(id:string)=>({id,name:'Same Name'});
const row=(studentId:string,contestId:string,marks:string):Result=>({studentId,contestId,status:'scored',marks});
const data:Dataset={...empty(),contests,students:[student('a'),student('b')],results:[
  row('a','one','85'),row('a','two','40'),row('a','three','70'),
  row('b','one','80'),row('b','two','50'),row('b','three','66'),
]};
const options=(method:Method)=>({method,contestIds:ids,weights:{one:'2',two:'1',three:'1'}});
describe('ranking and calculation trace',()=>{
  it('calculates cumulative and normalized results with varying maximums',()=>{
    const marks=rank(data,options('marks'));const normalized=rank(data,options('normalized'));
    expect(marks.map(row=>[row.student.id,row.marks,row.max,row.rank])).toEqual([['b',196,250,1],['a',195,250,2]]);
    expect(normalized.find(row=>row.student.id==='a')).toMatchObject({score:78,exactScore:'78',eligible:3});
  });
  it('computes equal and custom weight contributions exactly',()=>{
    expect(rank(data,options('equal')).find(row=>row.student.id==='a')).toMatchObject({exactScore:'235/3'});
    expect(rank(data,options('weighted')).find(row=>row.student.id==='a')).toMatchObject({exactScore:'80'});
    const a=rank(data,options('normalized')).find(row=>row.student.id==='a')!;
    expect(a.trace.map(item=>[item.exactContribution,item.operation])).toEqual([['34','(85 ÷ 250) × 100'],['16','(40 ÷ 250) × 100'],['28','(70 ÷ 250) × 100']]);
  });
  it('uses competition ties with decimal precision and distinct IDs for identical names',()=>{
    const entries={...data,students:['a','b','c','d','e'].map(student),results:[row('a','one','0.1'),row('a','two','0.2'),row('b','one','0.3'),row('c','one','0.300001'),row('d','one','0.299999'),row('e','one','0')]};
    expect(rank(entries,options('marks')).map(row=>[row.student.id,row.rank])).toEqual([['c',1],['a',2],['b',2],['d',4],['e',5]]);
  });
  it('distinguishes missing, unavailable, confirmed absence and ineligibility',()=>{
    const entries={...data,results:[row('a','one','85'),{studentId:'a',contestId:'two',status:'absent' as const,eligible:true},{studentId:'a',contestId:'three',status:'not_eligible' as const},{studentId:'b',contestId:'three',status:'unavailable' as const,eligible:true}]};
    const rows=rank(entries,options('normalized'));
    expect(rows[0]).toMatchObject({score:56.666666666666664,participated:1,eligible:2,complete:true,provisional:true});
    expect(rows[0].trace.map(item=>[item.marks,item.reason])).toEqual([[85,''],[0,''],[null,'Student was not eligible']]);
    expect(rows[1]).toMatchObject({score:null,rank:null,complete:false,participated:0,eligible:1});
    expect(rows[1].trace[0].status).toBe('unknown');
    expect(rows[1].trace[2].reason).toBe('Result unavailable');
  });
  it('handles partial sync, unknown max, cancellation, and zero applied weight',()=>{
    const [one,two,three]=contests;
    const entries={...data,contests:[{...one,state:'partial' as const},{...two,max:undefined},{...three,state:'cancelled' as const}]};
    expect(rank(entries,options('marks'))[0]).toMatchObject({marks:50,provisional:true,max:null});
    expect(rank(entries,options('weighted'))[0].score).toBeNull();
    const [original]=rank(data,{...options('weighted'),weights:{one:'0',two:'0',three:'0'}});
    expect(original.score).toBeNull();
    expect(original.trace[0].reason).toBe('Weight is zero');
  });
  it('compares comparable historical snapshots only',()=>{
    expect(comparableRank({...data,contests:contests.slice(0,2)},options('marks'))).toBeNull();
    const previous={...data,results:data.results.map(item=>item.studentId==='a'&&item.contestId==='one'?{...item,marks:'95'}:item)};
    const historical=comparableRank(previous,options('marks'))!;
    expect(historical[0].student.id).toBe('a');
    expect(historical[0].rank!-rank(data,options('marks')).find(row=>row.student.id==='a')!.rank!).toBe(-1);
  });
  it('reconciles every contribution gap exactly',()=>{
    const list=rank(data,options('marks'));
    const diff=scoreGap(list[0],list[1])!;
    expect(diff.exact).toBe('1');
    expect(diff.terms.map(term=>term.exact)).toEqual(['-5','10','-4']);
    const equal=rank(data,options('equal'));
    expect(scoreGap(equal[0],equal[1])?.exact).toBe('11/3');
  });
});
