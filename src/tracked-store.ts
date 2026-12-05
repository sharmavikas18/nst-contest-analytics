import { readFile, writeFile, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { trackedSchema, type TrackedReview } from './tracked.ts';

const target=()=>resolve(process.env.TRACKED_RESULTS_FILE||'data/tracked-results.json');
export async function readTracked(){
  try{return trackedSchema.parse(JSON.parse(await readFile(target(),'utf8')));}
  catch(error){
    if((error as NodeJS.ErrnoException).code==='ENOENT')return undefined;
    throw error;
  }
}
export async function writeTracked(review:TrackedReview){
  const filename=target();
  const staging=`${filename}.${process.pid}.tmp`;
  await writeFile(staging,JSON.stringify(trackedSchema.parse(review),null,2)+'\n',{mode:0o600,flag:'wx'});
  await rename(staging,filename);
}
