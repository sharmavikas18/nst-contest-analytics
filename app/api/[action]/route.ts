import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { allowed, authorized, checkPassword, cookieName, localOrigin, issue, maxAge, sameOrigin, verify } from '../../../src/auth';
import { ingestFile } from '../../../src/ingestion';
import { dashboardSnapshot } from '../../../src/snapshot';
import { settingsSchema } from '../../../src/model';
import { backgroundAllowed, enqueue, liveSourceConfigured, readWorkspace, writeSettings } from '../../../src/store';
import { readBoards, mergeBoards } from '../../../src/standings-store';
import { boardBatchSchema } from '../../../src/standings';
import { readTracked } from '../../../src/tracked-store';
import { connectNewton, disconnectNewton, isLocal, newtonConnection } from '../../../src/newton';
import { cloudWorkspace, isCloud, readCloudSnapshot, writeCloudSnapshot } from '../../../src/cloud-store';
import { finishPortalLogin, portalChallengeCookie, portalIdentity, portalLoginEnabled, portalSessionCookie, startPortalLogin } from '../../../src/portal-auth';
import { refreshFridayStandings, verifyFridayRequest } from '../../../src/friday-sync';

export const runtime='nodejs';
export const dynamic='force-dynamic';
type Route={params:Promise<{action:string}>};
const respond=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const fail=(error:string,status:number)=>respond({error},status);
const session=(request:NextRequest)=>isLocal()?{user:'local-owner',role:'admin' as const,studentId:undefined}:
  (isCloud()&&portalLoginEnabled()?portalIdentity(request.cookies.get(portalSessionCookie)?.value):null)??verify(request.cookies.get(cookieName)?.value);
function allowedOrigin(request:NextRequest){
  if(isLocal())return localOrigin(request.headers.get('host'));
  const origin=request.headers.get('origin');
  const additionalOrigins=(process.env.APP_ADDITIONAL_ORIGINS??'').split(',').map(value=>value.trim()).filter(Boolean);
  const vercelOrigins=[process.env.VERCEL_PROJECT_PRODUCTION_URL,process.env.VERCEL_URL]
    .filter(Boolean).map(host=>`https://${host}`);
  return isCloud()&&origin&&[...additionalOrigins,...vercelOrigins].includes(origin)?origin:process.env.APP_ORIGIN;
}

function download(snapshot:unknown){
  const response=respond(snapshot);
  response.headers.set('Content-Disposition','attachment; filename="newton-contest-snapshot.json"');
  return response;
}

