'use client';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from '@tanstack/react-table';
import { ArrowDown, ArrowDownUp, ArrowUp, CalendarDays, ChevronLeft, ChevronRight, CircleHelp, Download, ListFilter, Search, Target, Trophy, Users, X } from 'lucide-react';
import { comparableRank, methods, rank, type Method, type RankingOptions, type RankingRow } from '../src/ranking';
import type { Workspace } from '../src/model';
import { Avatar, Button, displayDate, Empty, Modal, Movement, number, percent, Pill, Select, Spark, Stat } from './ui';

const methodList=Object.entries(methods) as [Method,(typeof methods)[Method]][];
export function MethodSelect({method,setMethod}:{method:Method;setMethod:(method:Method)=>void}){
  return <Select aria-label="Ranking method" value={method} onChange={event=>setMethod(event.target.value as Method)}>{methodList.map(([key,detail])=><option key={key} value={key}>{detail.label}</option>)}</Select>;
}
export function optionsFor(workspace:Workspace,method:Method='marks'):RankingOptions{
  return {method,contestIds:workspace.data.contests.filter(c=>c.state!=='cancelled').map(c=>c.id),weights:workspace.settings.weights};
}
export function snapshotRanks(workspace:Workspace,options:RankingOptions){
  const previous=workspace.history.at(-1);
  return previous?new Map(comparableRank(previous,options)?.map(row=>[row.student.id,row.rank])??[]):new Map<string,number|null>();
}
export function mean(values:(number|null)[]){
  const available=values.filter((value):value is number=>value!==null);
  return available.length?available.reduce((sum,value)=>sum+value,0)/available.length:null;
}
type Filters={start:string;end:string;subject:string;batch:string;excluded:string[]};
const initial:Filters={start:'',end:'',subject:'',batch:'',excluded:[]};
const unit=(method:Method,value:number|null)=>method==='marks'?number(value):percent(value);
const statusLabel=(status:string)=>status.replaceAll('_',' ').replace(/^./,char=>char.toUpperCase());
type TableRow=RankingRow&{movement:number|null};
const sortable=(label:string,value:(row:TableRow)=>unknown,cell:(row:TableRow)=>ReactNode):ColumnDef<TableRow>=>({
  id:label,header:label,accessorFn:row=>value(row)??undefined,sortUndefined:'last',cell:({row})=>cell(row.original),
});
function csvCell(value:unknown){
  let text=String(value??'');
  if(typeof value==='string'&&/^[\s\uFEFF]*[=+\-@\t\r\n]/.test(text))text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}
