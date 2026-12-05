import {createHmac,randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {z} from 'zod';
const derive=promisify(scrypt);
const accounts=z.record(z.string().regex(/^[A-Za-z0-9_.@-]{1,100}$/),z.object({salt:z.string().regex(/^[a-f0-9]{32}$/),hash:z.string().regex(/^[a-f0-9]{128}$/),role:z.enum(['member','admin'])}));
export type Identity={user:string;role:'member'|'admin';studentId?:string};
export const cookieName='newton_analytics_session';
export const maxAge=60*60*8;
let cachedAccounts: {raw:string; values:Map<string,z.infer<typeof accounts>[string]>}|undefined;
function users(){
  const raw=process.env.AUTH_USERS??'{}';
  if(!cachedAccounts||cachedAccounts.raw!==raw)cachedAccounts={raw,values:new Map(Object.entries(accounts.parse(JSON.parse(raw))))};
  return cachedAccounts.values;
}
function secret(){
  const value=process.env.SESSION_SECRET??'';
  if(value.length<32)throw new Error('Set a session secret of at least 32 characters.');
  return value;
}
function mac(value:string){return createHmac('sha256',secret()).update(value).digest();}
export function seal(scope:string,payload:object){
  const value=Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${value}.${mac(scope+':'+value).toString('base64url')}`;
}
export function unseal(scope:string,token:string|undefined){
  if(!token||token.length>2048)return null;
  const [value,signature,extra]=token.split('.');
  if(!value||!signature||extra!==undefined)return null;
  try{
    const supplied=Buffer.from(signature,'base64url');
    const expected=mac(scope+':'+value);
    if(supplied.length===expected.length&&timingSafeEqual(supplied,expected)){
      return JSON.parse(Buffer.from(value,'base64url').toString()) as unknown;
    }
  }catch{return null;}
  return null;
}
export async function generateHash(password:string){
  if(password.length<12||password.length>256)throw new Error('Use a password between 12 and 256 characters.');
  const salt=randomBytes(16).toString('hex');
  return {salt,hash:(await derive(password,salt,64) as Buffer).toString('hex')};
}

export async function checkPassword(user:string,password:string):Promise<Identity|null>{
  const account=users().get(user);
  const key=await derive(password,account?.salt??'00000000000000000000000000000000',64) as Buffer;
  const valid=timingSafeEqual(key,Buffer.from(account?.hash??'00'.repeat(64),'hex'));
  return valid&&account?{user,role:account.role}:null;
}
export function issue(identity:Identity,now=Date.now()){
  const account=users().get(identity.user);
  if(!account||account.role!==identity.role)throw new Error('Account is unavailable.');
  const value=Buffer.from(JSON.stringify({user:identity.user,exp:now+maxAge*1000,nonce:randomBytes(16).toString('hex')})).toString('base64url');
  return `${value}.${mac(value+account.hash).toString('base64url')}`;
}
export function verify(token:string|undefined,now=Date.now()):Identity|null{
  if(!token||token.length>2048)return null;
  const [value,signature,extra]=token.split('.');
  if(!value||!signature||extra!==undefined)return null;
  try{
    const body=z.object({user:z.string(),exp:z.number()}).parse(JSON.parse(Buffer.from(value,'base64url').toString()));
    const account=users().get(body.user);
    if(!account||body.exp<=now)return null;
    const supplied=Buffer.from(signature,'base64url');
    const expected=mac(value+account.hash);
    return supplied.length===expected.length&&timingSafeEqual(supplied,expected)?{user:body.user,role:account.role}:null;
  }catch{return null;}
}
export function authorized(identity:Identity|null,admin=false){return Boolean(identity&&(!admin||identity.role==='admin'));}
export function sameOrigin(origin:string|null,requestUrl:string,allowedOrigin=process.env.APP_ORIGIN){
  return Boolean(origin&&origin===(allowedOrigin||new URL(requestUrl).origin));
}

export function localOrigin(host:string|null){
  return host&&/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host)?`http://${host}`:null;
}
const limits=new Map<string,{hits:number;reset:number}>();
export function allowed(key:string,max:number,interval:number,now=Date.now()){
  if(limits.size>=5000)for(const [entry,record] of limits)if(record.reset<=now)limits.delete(entry);
  const record=limits.get(key);
  if(!record||record.reset<=now){
    if(limits.size>=5000)return false;
    limits.set(key,{hits:1,reset:now+interval});
    return true;
  }
  record.hits++;
  return record.hits<=max;
}