async function body(request:NextRequest,limit:number){
  const reader=request.body?.getReader();
  if(!reader)throw new Error('Request body required.');
  const chunks:Uint8Array[]=[];let size=0;
  while(true){
    const chunk=await reader.read();if(chunk.done)break;
    size+=chunk.value.length;
    if(size>limit){await reader.cancel();throw new Error('Request exceeds permitted size.');}
    chunks.push(chunk.value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}
export async function GET(request:NextRequest,{params}:Route){
  const {action}=await params;
  if(isLocal()&&(!localOrigin(request.headers.get('host'))||request.headers.get('sec-fetch-site')==='cross-site'))return fail('Open the application on this computer.',403);
  if(!['workspace','standings','snapshot'].includes(action))return fail('Route unavailable.',404);
  const identity=action==='workspace'&&request.nextUrl.searchParams.get('admin')==='1'&&!isLocal()
    ?verify(request.cookies.get(cookieName)?.value):session(request);
  if(request.nextUrl.searchParams.get('admin')==='1'&&identity?.role!=='admin')return fail('Administrator access required.',401);
  if(!authorized(identity))return fail('Sign in with an authorized course account.',401);
  if(!allowed(`read:${identity!.user}`,240,60000))return fail('Please wait before requesting more data.',429);
  try{
    if(isCloud()){
      if(action==='snapshot'&&identity!.role!=='admin')return fail('Administrator access required.',403);
      const saved=await readCloudSnapshot();
      if(action==='workspace')return respond({...cloudWorkspace(saved?.snapshot,identity!.role==='admin'),studentId:identity!.studentId});
      if(!saved)return fail('There are no verified contest standings yet.',404);
      if(action==='snapshot')return download(saved.snapshot);
      return respond({boards:saved.snapshot.boards});
    }
    const connection=await newtonConnection();
    if(action==='snapshot'){
      if(connection.state!=='connected'||!isLocal()||identity!.role!=='admin')return fail('Connect Newton School on this computer.',409);
      const review=await readTracked();
      if(!review)return fail('There are no reviewed contest standings to export.',404);
      const snapshot=dashboardSnapshot.parse({format:'newton-contest-analytics-v1',exportedAt:new Date().toISOString(),review,boards:await readBoards()});
      return download(snapshot);
    }
    if(action==='standings'){
      if(connection.state!=='connected'||!isLocal())return fail('Connect Newton School on this computer.',409);
      return respond({boards:await readBoards()});
    }
    const workspace=await readWorkspace(identity!.role==='admin',connection,request.nextUrl.searchParams.get('history')==='full'?30:1);
    const tracked=connection.state==='connected'&&isLocal()?await readTracked():undefined;
    return respond({...workspace,tracked});
  }
  catch(error){console.error('Workspace storage error:',error instanceof Error?error.name:'Error');return fail('Workspace storage is unavailable.',503);}
}
export async function POST(request:NextRequest,{params}:Route){
  const {action}=await params;
  if(action==='friday-refresh'){
    if(!isCloud()||!verifyFridayRequest(request.headers.get('authorization')))return fail('Route unavailable.',404);
    try{return respond(await refreshFridayStandings());}
    catch(error){
      console.error('Friday standings refresh failed:',error instanceof Error?error.name:'Unknown error');
      return fail('The Friday assignment standings were not refreshed.',503);
    }
  }
  const origin=allowedOrigin(request);
  if(!origin||!sameOrigin(request.headers.get('origin'),request.url,origin))return fail('Request origin is not permitted.',403);
  try{
    if(action==='portal-start'||action==='portal-finish'||action==='portal-cancel'){
      if(!isCloud()||!portalLoginEnabled())return fail('Newton School student sign-in is awaiting setup.',503);
      if(!allowed(`portal:${action}`,120,60000))return fail('Too many requests. Try again shortly.',429);
      const options={httpOnly:true,secure:true,sameSite:'strict' as const,path:'/'};
      if(action==='portal-start'){
        const start=await startPortalLogin();
        const response=respond({userCode:start.userCode,activationUrl:start.activationUrl,interval:start.interval,expiresAt:start.expiresAt});
        response.cookies.set(portalChallengeCookie,start.cookie,{...options,maxAge:start.maxAge});
        return response;
      }
      const result=action==='portal-cancel'?{status:'canceled' as const}:await finishPortalLogin(request.cookies.get(portalChallengeCookie)?.value);
      if(result.status==='waiting'){
        const response=respond({status:result.status,interval:result.interval});
        response.cookies.set(portalChallengeCookie,result.cookie,{...options,maxAge:result.maxAge});
        return response;
      }
      const response=respond({status:result.status});
      response.cookies.set(portalChallengeCookie,'',{...options,maxAge:0});
      if(result.status==='connected'){
        response.cookies.set(portalSessionCookie,result.session,{...options,maxAge});
        response.cookies.set(cookieName,'',{...options,maxAge:0});
      }
      return response;
    }
    if(action==='login'){
      if(isLocal())return fail('The local workspace uses Newton School approval.',400);
      if(!origin.startsWith('https://'))return fail('Private sign-in requires HTTPS.',503);
      if(!allowed('login:global',80,60000))return fail('Too many sign-in attempts. Try again later.',429);
      const {user,password}=z.object({user:z.string().min(1).max(100),password:z.string().min(1).max(256)}).parse(await body(request,8192));
      if(!allowed(`login:${user.toLowerCase()}`,8,300000))return fail('Too many sign-in attempts. Try again later.',429);
      const identity=await checkPassword(user,password);
      if(!identity)return fail('Sign-in failed.',401);
      const response=respond({ok:true});
      response.cookies.set(cookieName,issue(identity),{httpOnly:true,sameSite:'strict',secure:true,path:'/',maxAge});
      response.cookies.set(portalSessionCookie,'',{httpOnly:true,sameSite:'strict',secure:true,path:'/',maxAge:0});
      return response;
    }
    const identity=session(request);
    if(!identity)return fail('Sign in with an authorized course account.',401);
    if(action==='logout'){
      const response=respond({ok:true});
      for(const name of [cookieName,portalSessionCookie,portalChallengeCookie])response.cookies.set(name,'',{httpOnly:true,sameSite:'strict',secure:origin.startsWith('https://'),path:'/',maxAge:0});
      return response;
    }
    if(!authorized(identity,true))return fail('Administrator access required.',403);
    if(!allowed(`write:${identity.user}`,20,60000))return fail('Too many requests. Try again later.',429);
    if(isCloud()){
      if(action!=='cloud-snapshot')return fail('This action requires a connected Newton School provider.',409);
      const snapshot=dashboardSnapshot.parse(await body(request,4_000_000));
      const conflict=await writeCloudSnapshot(snapshot);
      return conflict?fail(conflict,409):respond({message:'Verified standings published.'});
    }
    if(action==='newton-connect')return respond(await connectNewton(),202);
    if(action==='newton-check')return respond(await newtonConnection(true));
    if(action==='newton-disconnect'){await disconnectNewton();return respond({message:'Newton School disconnected.'});}
    const connection=await newtonConnection();
    if(connection.state!=='connected')return fail('Connect Newton School before accessing course records.',409);
    if(action==='standings'){
      if(!isLocal())return fail('Leaderboard review is available only in the local workspace.',403);
      const boards=boardBatchSchema.parse(await body(request,12_000_000));
      const tracked=await readTracked();
      const known=new Set(tracked?.courses.flatMap(course=>course.contests.map(contest=>contest.id)));
      if(boards.some(board=>!known.has(board.id)))return fail('Review the assignment catalog before saving unfamiliar contest IDs.',400);
      return respond(await mergeBoards(boards));
    }
    if(action==='sync'){
      if(!liveSourceConfigured())return fail('Newton School account is connected, but its official client does not expose a class-wide contest marks feed.',409);
      await enqueue('sync');
      return respond({message:'Refresh queued. Keep the synchronization worker running.'},202);
    }
    if(action==='import'){
      const input=z.object({format:z.enum(['csv','json']),text:z.string()}).parse(await body(request,12_000_000));
      const parsed=ingestFile(input.format,input.text);
      await enqueue('import',JSON.stringify(parsed));
      return respond({message:'Import queued for validation and ingestion.'},202);
    }
    if(action==='settings'){
      const settings=settingsSchema.parse(await body(request,2000000));
      if(settings.scheduleMinutes>0&&!backgroundAllowed())return fail('Scheduled synchronization requires a provider approved for background access.',409);
      await writeSettings(settings);
      return respond({message:'Settings saved.'});
    }
    return fail('Route unavailable.',404);
  }catch(error){
    if(error instanceof z.ZodError)return fail(error.issues[0]?.message??'Invalid request.',400);
    if(error instanceof SyntaxError)return fail('Input contains invalid JSON.',400);
    if(error instanceof Error&&/^(CSV |Missing or duplicate|Invalid CSV|Unterminated CSV|Request |Weight refers)/.test(error.message))return fail(error.message,400);
    console.error('Mutation error:',error instanceof Error?error.name:'Error');
    return fail('The request could not be completed.',503);
  }
}
