"use strict";

(() => {
  const element = name => document.getElementById(name);
  const labels = ["第一名", "第二名", "第三名", "佳作"];
  const templates = ["first", "second", "third", "merit"];
  const version = "v1";
  const directory = "certificate-templates/";
  const layout = {width:595.3, height:841.9, stampX:335.3, stampY:624.9, stampWidth:241.5, stampHeight:84.1};
  const offsetIds = ["certificateX", "certificateY", "certificateZoom"];
  const dialog = element("certificateDialog");
  const crop = element("certificateCrop");
  const preview = element("certificatePreview");
  const example = element("certificateExample");
  const batchSelect = element("certificateBatch");
  const pendingDate = element("certificateDate");
  const message = (text, ok = true) => flash("certificateMsg", text, ok);
  const today = () => new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Taipei", year:"numeric", month:"2-digit", day:"2-digit"}).format();
  const timestamp = () => firebase.firestore.FieldValue.serverTimestamp();
  const server = {source:"server"};

  let session;
  let drag;
  let school;
  const current = active => session === active && dialog.open && auth.currentUser?.uid === active.uid;
  const fit = (text, maxWidth) => {
    const units = Array.from(text).reduce((n, ch) => n + (/^[\x20-\x7e]$/.test(ch) ? 0.72 : 1), 0);
    return Math.min(21.5, Math.floor(maxWidth / Math.max(units, 1) * 2) / 2);
  };
  const imageOf = source => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("無法讀取圖片，請選擇 PNG 或 JPG。"));
    image.src = source;
  });
  const dateText = raw => {
    const [year, month, day] = raw.split("-").map(Number);
    return year >= 1912 && month && day ? "中華民國 " + (year - 1911) + " 年 " + month + " 月 " + day + " 日" : "";
  };
  const fields = entry => ({
    STUDENTS: (entry.students || []).join("、"),
    TOPIC: entry.topic || "",
    ADVISOR: entry.advisor || ""
  });
  const sample = {students:["學生甲", "學生乙", "學生丙"], topic:"專題名稱預覽", advisor:"指導教授"};

  async function readStamp(id) {
    if (!id) return null;
    const record = (await db.doc("certificateStamps/" + id).get(server)).data();
    if (!record || !/^data:image\/(png|jpeg);base64,/.test(record.image)) {
      throw new Error("找不到有效的主任章版本。");
    }
    return {...record, id, bitmap:await imageOf(record.image)};
  }

  function paintStamp(canvas, stamp) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    if (!stamp) return;
    const {bitmap, zoom, x, y} = stamp;
    const factor = Math.min(w / bitmap.width, h / bitmap.height) * zoom / 100;
    const iw = bitmap.width * factor;
    const ih = bitmap.height * factor;
    ctx.drawImage(bitmap, (w - iw) / 2 + w * x / 100, (h - ih) / 2 + h * y / 100, iw, ih);
  }

  function exportStamp(stamp) {
    const canvas = document.createElement("canvas");
    canvas.width = crop.width;
    canvas.height = crop.height;
    paintStamp(canvas, stamp);
    const rgba = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    if (!rgba.some((value, i) => i % 4 === 3 && value > 0)) {
      throw new Error("主任章目前沒有顯示在框內，請調整位置。");
    }
    return canvas;
  }

  function repaint() {
    if (!session) return;
    paintStamp(crop, session.draft);
    const record = session.history?.record || session.record;
    const index = Number(example.value) || 0;
    const award = Math.min(index, 3);
    const entry = record?.entries?.[index] || sample;
    const cropCanvas = document.createElement("canvas");
    cropCanvas.width = crop.width;
    cropCanvas.height = crop.height;
    paintStamp(cropCanvas, session.history?.stamp || session.draft);
    const ctx = preview.getContext("2d");
    ctx.setTransform(preview.width / layout.width, 0, 0, preview.height / layout.height, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, layout.width, layout.height);
    const line = (text, x, y, size, align = "left", bold = false, color = "#212121") => {
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.font = (bold ? "bold " : "") + size + 'px "DFKai-SB", "標楷體", "Noto Serif CJK TC", serif';
      ctx.fillText(text, x, y);
    };
    const bands = ["#338300", "#f04439", "#fca800"];
    bands.forEach((color, index) => {
      const band = (x, y, width) => {
        const fill = ctx.createLinearGradient(0, y, 0, y + 8);
        fill.addColorStop(0, color);
        fill.addColorStop(1, "#fff8d6");
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, width, 8);
      };
      band(19, 48 + 21 * index, 212.5);
      band(350.5, 48 + 21 * index, 225.8);
      band(19, 776 + 21 * index, 557.3);
    });
    if (school) ctx.drawImage(school, 232, 21, 130, 121);
    line("國立屏東科技大學工業管理系", 297.65, 167, 32, "center", true);
    line("獎　狀", 297.65, 216, 34, "center", true);
    const serial = session.history?.record.numbers[award] || element("certificateNumber" + award)?.value || "＿＿＿＿＿＿";
    line("屏科大工管證字第" + serial + "號", 549, 245, 10, "right");
    const {STUDENTS, TOPIC, ADVISOR} = fields(entry);
    const row = (title, value, y) => {
      line(title, 56.7, y, 21.5);
      if (value) line(value, 164.2, y, fit(value, 353));
    };
    row("專題學生：", STUDENTS, 332);
    row("專題名稱：", TOPIC, 377);
    row("指導老師：", ADVISOR, 422);
    line("榮獲工業管理系" + yearText(record?.academicYear) + "學生實務專題成果競賽", 297.65, 476, 21.5, "center");
    line(labels[award].split("").join(" "), 297.65, 535, 34, "center", true, "#df1717");
    line("表現優異殊堪嘉許  特頒此狀以資鼓勵", 297.65, 584, 21.5, "center");
    line("系　主　任", 320.6, 673, 21.5, "right");
    ctx.drawImage(cropCanvas, layout.stampX, layout.stampY, layout.stampWidth, layout.stampHeight);
    line(dateText(session.history?.record.date || pendingDate.value), 297.65, 756, 21.5, "center", true);
  }

  const yearText = value => /^\d+$/.test(String(value ?? "").trim()) ? String(value).trim() + "學年度" : String(value || "").trim();
  const norm = (name, n) => name === "certificateZoom" ? Math.min(300, Math.max(25, Math.round(n))) : Math.min(70, Math.max(-70, Math.round(n)));
  function paintControls() {
    const {busy, ready, draft, dirty, record, issued, history, round} = session;
    element("certificateStampEditor").disabled = !ready || busy;
    element("saveCertificateStamp").disabled = !draft || !dirty;
    for (const [i, input] of offsetIds.entries()) {
      const el = element(input);
      el.value = draft?.[["x", "y", "zoom"][i]] ?? (i === 2 ? 100 : 0);
      el.disabled = !draft;
    }
    element("centerCertificateStamp").disabled = !draft;
    element("resetCertificateStamp").disabled = !draft;
    element("certificateIssuance").disabled = !ready || busy || !record || !!issued || !round || !draft?.id || dirty;
    element("certificateHistory").disabled = !ready || busy;
    element("reprintCertificates").disabled = !history;
    batchSelect.disabled = batchSelect.options.length === 1;
    element("certificateIssueHint").textContent = issued ? "本屆已登記發證，請從下方選取原批次補印。"
      : !record ? "請先確認第二階段成績並儲存正式得獎名單。"
      : !draft?.id || dirty ? "先儲存主任章，再依全系登記表填入證字號。"
      : "每組一張，佳作共用同一個號碼。請依全系登記表填號。";
    repaint();
  }

  function showExamples() {
    const entries = (session.history?.record || session.record)?.entries;
    example.replaceChildren(...(entries?.length ? entries.map((entry, index) =>
      new Option(labels[Math.min(index, 3)] + "｜" + (entry.groupNo || entry.topic), index))
      : labels.map((label, index) => new Option(label + "｜版面範例", index))));
  }

  function showNumberFields() {
    const count = Math.min(session.record?.entries?.length || 0, 4);
    element("certificateSerials").replaceChildren(...labels.slice(0, count).map((label, index) => {
      const field = document.createElement("div");
      const title = document.createElement("label");
      const input = document.createElement("input");
      input.id = "certificateNumber" + index;
      title.htmlFor = input.id;
      title.textContent = label + "證字號";
      input.type = "text";
      input.inputMode = "numeric";
      input.pattern = "[0-9]{6}";
      input.maxLength = 6;
      input.required = true;
      input.autocomplete = "off";
      input.value = session.issued?.numbers[index] || "";
      field.append(title, input);
      return field;
    }));
  }

  async function load() {
    const active = {ready:false, busy:true, uid:auth.currentUser.uid};
    session = active;
    drag = null;
    pendingDate.value = today();
    batchSelect.replaceChildren(new Option("選擇已發證批次", ""));
    showNumberFields();
    showExamples();
    paintControls();
    message("載入發證資料…");
    try {
      const [finalists, config, history, logo] = await Promise.all([
        db.doc("settings/finalists").get(server),
        db.doc("certificateSettings/stamp").get(server),
        db.collection("certificateBatches").orderBy("createdAt", "desc").get(server),
        school || imageOf(directory + version + "/school.png")
      ]);
      const round = awardRoundId(finalists);
      const [list, official, draft] = await Promise.all([
        db.doc("awardLists/" + round).get(server),
        db.doc(committeePlanPath(round, 2)).get(server),
        readStamp(config.data()?.stampId)
      ]);
      if (!current(active)) return;
      school = logo;
      const plan = official.data();
      const saved = list.data();
      const record = committeePlanComplete(plan) && saved?.rankingPlanId === plan.id ? saved : null;
      const issued = history.docs.find(doc => doc.id === round)?.data();
      Object.assign(active, {ready:true, round, record, draft, issued});
      element("certificateBatch").append(...history.docs.map(doc => {
        const {academicYear, date, entries} = doc.data();
        return new Option(yearText(academicYear) + "｜" + date + "｜" + entries.length + " 組", doc.id);
      }));
      showNumberFields();
      showExamples();
      message("");
    } catch (error) {
      if (current(active)) message(error.code === "permission-denied"
        ? "無法讀取發證資料，請確認已發布新版 Firestore 規則。" : (error.message || error.code), false);
    } finally {
      if (current(active)) {
        active.busy = false;
        paintControls();
      }
    }
  }

  element("openCertificates").onclick = () => {
    if (!auth.currentUser || dialog.open) return;
    dialog.showModal();
    load();
  };
  element("closeCertificates").onclick = () => dialog.close();
  dialog.addEventListener("cancel", event => { if (session?.busy) event.preventDefault(); });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    session = null;
    drag = null;
    element("certificateImage").value = "";
    for (const canvas of [crop, preview]) {
      const ctx = canvas.getContext("2d");
      ctx.resetTransform();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  });

  element("certificateImage").addEventListener("change", async event => {
    const [file] = event.target.files;
    event.target.value = "";
    const active = session;
    if (!file || !active?.ready || active.busy) return;
    active.busy = true;
    paintControls();
    let objectUrl;
    try {
      if (!["image/png", "image/jpeg"].includes(file.type) || file.size > 10 * 1024 * 1024) throw new Error("請選擇 10 MB 以內的 PNG 或 JPG。");
      objectUrl = URL.createObjectURL(file);
      const source = await imageOf(objectUrl);
      const canvas = document.createElement("canvas");
      let longest = Math.min(1600, Math.max(source.width, source.height));
      let data;
      do {
        const factor = longest / Math.max(source.width, source.height);
        canvas.width = Math.max(1, Math.round(source.width * factor));
        canvas.height = Math.max(1, Math.round(source.height * factor));
        canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
        data = canvas.toDataURL(file.type, 0.9);
        longest = Math.floor(longest * 0.8);
      } while (data.length > 480000 && longest > 0);
      const bitmap = await imageOf(data);
      if (!current(active)) return;
      active.draft = {image:data, bitmap, x:0, y:0, zoom:100};
      active.history = null;
      batchSelect.value = "";
      active.dirty = true;
      showExamples();
      message("請調整圖片位置，再儲存主任章。");
    } catch (error) {
      if (current(active)) message(error.message || error.code, false);
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (current(active)) {
        active.busy = false;
        paintControls();
      }
    }
  });

  function adjust(change) {
    if (!session?.draft || session.busy) return;
    if (session.history) {
      session.history = null;
      batchSelect.value = "";
      showExamples();
    }
    Object.assign(session.draft, change);
    session.dirty = true;
    paintControls();
  }
  offsetIds.forEach((id, index) => element(id).oninput = event => adjust({[["x", "y", "zoom"][index]]:Number(event.target.value)}));
  element("centerCertificateStamp").onclick = () => adjust({x:0, y:0});
  element("resetCertificateStamp").onclick = () => adjust({x:0, y:0, zoom:100});
  crop.onpointerdown = event => {
    if (!session?.draft || session.busy || event.button !== 0) return;
    crop.setPointerCapture(event.pointerId);
    drag = {id:event.pointerId, fromX:event.clientX, fromY:event.clientY, x:session.draft.x, y:session.draft.y};
  };
  crop.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    const bounds = crop.getBoundingClientRect();
    adjust({
      x:norm("certificateX", drag.x + (event.clientX - drag.fromX) * 100 / bounds.width),
      y:norm("certificateY", drag.y + (event.clientY - drag.fromY) * 100 / bounds.height)
    });
  };
  crop.onlostpointercapture = () => { drag = null; };
  example.onchange = repaint;
  element("certificateIssueForm").oninput = repaint;

  element("saveCertificateStamp").onclick = async () => {
    const active = session;
    if (!active?.draft || active.busy || !active.dirty) return;
    active.busy = true;
    paintControls();
    try {
      exportStamp(active.draft);
      const {image, x, y, zoom} = active.draft;
      const stampRef = db.collection("certificateStamps").doc();
      const batch = db.batch();
      batch.set(stampRef, {image, x, y, zoom, createdAt:timestamp()});
      batch.set(db.doc("certificateSettings/stamp"), {stampId:stampRef.id});
      await batch.commit();
      if (!current(active)) return;
      active.draft.id = stampRef.id;
      active.dirty = false;
      message("主任章已儲存。");
    } catch (error) {
      if (current(active)) message("儲存主任章失敗：" + (error.message || error.code), false);
    } finally {
      if (current(active)) {
        active.busy = false;
        paintControls();
      }
    }
  };

  batchSelect.onchange = async () => {
    const active = session;
    const id = batchSelect.value;
    if (!active?.ready || active.busy) return;
    active.history = null;
    active.busy = true;
    paintControls();
    try {
      if (id) {
        const record = (await db.doc("certificateBatches/" + id).get(server)).data();
        if (!record) throw new Error("找不到所選的發證批次。");
        const stamp = await readStamp(record.stampId);
        if (!current(active)) return;
        active.history = {record, stamp};
      }
      showExamples();
      message("");
    } catch (error) {
      if (current(active)) {
        batchSelect.value = "";
        showExamples();
        message("讀取發證紀錄失敗：" + (error.message || error.code), false);
      }
    } finally {
      if (current(active)) {
        active.busy = false;
        paintControls();
      }
    }
  };

  async function makeZip(record, stamp) {
    if (typeof JSZip === "undefined") throw new Error("ZIP 套件尚未載入，請重新整理。");
    if (record.template !== version) throw new Error("找不到此批次的 Word 範本版本。");
    const stampPng = exportStamp(stamp).toDataURL("image/png").split(",")[1];
    const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const sources = await Promise.all(templates.slice(0, record.numbers.length).map(async key => {
      const response = await fetch(directory + record.template + "/" + key + ".docx");
      if (!response.ok) throw new Error("Word 範本載入失敗，請重新整理後再試。");
      return response.arrayBuffer();
    }));
    const output = new JSZip();
    for (const [index, entry] of record.entries.entries()) {
      const award = Math.min(index, 3);
      const input = await JSZip.loadAsync(sources[award]);
      const xml = new DOMParser().parseFromString(await input.file("word/document.xml").async("string"), "application/xml");
      const group = entry.groupNo || String(index + 1);
      if (xml.querySelector("parsererror")) throw new Error("Word 範本格式有誤。");
      const replacements = {
        ...fields(entry), YEAR:yearText(record.academicYear), DATE:dateText(record.date), NUMBER:record.numbers[award]
      };
      if (Object.values(replacements).some(text => !text || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text))) {
        throw new Error("第 " + group + " 組的獎狀資料缺漏或含無法列印的字元。");
      }
      const filled = new Set();
      for (const text of xml.getElementsByTagNameNS(ns, "t")) {
        const field = text.textContent.match(/\{\{([A-Z]+)\}\}/)?.[1];
        if (!field || !Object.hasOwn(replacements, field)) continue;
        filled.add(field);
        text.textContent = text.textContent.replace("{{" + field + "}}", () => replacements[field]);
        if (["STUDENTS", "TOPIC", "ADVISOR"].includes(field)) {
          const points = fit(replacements[field], 353);
          if (points < 9) throw new Error("第 " + group + " 組的獎狀文字過長，請在得獎名單核對資料。");
          const run = text.parentElement;
          for (const style of ["sz", "szCs"]) {
            const tag = run.getElementsByTagNameNS(ns, style)[0];
            if (tag) tag.setAttributeNS(ns, "w:val", String(points * 2));
          }
        }
      }
      if (filled.size !== Object.keys(replacements).length || !input.file("word/media/image2.png")) {
        throw new Error("Word 範本缺少必要欄位或主任章位置。");
      }
      input.file("word/document.xml", new XMLSerializer().serializeToString(xml));
      input.file("word/media/image2.png", stampPng, {base64:true});
      const file = await input.generateAsync({type:"uint8array", compression:"DEFLATE"});
      output.file(String(index + 1).padStart(2, "0") + "_" + labels[award] + "_組別" + safeName(group).slice(0, 50) + ".docx", file);
    }
    return output.generateAsync({type:"blob"});
  }

  function download(zip, record) {
    const url = URL.createObjectURL(zip);
    const link = document.createElement("a");
    link.href = url;
    link.download = safeName(yearText(record.academicYear) + "_實務專題競賽獎狀_" + record.date) + ".zip";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  element("certificateIssueForm").onsubmit = async event => {
    event.preventDefault();
    const active = session;
    if (element("certificateIssuance").disabled) return;
    const numbers = [...element("certificateSerials").querySelectorAll("input")].map(input => input.value);
    if (numbers.some(number => !/^[0-9]{6}$/.test(number)) || new Set(numbers).size !== numbers.length) {
      message("每種獎項請填入不同的六碼證字號。佳作只填一個。", false);
      return;
    }
    const date = pendingDate.value;
    const {academicYear, entries, version:awardVersion} = active.record;
    const stampId = active.draft.id;
    const round = active.round;
    const record = {academicYear, entries, awardVersion, numbers, date, stampId, template:version};
    if (!confirm("確定登記 " + entries.length + " 組的獎狀與 " + numbers.length + " 個證字號？之後補印會沿用這批資料。")) return;
    active.busy = true;
    paintControls();
    message("正在產生 Word 獎狀…");
    try {
      const zip = await makeZip(record, active.draft);
      if (!current(active)) return;
      const batchRef = db.doc("certificateBatches/" + round);
      const numberRefs = numbers.map(number => db.doc("certificateNumbers/" + number));
      await db.runTransaction(async transaction => {
        const [finalists, saved, configured, existing, ...prior] = await Promise.all([
          transaction.get(db.doc("settings/finalists")), transaction.get(db.doc("awardLists/" + round)),
          transaction.get(db.doc("certificateSettings/stamp")), transaction.get(batchRef),
          ...numberRefs.map(ref => transaction.get(ref))
        ]);
        if (existing.exists) throw new Error("本屆已由其他視窗登記，請重新開啟並從原批次補印。");
        if (awardRoundId(finalists) !== round || saved.data()?.version !== awardVersion || configured.data()?.stampId !== stampId) {
          throw new Error("屆別、得獎名單或主任章已更新，請重新開啟後再確認。");
        }
        const duplicate = prior.findIndex(doc => doc.exists);
        if (duplicate !== -1) throw new Error("證字號 " + numbers[duplicate] + " 已在本系統登記。");
        if (!current(active)) throw new Error("畫面已關閉，請重新確認。");
        transaction.set(batchRef, {...record, createdAt:timestamp()});
        numberRefs.forEach(ref => transaction.set(ref, {roundId:round}));
      });
      if (!current(active)) return;
      active.issued = record;
      active.history = {record, stamp:active.draft};
      batchSelect.add(new Option(yearText(academicYear) + "｜" + date + "｜" + entries.length + " 組", round), 1);
      batchSelect.value = round;
      showExamples();
      download(zip, record);
      message("已登記發證並匯出 Word ZIP。");
    } catch (error) {
      if (current(active)) message("發證失敗：" + (error.message || error.code), false);
    } finally {
      if (current(active)) {
        active.busy = false;
        paintControls();
      }
    }
  };

  element("reprintCertificates").onclick = async () => {
    const active = session;
    if (!active?.history || active.busy) return;
    const {record, stamp} = active.history;
    active.busy = true;
    paintControls();
    try {
      const zip = await makeZip(record, stamp);
      if (!current(active)) return;
      download(zip, record);
      message("已下載原批次獎狀。");
    } catch (error) {
      if (current(active)) message("補印失敗：" + (error.message || error.code), false);
    } finally {
      if (current(active)) {
        active.busy = false;
        paintControls();
      }
    }
  };
})();
