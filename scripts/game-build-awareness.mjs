import fs from 'node:fs';
function classify(head,runs){
 const run=runs.find(r=>r.head_sha===head);
 if(!run)return {state:"missing",run:null};
 if(run.status!=="completed")return {state:run.status,run};
 if(run.conclusion==="success")return {state:"passed",run};
 if(["failure","timed_out","startup_failure","action_required"].includes(run.conclusion))return {state:"failed",run};
 return {state:run.conclusion||"unknown",run};
}
function integratedIntoMain(head,comparison){if(!comparison?.merge_base_commit?.sha)throw Error('Missing ancestry evidence');return comparison.merge_base_commit.sha===head;}
function tests(){const head="a",run={head_sha:head,status:"completed",conclusion:"success"};const eq=(a,b)=>{if(a!==b)throw Error(`${a} != ${b}`)};eq(classify(head,[{...run,head_sha:"b"}]).state,"missing");eq(classify(head,[run]).state,"passed");for(const x of ["queued","in_progress","pending"])eq(classify(head,[{...run,status:x}]).state,x);for(const x of ["failure","timed_out","action_required"])eq(classify(head,[{...run,conclusion:x}]).state,"failed");eq(classify(head,[{...run,conclusion:"cancelled"}]).state,"cancelled");eq(integratedIntoMain(head,{merge_base_commit:{sha:head}}),true);eq(integratedIntoMain(head,{merge_base_commit:{sha:'other'}}),false);let unknown=false;try{integratedIntoMain(head,{})}catch{unknown=true}eq(unknown,true);return 12;}
if(process.argv.includes('--self-test')){console.log('Passed '+tests()+' classification cases');process.exit(0);}
const repo=process.env.GITHUB_REPOSITORY,token=process.env.GH_TOKEN;
if(!repo||!token)throw Error('Missing repository-scoped Actions token');
const api=async path=>{const r=await fetch('https://api.github.com/repos/'+repo+'/'+path,{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});if(r.status===404&&path.startsWith('git/ref/heads/'))return null;if(!r.ok)throw Error('GitHub API '+r.status+' '+path);return r.json();};
const clean=s=>String(s??'').replace(/[\r\n|]/g,' ').slice(0,180);
const report=['# Game build awareness','', '| Branch | Exact head | State | Run |','| --- | --- | --- | --- |'];
const details=[];
// Freeze main for a consistent ancestry and proof snapshot.
const mainRef=await api('git/ref/heads/main');
if(!mainRef?.object?.sha)throw Error('Missing main ref');
const mainHead=mainRef.object.sha;
for(const branch of ["main","feat/active-villain-combat-v1","feat/playable-vehicle-mesh-v1"]){
 const ref=branch==='main'?mainRef:await api('git/ref/heads/'+branch);
 if(!ref){report.push('| '+branch+' | — | missing branch | No ref |');continue;}
 const head=ref.object.sha;
 if(branch!=='main'){
  const comparison=await api('compare/'+head+'...'+mainHead);
  if(integratedIntoMain(head,comparison)){
   report.push('| '+branch+' | `'+head.slice(0,12)+'` | integrated into main | Historical proof not a release gate |');
   continue;
  }
 }
 const {workflow_runs}=await api('actions/workflows/philly-browser-proof.yml/runs?branch='+encodeURIComponent(branch)+'&per_page=20');
 const {state,run}=classify(head,workflow_runs);
 report.push('| '+branch+' | `'+head.slice(0,12)+'` | '+clean(state)+' | '+(run?'[Run '+run.id+']('+run.html_url+')':'No exact-head run')+' |');
 if(state==='failed'){
  const {jobs}=await api('actions/runs/'+run.id+'/jobs?per_page=100');
  for(const job of jobs.filter(j=>j.conclusion==='failure'||j.conclusion==='timed_out')){
   const bad=(job.steps||[]).filter(s=>s.conclusion==='failure'||s.conclusion==='timed_out').map(s=>clean(s.name));
   details.push('- '+clean(branch)+': '+clean(job.name)+' — '+(bad.join(', ')||'inspect job logs')+' ([job]('+job.html_url+'))');
  }
  console.log('::warning::Exact-head browser proof failed on '+branch+'; inspect failed jobs before feature expansion.');
 }
}
report.push('','## Failed gates',...(details.length?details:['No failed exact-head jobs observed in this check.']),'','This read-only watch does not merge, deploy, retry or change source. Pending or missing evidence is not a pass.');
fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,report.join('\n')+'\n');
