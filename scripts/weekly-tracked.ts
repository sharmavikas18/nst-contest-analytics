import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { officialAssignmentCatalog } from '../src/newton.ts';
import { readTracked, writeTracked } from '../src/tracked-store.ts';
import {mergeBoards,readBoards} from '../src/standings-store.ts';
import {boardBatchSchema} from '../src/standings.ts';
import { trackedContest } from '../src/tracked.ts';

const [action,file]=process.argv.slice(2);
const current=await readTracked();
if(!current)throw new Error('There is no local tracked review to update.');
if(!['plan','apply','apply-full'].includes(action))throw new Error('Use plan, apply <review-file>, or apply-full <board-file>.');
const catalog=await officialAssignmentCatalog();
const prior=new Map(current.courses.flatMap(course=>course.contests).map(contest=>[contest.id,contest]));
const finished=catalog.flatMap(course=>course.contests.map(contest=>({...contest,course:course.semester??course.name}))).filter(contest=>Date.parse(contest.endsAt)<=Date.now());
const wholeBoards=new Map((await readBoards()).map(board=>[board.id,board]));
const needsReview=finished.filter(contest=>{
  const previous=prior.get(contest.id);
  return !previous||!['matched','complete'].includes(previous.coverage)||wholeBoards.get(contest.id)?.status!=='complete';
});
if(action==='plan'){
  console.log(JSON.stringify({people:current.people,contests:needsReview},null,2));
}else{
  if(!file)throw new Error('Provide the path to the verified standings review.');
  const fields=trackedContest.pick({id:true,coverage:true,people:true});
  const input:unknown=JSON.parse(await readFile(file,'utf8'));
  const fullBoards=action==='apply-full'?boardBatchSchema.parse(input):undefined;
  const names=new Set(current.people.map(person=>person.id));
  const rows=z.array(fields).max(150).parse(fullBoards?fullBoards.map(board=>({
    id:board.id,coverage:board.status==='unavailable'?'board-unavailable':board.status,
    people:Object.fromEntries(board.rows.filter(row=>names.has(row.id.toLowerCase())).map(row=>[row.id.toLowerCase(),{rank:row.rank,solved:row.solved}])),
  })):input);
  const eligible=new Map(finished.map(contest=>[contest.id,contest]));
  const allowedPeople=new Set(current.people.map(person=>person.id));
  const updates=new Map<string,z.infer<typeof fields>>();
  for(const row of rows){
    if(!eligible.has(row.id)||updates.has(row.id))throw new Error(`Unexpected or duplicated contest ID: ${row.id}`);
    if(Object.keys(row.people).some(id=>!allowedPeople.has(id)))throw new Error(`Untracked account found for ${row.id}`);
    const known=prior.get(row.id);
    if(known&&['complete','matched'].includes(known.coverage)&&!['complete','matched'].includes(row.coverage))continue;
    updates.set(row.id,row);
  }
  const reviewedCourses=new Map(current.courses.map(course=>[course.id,course]));
  for(const course of catalog){
    const old=reviewedCourses.get(course.id);
    const contests=new Map((old?.contests??[]).map(contest=>[contest.id,contest]));
    for(const item of course.contests){
      const update=updates.get(item.id);
      if(update){
        const previous=contests.get(item.id);
        const people=update.coverage==='partial'?{...previous?.people,...update.people}:update.people;
        contests.set(item.id,{...update,people,title:item.title,subject:item.subject,date:item.startsAt,url:item.url});
      }
    }
    reviewedCourses.set(course.id,{id:course.id,name:course.name,semester:course.semester,subjects:course.subjects,contests:[...contests.values()]});
  }
  if(updates.size){
    await writeTracked({...current,checkedAt:new Date().toISOString(),courses:[...reviewedCourses.values()]});
  }
  if(fullBoards)await mergeBoards(fullBoards);
  console.log(JSON.stringify({updated:updates.size,fullBoards:fullBoards?.length??0,rankedReview:rows.filter(row=>['complete','matched'].includes(row.coverage)).length,unavailable:rows.filter(row=>!['complete','matched'].includes(row.coverage)).length}));
}
