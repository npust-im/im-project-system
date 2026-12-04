"use strict";

function finalistGroupLookup(currentGroups){
  const byId=new Map(currentGroups.map(g=>[g.id,g]));
  const byNumber=new Map();
  for(const group of currentGroups){
    const no=String(group.groupNo??"").trim();
    if(no)byNumber.set(no,byNumber.has(no)?null:group);
  }
  return entry=>entry.gid?byId.get(entry.gid):byNumber.get(String(entry.no??"").trim());
}

function orderedCommitteeFinalists(currentGroups,roster){
  const findGroup=finalistGroupLookup(currentGroups);
  const finalists=new Map();
  for(const entry of roster){
    const group=findGroup(entry);
    if(group)finalists.set(group.id,group);
  }
  return [...finalists.values()].map((group,index)=>({...group,reportOrder:index+1}));
}
