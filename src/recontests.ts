import type {TrackedContest, TrackedReview} from './tracked.ts';

type RetakeGroup={original:TrackedContest;retakes:TrackedContest[]};

// AP had two Contest 2 assignments. The October original and the November
// re-contest cover the same Express login, middleware, and voting-board tasks.
const verifiedOriginals:Readonly<Record<string,string>>={
  'wifsv2hy2vk5':'a42cv32jevh0',
  '4wpreuu0bb95':'57cm8ooppl5w',
  'v96bzyzqfw4w':'w96pj3snx8qh',
};
const retakeTitle=/\bre[\s-]*(?:contest|exam|test|take)\b/i;
const contestNumber=(title:string)=>title.match(/\bcontest\s*[-:#]?\s*(\d+)\b/i)?.[1];

export function resolveRecontests(review:TrackedReview){
  const groups=new Map<string,RetakeGroup>();
  const ignored:TrackedContest[]=[];
  for(const course of review.courses){
    const originals=course.contests.filter(contest=>!retakeTitle.test(contest.title));
    for(const retake of course.contests.filter(contest=>retakeTitle.test(contest.title))){
      const candidates=originals.filter(original=>original.subject===retake.subject&&original.date<retake.date);
      const verifiedId=Object.hasOwn(verifiedOriginals,retake.id)?verifiedOriginals[retake.id]:undefined;
      const number=contestNumber(retake.title);
      const match=number===undefined?[]:candidates.filter(original=>contestNumber(original.title)===number);
      // A title like "ReContest-3" has no word boundary before "Contest".
      const attached=retake.title.match(/\brecontest\s*[-:#]?\s*(\d+)\b/i)?.[1];
      const attachedMatches=attached===undefined?[]:candidates.filter(original=>contestNumber(original.title)===attached);
      const inferred=match.length===1?match[0]:attachedMatches.length===1?attachedMatches[0]:undefined;
      const original=verifiedId?candidates.find(candidate=>candidate.id===verifiedId):inferred;
      if(!original){ignored.push(retake);continue;}
      const group=groups.get(original.id)??{original,retakes:[]};
      group.retakes.push(retake);
      groups.set(original.id,group);
    }
  }
  const aliases=new Map([...groups.values()].flatMap(({original,retakes})=>retakes.map(retake=>[retake.id,original.id])));
  return {groups:[...groups.values()],ignored,aliases,exclude:new Set(ignored.map(contest=>contest.id))};
}
export type SolveRules=Pick<ReturnType<typeof resolveRecontests>,'aliases'|'exclude'>;
