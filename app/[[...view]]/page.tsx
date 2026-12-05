import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { HostedDashboard } from '../hosted-dashboard';
import { PortalEntry } from '../portal-entry';
import { WorkspaceApp } from '../workspace';
import { cookieName, verify } from '../../src/auth';
import { isCloud } from '../../src/cloud-store';
import { portalIdentity, portalLoginEnabled, portalSessionCookie } from '../../src/portal-auth';
const views=['leaderboard','overview','contests','students','compare','methodology','sync','connection','settings','board-review','connect','admin','my-standings'];
export default async function Page({params}:{params:Promise<{view?:string[]}>}){
  const {view=[]}=await params;
  if(view.length>2||(view.length>0&&!views.includes(view[0]))||(view[1]&&!['contests','students','compare'].includes(view[0])))notFound();
  const studentLogin=isCloud()&&portalLoginEnabled();
  if(view[0]==='connect')return <PortalEntry enabled={studentLogin}/>;
  if(view[0]==='admin')return <WorkspaceApp view="overview" adminEntry/>;
  if(studentLogin){
    const jar=await cookies();
    const student=portalIdentity(jar.get(portalSessionCookie)?.value);
    if(!student&&!verify(jar.get(cookieName)?.value))redirect('/connect');
    if(student&&!view.length)redirect('/my-standings');
  }
  if(process.env.DEPLOY_SNAPSHOT_MODE==='true')return <HostedDashboard view={view[0]??'overview'} selected={view[1]}/>;
  return <WorkspaceApp view={view[0]??'overview'} selected={view[1]} studentLogin={studentLogin}/>;
}
