import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';
import { isLocal, providerConfigured } from './newton.ts';
import { courseId, empty, type Dataset, type Job, type Settings, type Progress, type NewtonConnection } from './model.ts';

type Value=string|number|null;
type Row=Record<string,Value>;
type Query={read(sql:string,...values:Value[]):Promise<Row[]>;write(sql:string,...values:Value[]):Promise<number>};
type Driver={transaction<T>(action:(db:Query)=>Promise<T>):Promise<T>};
const storageKey=Symbol.for('newton.analytics.storage');
const globalStorage=globalThis as typeof globalThis & {[storageKey]?: Promise<Driver>};
const defaults:Settings={weights:{},scheduleMinutes:0};
export const liveSourceConfigured=providerConfigured;
export const backgroundAllowed=()=>liveSourceConfigured()&&process.env.SOURCE_BACKGROUND_SYNC==='true';

function sqlite():Driver{
  if(!isLocal())throw new Error('Private mode requires PostgreSQL.');
  const filename=resolve(process.env.LOCAL_DB_FILE||'data/newton-live.sqlite');
  mkdirSync(dirname(filename),{recursive:true});
  const db=new DatabaseSync(filename,{timeout:8000});
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  db.exec('CREATE TABLE IF NOT EXISTS local_migrations (name TEXT PRIMARY KEY);');
  const directory=resolve('prisma/migrations');
  for(const file of readdirSync(directory,{withFileTypes:true}).filter(file=>file.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name))){
    db.exec('BEGIN IMMEDIATE');
    try{
      if(!db.prepare('SELECT name FROM local_migrations WHERE name=?').get(file.name)){
        db.exec(readFileSync(resolve(directory,file.name,'migration.sql'),'utf8'));
        db.prepare('INSERT INTO local_migrations(name) VALUES(?)').run(file.name);
      }
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  const query:Query={
    read:async(sql,...params)=>db.prepare(sql).all(...params) as Row[],
    write:async(sql,...params)=>Number(db.prepare(sql).run(...params).changes),
  };
  let tail=Promise.resolve();
  return {transaction<T>(action:(db:Query)=>Promise<T>){
    const work=tail.then(async()=>{
      db.exec('BEGIN IMMEDIATE');
      try{const result=await action(query);db.exec('COMMIT');return result;}
      catch(error){db.exec('ROLLBACK');throw error;}
    });
    tail=work.then(()=>undefined,()=>undefined);
    return work;
  }};
}
function postgres():Driver{
  const client=new PrismaClient();
  const statement=(sql:string)=>{let index=0;return sql.replace(/\?/g,()=>`$${++index}`);};
  return {transaction(action){
    return client.$transaction(tx=>action({
      read:(sql,...values)=>tx.$queryRawUnsafe<Row[]>(statement(sql),...values),
      write:(sql,...values)=>tx.$executeRawUnsafe(statement(sql),...values),
    }),{maxWait:10000,timeout:120000,isolationLevel:'RepeatableRead'});
  }};
}
async function connect(){
  if(process.env.DATABASE_URL&&process.env.DATA_MODE!=='private')throw new Error('Explicitly enable private mode for PostgreSQL.');
  const driver=process.env.DATABASE_URL?postgres():sqlite();
  await driver.transaction(db=>db.write('INSERT INTO courses(id,settings) VALUES(?,?) ON CONFLICT(id) DO NOTHING',courseId,JSON.stringify(defaults)));
  return driver;
}
async function transaction<T>(action:(db:Query)=>Promise<T>){
  const pending=globalStorage[storageKey]??(globalStorage[storageKey]=connect());
  let driver:Driver;
  try{driver=await pending;}catch(error){if(globalStorage[storageKey]===pending)delete globalStorage[storageKey];throw error;}
  for(let attempt=0;;attempt++){
    try{return await driver.transaction(action);}
    catch(error){
      const code=(error as {code?:string;meta?:{code?:string}})?.code;
      const raw=(error as {meta?:{code?:string}})?.meta?.code;
      if(attempt>=3||!(code==='P2034'||raw==='40001'||raw==='40P01'))throw error;
      await new Promise(resolve=>setTimeout(resolve,25*2**attempt));
    }
  }
}
async function saveSnapshot(db:Query,data:Dataset,capturedAt:string){
  await db.write('INSERT INTO ranking_snapshots(id,course_id,captured_at,dataset) VALUES(?,?,?,?)',randomUUID(),courseId,capturedAt,JSON.stringify(data));
}
async function materialize(db:Query,data:Dataset,previous?:Dataset){
  const changed=<T extends object>(rows:T[],old:T[],key:(row:T)=>string)=>{
    const lookup=new Map(old.map(row=>[key(row),JSON.stringify(row)]));
    return rows.filter(row=>lookup.get(key(row))!==JSON.stringify(row));
  };
  for(const student of changed(data.students,previous?.students??[],row=>row.id)){
    await db.write('INSERT INTO students(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload',student.id,JSON.stringify(student));
    await db.write('INSERT INTO course_enrollments(course_id,student_id) VALUES(?,?) ON CONFLICT DO NOTHING',courseId,student.id);
  }
  for(const contest of changed(data.contests,previous?.contests??[],row=>row.id)){
    await db.write('INSERT INTO contests(id,course_id,contest_date,payload) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET contest_date=excluded.contest_date,payload=excluded.payload',contest.id,courseId,contest.date,JSON.stringify(contest));
  }
  for(const result of changed(data.results,previous?.results??[],row=>JSON.stringify([row.contestId,row.studentId]))){
    await db.write('INSERT INTO contest_results(contest_id,student_id,payload) VALUES(?,?,?) ON CONFLICT(contest_id,student_id) DO UPDATE SET payload=excluded.payload',result.contestId,result.studentId,JSON.stringify(result));
  }
  await db.write('UPDATE courses SET last_success=?,cursor_value=? WHERE id=?',data.updatedAt,data.cursor??null,courseId);
}
const payload=<T>(value:Value):T=>JSON.parse(String(value)) as T;
async function getCourse(db:Query){return (await db.read('SELECT * FROM courses WHERE id=?',courseId))[0];}
async function latest(db:Query){
  const [state]=await db.read('SELECT dataset,captured_at FROM ranking_snapshots WHERE course_id=? ORDER BY captured_at DESC,id DESC LIMIT 1',courseId);
  const course=await getCourse(db);
  return {...(state?payload<Dataset>(state.dataset):empty()),capturedAt:state?String(state.captured_at):undefined,updatedAt:String(course.last_success),cursor:course.cursor_value===null?undefined:String(course.cursor_value)};
}
export async function readWorkspace(admin:boolean,connection:NewtonConnection,historyLimit=1){
  const access={local:isLocal(),admin,sourceConfigured:liveSourceConfigured(),backgroundSync:backgroundAllowed()};
  if(!admin)connection={...connection,code:undefined};
  if(connection.state!=='connected')return {...access,connection,data:empty(),history:[],settings:defaults,jobs:[]};
  return transaction(async db=>{
    const course=await getCourse(db);
    const data=await latest(db);
    const history=(await db.read('SELECT dataset,captured_at FROM ranking_snapshots WHERE course_id=? ORDER BY captured_at DESC,id DESC LIMIT ?',courseId,historyLimit+1)).slice(1).reverse().map(row=>({...payload<Dataset>(row.dataset),capturedAt:String(row.captured_at)}));
    const jobs=(await db.read('SELECT id,kind,status,created_at,finished_at,detail,progress FROM sync_jobs WHERE course_id=? ORDER BY created_at DESC,id DESC LIMIT 25',courseId)).map(row=>({
      id:String(row.id),kind:row.kind as Job['kind'],status:row.status as Job['status'],createdAt:String(row.created_at),finishedAt:row.finished_at?String(row.finished_at):undefined,detail:admin&&row.detail?String(row.detail):undefined,progress:row.progress?payload<Progress>(row.progress):undefined,
    }));
    return {...access,data,history,settings:payload<Settings>(course.settings),jobs,connection};
  });
}
export const currentData=()=>transaction(latest);
export const initialize=()=>transaction(async()=>undefined);
export const writeSettings=(settings:Settings)=>transaction(async db=>{
  const data=await latest(db);
  const known=new Set(data.contests.map(row=>row.id));
  if(Object.keys(settings.weights).some(id=>!known.has(id)))throw new Error('Weight refers to an unknown contest.');
  return db.write('UPDATE courses SET settings=? WHERE id=?',JSON.stringify(settings),courseId);
});

async function insertJob(db:Query,kind:Job['kind'],data:string|null,now:string){
  const id=randomUUID();
  await db.write('INSERT INTO sync_jobs(id,course_id,kind,status,created_at,payload) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING',id,courseId,kind,'queued',now,data);
  return id;
}
export function enqueue(kind:Job['kind'],data:string|null=null){
  return transaction(db=>insertJob(db,kind,data,new Date().toISOString()));
}
export async function schedule(){
  if(!backgroundAllowed())return;
  return transaction(async db=>{
    const now=new Date();
    const row=await getCourse(db);
    const {scheduleMinutes}=payload<Settings>(row.settings);
    if(scheduleMinutes===0||(row.scheduled_at&&now.getTime()-Date.parse(String(row.scheduled_at))<scheduleMinutes*60000))return;
    const stamp=now.toISOString();
    const touched=await db.write('UPDATE courses SET scheduled_at=? WHERE id=? AND (scheduled_at < ? OR scheduled_at IS NULL)',stamp,courseId,new Date(now.getTime()-scheduleMinutes*60000).toISOString());
    if(touched)await insertJob(db,'sync',null,stamp);
  });
}

const leaseTime=()=>new Date(Date.now()+60000).toISOString();
export async function claim(){
  return transaction(async db=>{
    const now=new Date().toISOString();
    await db.write("UPDATE sync_jobs SET status='failed',detail='Worker lease expired.',finished_at=?,payload=NULL WHERE course_id=? AND status='running' AND lease_until<?",now,courseId,now);
    const [job]=await db.read("SELECT id,kind,payload FROM sync_jobs WHERE course_id=? AND status='queued' AND NOT EXISTS(SELECT 1 FROM sync_jobs WHERE course_id=? AND status='running') ORDER BY created_at,id LIMIT 1",courseId,courseId);
    if(!job)return null;
    const lease=randomUUID();
    const changed=await db.write("UPDATE sync_jobs SET status='running',lease=?,lease_until=? WHERE id=? AND status='queued'",lease,leaseTime(),job.id);
    return changed?{id:String(job.id),kind:job.kind as Job['kind'],payload:job.payload===null?null:String(job.payload),lease}:null;
  });
}
type Claimed=NonNullable<Awaited<ReturnType<typeof claim>>>;
export const heartbeat=(job:Claimed)=>transaction(db=>db.write("UPDATE sync_jobs SET lease_until=? WHERE id=? AND lease=? AND status='running'",leaseTime(),job.id,job.lease));
export function finish(job:Claimed,status:'succeeded'|'partial'|'failed',detail:string,data?:Dataset){
  return transaction(async db=>{
    const now=new Date().toISOString();
    const changed=await db.write("UPDATE sync_jobs SET status=?,detail=?,finished_at=?,payload=NULL,lease=NULL,lease_until=NULL WHERE id=? AND lease=? AND status='running' AND lease_until>?",status,detail.slice(0,2000),now,job.id,job.lease,now);
    if(!changed||!data)return;
    const previous=await latest(db);
    const state=(value:Dataset)=>JSON.stringify([value.students,value.contests,value.results]);
    if(state(previous)!==state(data))await saveSnapshot(db,data,now);
    await materialize(db,data,previous);
  });
}

export function updateProgress(job:Claimed,progress:Progress){
  return transaction(db=>db.write("UPDATE sync_jobs SET progress=? WHERE id=? AND lease=? AND status='running'",JSON.stringify(progress),job.id,job.lease));
}
