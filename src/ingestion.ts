import { z } from 'zod';
import { contestSchema, courseId, importSchema, resultSchema, studentSchema, type Contest, type Dataset, type Import, type Progress } from './model.ts';
import { resultKey } from './ranking.ts';

function unique<T>(items:T[],key:(item:T)=>string,label:string){
  const found=new Map<string,T>();
  for(const item of items){
    const id=key(item);
    if(found.has(id)&&JSON.stringify(found.get(id))!==JSON.stringify(item)) throw new Error(`Conflicting duplicate ${label}: ${id}`);
    found.set(id,item);
  }
  return found;
}
export function merge(current:Dataset,input:unknown,updatedAt:string):Dataset {
  const patch=importSchema.parse(input);
  if(patch.courseId&&patch.courseId!==courseId) throw new Error('Import belongs to a different course.');
  const students=new Map(current.students.map(row=>[row.id,row]));
  const contests=new Map(current.contests.map(row=>[row.id,row]));
  const results=new Map(current.results.map(row=>[resultKey(row.studentId,row.contestId),row]));
  for(const [id,row] of unique(patch.students,row=>row.id,'student')) students.set(id,row);
  for(const [id,row] of unique(patch.contests,row=>row.id,'contest')) contests.set(id,row);
  for(const [id,row] of unique(patch.results,row=>resultKey(row.studentId,row.contestId),'result')) results.set(id,row);
  for(const row of results.values()){
    const contest=contests.get(row.contestId);
    if(!students.has(row.studentId)||!contest) throw new Error('Result references an unknown student or contest.');
    if(row.marks!==undefined&&contest.max!==undefined&&Number(row.marks)>Number(contest.max)) throw new Error(`Marks exceed maximum for ${row.contestId}.`);
  }
  return {...current,courseId,updatedAt,students:[...students.values()],contests:[...contests.values()],results:[...results.values()]};
}

function parseCsv(text:string):string[][] {
  const rows:string[][]=[]; let row:string[]=[]; let field=''; let quoted=false; let closed=false;
  for(let i=0;i<text.length;i++){
    const char=text[i];
    if(quoted){
      if(char==='"'&&text[i+1]==='"'){field+='"';i++;}
      else if(char==='"'){quoted=false;closed=true;}
      else field+=char;
    }else if(char===','||char==='\n'||char==='\r'){
      row.push(field);field='';closed=false;
      if(char!==','){if(char==='\r'&&text[i+1]==='\n')i++;if(row.some(Boolean))rows.push(row);row=[];}
    } else if(char==='"'&&field===''&&!closed){quoted=true;}
    else if(closed||char==='"'){throw new Error('Invalid CSV quoting.');}
    else field+=char;
  }
  if(quoted)throw new Error('Unterminated CSV field.');
  row.push(field);if(row.some(Boolean))rows.push(row);
  return rows;
}

export function ingestFile(format:'csv'|'json',input:string):Import {
  const text=input.replace(/^\uFEFF/,'');
  if(format==='json') return importSchema.parse(JSON.parse(text));
  const [header,...records]=parseCsv(text);
  if(!header||new Set(header).size!==header.length||['student_id','student_name','contest_id','contest_name','contest_date','contest_state','status'].some(name=>!header.includes(name))) throw new Error('Missing or duplicate CSV headers. See the import guide.');
  const items=records.map(fields=>{
    if(fields.length!==header.length)throw new Error('CSV row has the wrong number of fields.');
    const get=Object.fromEntries(header.map((key,i)=>[key,fields[i].trim()||undefined]));
    if(get.eligible&&!['true','false'].includes(get.eligible))throw new Error('CSV eligible must be true or false.');
    const optionalNumber=(key:string)=>get[key]===undefined?undefined:Number(get[key]);
    return {
      student:{id:get.student_id,name:get.student_name,batch:get.batch},
      contest:{id:get.contest_id,name:get.contest_name,date:get.contest_date,max:get.maximum_marks,subject:get.subject,state:get.contest_state,source:get.source},
      result:{studentId:get.student_id,contestId:get.contest_id,status:get.status,eligible:get.eligible===undefined?undefined:get.eligible==='true',marks:get.marks,rank:optionalNumber('rank'),solved:optionalNumber('solved'),seconds:optionalNumber('seconds'),submissionStatus:get.submission_status},
    };
  });
  return importSchema.parse({students:items.map(row=>row.student),contests:items.map(row=>row.contest),results:items.map(row=>row.result)});
}

