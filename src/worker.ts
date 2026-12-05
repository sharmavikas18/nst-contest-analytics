import { claim, currentData, finish, heartbeat, schedule, updateProgress } from './store.ts';
import { httpSource, merge, synchronize } from './ingestion.ts';

let stop=false;
process.on('SIGINT',()=>{stop=true;});
process.on('SIGTERM',()=>{stop=true;});
async function work(){
  await schedule();
  const job=await claim();
  if(!job)return false;
  const timer=setInterval(()=>void heartbeat(job).catch(error=>console.error('Worker heartbeat failed:',error instanceof Error?error.name:'Error')),15000);
  try{
    const previous=await currentData();
    const now=new Date().toISOString();
    if(job.kind==='import'){
      const input=JSON.parse(job.payload??'null');
      const data=merge(previous,input,now);
      const contests=new Map<string,{id:string;state:string}>(input.contests.map((row:{id:string;state:string})=>[row.id,row]));
      const incomplete=[...contests.values()].filter(row=>['partial','pending'].includes(row.state)).length;
      await updateProgress(job,{discovered:contests.size,synchronized:contests.size-incomplete,students:new Set(input.students.map((row:{id:string})=>row.id)).size,results:new Set(input.results.map((row:{studentId:string;contestId:string})=>JSON.stringify([row.studentId,row.contestId]))).size,failed:0,incomplete});
      await finish(job,incomplete?'partial':'succeeded',`Imported ${data.contests.length} contests and ${data.results.length} result records in total.`,incomplete?{...data,updatedAt:previous.updatedAt}:data);
    }else{
      const source=httpSource(process.env.SOURCE_URL??'',process.env.SOURCE_TOKEN??'');
      const {data,warnings}=await synchronize(previous,source,now,progress=>updateProgress(job,progress));
      await finish(job,warnings.length?'partial':'succeeded',warnings.join(' · ')||'Source synchronization completed.',data);
    }
  }catch(error){
    const detail=error instanceof Error?error.message.split('\n')[0]:'Synchronization failed.';
    await finish(job,'failed',detail);
  }finally{clearInterval(timer);}
  return true;
}
console.log('Contest sync worker is running.');
while(!stop){
  let active=false;
  try{active=await work();}catch(error){console.error('Worker storage error:',error instanceof Error?error.name:'Error');}
  if(process.argv.includes('--once'))break;
  if(!active&&!stop)await new Promise(resolve=>setTimeout(resolve,2500));
}
