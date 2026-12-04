"use strict";

const committeeSimulationPath="committeeSimulations/control";

function simulationCollectionPath(runId,name){
  return "committeeSimulations/"+runId+"/"+name;
}

async function openCommitteeSimulation(db,uid){
  const ref=db.doc(committeeSimulationPath);
  const runId=crypto.randomUUID();
  await db.runTransaction(async tx=>{
    const previous=(await tx.get(ref)).data();
    if(previous&&previous.status!=="closed"){
      throw new Error("已有模擬評分，請先關閉並完成清除。");
    }
    tx.set(ref,{
      status:"active",runId,committeeUid:uid,
      updatedAt:firebase.firestore.FieldValue.serverTimestamp()
    });
  });
}

async function clearCommitteeSimulation(db,expectedRun){
  const ref=db.doc(committeeSimulationPath);
  const run=await db.runTransaction(async tx=>{
    const current=(await tx.get(ref)).data();
    if(current?.runId!==expectedRun)throw new Error("模擬場次已變更，請重新確認。");
    if(current.status==="closed")return null;
    if(current.status==="active"){
      tx.update(ref,{status:"cleaning",updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
    }
    return current.runId;
  });
  if(!run)return;

  try{
    for(const name of ["scores","submissions"]){
      const collection=db.collection(simulationCollectionPath(run,name));
      for(;;){
        const page=await collection.limit(200).get({source:"server"});
        if(page.empty)break;
        const batch=db.batch();
        page.docs.forEach(doc=>batch.delete(doc.ref));
        await batch.commit();
      }
    }
  }catch(error){
    // 若另一位管理員已完成清除，以伺服器上的狀態為準。
    const latest=(await ref.get({source:"server"}).catch(()=>null))?.data();
    if(latest&&(latest.runId!==run||latest.status==="closed"))return;
    throw error;
  }
  await db.runTransaction(async tx=>{
    const latest=(await tx.get(ref)).data();
    if(latest?.runId===run&&latest.status==="cleaning"){
      tx.update(ref,{status:"closed",updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
    }
  });
}
