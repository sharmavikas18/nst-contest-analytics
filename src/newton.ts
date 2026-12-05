import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { access, chmod, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import { courseId, type NewtonConnection } from './model.ts';
import { httpSource } from './ingestion.ts';

const config=()=>resolve(process.env.NEWTON_MCP_HOME||'data/newton-official');
const binary=()=>resolve(process.env.NEWTON_MCP_BIN||'node_modules/@newtonschool/newton-mcp/newton-mcp');
export const isLocal=()=>process.env.VERCEL!=='1'&&process.env.DEPLOY_SNAPSHOT_MODE!=='true'&&!process.env.DATABASE_URL&&(!process.env.DATA_MODE||process.env.DATA_MODE==='local');
export const providerConfigured=()=>Boolean(process.env.SOURCE_URL&&process.env.SOURCE_TOKEN);
const notConnected:NewtonConnection={state:'not_connected'};
interface ActiveLogin {child:ChildProcessWithoutNullStreams; code?:string; expiresAt:number}
interface State {
  active?:ActiveLogin; value:NewtonConnection; checkedAt:number; checking?:Promise<NewtonConnection>;
  epoch:number; disabled:boolean;
}
const stateKey=Symbol.for('newton.analytics.official-connection');
const root=globalThis as typeof globalThis & {[stateKey]?:State};
const state=root[stateKey]??(root[stateKey]={value:notConnected,checkedAt:0,epoch:0,disabled:false});

class NewtonError extends Error {
  readonly kind:'unavailable'|'failed'|'expired'|'denied';
  constructor(kind:NewtonError['kind'],message:string){super(message);this.kind=kind;}
}
function classify(error:unknown){
  return error instanceof NewtonError?error:new NewtonError('failed','Newton School could not be reached or returned an unexpected response. Try again.');
}

async function environment(){
  if(!process.env.NEWTON_MCP_BIN&&(process.platform!=='darwin'||process.arch!=='arm64'))throw new NewtonError('unavailable','Newton School’s official local client requires an Apple Silicon Mac.');
  try{await access(binary(),1);}catch{throw new NewtonError('unavailable','Newton School’s official login client is unavailable. Reinstall the application dependencies.');}
  await mkdir(config(),{recursive:true,mode:0o700});
  await chmod(config(),0o700);
  return {...process.env,NEWTON_MCP_HOME:config(),BROWSER:'/usr/bin/false'};
}

async function run(command:'status'|'logout'){
  const env=await environment();
  return new Promise<string>((done,fail)=>{
    const child=spawn(binary(),[command],{env});
    child.stdin.end();
    let text='';
    const timer=setTimeout(()=>{child.kill();fail(new NewtonError('failed','The official Newton School client did not respond.'));},6000);
    for(const pipe of [child.stdout,child.stderr])pipe.on('data',chunk=>{if(text.length<4000)text+=String(chunk).slice(0,2000);});
    child.once('error',error=>{clearTimeout(timer);fail(error);});
    child.once('close',code=>{clearTimeout(timer);if(code===0)done(text);else fail(new NewtonError('failed','The official Newton School client could not complete this action.'));});
  });
}

type ToolReply={isError?:boolean;structuredContent?:unknown;content?:{type:string;text?:string}[]};
class NewtonClient {
  private seq=0;
  private pending=new Map<number,{done:(value:unknown)=>void;fail:(error:Error)=>void}>();
  private readonly child:ChildProcessWithoutNullStreams;
  private constructor(child:ChildProcessWithoutNullStreams) {
    this.child=child;
    child.stderr.resume();
    const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
    lines.on('line',line=>{
      if(line.length>9_000_000){this.close();return;}
      try {
        const reply=JSON.parse(line) as {id:number;result?:unknown;error?:unknown};
        const request=this.pending.get(reply.id);
        if(!request)return;
        if(reply.error) request.fail(new NewtonError('failed','The official Newton School tool rejected the request.'));
        else request.done(reply.result);
      } catch { this.close(); }
    });
    child.on('error',()=>this.close());
    child.on('close',()=>this.close());
  }
  static async open(){
    const client=new NewtonClient(spawn(binary(),[],{env:await environment()}));
    try{
      await client.request('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'contest-analytics',version:'2.0.0'}});
      client.send({method:'notifications/initialized'});
      return client;
    }catch(error){client.close();throw error;}
  }
  private send(message:object){this.child.stdin.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n',()=>{});}
  private request(method:string,params:object){
    return new Promise<unknown>((done,fail)=>{
      const id=++this.seq;
      const timer=setTimeout(()=>{
        this.pending.get(id)?.fail(new NewtonError('failed','Newton School took too long to verify the connection.'));
      },15000);
      const cleanup=()=>{this.pending.delete(id);clearTimeout(timer);};
      this.pending.set(id,{done:value=>{cleanup();done(value);},fail:error=>{cleanup();fail(error);}});
      this.send({id,method,params});
    });
  }
  async tool(name:string,args:object){
    return toolData(await this.request('tools/call',{name,arguments:args}) as ToolReply);
  }
  close(){
    for(const request of this.pending.values())request.fail(new NewtonError('failed','The Newton School connection could not be checked.'));
    this.child.kill();
  }
}

export function toolData(reply:ToolReply){
  const chunks=reply?.content?.flatMap(item=>item.type==='text'&&item.text?[item.text]:[])??[];
  const text=chunks.join('\n');
  if(/authentication (?:required|failed|in progress)|session (?:has expired|was invalid)|HTTP 401/i.test(text.slice(0,800))&&(!reply.structuredContent||reply.isError)){
    throw new NewtonError('expired','Your Newton School session needs a fresh approval.');
  }
  if(reply.isError)throw new NewtonError('failed','Newton School could not return the requested data.');
  if(reply.structuredContent&&typeof reply.structuredContent==='object')return reply.structuredContent;
  for(const chunk of chunks){try{const parsed:unknown=JSON.parse(chunk);if(parsed&&typeof parsed==='object')return parsed;}catch{/* tool text can include a separate notice */}}
  throw new NewtonError('failed','Newton School returned an unsupported data format.');
}

function jsonRecords(value:unknown,visit:(record:Record<string,unknown>)=>void){
  if(Array.isArray(value)){for(const item of value)jsonRecords(item,visit);}
  else if(value&&typeof value==='object'){
    const record=value as Record<string,unknown>;
    visit(record);
    for(const child of Object.values(record))jsonRecords(child,visit);
  }
}
const display=(value:unknown)=>typeof value==='string'&&value.trim().length>0&&value.length<=180?value.trim():undefined;
export function courseFromOfficialData(value:unknown){
  let found:{id:string;name:string}|undefined;
  let primary:{id:string;name:string}|undefined;
  jsonRecords(value,row=>{
    if(found)return;
    if(row.course_hash===courseId||row.hash===courseId)found={id:courseId,name:display(row.course_title??row.course_name??row.name??row.title)??'Newton School Course'};
    if(row.primary_course_hash===courseId)primary={id:courseId,name:display(row.primary_course_name)??'Newton School Course'};
  });
  return found??primary;
}

export function officialContestNames(value:unknown){
  const names=new Set<string>();
  function add(row:Record<string,unknown>){
    const name=display(row.name??row.title??row.assignment_name??row.contest_name);
    if(name)names.add(name);
  }
  jsonRecords(value,row=>{
    if(row.is_contest===true)add(row);
    if(Array.isArray(row.contests)){
      for(const item of row.contests)if(item&&typeof item==='object')add(item as Record<string,unknown>);
    }
  });
  return [...names].slice(0,100);
}

function statusFromError(error:unknown):NewtonConnection{
  const failure=classify(error);
  return {state:failure.kind,detail:failure.message};
}

async function verify(updating:boolean):Promise<NewtonConnection>{
  if(isLocal()){
    const output=await run('status');
    if(/not authenticated|no credentials/i.test(output)){
      return state.value.state==='connected'||state.value.state==='expired'?{state:'expired',detail:'Your Newton School session has expired.'}:notConnected;
    }
    const client=await NewtonClient.open();
    try{
      const course=courseFromOfficialData(await client.tool('list_courses',{}));
      if(!course)throw new NewtonError('denied','The approved Newton School account does not have access to this course.');
      const previous=state.value.state==='connected'?state.value:undefined;
      let contestNames=previous?.contestNames;
      if(updating||!previous){
        try{contestNames=officialContestNames(await client.tool('get_assignments',{course_hash:courseId,include_contests:true,limit:100}));}
        catch(error){if(error instanceof NewtonError&&error.kind==='expired')throw error;}
      }
      return {state:'connected',course,contestNames,markFeed:providerConfigured()?'configured':'unavailable'};
    }finally{client.close();}
  }
  if(!providerConfigured())return {state:'unavailable',detail:'This hosted workspace requires an authorized Newton School provider. Run the application locally to use Newton School’s device-code login.'};
  if(state.disabled)return notConnected;
  await httpSource(process.env.SOURCE_URL!,process.env.SOURCE_TOKEN!).contests({courseId});
  return {state:'connected',course:{id:courseId,name:'Newton School Course'},markFeed:'configured'};
}

export async function newtonConnection(force=false):Promise<NewtonConnection>{
  if(state.active)return {state:'waiting',code:state.active.code,expiresAt:new Date(state.active.expiresAt).toISOString()};
  if(state.disabled&&!force)return notConnected;
  if(!force&&Date.now()-state.checkedAt<20000)return state.value;
  if(state.checking)return state.checking;
  const epoch=state.epoch;
  const pending=verify(force).catch(statusFromError).then(value=>{
    if(epoch!==state.epoch)return state.value;
    state.value=value;state.checkedAt=Date.now();return value;
  }).finally(()=>{if(state.checking===pending)state.checking=undefined;});
  state.checking=pending;
  return pending;
}

export async function connectNewton():Promise<NewtonConnection>{
  if(!isLocal()){state.disabled=false;return newtonConnection(true);}
  if(state.active)return newtonConnection();
  const env=await environment().catch(error=>{state.value=statusFromError(error);state.checkedAt=Date.now();return null;});
  if(!env)return state.value;
  if(state.active)return newtonConnection();
  state.disabled=false;state.epoch++;state.checking=undefined;
  const child=spawn(binary(),['login'],{env});
  child.stdin.end();
  const attempt:ActiveLogin={child,expiresAt:Date.now()+5*60000};
  state.active=attempt;
  const lines=[child.stdout,child.stderr].map(pipe=>createInterface({input:pipe,crlfDelay:Infinity}));
  for(const reader of lines)reader.on('line',line=>{
    const code=line.match(/and enter the code:\s*([A-Z0-9]+(?:-[A-Z0-9]+)?)\s*$/i)?.[1];
    if(code&&code.length>=4&&code.length<=20)attempt.code=code;
  });
  const timer=setTimeout(()=>{
    if(state.active!==attempt)return;
    state.active=undefined;state.value={state:'expired',detail:'The authorization code expired. Generate a fresh code.'};state.checkedAt=Date.now();child.kill();
  },attempt.expiresAt-Date.now());
  child.once('error',()=>{
    if(state.active!==attempt)return;
    state.active=undefined;state.value={state:'failed',detail:'The official Newton School client failed to start.'};state.checkedAt=Date.now();clearTimeout(timer);
  });
  child.once('close',exit=>{
    clearTimeout(timer);
    if(state.active!==attempt)return;
    state.active=undefined;state.checkedAt=0;
    if(exit===0)void newtonConnection(true);
    else {state.value={state:'failed',detail:'Newton School did not approve this connection. Request another code to retry.'};state.checkedAt=Date.now();}
  });
  return newtonConnection();
}

export async function disconnectNewton(){
  state.epoch++;state.disabled=true;state.checking=undefined;
  const active=state.active;state.active=undefined;active?.child.kill();
  state.value=notConnected;state.checkedAt=Date.now();
  if(isLocal())await run('logout');
  return notConnected;
}

const officialCourseSchema=z.object({
  course_hash:z.string(),course_title:z.string(),semester_name:z.string().nullable(),
  subjects:z.array(z.object({subject_name:z.string()})),
});
const officialContestSchema=z.object({
  hash:z.string(),title:z.string(),subject_name:z.string().nullable(),
  start_timestamp:z.number(),end_timestamp:z.number(),
  url:z.url({protocol:/^https$/,hostname:/^my\.newtonschool\.co$/}).refine(url=>/^\/course\/[\w-]+\/assignment\/[\w-]+\/?$/.test(new URL(url).pathname)),
});

export async function officialAssignmentCatalog(){
  if(!isLocal())throw new Error('The weekly contest review runs in the local workspace.');
  const status=await run('status');
  if(!/^Status: Authenticated\s*$/m.test(status))throw new Error('Newton School approval is required before reviewing contest standings.');
  const client=await NewtonClient.open();
  try{
    const result=await client.tool('list_courses',{});
    if(!courseFromOfficialData(result))throw new Error('This Newton School account does not have access to the comparison course.');
    const {courses}=z.object({courses:z.array(officialCourseSchema)}).parse(result);
    return await Promise.all(courses.map(async course=>{
      const {contests}=z.object({contests:z.array(officialContestSchema)}).parse(await client.tool('get_assignments',{course_hash:course.course_hash,include_contests:true,limit:100}));
      return {
        id:course.course_hash,name:course.course_title,semester:course.semester_name,
        subjects:course.subjects.map(subject=>subject.subject_name),
        contests:contests.map(item=>({
          id:item.hash,title:item.title,subject:item.subject_name,startsAt:new Date(item.start_timestamp).toISOString(),
          endsAt:new Date(item.end_timestamp).toISOString(),url:item.url,
        })),
      };
    }));
  }finally{client.close();}
}
