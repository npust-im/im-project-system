"use strict";

function orderedCommitteeFinalists(currentGroups,roster,agendaRows=[]){
  const byId=new Map(currentGroups.map(g=>[g.id,g]));
  const byNumber=new Map();
  for(const group of currentGroups){
    const no=String(group.groupNo??"").trim();
    if(no)byNumber.set(no,byNumber.has(no)?null:group);
  }
  const finalists=new Map();
  for(const entry of roster){
    const group=entry.gid?byId.get(entry.gid):byNumber.get(String(entry.no??"").trim());
    if(group)finalists.set(group.id,group);
  }
  const order=new Set(agendaRows.map(row=>row.gid).filter(gid=>finalists.has(gid)));
  for(const gid of finalists.keys())order.add(gid);
  return [...order].map((gid,index)=>({...finalists.get(gid),reportOrder:index+1}));
}
