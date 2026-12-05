import { afterEach, expect, test, vi } from 'vitest';
import { seal, verify } from '../src/auth';
import { isFridayReview, verifyFridayRequest } from '../src/friday-sync';
import { finishPortalLogin, portalIdentity, startPortalLogin } from '../src/portal-auth';

afterEach(()=>{
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('connected students cannot use their session as an administrator credential',()=>{
  vi.stubEnv('SESSION_SECRET','portal-session-secret-for-unit-tests');
  const value=seal('portal-session',{studentId:'student.1',exp:Date.now()+60000});
  expect(portalIdentity(value)).toEqual({user:'student.1',role:'member',studentId:'student.1'});
  expect(verify(value)).toBeNull();
  expect(portalIdentity(value+'x')).toBeNull();
  expect(portalIdentity(seal('portal-session',{studentId:'student.1',exp:Date.now()-1000}))).toBeNull();
});

test('a new Friday review must occur after 3 p.m. IST on the same Friday',()=>{
  const friday=new Date('2026-12-04T09:45:00Z');
  expect(isFridayReview('2026-12-04T09:30:00Z',friday)).toBe(true);
  expect(isFridayReview('2026-12-04T09:29:59Z',friday)).toBe(false);
  expect(isFridayReview('2026-11-27T09:30:00Z',friday)).toBe(false);
  expect(isFridayReview('2026-12-04T10:00:00Z',friday)).toBe(false);
  expect(isFridayReview('2026-12-04T09:30:00Z',new Date('2026-12-05T00:00:00Z'))).toBe(false);
});

test('weekly refresh requires the configured scheduler credential',()=>{
  vi.stubEnv('CRON_SECRET','scheduler-secret-for-unit-tests');
  expect(verifyFridayRequest('Bearer scheduler-secret-for-unit-tests')).toBe(true);
  expect(verifyFridayRequest('Bearer incorrect')).toBe(false);
  expect(verifyFridayRequest(null)).toBe(false);
});

test('device authentication waits for Newton and admits only a verified member',async()=>{
  vi.useFakeTimers();
  vi.stubEnv('SESSION_SECRET','portal-session-secret-for-unit-tests');
  vi.stubEnv('NEWTON_DEVICE_CLIENT_ID','public-test-client');
  const upstream=vi.fn()
    .mockResolvedValueOnce(Response.json({device_code:'test-device-code',user_code:'ABCD-1234',expires_in:600,interval:5}))
    .mockResolvedValueOnce(Response.json({error_code:'E1188'},{status:400}))
    .mockResolvedValueOnce(Response.json({access_token:'limited-test-access-token'}))
    .mockResolvedValueOnce(Response.json({username:'Student.1'}))
    .mockResolvedValueOnce(Response.json({results:[{children_courses:{admin_unit_courses:[{hash:'u4fvf1rm9v2e'}]}}]}));
  vi.stubGlobal('fetch',upstream);
  const started=await startPortalLogin();
  expect(started.userCode).toBe('ABCD-1234');
  expect(await finishPortalLogin(started.cookie)).toMatchObject({status:'waiting'});
  expect(upstream).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(5000);
  const pending=await finishPortalLogin(started.cookie);
  if(pending.status!=='waiting')throw new Error('Newton should still be waiting for approval.');
  vi.advanceTimersByTime(5000);
  const approved=await finishPortalLogin(pending.cookie);
  if(approved.status!=='connected')throw new Error('Newton should approve the enrolled student.');
  expect(portalIdentity(approved.session)).toMatchObject({role:'member',studentId:'student.1'});
  expect(upstream.mock.calls[3][1].headers.Authorization).toBe('Bearer limited-test-access-token');
  expect(JSON.stringify(approved)).not.toContain('limited-test-access-token');
});

test('a verified Newton account outside the authorized cohort receives no session',async()=>{
  vi.stubEnv('SESSION_SECRET','portal-session-secret-for-unit-tests');
  vi.stubEnv('NEWTON_DEVICE_CLIENT_ID','public-test-client');
  const session=seal('portal-device',{deviceCode:'test-device-code',expiresAt:Date.now()+60000,nextPoll:0,interval:5});
  vi.stubGlobal('fetch',vi.fn()
    .mockResolvedValueOnce(Response.json({access_token:'limited-test-access-token'}))
    .mockResolvedValueOnce(Response.json({username:'student.2'}))
    .mockResolvedValueOnce(Response.json([{hash:'different-course'}])));
  expect(await finishPortalLogin(session)).toEqual({status:'denied'});
});
