import type { Contest, Dataset, Result, Student } from './model.ts';

export const methods = {
  marks: {label:'Cumulative marks', formula:'Σ marks obtained', unit:'marks'},
  normalized: {label:'Normalized overall', formula:'(Σ marks obtained ÷ Σ maximum marks) × 100', unit:'%'},
  equal: {label:'Equal-weight contests', formula:'Σ contest percentages ÷ number of included contests', unit:'%'},
  weighted: {label:'Custom weighted', formula:'Σ (contest percentage × weight) ÷ Σ weights', unit:'%'},
} as const;
export type Method = keyof typeof methods;
type Fraction = readonly [bigint,bigint];
const zero: Fraction = [0n,1n];
function gcd(a:bigint,b:bigint):bigint { while(b!==0n){[a,b]=[b,a%b];}return a<0n?-a:a; }
function fraction(n:bigint,d=1n):Fraction { const factor=gcd(n,d); return [n/factor,d/factor]; }
function decimal(value: string|number):Fraction {
  const [whole, part=''] = String(value).split('.');
  return fraction(BigInt(whole + part), 10n ** BigInt(part.length));
}
const add = (a:Fraction,b:Fraction):Fraction => fraction(a[0]*b[1]+b[0]*a[1],a[1]*b[1]);
const mul = (a:Fraction,b:Fraction):Fraction => fraction(a[0]*b[0],a[1]*b[1]);
const div = (a:Fraction,b:Fraction):Fraction => fraction(a[0]*b[1],a[1]*b[0]);
const sum = (values:Fraction[]) => values.reduce(add,zero);
const num = ([n,d]:Fraction) => Number(n*10n**15n/d)/1e15;
const exact = ([n,d]:Fraction) => d===1n ? String(n) : `${n}/${d}`;
const compare = (a:Fraction,b:Fraction) => {const diff=a[0]*b[1]-b[0]*a[1]; return diff===0n?0:diff>0n?1:-1;};
const parseExact = (value:string):Fraction => {const [n,d='1']=value.split('/'); return fraction(BigInt(n),BigInt(d));};
const positive = (value:Fraction) => value[0]>0n;
const hundred = decimal(100);
export const percentage = (marks:number,max:number) => max>0 ? 100*marks/max : null;
export const resultKey = (studentId:string,contestId:string) => JSON.stringify([studentId,contestId]);

export type RankingOptions = {method:Method; contestIds:string[]; weights:Record<string,string>; batch?:string};
export type Trace = {
  contest:Contest; status:Result['status']|'unknown'; eligible:boolean|undefined; marks:number|null;
  percentage:number|null; weight:number; contribution:number|null; exactContribution:string|null; operation:string|null; reason:string; rank?:number;
};
export type RankingRow = {
  student:Student; rank:number|null; score:number|null; exactScore:string|null; marks:number|null; max:number|null; eligibleMax:number|null; overall:number|null;
  average:number|null; participated:number; eligible:number; best:number|null; complete:boolean; provisional:boolean; trace:Trace[];
};

