import {reviewWithModel,ruleModel} from "./browser-models.js";

export const fields = {
  question:"研究问题",hypothesis:"研究假设",task_type:"任务类型",dataset:"数据来源",split:"数据划分",
  comparison:"基线与实验组",controls:"控制条件",metrics:"评价指标",training:"运行设置",constraints:"资源约束",
};
export const required = ["question","hypothesis","task_type","dataset","comparison","metrics"];
export const dimensions = {
  method:"方法与归因",data:"数据划分",metrics:"评价指标",repro:"可复现性",
};
const checks = {
  method:["controls","控制条件待补充","列出两组保持一致的实验设置。"],
  data:["split","数据划分待补充","写清参考库、验证集和测试集，并核查跨分区重复。"],
  metrics:["metrics","评价指标待补充","声明主指标、统计单位及类别汇总口径。"],
  repro:["training","运行设置待补充","记录运行版本、随机种子及失败计分口径。"],
};
export const isMissing=value=>!value?.trim() || /^(待定|无|未填写|待补充|暂无|不详|n\/a)$/i.test(value.trim());
export const preflight=content=>{
  const blocked=required.filter(field=>isMissing(content[field]));
  const warnings=Object.keys(fields).filter(field=>!required.includes(field) && isMissing(content[field]));
  return {ready:!blocked.length,blocked,warnings};
};
const severityOrder=["critical","high","medium","low"];

function copyFinding(raw,dimension,sources) {
  if (!raw || typeof raw!=="object" || !Object.hasOwn(fields,raw.field) || typeof raw.title!=="string" || !raw.title.trim()) return null;
  const evidence=(Array.isArray(raw.evidence)?raw.evidence:[]).slice(0,4).flatMap(ref=>{
    const source=sources.find(item=>item.source_id===ref?.source_id);
    const quote=typeof ref?.quote==="string"?ref.quote.trim().slice(0,240):"";
    if (!source || !quote || !source.text.includes(quote)) return [];
    const {text,...metadata}=source;
    return [{...metadata,quote}];
  });
  const text=(value,limit)=>typeof value==="string"?value.trim().slice(0,limit):"";
  const verified=evidence.length && (raw.judgment!=="confirmed" || evidence.some(ref=>ref.kind==="plan"));
  return {
    dimension,id:crypto.randomUUID(),field:raw.field,title:text(raw.title,140),
    severity:severityOrder.includes(raw.severity)?raw.severity:"medium",
    judgment:verified && ["confirmed","potential"].includes(raw.judgment)?raw.judgment:"insufficient",
    rationale:text(raw.rationale,900),recommendation:text(raw.recommendation,900),
    verification:text(raw.verification,900),
    replacement:verified?text(raw.replacement,raw.field==="task_type"?120:raw.field==="comparison"?3000:2000):"",
    evidence,
  };
}

export async function checkDimension(run,dimension,docs) {
  const [field,title,recommendation]=checks[dimension];
  const source=Object.entries(run.version.content)
    .filter(([,value])=>value)
    .map(([key,text])=>({source_id:"plan:"+key,kind:"plan",field:key,name:fields[key],locator:"方案字段",text:text.slice(0,260)}));
  source.push(...docs.slice(0,3).map(doc=>({
    source_id:"doc:"+doc.id,kind:"document",document_id:doc.document_id,
    name:doc.name,locator:doc.locator,url:doc.url,text:doc.text.slice(0,230),
  })));
  const rule=isMissing(run.version.content[field])?{
    field,title,recommendation,severity:"medium",judgment:"insufficient",
    rationale:"当前方案缺少该字段的具体内容。",verification:"补齐字段后重新检查。",evidence:[],
  }:null;
  const findings=run.model===ruleModel?[]:await reviewWithModel(run.model,dimensions[dimension],source,Object.keys(fields));
  return [rule,...findings].map(row=>copyFinding(row,dimension,source)).filter(Boolean);
}

export function issuesFor(run) {
  const groups=new Map();
  for (const step of run.steps) {
    for (const proposal of step.findings) {
      const title=proposal.title.toLowerCase().replace(/[\s，。！？,.!?]/g,"");
      const id=`${proposal.field}:${title}`;
      if (!groups.has(id)) groups.set(id,[]);
      groups.get(id).push(proposal);
    }
  }
  return Array.from(groups,([id,proposals])=>{
    proposals.sort((a,b)=>severityOrder.indexOf(a.severity)-severityOrder.indexOf(b.severity));
    const decision=Object.hasOwn(run.decisions,id)?run.decisions[id]:null;
    return {...proposals[0],id,proposals,decision,conflict:new Set(proposals.map(x=>x.judgment)).size>1};
  }).sort((a,b)=>severityOrder.indexOf(a.severity)-severityOrder.indexOf(b.severity));
}

export function reportText(run,revisions,feedback) {
  const stateLabels={completed:"已完成",failed:"失败",queued:"排队中",running:"运行中"};
  const labels={accept:"已采纳",edit:"修改后采纳",reject:"已驳回",evidence:"待补证",defer:"已暂缓",resolve:"已处理",reset:"待处理"};
  return [
    "# HypothesisLab 实验审计报告","",`- 方案版本 v${run.version.number}`,`- 审查方式 ${run.model}`,`- 记录时间 ${run.created}`,
    "","## 视角完成情况","",...run.steps.map(step=>`- ${dimensions[step.dimension]} · ${stateLabels[step.status]}${step.error?" · "+step.error:""}`),
    "","## 方案快照","",...Object.entries(fields).map(([field,label])=>`- **${label}** ${run.version.content[field] || "待补充"}`),
    "","## 审查发现","",...issuesFor(run).flatMap(issue=>[
      `### ${issue.title}`,`- 人工决定 ${labels[issue.decision?.action??"reset"]}`,
      ...[issue.decision?.note,issue.decision?.replacement].filter(Boolean).map(text=>`- ${text}`),
      ...issue.proposals.flatMap(proposal=>[`- ${dimensions[proposal.dimension]} · ${proposal.rationale}`,
        ...proposal.evidence.map(ref=>`  - ${ref.name} / ${ref.locator}「${ref.quote}」${ref.url?` <${ref.url}>`:""}`),
        `  - 建议 ${proposal.recommendation}`,`  - 验证 ${proposal.verification}`]),"",
    ]),
    "## 修订版本","",...revisions.flatMap(version=>[`- v${version.number}`,...version.changes.map(change=>`  - ${fields[change.field]} · 修改前 ${change.before} · 修改后 ${change.after}`)]),
    "","## 实验结果反馈","",...feedback.map(({number,data})=>`- v${number} · ${data.metric} · 实测 ${data.observed}${data.expected?" · 预期 "+data.expected:""} · ${data.note}`),
  ].join("\n")+"\n";
}
