export const uploadLimit = 8 * 1024 * 1024;

export function makeChunks(sections) {
  const chunks=[];
  let total=0;
  for (const [label,source] of sections) {
    const text=source.trim().replace(/\s+/g," ");
    total+=text.length;
    if (total>180000) throw new Error("正文超过 18 万字符，请分章节导入。");
    for (let start=0;start<text.length;start+=700) {
      const quote=text.slice(start,start+800);
      chunks.push({id:crypto.randomUUID(),locator:`${label} · ${start+1}–${start+quote.length} 字`,text:quote});
      if (chunks.length>350) throw new Error("文档片段过多，请分章节导入。");
      if (start+800>=text.length) break;
    }
  }
  if (!chunks.length) throw new Error("没有读取到文字。扫描版 PDF 请先做 OCR。");
  return chunks;
}

async function pdfSections(bytes) {
  const base="https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/";
  const pdfjs=await import(base+"build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc=base+"build/pdf.worker.mjs";
  const pdf=await pdfjs.getDocument({
    data:bytes,isEvalSupported:false,disableFontFace:true,
    cMapUrl:base+"cmaps/",cMapPacked:true,standardFontDataUrl:base+"standard_fonts/",
  }).promise;
  try {
    if (pdf.numPages>150) throw new Error("PDF 最多 150 页，请分章节导入。");
    const pages=[];
    for (let number=1;number<=pdf.numPages;number++) {
      const page=await pdf.getPage(number);
      const {items}=await page.getTextContent();
      pages.push([`第 ${number} 页`,items.map(item=>item.str).join(" ")]);
    }
    return pages;
  } finally {
    await pdf.destroy();
  }
}

async function docxSections(bytes) {
  const {unzipSync,strFromU8}=await import("https://cdn.jsdelivr.net/npm/fflate@0.8.2/+esm");
  const archive=unzipSync(bytes,{filter:file=>file.name==="word/document.xml" && file.originalSize<=4*1024*1024});
  if (!archive["word/document.xml"]) throw new Error("DOCX 正文缺失或解压后过大。");
  const xml=new DOMParser().parseFromString(strFromU8(archive["word/document.xml"]),"application/xml");
  const word="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  return Array.from(xml.getElementsByTagNameNS(word,"p"),(para,index)=>[
    `第 ${index+1} 段`,Array.from(para.getElementsByTagNameNS(word,"t"),part=>part.textContent).join(""),
  ]);
}

export async function parseUpload(name,blob) {
  if (blob.size>uploadLimit) throw new Error("文件不能超过 8 MiB。");
  const kind=name.toLowerCase().split(".").at(-1);
  const bytes=new Uint8Array(await blob.arrayBuffer());
  if (kind==="pdf") return {kind,chunks:makeChunks(await pdfSections(bytes))};
  if (kind==="docx") return {kind,chunks:makeChunks(await docxSections(bytes))};
  if (!["md","csv","tsv","txt"].includes(kind)) throw new Error("支持 PDF、DOCX、TXT、Markdown、CSV 和 TSV。");
  let content;
  try {content=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}
  catch {content=new TextDecoder("gb18030").decode(bytes);}
  return {kind,chunks:makeChunks([["正文",content]])};
}
