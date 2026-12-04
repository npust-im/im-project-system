"use strict";

const groupNumberCollator=new Intl.Collator("zh-Hant",{numeric:true});

function compareGroupNumbers(a,b){
  const left=String(a??"").trim();
  const right=String(b??"").trim();
  if(!left)return right?1:0;
  if(!right)return -1;
  return groupNumberCollator.compare(left,right);
}

function finalistGroupLookup(currentGroups){
  const byId=new Map(currentGroups.map(g=>[g.id,g]));
  const byNumber=new Map();
  for(const group of currentGroups){
    const no=String(group.groupNo??"").trim();
    if(no)byNumber.set(no,byNumber.has(no)?null:group);
  }
  return entry=>entry.gid?byId.get(entry.gid):byNumber.get(String(entry.no??"").trim());
}

function resolveCommitteeFinalists(currentGroups,roster){
  const findGroup=finalistGroupLookup(currentGroups);
  const finalists=new Map();
  for(const entry of roster){
    const group=findGroup(entry);
    if(group)finalists.set(group.id,group);
  }
  return [...finalists.values()];
}

function orderFinalistsByAgenda(finalists,agendaRows){
  const findGroup=finalistGroupLookup(finalists);
  const remaining=new Map(finalists.map(group=>[group.id,group]));
  const scheduled=[];
  for(const row of agendaRows){
    if(row.kind==="text")continue;
    const group=findGroup(row);
    if(group&&remaining.delete(group.id)){
      scheduled.push({...group,reportOrder:scheduled.length+1});
    }
  }
  return [...scheduled,...[...remaining.values()].map(group=>({...group,reportOrder:null}))];
}
