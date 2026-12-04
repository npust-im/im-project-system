"use strict";

const awardAmounts=[5000,4000,3000,800,800,800,800,500,500,500];
const defaultMeritCount=awardAmounts.length-3;

function awardName(rank){
  const title=rank<=3?"第 "+rank+" 名":(rank-3)+"佳作";
  const amount=awardAmounts[rank-1];
  return amount?title+" "+amount+"元禮券":title;
}

function awardListTitle(academicYear){
  const label=String(academicYear??"").trim();
  const year=/^\d+$/.test(label)?label+"學年度":label;
  return year+"實務專題競賽得獎名單";
}

async function awardListWorkbook(title,entries){
  const rows=[
    ["國立屏東科技大學工業管理系"],
    [title],
    ["獎項","專題名稱","指導老師","學生姓名"],
    ...entries.map(entry=>[entry.award,entry.topic,entry.advisor,entry.students.join("、")])
  ];
  const sheet=XLSX.utils.aoa_to_sheet(rows);
  sheet["!merges"]=[
    XLSX.utils.decode_range("A1:D1"),
    XLSX.utils.decode_range("A2:D2")
  ];
  sheet["!cols"]=[{wch:17},{wch:54},{wch:14},{wch:27}];
  sheet["!rows"]=[
    {hpt:27},{hpt:27},{hpt:22},
    ...entries.map(entry=>({hpt:Math.max(41,20*Math.ceil(String(entry.topic).length/25))}))
  ];
  const workbook=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook,sheet,"得獎名單");
  const zip=await JSZip.loadAsync(XLSX.write(workbook,{bookType:"xlsx",type:"array"}));
  const sheetPath="xl/worksheets/sheet1.xml";
  const xml=new DOMParser().parseFromString(await zip.file(sheetPath).async("string"),"application/xml");
  for(const cell of xml.getElementsByTagNameNS("*","c")){
    const ref=cell.getAttribute("r");
    const row=Number(ref.slice(1));
    cell.setAttribute("s",row<=2?"1":row===3?"2":ref[0]==="B"?"4":"3");
  }
  const view=xml.getElementsByTagNameNS("*","sheetView")[0];
  view?.setAttribute("showGridLines","0");
  zip.file(sheetPath,new XMLSerializer().serializeToString(xml));
  zip.file("xl/styles.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="12"/><name val="標楷體"/></font>
    <font><b/><sz val="16"/><name val="標楷體"/></font>
    <font><b/><sz val="12"/><name val="標楷體"/></font>
  </fonts>
  <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF0EEE4"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="5">
    <xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="0"/>
    <xf xfId="0" numFmtId="0" fontId="1" fillId="0" borderId="0" applyFont="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf xfId="0" numFmtId="0" fontId="2" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf xfId="0" numFmtId="0" fontId="0" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" wrapText="1"/>
    </xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`);
  return zip.generateAsync({
    type:"blob",
    mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
}
