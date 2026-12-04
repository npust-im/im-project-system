"use strict";

const { randomUUID } = require("node:crypto");
const { FieldValue, getFirestore } = require("firebase-admin/firestore");
const { HttpsError, onCall } = require("firebase-functions/v2/https");

const runtime = { region: "us-central1", maxInstances: 5 };
const maxGroups = 498;

const docId = value => typeof value === "string" && value.length > 0 && value.length <= 128
  && !value.includes("/") && !value.includes("\0") && value !== "." && value !== "..";
const validScore = value => Number.isInteger(value) && value >= 0 && value <= 100;
const roundOf = finalists => finalists?.oralRoundId || "current";

function stageOf(request) {
  const stage = request.data?.stage;
  if (stage !== 1 && stage !== 2) throw new HttpsError("invalid-argument", "評分階段無效。");
  return stage;
}

function requireLogin(request) {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "請先登入。");
  return request.auth.uid;
}

function planRef(db, round, stage) {
  return db.doc("committeeRoundPlans/" + round + "/stages/" + stage);
}

function receiptRef(db, round, stage, uid) {
  return db.doc("committeeStage" + stage + "Submissions/" + round + "/members/" + uid);
}

function scoreRef(db, stage, uid, gid) {
  return db.doc("committeeScores/" + stage + "__" + gid + "__" + uid);
}

function verifiedReceipt(data, plan) {
  return data?.planId === plan.id && Array.isArray(data.scores)
    && data.scores.length === plan.groupIds.length
    && data.scores.every((row, i) => row.gid === plan.groupIds[i] && validScore(row.score));
}

function eligibleGroupIds(finalists) {
  const ids = finalists?.uploadEligibleIds;
  if (finalists?.published !== true || !Array.isArray(ids) || !ids.length ||
    ids.length !== finalists.groups?.length || !ids.every(docId) || new Set(ids).size !== ids.length) {
    throw new HttpsError("failed-precondition", "請確認第二階段入選名單已發布，且每筆均已對應一個有效組別。");
  }
  return [...ids].sort();
}

function sameIds(left, right) {
  return left.length === right.length && left.every((id, i) => id === right[i]);
}

function storedScore(record, stage, uid, gid) {
  return record?.stage === stage && record.committeeUid === uid && record.gid === gid ? record.score : undefined;
}

function scoreWindowOpen(scoring, stage) {
  const prefix = "c" + stage;
  const now = Date.now();
  return scoring.locked !== true && scoring[prefix + "open"] !== false
    && (!scoring[prefix + "StartMs"] || now >= scoring[prefix + "StartMs"])
    && (!scoring[prefix + "DeadlineMs"] || now < scoring[prefix + "DeadlineMs"]);
}

exports.configureCommitteeStage = onCall(runtime, async request => {
  const uid = requireLogin(request);
  const stage = stageOf(request);
  const { round, reviewerUids } = request.data;
  if (!docId(round) || !Array.isArray(reviewerUids) || !reviewerUids.length ||
    reviewerUids.length > 498 || !reviewerUids.every(docId) ||
    new Set(reviewerUids).size !== reviewerUids.length) {
    throw new HttpsError("invalid-argument", "請選擇至少一位正式評分委員。");
  }
  const reviewers = [...reviewerUids].sort();
  const db = getFirestore();

  return db.runTransaction(async tx => {
    const caller = await tx.get(db.doc("users/" + uid));
    if (caller.data()?.role !== "admin") throw new HttpsError("permission-denied", "只有管理員可確認評分名單。");

    const [finalists, groups, existing] = await Promise.all([
      tx.get(db.doc("settings/finalists")),
      tx.get(db.collection("groups")),
      tx.get(planRef(db, round, stage))
    ]);
    if (roundOf(finalists.data()) !== round) {
      throw new HttpsError("failed-precondition", "競賽屆別已更新，請重新整理。");
    }

    const currentGroups = new Set(groups.docs.filter(doc => doc.data().cohort !== "next").map(doc => doc.id));
    const groupIds = stage === 1 ? [...currentGroups].sort() : eligibleGroupIds(finalists.data());
    if (!groupIds.length || groupIds.length > maxGroups || !groupIds.every(id => currentGroups.has(id))) {
      throw new HttpsError("failed-precondition", "本階段組別名單有誤或超出可一次送出的組數，請確認分組資料。");
    }

    const oldPlan = existing.data();
    if (oldPlan && sameIds(oldPlan.groupIds, groupIds) && sameIds(oldPlan.reviewerUids, reviewers)) {
      return {groupCount: groupIds.length, reviewerCount: reviewers.length};
    }
    if (oldPlan?.verifiedUids.length) {
      throw new HttpsError("failed-precondition", "本階段已有經驗證的正式送出，名單已鎖定。");
    }

    const [profiles, legacy] = await Promise.all([
      tx.getAll(...reviewers.map(reviewer => db.doc("users/" + reviewer))),
      tx.getAll(...reviewers.map(reviewer => receiptRef(db, round, stage, reviewer)))
    ]);
    if (profiles.some(profile => profile.data()?.role !== "committee")) {
      throw new HttpsError("failed-precondition", "名單包含已停用或不是校外委員的帳號。");
    }

    const plan = {id: randomUUID(), groupIds, reviewerUids: reviewers, verifiedUids: []};
    const legacyReceipts = legacy.filter(receipt => receipt.exists);
    if (legacyReceipts.length) {
      const raw = await tx.get(db.collection("committeeScores").where("stage", "==", stage));
      const saved = new Map(raw.docs.map(row => [row.id, row.data()]));
      for (const receipt of legacyReceipts) {
        const scores = groupIds.map(gid => ({
          gid, score: storedScore(saved.get(stage + "__" + gid + "__" + receipt.id), stage, receipt.id, gid)
        }));
        if (!scores.every(row => validScore(row.score))) continue;
        tx.update(receipt.ref, {planId: plan.id, scores, verifiedAt: FieldValue.serverTimestamp()});
        plan.verifiedUids.push(receipt.id);
      }
    }
    tx.set(existing.ref, {...plan, configuredAt: FieldValue.serverTimestamp(), configuredBy: uid});
    return {groupCount: groupIds.length, reviewerCount: reviewers.length};
  });
});