export function rank(data:Dataset, options:RankingOptions):RankingRow[] {
  const selected = new Set(options.contestIds);
  const results = new Map(data.results.map(row => [resultKey(row.studentId,row.contestId),row]));
  const contests = [...data.contests].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const rows = data.students.filter(student=>!options.batch||student.batch===options.batch).map(student=>{
    let complete=true;
    const items=contests.map(contest=>{
      const result=results.get(resultKey(student.id,contest.id));
      const status:Trace['status']=result?.status ?? 'unknown';
      const eligible=status==='scored'||status==='absent' ? true : status==='not_eligible'?false:result?.eligible;
      const max=contest.max ? decimal(contest.max) : null;
      const marks=status==='scored' && result?.marks!==undefined ? decimal(result.marks) : status==='absent' && eligible ? zero : null;
      const percent=marks && max ? mul(div(marks,max),hundred) : null;
      const weight=decimal(Object.hasOwn(options.weights,contest.id)?options.weights[contest.id]:'1');
      const inScope=contest.state!=='cancelled' && selected.has(contest.id) && !(options.method==='weighted'&&!positive(weight));
      let reason='';
      if (contest.state==='cancelled') reason='Contest cancelled';
      else if (!selected.has(contest.id)) reason='Outside selected contests';
      else if (!inScope) reason='Weight is zero';
      else if (eligible===false) reason='Student was not eligible';
      else if (contest.state==='partial'||contest.state==='pending') reason='Contest data is incomplete';
      else if (marks===null) reason=({pending:'Result pending',unavailable:'Result unavailable',unknown:'Eligibility or result unknown'} as Record<string,string>)[status] ?? 'Result missing';
      else if (!max && options.method!=='marks') reason='Maximum marks unavailable';
      if (inScope && eligible!==false && (reason || !max)) complete=false;
      return {contest,status,eligible,marks,max,percent,weight,inScope,reason,rank:result?.rank};
    });
    const observed=items.filter(row=>row.inScope && row.eligible!==false && row.marks!==null && row.contest.state==='complete');
    const included=observed.filter(row=>options.method==='marks'||row.percent!==null);
    const known=observed.filter(row=>row.max!==null);
    const totalMarks=sum(observed.map(row=>row.marks!));
    const totalMax=sum(known.map(row=>row.max!));
    const eligibleWithMax=items.filter(row=>row.inScope&&row.eligible===true&&row.max!==null);
    const percents=known.map(row=>row.percent!);
    const weights=sum(included.map(row=>row.weight));
    const contributions=new Map(included.map(row=>{
      const value=options.method==='marks'?row.marks!:
        options.method==='normalized'?mul(div(row.marks!,totalMax),hundred):
        options.method==='equal'?div(row.percent!,decimal(included.length)):
        div(mul(row.percent!,row.weight),weights);
      return [row.contest.id,value];
    }));
    const score=included.length ? sum([...contributions.values()]) : null;
    const ranks=observed.filter(row=>row.status==='scored'&&row.rank!==undefined).map(row=>row.rank!);
    const trace=items.map(({contest,status,eligible,marks,max,percent,weight,reason,rank})=>{
      const contribution=contributions.get(contest.id);
      const operation=contribution?(
        options.method==='marks'?exact(marks!):
        options.method==='normalized'?`(${exact(marks!)} ÷ ${exact(totalMax)}) × 100`:
        options.method==='equal'?`((${exact(marks!)} ÷ ${exact(max!)}) × 100) ÷ ${included.length}`:
        `((${exact(marks!)} ÷ ${exact(max!)}) × 100 × ${exact(weight)}) ÷ ${exact(weights)}`
      ):null;
      return {contest,status,eligible,marks:marks?num(marks):null,percentage:percent?num(percent):null,weight:num(weight),reason,rank,
        contribution:contribution?num(contribution):null,exactContribution:contribution?exact(contribution):null,operation};
    });
    const row:RankingRow={student,rank:null,score:score?num(score):null,exactScore:score?exact(score):null, marks:observed.length?num(totalMarks):null,
      max:known.length?num(totalMax):null,eligibleMax:eligibleWithMax.length?num(sum(eligibleWithMax.map(row=>row.max!))):null,overall:known.length?num(mul(div(sum(known.map(row=>row.marks!)),totalMax),hundred)):null,
      average:percents.length?num(div(sum(percents),decimal(percents.length))):null,
      participated:observed.filter(row=>row.status==='scored').length,eligible:items.filter(row=>row.inScope&&row.eligible===true).length,
      best:ranks.length?Math.min(...ranks):null,complete,provisional:false,trace};
    return {row,score};
  });
  rows.sort((a,b)=>a.score&&b.score ? compare(b.score,a.score) || a.row.student.name.localeCompare(b.row.student.name) || a.row.student.id.localeCompare(b.row.student.id) : a.score?-1:b.score?1:a.row.student.id.localeCompare(b.row.student.id));
  const cohortComplete=rows.every(({row})=>row.complete);
  let lastRank=0, previous:Fraction|null=null;
  return rows.map(({row,score},index)=>{
    if(score){ if(!previous||compare(previous,score)!==0) lastRank=index+1; previous=score; row.rank=lastRank; }
    return {...row,complete:row.complete, provisional:!cohortComplete};
  });
}

export function comparableRank(snapshot:Dataset, options:RankingOptions){
  const available=new Set(snapshot.contests.map(contest=>contest.id));
  return options.contestIds.every(id=>available.has(id)) ? rank(snapshot,options) : null;
}

export function scoreGap(a:RankingRow,b:RankingRow){
  if(a.exactScore===null||b.exactScore===null) return null;
  const subtract=(left:Fraction,right:Fraction)=>add(left,[-right[0],right[1]]);
  const other=new Map(b.trace.map(line=>[line.contest.id,line]));
  const terms=a.trace.map(line=>{
    const left=line.exactContribution;
    const right=other.get(line.contest.id)?.exactContribution;
    if(left===null && !right) return {contest:line.contest,gap:null,exact:null};
    const gap=subtract(left===null?zero:parseExact(left),right?parseExact(right):zero);
    return {contest:line.contest,gap:num(gap),exact:exact(gap)};
  });
  const gap=subtract(parseExact(a.exactScore),parseExact(b.exactScore));
  return {gap:num(gap),exact:exact(gap),terms};
}