const cursor=z.string().min(1).max(1000).optional();
const contestPage=z.object({items:z.array(contestSchema).max(10000),next:cursor,checkpoint:cursor});
const resultPage=z.object({items:z.array(z.object({student:studentSchema,result:resultSchema})).max(50000),next:cursor});
export interface DataSource {
  contests(params:{courseId:string;since?:string;cursor?:string}):Promise<z.infer<typeof contestPage>>;
  results(params:{courseId:string;contestId:string;cursor?:string}):Promise<z.infer<typeof resultPage>>;
}
export function httpSource(base:string,token:string):DataSource {
  const root=new URL(base.endsWith('/')?base:base+'/');
  if(root.protocol!=='https:'||root.username||root.password||root.search||root.hash||!token) throw new Error('Configure a fixed HTTPS source and its server-side token.');
  async function request<T>(path:string,params:Record<string,string|undefined>,schema:z.ZodType<T>):Promise<T>{
    const url=new URL(path,root);
    for(const [key,value] of Object.entries(params))if(value)url.searchParams.set(key,value);
    for(let attempt=0;attempt<3;attempt++){
      const response=await fetch(url,{headers:{authorization:`Bearer ${token}`,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
      if(response.status===401||response.status===403)throw new Error('Source authorization expired or access was denied.');
      if([429,502,503,504].includes(response.status)&&attempt<2){
        const header=response.headers.get('retry-after');
        const delay=header?(Number.isFinite(Number(header))?Number(header)*1000:Date.parse(header)-Date.now()):1000*2**attempt;
        await response.body?.cancel();
        if(Number.isFinite(delay)&&delay>30000)throw new Error('Source requested an extended retry interval.');
        await new Promise(resolve=>setTimeout(resolve,Math.max(1000,Number.isFinite(delay)?delay:1000)));
        continue;
      }
      if(!response.ok)throw new Error(`Source request failed (HTTP ${response.status}).`);
      const reader=response.body?.getReader();
      if(!reader)throw new Error('Source response body was missing.');
      const chunks:Uint8Array[]=[];let size=0;
      while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.length;if(size>12_000_000){await reader.cancel();throw new Error('Source response exceeded the page limit.');}chunks.push(chunk.value);}
      return schema.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    }
    throw new Error('Source retry limit reached.');
  }
  return {contests:params=>request('contests',params,contestPage),results:params=>request('results',params,resultPage)};
}

async function pages<T>(load:(cursor?:string)=>Promise<{items:T[];next?:string;checkpoint?:string}>){
  const items:T[]=[];const visited=new Set<string>();let next:string|undefined;let checkpoint:string|undefined;
  for(let count=0;count<1000;count++){
    const page=await load(next);
    items.push(...page.items);
    if(items.length>500000)throw new Error('Source pagination exceeded its row limit.');
    checkpoint=page.checkpoint??checkpoint;
    if(!page.next)return {items,checkpoint};
    if(visited.has(page.next))throw new Error('Source repeated a page cursor.');
    visited.add(page.next);next=page.next;
  }
  throw new Error('Source exceeded its page limit.');
}

export async function synchronize(previous:Dataset,source:DataSource,now:string,report?:(progress:Progress)=>Promise<unknown>){
  const catalog=await pages(cursor=>source.contests({courseId,since:previous.cursor,cursor}));
  const patch:Import={courseId,students:[],contests:[],results:[]};
  const warnings:string[]=[];
  const discovered=unique(catalog.items,item=>item.id,'contest');
  const progress:Progress={discovered:discovered.size,synchronized:0,students:0,results:0,failed:0,incomplete:0};
  const students=new Set<string>();
  const results=new Set<string>();
  await report?.({...progress});
  for(const contest of discovered.values()){
    let record:Contest=contest;
    if(contest.state!=='cancelled'){
      try{
        const {items}=await pages(cursor=>source.results({courseId,contestId:contest.id,cursor}));
        if(items.some(row=>row.result.contestId!==contest.id||row.result.studentId!==row.student.id))throw new Error('Source returned mismatched result identifiers.');
        patch.students.push(...items.map(row=>row.student));patch.results.push(...items.map(row=>row.result));
        for(const item of items){students.add(item.student.id);results.add(resultKey(item.result.studentId,item.result.contestId));}
      }catch(error){
        progress.failed++;
        warnings.push(`${contest.id}: ${error instanceof Error ? error.message : 'Source error'}`);
        record={...contest,state:'partial'};
      }
      if(record.state!=='complete'&&record===contest)warnings.push(`${contest.id}: ${record.state} upstream`);
    }
    patch.contests.push(record);
    if(record.state==='complete'||record.state==='cancelled')progress.synchronized++;
    else progress.incomplete++;
    progress.students=students.size;progress.results=results.size;
    await report?.({...progress});
  }
  const data=merge(previous,patch,warnings.length ? previous.updatedAt : now);
  data.cursor=warnings.length ? previous.cursor : (catalog.checkpoint??now);
  return {data,warnings};
}
