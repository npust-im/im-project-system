"use strict";

const PROJECT_DOCUMENT_TYPES={
  ".doc":["word","application/msword"],
  ".docx":["word","application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ".pdf":["pdf","application/pdf"],
  ".ppt":["slides","application/vnd.ms-powerpoint"],
  ".pptx":["slides","application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  ".png":["image","image/png"],
  ".jpg":["image","image/jpeg"],
  ".jpeg":["image","image/jpeg"]
};

const PROJECT_RULES_ACCEPT=".doc,.docx,.pdf,.png,.jpg,.jpeg";

const FINAL_UPLOAD_SLOTS=[
  {key:"reportWord",label:"報告 Word",required:true,accept:".doc,.docx",hint:"Word（.doc、.docx）",legacyKey:"report"},
  {key:"reportPdf",label:"報告 PDF",required:true,accept:".pdf",hint:"PDF（.pdf）",legacyKey:"report"},
  {key:"slidesPpt",label:"簡報 PPT",required:true,accept:".ppt,.pptx",hint:"PowerPoint（.ppt、.pptx）",legacyKey:"slides"}
];

function finalUploadFile(record,slot){
  const legacy=record[slot.legacyKey];
  return record[slot.key]||(slot.accept.split(",").includes(extOf(legacy?.path||legacy?.name))?legacy:null);
}
