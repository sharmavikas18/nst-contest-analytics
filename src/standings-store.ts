import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {boardHistorySchema,type Board} from './standings.ts';

const filename=()=>resolve(process.env.CONTEST_STANDINGS_FILE||'data/full-standings.json');
export async function readBoards(){
  try{return boardHistorySchema.parse(JSON.parse(await readFile(filename(),'utf8')));}
  catch(error){if((error as NodeJS.ErrnoException).code==='ENOENT')return [];throw error;}
}

const key=Symbol.for('newton.analytics.full-standings.write');
const root=globalThis as typeof globalThis&{[key]?:Promise<unknown>};
export function mergeBoards(boards:Board[]){
  const next=(root[key]??Promise.resolve()).catch(()=>{}).then(async()=>{
    const existing=new Map((await readBoards()).map(board=>[board.id,board]));
    for(const board of boards){
      const old=existing.get(board.id);
      if(old&&(old.checkedAt>board.checkedAt||(old.status==='complete'&&board.status!=='complete')))continue;
      existing.set(board.id,board);
    }
    const target=filename();
    await mkdir(dirname(target),{recursive:true,mode:0o700});
    const staging=target+'.'+randomUUID()+'.tmp';
    await writeFile(staging,JSON.stringify([...existing.values()]),{mode:0o600,flag:'wx'});
    await rename(staging,target);
    return {received:boards.length,saved:existing.size,readable:[...existing.values()].filter(board=>board.status==='complete').length};
  });
  root[key]=next;
  return next;
}