exports.submitCommitteeScores = onCall(runtime, async request => {
  const uid = requireLogin(request);
  const stage = stageOf(request);
  const { round, planId, scores } = request.data;
  if (!docId(round) || !docId(planId) || !Array.isArray(scores) || scores.length > maxGroups ||
    !scores.every(row => docId(row?.gid) && validScore(row.score))) {
    throw new HttpsError("invalid-argument", "請確認所有分數都是 0 至 100 的整數。");
  }
  const provided = new Map(scores.map(row => [row.gid, row.score]));
  if (provided.size !== scores.length) throw new HttpsError("invalid-argument", "送出的組別重複，請重新整理。");

  const db = getFirestore();
  return db.runTransaction(async tx => {
    const [profile, finalists, settings, practice, planDoc, receipt] = await Promise.all([
      tx.get(db.doc("users/" + uid)),
      tx.get(db.doc("settings/finalists")),
      tx.get(db.doc("settings/scoring")),
      tx.get(db.doc("committeeSimulations/control")),
      tx.get(planRef(db, round, stage)),
      tx.get(receiptRef(db, round, stage, uid))
    ]);
    const plan = planDoc.data();
    if (profile.data()?.role !== "committee" || !plan?.reviewerUids.includes(uid)) {
      throw new HttpsError("permission-denied", "此帳號未列入本階段的正式評分名單。");
    }
    if (roundOf(finalists.data()) !== round || plan.id !== planId) {
      throw new HttpsError("failed-precondition", "評分名單已有更新，請重新整理後再送出。");
    }
    if (verifiedReceipt(receipt.data(), plan)) return {alreadySubmitted: true};
    const control = practice.data();
    if (control?.status === "active" && (!control.committeeUid || control.committeeUid === uid)) {
      throw new HttpsError("failed-precondition", "目前是模擬評分，請在關閉模擬後再送出正式成績。");
    }
    if (!scoreWindowOpen(settings.data() || {}, stage)) {
      throw new HttpsError("failed-precondition", "本階段評分尚未開放、已截止或已鎖定。");
    }
    if (stage === 2 && !sameIds(eligibleGroupIds(finalists.data()), plan.groupIds)) {
      throw new HttpsError("failed-precondition", "入選名單已調整，請系辦核對正式評分名單。");
    }

    const missing = plan.groupIds.filter(gid => !provided.has(gid));
    if (missing.length || provided.size !== plan.groupIds.length) {
      throw new HttpsError("invalid-argument", "未收齊本階段的應評成績。", {missing});
    }

    const refs = plan.groupIds.map(gid => scoreRef(db, stage, uid, gid));
    const ordered = plan.groupIds.map(gid => ({gid, score: provided.get(gid)}));
    if (receipt.exists) {
      const previous = await tx.getAll(...refs);
      if (previous.some((doc, i) => {
        const score = storedScore(doc.data(), stage, uid, ordered[i].gid);
        return validScore(score) && score !== ordered[i].score;
      })) {
        throw new HttpsError("failed-precondition", "舊送出紀錄已保存有效分數，只能補齊漏評的組別。請重新整理。");
      }
    }
    for (const [i, {gid, score}] of ordered.entries()) {
      tx.set(refs[i], {gid, committeeUid: uid, stage, score, updatedAt: FieldValue.serverTimestamp()});
    }
    tx.set(receipt.ref, {
      submittedAt: receipt.data()?.submittedAt || FieldValue.serverTimestamp(),
      verifiedAt: FieldValue.serverTimestamp(),
      planId: plan.id,
      scores: ordered
    });
    tx.update(planDoc.ref, {verifiedUids: FieldValue.arrayUnion(uid)});
    return {alreadySubmitted: false};
  });
});
