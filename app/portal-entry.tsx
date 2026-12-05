'use client';

import Link from 'next/link';
import { ArrowRight, BookOpenCheck, Copy, ExternalLink, LockKeyhole } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from './ui';

type Pairing={activationUrl:string;userCode:string;expiresAt:number;interval:number};
type Approval={status:'waiting';interval:number}|{status:'expired'|'denied'|'connected'};

async function submit<T>(action:string,signal?:AbortSignal):Promise<T>{
  const response=await fetch('/api/'+action,{method:'POST',cache:'no-store',signal});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error??'Newton School sign-in could not be completed.');
  return result;
}

export function PortalEntry({enabled}:{enabled:boolean}){
  const [busy,setBusy]=useState(false);
  const [copied,setCopied]=useState(false);
  const [pairing,setPairing]=useState<Pairing|null>(null);
  const [error,setError]=useState('');

  useEffect(()=>{
    if(!pairing)return;
    const controller=new AbortController();
    let timer:number;
    function pollAfter(seconds:number){
      timer=window.setTimeout(()=>void check(),seconds*1000);
    }
    async function check(){
      if(!pairing||controller.signal.aborted)return;
      if(Date.now()>=pairing.expiresAt){
        setError('The Newton School code expired. Generate a new code to continue.');
        setPairing(null);
        return;
      }
      try{
        const reply=await submit<Approval>('portal-finish',controller.signal);
        if(controller.signal.aborted)return;
        if(reply.status==='waiting'){
          setError('');
          pollAfter(reply.interval);
          return;
        }
        if(reply.status==='connected'){
          window.location.replace('/my-standings');
          return;
        }
        setError(reply.status==='expired'?'The Newton School code expired. Generate a new code to continue.':
          'Newton School did not verify an eligible course account. Sign in with your course account and try again.');
        setPairing(null);
      }catch{
        if(controller.signal.aborted)return;
        setError('Checking approval again. Keep this tab open.');
        pollAfter(10);
      }
    }
    pollAfter(pairing.interval);
    return ()=>{controller.abort();window.clearTimeout(timer);};
  },[pairing]);

  async function start(){
    setBusy(true);
    setCopied(false);
    setError('');
    try{setPairing(await submit<Pairing>('portal-start'));}
    catch(error){setError(error instanceof Error?error.message:'Newton School could not start the connection.');}
    finally{setBusy(false);}
  }

  async function cancel(){
    setPairing(null);
    setError('');
    setBusy(true);
    try{await submit('portal-cancel');}
    catch{setError('The previous code will expire automatically.');}
    finally{setBusy(false);}
  }

  return <main className="portal-entry">
    <header className="portal-masthead">
      <div className="portal-brand"><span><BookOpenCheck size={21}/></span><div><strong>Contest Analytics</strong><small>Newton School</small></div></div>
      <Link className="portal-admin" href="/admin">Administrator sign-in <ArrowRight size={15}/></Link>
    </header>
    <div className="portal-grid">
      <div className="portal-intro">
        <h1>See where<br className="portal-title-break"/> you stand<span>.</span></h1>
        <p>Track the questions you’ve solved in assignment contests. See your rank by semester and compare your results with classmates.</p>
      </div>
      <section className="portal-connect" aria-labelledby="portal-connect-title">
        <h2 id="portal-connect-title">Student access</h2>
        {pairing?<div className="portal-pairing">
          <p>Copy this code, then approve it on Newton School.</p>
          <div className="portal-code"><code>{pairing.userCode}</code><Button onClick={()=>void navigator.clipboard.writeText(pairing.userCode).then(()=>setCopied(true)).catch(()=>setError('Select and copy the code above.'))}>
            <Copy size={15}/> {copied?'Copied':'Copy code'}
          </Button></div>
          <Button className="portal-button" asChild><a href={pairing.activationUrl} target="_blank" rel="noreferrer">Open Newton School <ExternalLink size={18}/></a></Button>
          <div className="portal-wait"><p role="status">Waiting for approval…</p><Button onClick={()=>void cancel()}>Cancel</Button></div>
        </div>:<>
          <Button className="portal-button" onClick={()=>void start()} disabled={!enabled||busy}>
            {busy?'Connecting…':'Connect to Newton School'} <ArrowRight size={18}/>
          </Button>
          <p><LockKeyhole size={16}/> {enabled?'Approve access on Newton School. Your verified course account opens your standings.':'Student sign-in is unavailable.'}</p>
        </>}
        {error&&<p role="alert" className="portal-error">{error}</p>}
      </section>
    </div>
  </main>;
}
