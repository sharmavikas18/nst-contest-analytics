import { describe, expect, it } from 'vitest';
import { proximity, trackedContest } from '../src/tracked.ts';

const base={id:'sample',title:'Sample contest',subject:'ADA',date:'2026-11-01T00:00:00.000Z',url:'https://my.newtonschool.co/course/test/assignment/sample',coverage:'complete' as const};
const person=(rank:number)=>({rank,solved:null});
describe('shared contest rank gaps',()=>{
  it('only uses paired results, counts both directions, and accepts gaps at the cutoff',()=>{
    const contests=[
      {...base,people:{reference:person(20),peer:person(15)}},
      {...base,people:{reference:person(2),peer:person(4)}},
      {...base,people:{reference:person(12),peer:person(12)}},
      {...base,people:{reference:person(1)}},
      {...base,people:{peer:person(1)}},
    ].map(row=>trackedContest.parse(row));
    expect(proximity(contests,'reference','peer',5)).toEqual({shared:3,close:3,median:2,ahead:1,behind:1,tied:1});
    expect(proximity(contests,'reference','peer',3).close).toBe(2);
    expect(proximity(contests,'reference','missing',5).median).toBeNull();
  });
});
