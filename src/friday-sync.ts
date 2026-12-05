import { createHash, timingSafeEqual } from 'node:crypto';
import { writeCloudSnapshot } from './cloud-store';
import { dashboardSnapshot } from './snapshot';

const localTime=new Intl.DateTimeFormat('en-GB',{
  timeZone:'Asia/Kolkata',weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23',
});
const digest=(value:string)=>createHash('sha256').update(value).digest();

export function verifyFridayRequest(authorization:string|null){
  const secret=process.env.CRON_SECRET;
  return Boolean(secret&&secret.length>=16&&authorization&&timingSafeEqual(digest(authorization),digest('Bearer '+secret)));
}

function indiaTime(date:Date){
  return Object.fromEntries(localTime.formatToParts(date).map(part=>[part.type,part.value]));
}

export function isFridayReview(checkedAt:string,now:Date){
  const checked=new Date(checkedAt);
  if(!Number.isFinite(+checked)||checked>now)return false;
  const current=indiaTime(now);
  const captured=indiaTime(checked);
  return current.weekday==='Fri'&&Number(captured.hour)>=15&&
    ['year','month','day'].every(part=>current[part]===captured[part]);
}

export async function refreshFridayStandings(now=new Date()){
  const url=new URL(process.env.NEWTON_ASSIGNMENT_FEED_URL??'');
  const token=process.env.NEWTON_ASSIGNMENT_FEED_TOKEN;
  if(url.protocol!=='https:'||url.username||url.password||url.hash||!token)throw new Error('An authorized assignment feed is required.');
  if(indiaTime(now).weekday!=='Fri'||Number(indiaTime(now).hour)<15)throw new Error('The Friday refresh window has not started.');
  const response=await fetch(url,{
    headers:{authorization:'Bearer '+token,accept:'application/json'},
    cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000),
  });
  if(!response.ok||!response.body)throw new Error('The assignment feed was unavailable.');
  const reader=response.body.getReader();
  const chunks:Uint8Array[]=[];
  let size=0;
  while(true){
    const chunk=await reader.read();
    if(chunk.done)break;
    size+=chunk.value.length;
    if(size>12_000_000){
      await reader.cancel();
      throw new Error('The assignment feed exceeded its permitted size.');
    }
    chunks.push(chunk.value);
  }
  const snapshot=dashboardSnapshot.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  if(!isFridayReview(snapshot.review.checkedAt,new Date()))throw new Error('The assignment feed has not published this Friday’s standings.');
  const conflict=await writeCloudSnapshot(snapshot);
  if(conflict)throw new Error(conflict);
  return {checkedAt:snapshot.review.checkedAt,completeBoards:snapshot.boards.filter(board=>board.status==='complete').length};
}
