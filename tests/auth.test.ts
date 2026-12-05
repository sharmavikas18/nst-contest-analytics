import { afterEach, describe, expect, it, vi } from 'vitest';
import { allowed, authorized, checkPassword, generateHash, issue, sameOrigin, verify } from '../src/auth.ts';

afterEach(()=>vi.unstubAllEnvs());
describe('course access',()=>{
  it('requires valid credentials, limits admins, and invalidates changed or expired sessions',async()=>{
    const account=await generateHash('a membership password');
    vi.stubEnv('AUTH_USERS',JSON.stringify({alice:{...account,role:'member'}}));
    vi.stubEnv('SESSION_SECRET','a strong session signing test secret');
    const identity=await checkPassword('alice','a membership password');
    expect(identity).toEqual({user:'alice',role:'member'});
    expect(await checkPassword('alice','incorrect password')).toBeNull();
    expect(await checkPassword('missing','a membership password')).toBeNull();
    expect(authorized(identity)).toBe(true);
    expect(authorized(identity,true)).toBe(false);
    expect(authorized(null)).toBe(false);
    const token=issue(identity!,1000);
    expect(verify(token,2000)).toEqual(identity);
    expect(verify(token+'.forged',2000)).toBeNull();
    expect(verify(token,1000+8*3600000)).toBeNull();
    vi.stubEnv('AUTH_USERS','{}');
    expect(verify(token,2000)).toBeNull();
  });
  it('checks same origin and rate limits attempts',()=>{
    expect(sameOrigin('https://a.test','https://a.test/path','https://a.test')).toBe(true);
    expect(sameOrigin('https://b.test','https://a.test/path','https://a.test')).toBe(false);
    expect(sameOrigin(null,'https://a.test/path','https://a.test')).toBe(false);
    expect([allowed('test',2,100,0),allowed('test',2,100,1),allowed('test',2,100,2),allowed('test',2,100,100)]).toEqual([true,true,false,true]);
  });
});
