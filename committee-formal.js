"use strict";

function committeePlanPath(round,stage){
  return "committeeRoundPlans/"+round+"/stages/"+stage;
}

function committeePlanComplete(plan){
  return !!plan?.reviewerUids?.length&&plan.reviewerUids.every(uid=>plan.verifiedUids?.includes(uid));
}

function committeeFormalCall(name,data){
  return firebase.app().functions("us-central1").httpsCallable(name)(data);
}
