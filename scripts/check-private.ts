import assert from 'node:assert/strict';

const base=process.env.QA_BASE_URL;
const origin=process.env.QA_ORIGIN;
const password=process.env.QA_PASSWORD;
assert(base&&origin&&password,'Configure the URL, origin, and accounts of an isolated private QA app.');
const request=async(path:string,input?:unknown,cookie?:string,requestOrigin=origin)=>fetch(`${base}/api/${path}`,{
  method:input===undefined?'GET':'POST',
  headers:{...(cookie?{cookie}:{}),...(input!==undefined?{origin:requestOrigin,'content-type':'application/json'}:{})},
  body:input===undefined?undefined:JSON.stringify(input),
});

assert.equal((await request('workspace')).status,401);
assert.equal((await request('login',{user:'qa-admin',password},undefined,'https://other.qa.test')).status,403);
async function login(user:string){
  const response=await request('login',{user,password});
  assert.equal(response.status,200);
  const cookie=response.headers.get('set-cookie')??'';
  assert.match(cookie,/HttpOnly/i);
  assert.match(cookie,/Secure/i);
  assert.match(cookie,/SameSite=strict/i);
  return cookie.split(';')[0];
}
const admin=await login('qa-admin');
const member=await login('qa-member');
assert.equal((await request('newton-connect',{},member)).status,403);
const workspace=await request('workspace',undefined,admin);
assert.equal(workspace.status,200);
const body=await workspace.json();
assert.equal(body.local,false);
assert.notEqual(body.connection.state,'connected','Run with no live provider to test the disconnected gate.');
assert.deepEqual(body.data.results,[]);
assert.deepEqual(body.history,[]);
assert.equal((await request('sync',{},admin)).status,409);
assert.equal((await request('import',{},admin)).status,409);
console.log('Private access controls and disconnected data gate passed.');
