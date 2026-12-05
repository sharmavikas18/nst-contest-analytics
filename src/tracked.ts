import { z } from 'zod';

const identifier=z.string().regex(/^[a-z0-9][a-z0-9_.-]*$/i).max(120);
const participant=z.object({id:identifier,name:z.string().trim().min(1).max(180)});
export const trackedCoverage=z.enum(['matched','complete','partial','board-unavailable','no-board-link','unsupported']);
export const trackedResult=z.object({rank:z.number().int().positive(),solved:z.number().int().nonnegative().nullable()});
export const trackedContest=z.object({
  id:identifier,title:z.string().trim().min(1).max(300),subject:z.string().trim().min(1).max(180).nullable(),
  date:z.iso.datetime(),url:z.url({protocol:/^https$/,hostname:/^my\.newtonschool\.co$/}),
  coverage:trackedCoverage,people:z.record(identifier,trackedResult),
});
export const trackedSchema=z.object({checkedAt:z.iso.datetime(),people:z.array(participant).min(1).max(12),courses:z.array(z.object({
  id:identifier,name:z.string().min(1).max(180),semester:z.string().min(1).max(180).nullable(),
  subjects:z.array(z.string().min(1).max(180)),contests:z.array(trackedContest),
})).max(40)});
export type TrackedReview=z.infer<typeof trackedSchema>;
export type TrackedContest=z.infer<typeof trackedContest>;

export function proximity(contests:TrackedContest[],base:string,peer:string,within:number){
  const gaps=contests.flatMap(contest=>{
    const left=contest.people[base],right=contest.people[peer];
    return left&&right?[right.rank-left.rank]:[];
  });
  const distances=gaps.map(Math.abs).sort((a,b)=>a-b);
  const middle=distances.length>>1;
  const median=!distances.length?null:distances.length%2?distances[middle]:(distances[middle-1]+distances[middle])/2;
  return {
    shared:gaps.length,close:distances.filter(gap=>gap<=within).length,median,
    ahead:gaps.filter(gap=>gap<0).length,behind:gaps.filter(gap=>gap>0).length,tied:gaps.filter(gap=>gap===0).length,
  };
}