function exportCsv(rows:TableRow[],method:Method){
  const heading=['Rank','Student ID','Student','Batch','Ranking method','Score','Exact score','Marks','Maximum for observed marks','Known eligible maximum','Overall percentage','Participated','Eligible','Average percentage','Best contest rank','Rank change','Student complete','Ranking provisional'];
  const values=rows.map(row=>[row.rank,row.student.id,row.student.name,row.student.batch,methods[method].label,row.score,row.exactScore,row.marks,row.max,row.eligibleMax,row.overall,row.participated,row.eligible,row.average,row.best,row.movement,row.complete,row.provisional]);
  const url=URL.createObjectURL(new Blob([[heading,...values].map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download='newton-leaderboard.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function Leaderboard({workspace}:{workspace:Workspace}){
  const [method,setMethod]=useState<Method>('marks');const [query,setQuery]=useState('');
  const [filters,setFilters]=useState<Filters>(initial);const [filterOpen,setFilterOpen]=useState(false);
  const [sorting,setSorting]=useState<SortingState>([]);const [highlight,setHighlight]=useState('');
  const [explain,setExplain]=useState<string|null>(null);
  const subjects=[...new Set(workspace.data.contests.flatMap(row=>row.subject?[row.subject]:[]))].sort();
  const batches=[...new Set(workspace.data.students.flatMap(row=>row.batch?[row.batch]:[]))].sort();
  const options=useMemo(()=>{
    const contests=workspace.data.contests.filter(row=>row.state!=='cancelled'&&(!filters.start||row.date>=filters.start)&&(!filters.end||row.date<=filters.end)&&(!filters.subject||row.subject===filters.subject)&&!filters.excluded.includes(row.id));
    return {...optionsFor(workspace,method),batch:filters.batch,contestIds:contests.map(contest=>contest.id)};
  },[workspace,method,filters]);
  const rows=useMemo(()=>{
    const before=snapshotRanks(workspace,options);
    return rank(workspace.data,options).map(row=>{
      const previous=before.get(row.student.id);
      return {...row,movement:row.rank!==null&&previous!=null?previous-row.rank:null};
    });
  },[workspace,options]);
  const matching=useMemo(()=>rows.filter(row=>`${row.student.name} ${row.student.id}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())),[rows,query]);
  const columns=useMemo<ColumnDef<TableRow>[]>(()=>[
    sortable('Rank',row=>row.rank,row=><span className={`rank-chip ${row.rank!=null&&row.rank<=3?`medal-${row.rank}`:''}`}>{row.rank===null?'—':row.rank}</span>),
    sortable('Student',row=>row.student.name,row=><Link href={`/students/${encodeURIComponent(row.student.id)}`} className="student-cell"><Avatar id={row.student.id} name={row.student.name}/><span><strong>{row.student.name}</strong><small>{row.student.batch??row.student.id}</small></span></Link>),
    {id:'score',header:method==='marks'?'Total marks':'Ranking score',accessorFn:row=>row.rank??undefined,sortUndefined:'last',sortDescFirst:false,cell:({row:{original:row}})=><div className="score-cell"><span><strong>{unit(method,row.score)}</strong>{method==='marks'&&row.max!==null&&row.trace.every(line=>line.contribution===null||line.contest.max)&&<small title={`Known eligible maximum: ${number(row.eligibleMax)}`}> / {number(row.max)}</small>}</span><Button className="icon-button explain-icon" title="How is this calculated?" aria-label={`How is this calculated? ${row.student.name} (${row.student.id})`} onClick={()=>{setHighlight(row.student.id);setExplain(row.student.id);}}><CircleHelp size={15}/></Button></div>},
    ...(method==='marks'?[]:[sortable('Total marks',row=>row.marks,row=>number(row.marks))]),
    sortable('Overall %',row=>row.overall,row=><span className="percent-bar"><span>{percent(row.overall)}</span><i><b style={{width:`${row.overall??0}%`}}/></i></span>),
    sortable('Participated',row=>row.participated,row=><span className="tabular">{row.participated} <span className="muted">/ {row.eligible}</span></span>),
    sortable('Average',row=>row.average,row=><span className="tabular">{percent(row.average)}</span>),
    sortable('Best rank',row=>row.best,row=>row.best===null?'—':`#${row.best}`),
    sortable('Change',row=>row.movement,row=><Movement value={row.movement}/>),
    {id:'trend',header:'Trend',cell:({row})=><Spark trace={row.original.trace}/>,enableSorting:false},
    sortable('Coverage',row=>row.complete?1:0,row=><Pill tone={row.complete?'green':'amber'}><i className="pill-dot"/>{row.complete?'Complete':'Partial'}</Pill>),
  ],[method]);
  const table=useReactTable({data:matching,columns,state:{sorting},onSortingChange:setSorting,getCoreRowModel:getCoreRowModel(),getSortedRowModel:getSortedRowModel(),getPaginationRowModel:getPaginationRowModel(),initialState:{pagination:{pageSize:10}},getRowId:row=>row.student.id});
  const {pageIndex,pageSize}=table.getState().pagination;
  const visible=table.getRowModel().rows;
  const chosen=rows.find(row=>row.student.id===explain);
  const selected=workspace.data.contests.filter(contest=>options.contestIds.includes(contest.id)&&(method!=='weighted'||Number(options.weights[contest.id]??1)>0));
  const maximum=selected.reduce((sum,contest)=>sum+Number(contest.max??0),0);
  const provisional=rows.some(row=>row.provisional);
  const failedRefresh=workspace.jobs.find(job=>job.kind==='sync')?.status==='failed';
  const filterCount=Number(Boolean(filters.start||filters.end))+Number(Boolean(filters.subject))+Number(Boolean(filters.batch))+filters.excluded.length;
  const maxNote=selected.some(c=>!c.max)?'Known maximum marks':'Across included contests';
  return <>
    {failedRefresh&&<div className="banner warning">The last refresh failed. Standings show the most recently stored results.</div>}
    <section className="stats-grid" aria-label="Leaderboard summary">
      <Stat icon={Users} label="Ranked students" value={number(rows.filter(row=>row.rank!==null).length)} note={`Of ${number(rows.length)} in this cohort`}/>
      <Stat icon={Trophy} label="Contests included" value={number(selected.length)} note={selected.length?`Through ${displayDate([...selected].sort((a,b)=>b.date.localeCompare(a.date))[0].date)}`:'No contests in scope'}/>
      <Stat icon={Target} label="Available marks" value={number(maximum)} note={maxNote}/>
      <Stat icon={CalendarDays} label="Class average" value={percent(mean(rows.map(row=>row.overall)))} note="Mean overall percentage"/>
    </section>
    <section className="panel leaderboard" aria-label="Student standings">
      <div className="section-head standings-head"><div><h2>Student standings</h2><p>Ranked by {methods[method].label.toLowerCase()}.</p></div><Link className="text-link" href="/methodology"><CircleHelp size={15}/> Ranking methodology</Link></div>
      <div className="toolbar"><label className="search"><Search size={16}/><input aria-label="Search students" placeholder="Search students…" value={query} onChange={event=>setQuery(event.target.value)}/>{query&&<button aria-label="Clear search" onClick={()=>setQuery('')}><X size={14}/></button>}</label>
        <div className="toolbar-actions"><MethodSelect method={method} setMethod={value=>{setMethod(value);setSorting([]);}}/><Button onClick={()=>setFilterOpen(true)}><ListFilter size={16}/> Filters{filterCount>0&&<span className="count-chip">{filterCount}</span>}</Button><Button onClick={()=>exportCsv(table.getSortedRowModel().rows.map(row=>row.original),method)} disabled={!matching.length}><Download size={15}/> Export CSV</Button></div>
      </div>
      <div className="table-context"><span>{number(selected.length)} contests in calculation</span><span className="context-dot"/><span>{number(matching.length)} students</span>{provisional&&<Pill tone="amber">Provisional rankings</Pill>}</div>
      {visible.length?<div className="table-scroll"><table className="standings-table"><thead>
        {table.getHeaderGroups().map(group=><tr key={group.id}>{group.headers.map(header=>{
          const sorted=header.column.getIsSorted();const Icon=sorted==='asc'?ArrowUp:sorted==='desc'?ArrowDown:ArrowDownUp;
          return <th key={header.id} scope="col" aria-sort={sorted==='asc'?'ascending':sorted==='desc'?'descending':undefined}>{header.column.getCanSort()?<button onClick={header.column.getToggleSortingHandler()}>{flexRender(header.column.columnDef.header,header.getContext())}<Icon size={12} className={sorted?'sorted':''}/></button>:flexRender(header.column.columnDef.header,header.getContext())}</th>;
        })}</tr>)}
      </thead><tbody>{visible.map(row=><tr key={row.id} className={highlight===row.id?'highlight':''} onClick={()=>setHighlight(row.id)}>{row.getVisibleCells().map(cell=><td key={cell.id}>{flexRender(cell.column.columnDef.cell,cell.getContext())}</td>)}</tr>)}</tbody></table></div>:<Empty title="No students match this view">Adjust your search or filters, or import course results.</Empty>}
      <div className="table-footer"><span>{visible.length?`Showing ${pageIndex*pageSize+1}–${pageIndex*pageSize+visible.length} of ${matching.length} students`:'Showing 0 students'}</span><div><label>Rows per page <Select aria-label="Rows per page" value={pageSize} onChange={event=>table.setPageSize(Number(event.target.value))}>{[10,20,50].map(size=><option key={size}>{size}</option>)}</Select></label><Button className="icon-button" onClick={()=>table.previousPage()} disabled={!table.getCanPreviousPage()} aria-label="Previous page"><ChevronLeft size={16}/></Button><Button className="icon-button" onClick={()=>table.nextPage()} disabled={!table.getCanNextPage()} aria-label="Next page"><ChevronRight size={16}/></Button></div></div>
    </section>
    <Modal open={filterOpen} onOpenChange={setFilterOpen} title="Filter leaderboard" description="Choose the cohort and contests used to calculate ranks.">
      <div className="form"><div className="split-form"><label>Start date<input type="date" value={filters.start} onChange={event=>setFilters({...filters,start:event.target.value})}/></label><label>End date<input type="date" value={filters.end} onChange={event=>setFilters({...filters,end:event.target.value})}/></label></div>
      <div className="split-form"><label>Subject<Select value={filters.subject} onChange={event=>setFilters({...filters,subject:event.target.value})}><option value="">All subjects</option>{subjects.map(value=><option key={value}>{value}</option>)}</Select></label><label>Batch<Select value={filters.batch} onChange={event=>setFilters({...filters,batch:event.target.value})}><option value="">All batches</option>{batches.map(value=><option key={value}>{value}</option>)}</Select></label></div>
      <fieldset><legend>Contest selection</legend>{workspace.data.contests.filter(c=>c.state!=='cancelled').map(contest=><label className="check-label" key={contest.id}><input type="checkbox" checked={!filters.excluded.includes(contest.id)} onChange={event=>setFilters({...filters,excluded:event.target.checked?filters.excluded.filter(id=>id!==contest.id):[...filters.excluded,contest.id]})}/>{contest.name}<small>{displayDate(contest.date)}</small></label>)}</fieldset>
      {filters.start&&filters.end&&filters.start>filters.end&&<p className="error">End date precedes the start date.</p>}
      <div className="form-actions"><Button onClick={()=>setFilters(initial)}>Reset filters</Button><Button className="primary" onClick={()=>setFilterOpen(false)}>Done</Button></div></div>
    </Modal>
    <Modal open={Boolean(chosen)} onOpenChange={open=>{if(!open)setExplain(null);}} title="How is this calculated?" description={chosen?`${chosen.student.name} · ${chosen.student.id}`:''}>
      {chosen&&<Explanation row={chosen} options={options} workspace={workspace}/>}
    </Modal>
  </>;
}

export function Explanation({row,options,workspace}:{row:RankingRow;options:RankingOptions;workspace:Workspace}){
  const {method}=options;
  const included=row.trace.filter(line=>line.exactContribution!==null);
  const alternate=(Object.keys(methods) as Method[]).map(value=>[value,value===method?row:rank(workspace.data,{...options,method:value}).find(other=>other.student.id===row.student.id)] as const);
  return <div className="explanation">
    {row.provisional&&<div className="banner warning">This ranking is provisional because the cohort has incomplete data.</div>}
    <div className="formula-box"><strong>{methods[method].label}</strong><code>{methods[method].formula}</code><span>{row.rank===null?'Unranked':`Rank #${row.rank}`} · {unit(method,row.score)}</span></div>
    <div className="table-scroll"><table><thead><tr><th>Contest</th><th>Status</th><th>Marks / max</th><th>Percent</th>{method==='weighted'&&<th>Weight</th>}<th>Contribution</th></tr></thead><tbody>{row.trace.map(line=><tr key={line.contest.id}><td>{line.contest.name}{line.reason&&<small className="block muted">{line.reason}</small>}</td><td>{statusLabel(line.status)}</td><td>{number(line.marks)} / {number(Number(line.contest.max??NaN))}</td><td>{percent(line.percentage)}</td>{method==='weighted'&&<td>{number(line.weight)}</td>}<td>{unit(method,line.contribution)}{line.operation&&<small className="block muted">{line.operation}</small>}</td></tr>)}</tbody></table></div>
    <div className="calculation"><h3>Calculation</h3>{included.length?<ol><li>Add the {included.length} included contest contributions from the table.</li><li><code>{included.map(line=>line.exactContribution).join(' + ')} = {row.exactScore}</code></li><li>Displayed score <strong>{unit(method,row.score)}</strong>. Competition rank <strong>#{row.rank}</strong>.</li></ol>:<p>No records qualify for this method.</p>}</div>
    <h3>Under other methods</h3><div className="alt-methods">{alternate.map(([key,item])=><div key={key}><strong>{methods[key].label}</strong><span>{item?.rank==null?'Unranked':`#${item.rank}`} · {unit(key,item?.score??null)}</span></div>)}</div>
  </div>;
}
