import { z } from 'zod';
import type { TrackedReview } from './tracked.ts';

const id = z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9_.:@-]{0,119}$/);
const title = z.string().trim().min(1).max(180);
const date = z.iso.date();
const marks = z.union([z.string().regex(/^\d{1,9}(\.\d{1,6})?$/), z.number().finite().nonnegative()]).transform(String).pipe(z.string().regex(/^\d{1,9}(\.\d{1,6})?$/));
const positive = marks.refine(value => Number(value) > 0);
export const statuses = ['scored', 'absent', 'not_eligible', 'pending', 'unavailable'] as const;
export const studentSchema = z.object({ id, name: title, batch: title.optional() });
export const contestSchema = z.object({
  id, name: title, date, max: positive.optional(), subject: title.optional(), state: z.enum(['complete', 'partial', 'pending', 'cancelled']),
  source: z.url({protocol: /^https?$/}).optional(),
});
export const resultSchema = z.object({
  studentId: id, contestId: id, status: z.enum(statuses), eligible: z.boolean().optional(), marks: marks.optional(),
  rank: z.number().int().positive().optional(), solved: z.number().int().nonnegative().optional(),
  seconds: z.number().int().nonnegative().optional(), submissionStatus: title.optional(),
}).superRefine((row, context) => {
  if ((row.status === 'scored') !== (row.marks !== undefined)) context.addIssue({code:'custom', message:'Only scored results require marks'});
  if (row.status === 'absent' && row.eligible !== true) context.addIssue({code:'custom', message:'Confirm eligibility before recording an absence'});
  if ((row.status === 'scored' && row.eligible === false) || (row.status === 'not_eligible' && row.eligible === true)) context.addIssue({code:'custom', message:'Result status conflicts with eligibility'});
});
export const importSchema = z.object({
  courseId: id.optional(), students: z.array(studentSchema).max(100_000), contests: z.array(contestSchema).max(10_000), results: z.array(resultSchema).max(500_000),
});
export const settingsSchema = z.object({
  scheduleMinutes: z.number().int().min(0).max(10080).refine(value => value === 0 || value >= 5),
  weights: z.record(id, marks).refine(values => Object.keys(values).length <= 10000),
});
export const courseId = 'u4fvf1rm9v2e';
export const activationUrl='https://my.newtonschool.co/mcp/activate';
export const pastContestsUrl=`https://my.newtonschool.co/course/${courseId}/past_contests`;
export type Student = z.infer<typeof studentSchema>;
export type Contest = z.infer<typeof contestSchema>;
export type Result = z.infer<typeof resultSchema>;
export type Import = z.infer<typeof importSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Dataset = Import & { updatedAt: string; capturedAt?:string; cursor?: string };
export type Progress = { discovered:number; synchronized:number; students:number; results:number; failed:number; incomplete:number };
export type NewtonConnection={
  state:'not_connected'|'waiting'|'connected'|'expired'|'failed'|'denied'|'unavailable';
  code?:string; expiresAt?:string; detail?:string;
  course?:{id:string;name:string}; contestNames?:string[]; markFeed?:'configured'|'unavailable';
};
export type Job = {id:string; kind:'sync'|'import'; status:'queued'|'running'|'succeeded'|'partial'|'failed'; createdAt:string; detail?:string; finishedAt?:string; progress?:Progress};
export type Workspace = {local:boolean; cloud?:boolean; admin:boolean; studentId?:string; data:Dataset; history:Dataset[]; settings:Settings; jobs:Job[]; sourceConfigured:boolean; backgroundSync:boolean; connection:NewtonConnection; tracked?:TrackedReview};
export const empty = (): Dataset => ({courseId, students:[], contests:[], results:[], updatedAt:''});
