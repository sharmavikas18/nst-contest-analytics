import { z } from 'zod';
import { maxAge, seal, unseal, type Identity } from './auth';
import { activationUrl, courseId } from './model';

export const portalChallengeCookie='newton_portal_challenge';
export const portalSessionCookie='newton_portal_session';
const portalOrigin='https://my.newtonschool.co';
const studentKey=z.string().regex(/^[a-z0-9_.-]{1,120}$/);
const deviceCode=z.string().min(8).max(512);
const interval=z.number().int().min(5).max(30);
const challenge=z.object({deviceCode,expiresAt:z.number(),nextPoll:z.number(),interval});
const authorization=z.object({
  device_code:deviceCode,
  user_code:z.string().regex(/^[A-Za-z0-9-]{4,40}$/),
  expires_in:z.number().int().min(30).max(1800),
  interval:z.number().int().min(1).max(30).default(5),
});
const tokenReply=z.object({access_token:z.string().min(10).max(8192)});
const profile=z.object({username:z.string().toLowerCase().pipe(studentKey)});
const assignedCourse=z.object({hash:z.string()});
const learningUnits=z.array(assignedCourse).default([]);
const enrolledCourse=assignedCourse.extend({learning_unit_courses:learningUnits});
const courseEntry=z.object({hash:z.string().optional(),
  children_courses:z.object({
    admin_unit_courses:z.array(enrolledCourse).nullish(),
    learning_unit_courses:learningUnits,
  }).nullish(),
});
const courseReply=z.union([z.array(courseEntry),z.object({results:z.array(courseEntry)})]);
type Challenge=z.infer<typeof challenge>;

export const portalLoginEnabled=()=>Boolean(process.env.NEWTON_DEVICE_CLIENT_ID);

function deviceRequest(path:'authorize'|'token',fields:Record<string,string>={}){
  const clientId=process.env.NEWTON_DEVICE_CLIENT_ID;
  if(!clientId)throw new Error('Newton School student sign-in is awaiting setup.');
  return fetch(`${portalOrigin}/api/v1/user/device/${path}/`,{
    method:'POST',headers:{Accept:'application/json'},body:new URLSearchParams({client_id:clientId,...fields}),
    cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6500),
  });
}

function pending(request:Challenge){
  return {status:'waiting' as const,interval:request.interval,
    cookie:seal('portal-device',request),maxAge:Math.max(1,Math.ceil((request.expiresAt-Date.now())/1000))};
}

export async function startPortalLogin(){
  const response=await deviceRequest('authorize');
  if(!response.ok)throw new Error('Newton School could not generate a connection code.');
  const data=authorization.parse(await response.json());
  const now=Date.now();
  const seconds=Math.max(data.interval,5);
  const request={deviceCode:data.device_code,expiresAt:now+data.expires_in*1000,nextPoll:now+seconds*1000,interval:seconds};
  return {...pending(request),userCode:data.user_code,activationUrl,expiresAt:request.expiresAt};
}

async function portalGet(path:string,token:string){
  const response=await fetch(portalOrigin+path,{
    headers:{Accept:'application/json',Authorization:'Bearer '+token},
    cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6500),
  });
  if(!response.ok)throw new Error('Newton School could not verify your course account.');
  return response.json() as Promise<unknown>;
}

export async function finishPortalLogin(cookie:string|undefined){
  const parsed=challenge.safeParse(unseal('portal-device',cookie));
  const now=Date.now();
  if(!parsed.success||parsed.data.expiresAt<=now)return {status:'expired' as const};
  const request=parsed.data;
  if(request.nextPoll>now)return {...pending(request),interval:Math.ceil((request.nextPoll-now)/1000)};
  const response=await deviceRequest('token',{device_code:request.deviceCode});
  if(!response.ok){
    const error=z.object({error:z.string().optional(),error_code:z.string().optional(),message:z.string().optional()})
      .safeParse(await response.json().catch(()=>null)).data;
    if(response.status===429||error?.error==='slow_down')request.interval=Math.min(30,request.interval+5);
    else if(response.status!==400||!(error?.error==='authorization_pending'||error?.error_code==='E1188'||/pending/i.test(error?.message??''))){
      return {status:error?.error==='expired_token'?'expired' as const:'denied' as const};
    }
    request.nextPoll=Date.now()+request.interval*1000;
    return pending(request);
  }
  const {access_token}=tokenReply.parse(await response.json());
  // Use the issued token only inside this request. It never enters the session or logs.
  const [account,applied]=await Promise.all([
    portalGet('/api/v1/user/me/',access_token),
    portalGet('/api/v2/course/all/applied/?pagination=false&completed=false',access_token),
  ]);
  const username=profile.safeParse(account);
  const enrolled=courseReply.parse(applied);
  const entries=Array.isArray(enrolled)?enrolled:enrolled.results;
  const eligible=entries.some(entry=>entry.hash===courseId||
    entry.children_courses?.learning_unit_courses.some(unit=>unit.hash===courseId)||
    entry.children_courses?.admin_unit_courses?.some(course=>course.hash===courseId||course.learning_unit_courses.some(unit=>unit.hash===courseId)));
  if(!eligible||!username.success)return {status:'denied' as const};
  const studentId=username.data.username;
  return {status:'connected' as const,session:seal('portal-session',{studentId,exp:Date.now()+maxAge*1000})};
}

export function portalIdentity(cookie:string|undefined):Identity|null{
  const session=z.object({studentId:studentKey,exp:z.number()}).safeParse(unseal('portal-session',cookie));
  if(!session.success||session.data.exp<=Date.now())return null;
  return {user:session.data.studentId,role:'member',studentId:session.data.studentId};
}
