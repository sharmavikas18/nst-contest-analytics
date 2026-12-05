'use client';
import * as Dialog from '@radix-ui/react-dialog';
import { Slot } from '@radix-ui/react-slot';
import { X, ChevronDown, Info, TrendingUp, TrendingDown, Minus, type LucideIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import type { Trace } from '../src/ranking';

export function Button({asChild=false,className='',...props}:ComponentProps<'button'>&{asChild?:boolean}){
  const Tag=asChild?Slot:'button';
  return <Tag className={`button ${className}`} {...props}/>;
}
export function Select({children,className='',...props}:ComponentProps<'select'>){
  return <span className={`select-wrap ${className}`}><select {...props}>{children}</select><ChevronDown size={14} aria-hidden/></span>;
}
export function Modal({open,onOpenChange,title,description,children}:{open:boolean;onOpenChange:(open:boolean)=>void;title:string;description:string;children:ReactNode}){
  return <Dialog.Root open={open} onOpenChange={onOpenChange}><Dialog.Portal><Dialog.Overlay className="overlay"/><Dialog.Content className="dialog">
    <div className="dialog-head"><div><Dialog.Title>{title}</Dialog.Title><Dialog.Description>{description}</Dialog.Description></div><Dialog.Close asChild><Button className="icon-button" aria-label="Close"><X size={18}/></Button></Dialog.Close></div>
    <div className="dialog-body">{children}</div>
  </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export function Stat({label,value,note,icon:Icon}:{label:string;value:string;note:string;icon:LucideIcon}){
  return <div className="stat"><div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon size={16}/></span></div><strong>{value}</strong><div className="stat-note">{note}</div></div>;
}
export function Empty({title,children}:{title:string;children?:ReactNode}){
  return <div className="empty"><Info size={23}/><h3>{title}</h3>{children&&<p>{children}</p>}</div>;
}
const format=new Intl.NumberFormat('en-IN',{maximumFractionDigits:2});
export const number=(value:number|null|undefined)=>value==null||!Number.isFinite(value)?'—':format.format(value);
export const percent=(value:number|null|undefined)=>value==null?'—':`${number(value)}%`;
export const signed=(value:number|null|undefined)=>value==null?'—':`${value>0?'+':''}${number(value)}`;
export const displayDate=(value:string)=>value?new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date(value)):'—';
export const displayTime=(value:string)=>value?new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'}).format(new Date(value)):'';
export function Avatar({id,name}:{id:string;name:string}){
  const style=[...id].reduce((sum,char)=>sum+char.charCodeAt(0),0)%6;
  return <span className={`avatar avatar-${style}`} aria-hidden>{name.split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toUpperCase()}</span>;
}
export function Movement({value}:{value:number|null|undefined}){
  if(value==null)return <span className="muted" title="No comparable historical rank">—</span>;
  if(value===0)return <span className="movement neutral" aria-label="Unchanged"><Minus size={13}/></span>;
  return <span className={`movement ${value>0?'up':'down'}`} aria-label={`${value>0?'Up':'Down'} ${Math.abs(value)} places`}>{value>0?<TrendingUp size={13}/>:<TrendingDown size={13}/>} {Math.abs(value)}</span>;
}
export function Spark({trace}:{trace:Trace[]}){
  const values=trace.filter(item=>item.contribution!==null && item.percentage!==null).map(item=>item.percentage!);
  if(values.length<2)return <span className="muted">—</span>;
  const min=Math.min(...values)-4,max=Math.max(...values)+4;
  const points=values.map((value,i)=>`${2+i*58/(values.length-1)},${23-(value-min)*19/(max-min)}`);
  const [x,y]=points.at(-1)!.split(',');
  return <svg viewBox="0 0 64 26" className="spark" role="img" aria-label={`Contest percentages: ${values.map(percent).join(', ')}`}><path d={`M ${points.join(' L ')} L 60,26 L 2,26 Z`} fill="currentColor" opacity=".09"/><polyline points={points.join(' ')} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round"/><circle cx={x} cy={y} r="2.1" fill="currentColor"/></svg>;
}
export function Pill({children,tone='neutral'}:{children:ReactNode;tone?:'green'|'amber'|'neutral'|'violet'}){
  return <span className={`pill pill-${tone}`}>{children}</span>;
}
export function SectionTitle({title,detail,action}:{title:string;detail?:string;action?:ReactNode}){
  return <div className="section-head"><div><h2>{title}</h2>{detail&&<p>{detail}</p>}</div>{action}</div>;
}
