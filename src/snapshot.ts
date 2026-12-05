import { z } from 'zod';
import {boardHistorySchema} from './standings.ts';
import {trackedSchema} from './tracked.ts';

export const dashboardSnapshot=z.object({
  format:z.literal('newton-contest-analytics-v1'),
  exportedAt:z.iso.datetime(),
  review:trackedSchema,
  boards:boardHistorySchema,
}).superRefine(({review,boards},context)=>{
  const known=new Set(review.courses.flatMap(course=>course.contests.map(contest=>contest.id)));
  if(boards.some(board=>!known.has(board.id))){
    context.addIssue({code:'custom',message:'The snapshot contains standings for an unknown contest.'});
  }
});
export type DashboardSnapshot=z.infer<typeof dashboardSnapshot>;
