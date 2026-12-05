import { describe, expect, it } from 'vitest';
import { courseFromOfficialData, officialContestNames, toolData } from '../src/newton.ts';
import { readWorkspace } from '../src/store.ts';

describe('Newton School connection and access gate',()=>{
  it('checks exact course membership instead of taking the first course',()=>{
    const match={courses:[{course_hash:'another',name:'Other'},{course_hash:'u4fvf1rm9v2e',name:'Target Course'}]};
    expect(courseFromOfficialData(match)).toEqual({id:'u4fvf1rm9v2e',name:'Target Course'});
    expect(courseFromOfficialData({courses:[{course_hash:'u4fvf1rm9v2e-other',name:'Target Course'}]})).toBeUndefined();
  });
  it('extracts contest names from explicitly marked official records only',()=>{
    expect(officialContestNames({previous:[{name:'Coursework'},{is_contest:true,title:'Contest 1'}],contests:[{name:'Contest 2'}]})).toEqual(['Contest 2','Contest 1']);
    expect(officialContestNames({assignments:[{title:'Example contest without a contest flag',is_contest:false}]})).toEqual([]);
  });
  it('accepts structured tool responses, rejects failures and marks expired sessions',()=>{
    expect(toolData({content:[{type:'text',text:'{"courses":[]}'}]})).toEqual({courses:[]});
    expect(toolData({structuredContent:{courses:[]}})).toEqual({courses:[]});
    expect(()=>toolData({isError:true,content:[{type:'text',text:'Authentication required'}]})).toThrow('fresh approval');
    expect(()=>toolData({content:[{type:'text',text:'Invalid response'}]})).toThrow('unsupported data format');
  });
  it('keeps records and history out of the API response until approval',async()=>{
    for(const state of ['not_connected','waiting','expired','failed','denied','unavailable'] as const){
      const view=await readWorkspace(true,{state});
      expect(view.data.students).toEqual([]);
      expect(view.data.results).toEqual([]);
      expect(view.history).toEqual([]);
    }
  });
});
