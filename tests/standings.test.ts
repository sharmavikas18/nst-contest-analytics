import {describe,expect,it} from 'vitest';
import {rankStandings,type Board} from '../src/standings.ts';
const rows:Board['rows']=[{id:'ana',name:'Ana',rank:1,solved:1},{id:'bor',name:'Bor',rank:2,solved:null},{id:'cal',name:'Cal',rank:3,solved:0}];
const one:Board={id:'one',checkedAt:'2026-12-04T09:30:00.000Z',status:'complete',rows};
describe('global standings',()=>{
  it('normalizes rank within a board and excludes partial reviews',()=>{
    expect(rankStandings([one,{...one,id:'partial',status:'partial'}],'percentile').map(row=>[row.id,row.percentile,row.played])).toEqual([['ana',100,1],['bor',50,1],['cal',0,1]]);
  });
  it('separates unknown solves from measured zero and uses competition ties',()=>{
    expect(rankStandings([one],'solved').map(row=>[row.id,row.solved,row.standing])).toEqual([['ana',1,1],['cal',0,2],['bor',null,null]]);
    expect(rankStandings([one],'played').map(row=>row.standing)).toEqual([1,1,1]);
  });
});
