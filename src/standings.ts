import { z } from 'zod';
import type {SolveRules} from './recontests.ts';
import type {TrackedReview} from './tracked.ts';

export const boardSchema=z.object({
  id:z.string().regex(/^[\w-]{1,120}$/), checkedAt:z.iso.datetime(),
  status:z.enum(['complete','partial','unavailable']),
  rows:z.array(z.object({id:z.string().regex(/^[\w.-]{1,120}$/),name:z.string().trim().min(1).max(180),rank:z.number().int().positive(),solved:z.number().int().nonnegative().nullable()})).max(10000),
});
function boardList(limit:number){return z.array(boardSchema).max(limit).superRefine((boards,ctx)=>{
  const seen=new Set<string>();
  for(const board of boards){
    if(seen.has(board.id)||new Set(board.rows.map(row=>row.id.toLowerCase())).size!==board.rows.length)
      ctx.addIssue({code:'custom',message:'Duplicate contest or account in a leaderboard batch.'});
    seen.add(board.id);
  }
});}
export const boardBatchSchema=boardList(150);
export const boardHistorySchema=boardList(5000);
export type Board=z.infer<typeof boardSchema>;
export const standingsMethods={
  percentile:'Average contest percentile',solved:'Total questions solved',rank:'Average portal rank',topTen:'Top-10 finishes',played:'Ranked contests',
} as const;
export type StandingsMethod=keyof typeof standingsMethods;
export type PortalRow=Board['rows'][number];
export function filteredContests(review:TrackedReview,course:string,subject:string){
  return review.courses.filter(item=>!course||item.id===course).flatMap(item=>item.contests.filter(contest=>!subject||contest.subject===subject));
}
export function rankStandings(boards:Board[],method:StandingsMethod,rules?:SolveRules){
  const counted=new Map<string,Map<string,number>>();
  const info=new Map<string,{id:string;name:string;played:number;solved:number;measured:number;topTen:number;rankSum:number;percentileSum:number}>();
  for(const board of boards){
    if(board.status!=='complete')continue;
    const size=board.rows.length;
    for(const row of board.rows){
      const id=row.id.toLowerCase();
      const student=info.get(id)??{id,name:row.name,played:0,solved:0,measured:0,topTen:0,rankSum:0,percentileSum:0};
      student.played++;
      if(row.solved!==null&&!rules?.exclude.has(board.id)){
        const attempts=counted.get(id)??new Map<string,number>();
        const original=rules?.aliases.get(board.id)??board.id;
        const previous=attempts.get(original);
        if(previous===undefined||row.solved>previous){
          student.solved+=row.solved-(previous??0);
          if(previous===undefined)student.measured++;
          attempts.set(original,row.solved);
          counted.set(id,attempts);
        }
      }
      student.rankSum+=row.rank;student.topTen+=Number(row.rank<=10);
      student.percentileSum+=size<=1?100:100*Math.max(0,(size-row.rank)/(size-1));
      info.set(id,student);
    }
  }
  const entries=[...info.values()].map(item=>({...item,rank:item.rankSum/item.played,percentile:item.percentileSum/item.played}));
  const value=(row:typeof entries[number])=>method==='solved'&&row.measured===0?null:Math.round(row[method]*1e10)/1e10;
  entries.sort((a,b)=>{
    const left=value(a),right=value(b);
    if(left===null||right===null)return left===right?a.name.localeCompare(b.name):left===null?1:-1;
    return (method==='rank'?left-right:right-left)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id);
  });
  let previous:number|null=null,rank=0;
  return entries.map((row,index)=>{
    const metric=value(row);
    if(metric!==null&&metric!==previous)rank=index+1;
    previous=metric;
    return {...row,solved:row.measured?row.solved:null,standing:metric===null?null:rank};
  });
}
