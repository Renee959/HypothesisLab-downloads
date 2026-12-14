const pages = {
  dashboard: "项目概览",
  audit: "方案审查",
  experiments: "实验探索与反馈",
  library: "研究资料库",
  graph: "证据关系",
  report: "审计报告",
};
const navigation = [
  ["项目", ["dashboard", "audit", "experiments"]],
  ["资料与交付", ["library", "graph", "report"]],
];
const navPaths = {
  dashboard: '<rect x="3" y="3" width="14" height="14" rx="2"/><path d="M3 8h14m-9 0v9"/>',
  audit: '<path d="M12 3H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7Zm0 0v4h4M7 12l2 2 4-4"/>',
  experiments: '<path d="M7 3h6M8 3v5l-4.3 7a1.3 1.3 0 0 0 1.1 2h10.4a1.3 1.3 0 0 0 1.1-2L12 8V3M6 12h8"/>',
  library: '<path d="M3 4h4v12H3zm4 0h4v12H7zm5 1 3-1 3 11-3 1z"/>',
  graph: '<circle cx="5" cy="10" r="2"/><circle cx="15" cy="5" r="2"/><circle cx="15" cy="15" r="2"/><path d="m7 9 6-3m-6 5 6 3"/>',
  report: '<path d="M12 3H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7Zm0 0v4h4M7 10h6m-6 3h6"/>',
};
const statuses = {queued:"排队中", running:"审查中", completed:"已完成", partial:"部分完成", failed:"失败"};
const levels = {critical:"严重", high:"高", medium:"中", low:"低"};
const levelClass = {critical:"critical",high:"high",medium:"medium",low:""};
const judgments = {confirmed:"方案缺陷", potential:"潜在风险", insufficient:"信息不足"};
const decisions = {accept:"已采纳", edit:"修改后采纳", reject:"已驳回", evidence:"待补证", defer:"已暂缓", resolve:"已处理", reset:"待处理"};
const outcomes = {supports:"支持", contradicts:"反驳", inconclusive:"暂不确定"};
const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const state = {page:"dashboard", stage:"plan", busy:false, filter:"all", decisionFilter:"all", projects:[], fields:{}, runs:[], feedback:[]};
const version = () => state.project?.versions.find(v=>v.id===state.vid);
const issue = () => state.run?.issues.find(r=>r.id===state.iid);
const issueStatus = row => row.decision?.action ?? "reset";
const pending = row => ["reset","evidence","defer"].includes(issueStatus(row));
const accepted = () => (state.run?.issues ?? []).filter(r=>["accept","edit"].includes(issueStatus(r)));
const btn = (action, text, cls="", attrs="") => `<button type="button" class="btn ${cls}" data-action="${action}" ${attrs}>${text}</button>`;
const go = (page,text,cls="mini") => btn("page",text,cls,`data-id="${page}"`);
const tag = (label, color="") => `<span class="tag ${color}">${esc(label)}</span>`;
const panel = (title, body, right="") => `<section class="panel">${title?`<div class="panel-head"><h2>${title}</h2>${right?`<div class="section-actions">${right}</div>`:""}</div>`:""}${body}</section>`;
const table = (heads,rows,cls="") => `<div class="table-scroll"><table class="${cls}"><thead><tr>${heads.map(x=>`<th scope="col">${x}</th>`).join("")}</tr></thead>
  <tbody>${rows.map(cells=>`<tr>${cells.map(c=>`<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const options = (entries, active) => entries.map(([id,label])=>`<option value="${esc(id)}" ${id===active?"selected":""}>${esc(label)}</option>`).join("");
const empty = message => `<p class="empty">${message}</p>`;
const versionOptions = active => options(state.project.versions.map(v=>[v.id,`v${v.number}（${v.source_run?"审查修订":"实验方案"}）`]),active);
const idAttr = id => `data-id="${esc(id)}"`;
const auditTime = new Intl.DateTimeFormat("zh-CN", {timeZone:"Asia/Shanghai",dateStyle:"short",timeStyle:"short"});

const hosted = location.protocol==="https:" || location.pathname.includes("/workspace/");
const fileTypes = ".pdf,.docx,.txt,.md,.csv,.tsv";
const browserWorkspace=hosted?import("./browser-workspace.js?v=web3"):null;
async function localFetch(path, init={}) {
  if (browserWorkspace) return (await browserWorkspace).browserFetch(path,init);
  return fetch("/api"+path,{...init,credentials:"omit",redirect:"error"});
}
async function request(path, init={}) {
  const response = await localFetch(path,init);
  if (!response.ok) {
    const problem = await response.json().catch(()=>({detail:"服务暂时不可用"}));
    const message = typeof problem.detail==="string" ? problem.detail :
      Array.isArray(problem.detail) ? problem.detail.map(item=>item.msg.replace(/^Value error, /,"")).join("。") :
      problem.detail?.message ?? "请求无法处理";
    throw new Error(message);
  }
  return response.status===204 ? null : response.json();
}
const json = (path, method, body) => request(path, {method, headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)});

function notice(text, error=false) {
  const el=$("notice");
  el.hidden=!text;
  el.textContent=text;
  el.toggleAttribute("data-error",error);
}
function updateModelButton() {
  const ready=activeModel()?.ready;
  const dot=`<span class="model-dot ${ready?"ready":""}" aria-hidden="true"></span>`;
  $("model-status").innerHTML=btn("model-toggle",dot+(ready?esc(activeModel().name):activeModel()?"模型待准备":"本地模型")+'<span class="chevron" aria-hidden="true"></span>',"model-button",'aria-haspopup="dialog" aria-controls="model-dialog"');
}
function layout() {
  const title=state.project?.title ?? "";
  $("title").textContent=state.page==="dashboard" && title?title:pages[state.page];
  updateModelButton();
  $("navigation").innerHTML=navigation.map(([caption,ids])=>
    `<div class="nav-group"><p class="nav-caption">${caption}</p>${ids.map(id=>
      `<button type="button" class="nav-item" data-action="page" ${idAttr(id)} ${state.page===id?'aria-current="page"':""} ${!state.project && id!=="dashboard"?"disabled":""}><svg viewBox="0 0 20 20" aria-hidden="true">${navPaths[id]}</svg>${pages[id]}</button>`
    ).join("")}</div>`).join("");
  $("mobile-toolbar").hidden=!state.project;
  $("mobile-nav").innerHTML=options(Object.entries(pages),state.page);
  $("project-selector").innerHTML=state.project?`<select id="project-picker" aria-label="当前科研项目">${options(state.projects.map(p=>[p.id,p.title]),state.project.id)}</select>`:"";
  $("project-actions").innerHTML=state.project?btn("new-project","新建项目","link-button mini"):"";
  $("actions").innerHTML="";
}
function projectForm(dialog=false) {
  return `<form id="project-form" class="form project-form">
    <label class="wide">项目名称<input name="title" minlength="2" maxlength="100" placeholder="例如：检索策略对诊断准确率的影响" required autofocus></label>
    <label class="wide">研究目标<textarea name="objective" placeholder="希望用这次实验验证什么？" maxlength="2000"></textarea></label>
    <label class="wide">项目简介<textarea name="description" placeholder="可选，简述背景或已有结果" maxlength="1000"></textarea></label>
    ${hosted?`<div class="wide drop-area" id="project-attachments">
      <label for="project-files">实验文档（可选）</label>
      <label class="file-choose"><span>选择实验文档</span><input id="project-files" name="attachments" type="file" accept="${fileTypes}" multiple aria-describedby="project-file-help"></label>
      <p class="subtle" id="project-file-help">可拖入或一次选择多份文件。支持文字版 PDF、DOCX、TXT、Markdown、CSV 和 TSV，每份最多 8 MiB。</p>
      <ul id="project-file-list" aria-label="已选实验文档" hidden></ul>
    </div><p class="wide project-progress" role="status" hidden></p>`:""}
    <p class="wide form-error" role="alert" tabindex="-1" hidden></p>
    <div class="wide buttons"><button type="submit" class="btn primary">创建并录入方案</button>${dialog?btn("close-dialog","取消"):""}</div>
  </form>`;
}
function render() {
  layout();
  const renderPage={dashboard,library,graph,audit,experiments,report};
  if (!state.config) {
    $("workspace").innerHTML=panel("正在打开工作台",`<div class="card-body connection">
      <p>${hosted?"正在读取浏览器中的项目。":"正在读取项目。"}</p>
      <div class="buttons">${btn("connect","重新打开","primary")}</div></div>`);
    return;
  }
  document.body.classList.toggle("onboarding",!state.project);
  $("workspace").innerHTML=state.project?renderPage[state.page]():`
    <div class="start-grid"><section class="intro">
      <p class="kicker">实验方案审查</p>
      <h1>先核对方案，<br>再开始实验。</h1>
      <p>从研究假设出发，检查对照条件、数据划分、评价指标与复现设置。</p>
      <ol class="trace"><li><b>录入方案</b><span>从文档中选取数据来源</span></li><li><b>复核风险</b><span>对照原文，决定如何修改</span></li><li><b>验证修订</b><span>对比方案版本，记录实测结果</span></li></ol>
      <p class="storage">${hosted?"项目仅保存在此浏览器。清除网站数据前，请先导出报告。":"项目保存在本机。"}</p>
    </section>${panel("新建科研项目",projectForm())}</div>`;
  if (state.project && state.page==="audit" && state.stage==="plan") {
    const save=$("plan-form")?.querySelector(".buttons");
    if(save) save.insertAdjacentHTML("afterbegin",'<span id="filled" class="subtle"></span>');
    updateCount();
  }
}
function refreshControls() {
  updateModelButton();
  if (state.page==="audit" && state.stage==="preflight" && state.project) render();
  const search=$("search-form")?.querySelector("button");
  if (hosted && search) {
    search.textContent=state.config.local_models.embedding.ready?"语义检索":"关键词检索";
    if (state.config.local_models.embedding.ready) document.querySelector(".library-search .control")?.remove();
  }
}
function activeModel() {
  const config=state.config;
  if (!config) return null;
  return config.review_models?.find(model=>model.name===state.reviewModel) ??
    config.review_models?.find(model=>model.name===config.model) ??
    config.local_models.review;
}
function modelSetup() {
  const config=state.config;
  if (!config) return '<p class="card-body">工作台正在加载。</p>';
  const rows=[{label:"向量检索",size:"1.2 GB",...config.local_models.embedding,role:"embedding"},
    ...(config.review_models??[config.local_models.review]).map(model=>({...model,role:"review"}))];
  return `<div class="card-body model-body">
    ${hosted?"<p>规则预审可直接运行。首次使用 Qwen 或 BGE-M3 时，浏览器会获取模型权重。</p>":
      config.ollama_ready?"":`<p class="screen-status">尚未连接 Ollama。<a href="https://ollama.com/download" target="_blank" rel="noopener noreferrer">安装 Ollama</a>并启动后刷新状态。</p>`}
    <label class="model-picker">本次审查使用<select id="review-model">${options(rows.filter(item=>item.role==="review").map(item=>[item.name,`${item.name} · ${item.label??"审查"}`]),activeModel().name)}</select></label>
    ${hosted&&!activeModel()?.ready?`<p role="status" class="screen-status">${activeModel()?.unavailable?"此浏览器未提供 WebGPU。可在支持硬件加速的浏览器重试。":"请在列表中准备所选模型。下载需要访问模型站点。"} ${btn("fallback","改用规则预审","mini")}</p>`:""}
    <ul class="model-list">${rows.map(model=>`<li><div><strong>${esc(model.name)}</strong>
      <span class="subtle">${esc(model.label??"审查")} ${esc(model.size??"")}</span></div>
      <span>${model.ready?tag(hosted?"可以使用":"已下载","green"):model.unavailable?tag("需要 WebGPU"):
        btn("model-download",hosted?"准备模型":"下载到本机","mini",`${idAttr(model.role)} data-model="${esc(model.name)}"`)}</span>
    </li>`).join("")}</ul>
    <div id="pull-status" role="status" aria-live="polite"></div>
    ${hosted?"":`<details><summary>终端下载命令</summary><pre>${rows.map(model=>"ollama pull "+esc(model.name)).join("\n")}</pre></details>`}
    <div class="buttons">${btn("refresh-model","刷新模型状态")}</div></div>`;
}
function fillModelDialog() {
  $("model-dialog").innerHTML=`<header class="dialog-head"><h2 id="model-dialog-title">本地模型</h2>${btn("close-dialog","关闭","mini")}</header>${modelSetup()}`;
  if (state.downloading && $("pull-status")) $("pull-status").textContent=state.pullMessage ?? "";
}
function pullStatus(message) {
  state.pullMessage=message;
  if ($("pull-status")) $("pull-status").textContent=message;
}
function openModelDialog() {
  fillModelDialog();
  if (!$("model-dialog").open) $("model-dialog").showModal();
}
async function connect() {
  const config=await request("/config",{signal:AbortSignal.timeout(8500)});
  state.projects=await request("/projects",{signal:AbortSignal.timeout(8500)});
  state.config=config;
  state.fields=config.fields;
  try {state.reviewModel=localStorage.getItem("hypothesislab-review-model");} catch {}
  if (state.projects.length && !state.project) {
    let last;
    try {last=localStorage.getItem("hl-last-project");} catch {}
    await loadProject(state.projects.find(p=>p.id===last)?.id??state.projects[0].id);
  }
  if ($("model-dialog").open) fillModelDialog();
  return "";
}
async function downloadLocalModel(role,name) {
  pullStatus(`正在准备 ${name}…`);
  const query=role==="review" || hosted?`?model=${encodeURIComponent(name)}`:"";
  const response=await localFetch(`/models/${encodeURIComponent(role)}/download${query}`,{method:"POST"});
  if (!response.ok) {
    const problem=await response.json().catch(()=>({}));
    throw new Error(problem.detail ?? "模型下载无法启动。");
  }
  const reader=response.body.getReader();
  const decoder=new TextDecoder();
  let buffer="",completed=false;
  try {
    while (true) {
      const {value,done}=await reader.read();
      buffer+=decoder.decode(value,{stream:!done});
      const lines=buffer.split("\n");
      buffer=lines.pop();
      if(done && buffer) lines.push(buffer);
      for(const line of lines) {
        if(!line) continue;
        const event=JSON.parse(line);
        if(event.error) throw new Error(event.error);
        if(event.done) completed=true;
        if(event.total) {
          const mib=bytes=>Math.round(bytes/1048576);
          pullStatus(`正在下载 ${name} · 当前文件 ${mib(event.completed)} / ${mib(event.total)} MiB`);
        } else if (Number.isFinite(event.percent)) {
          pullStatus(`正在准备 ${name} · ${event.percent}%`);
        } else if (event.status) {
          pullStatus(hosted?event.status:`Ollama 正在处理 ${name}…`);
        }
      }
      if(done) break;
    }
  } finally {
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
  if(!completed) throw new Error("下载已中断，请重试。");
  state.config=await request("/config");
  refreshControls();
  if ($("model-dialog").open) {
    fillModelDialog();
    pullStatus(`${name} 可以使用。`);
  }
  return `${name} 可以使用。`;
}
function versionBar(extra="") {
  return `<div class="control picker"><label for="version-picker">方案版本</label><select id="version-picker" ${version()?"":"disabled"}>${versionOptions(state.vid)}</select>${extra}</div>`;
}
function dashboard() {
  $("actions").innerHTML=btn("open-audit","打开方案审查","primary")+
    (version()?go("experiments","登记实验结果",""):"");
  const plan=version();
  const risks=state.run?.issues.filter(pending) ?? [];
  const versions=state.project.versions.map(item=>[
    `<button type="button" class="inline-action" data-action="open-version" ${idAttr(item.id)}>v${item.number}</button>
    ${item.id===state.vid?'<span class="subtle">当前版本</span>':""}`,
    item.source_run?"审查修订":"实验方案",
    item.created?esc(auditTime.format(new Date(item.created))):"—",
  ]);
  const planDetails=plan?`<dl class="plan-fields">
    <div class="research-question"><dt>研究问题</dt><dd>${esc(plan.content.question || "未填写")}</dd></div>
    ${["hypothesis","dataset","comparison","metrics"].map(field=>`<div><dt>${esc(state.fields[field])}</dt>
      <dd>${esc(plan.content[field] || "未填写")}</dd></div>`).join("")}
  </dl>`:empty("保存实验方案后，这里会显示研究问题、数据来源和实验对照。");
  const reviewing=["queued","running"].includes(state.run?.status);
  const status=state.run?statuses[state.run.status]:"尚未审查";
  const track=[["实验方案",plan?"v"+plan.number:"待录入","audit"],["风险复核",risks.length?risks.length+" 项待处理":status,"audit"],["实测反馈",state.feedback.length+" 条记录","experiments"],["审计报告",state.run||plan?.source_run?"查看报告":"待审查","report"]];
  const riskContent=risks.length?`<ul class="risk-shortlist">${risks.map(row=>`<li>
      <button class="risk-name" type="button" data-action="issue" ${idAttr(row.id)}>${esc(row.title)}</button>
      ${tag(levels[row.severity],levelClass[row.severity])}</li>`).join("")}</ul>`:
    `<div class="risk-state"><p>${reviewing?"正在检查方案，请稍候。":state.run?.status==="failed"?"本次审查失败，可在审查页重试。":state.run?.status==="partial"?"已返回的结果没有待处理风险，仍有审查未完成。":state.run?"当前没有待处理的风险。":"先检查实验方案，审查发现的问题会列在这里。"}</p></div>`;
  return `<div class="section-body">
    ${state.project.description?`<p class="project-description">${esc(state.project.description)}</p>`:""}
    <div class="timeline">${track.map(([label,value,dest],i)=>`<button type="button" data-action="${i===1?"open-audit":i===0?"edit-plan":"page"}" data-id="${dest}"><small>0${i+1}　${label}</small><strong>${esc(value)}</strong></button>`).join("")}</div>
    <div class="project-overview">
      ${panel("实验方案",planDetails,plan?`<span class="record-id">v${plan.number}</span>`:"")}
      ${panel("待处理风险",riskContent,`<span class="subtle">${risks.length?`${risks.length} 项`:status}</span>`)}
    </div>
    ${panel("版本记录",versions.length?table(["版本","来源","保存时间"],versions,"version-table"):empty("尚未保存实验方案。"),versions.length>1?go("experiments","比较版本","mini"):"")}
  </div>`;
}
function audit() {
  const plan=version();
  const actions=state.stage==="plan"?"" : state.stage==="review" && accepted().length?btn("revision","预览修订","primary"):"";
  $("actions").innerHTML=actions;
  const nav=`<nav class="tabs" aria-label="审查阶段">${[["plan","方案录入"],["preflight","信息预检"],["review","四视角审查"]].map(([id,text])=>
    `<button class="tab" type="button" data-action="stage" ${idAttr(id)} ${state.stage===id?'aria-current="page"':""}>${text}</button>`).join("")}</nav>`;
  const extras=state.runs.length?`<label for="run-picker">审查记录<select id="run-picker">
    ${options([["","选择审查"],...state.runs.map((r,i)=>[r.id,`审查 ${state.runs.length-i}（${auditTime.format(new Date(r.created))}）`])],state.run?.id)}</select></label>
    ${state.run?tag(statuses[state.run.status],state.run.status==="completed"?"green":"")+'<span class="record-id">'+esc(state.run.model)+'</span>':""}`:"";
  return nav + (state.stage==="plan"?panel("",versionBar()+planForm(plan)):
    state.stage==="preflight"?panel("",versionBar()+preflightView(plan)):
    reviewView(versionBar(extras)));
}
function planForm(plan) {
  const documents=state.project.documents;
  const imported=state.planDocument;
  return `<div class="plan-workspace"><form id="plan-form" class="form">
    <div class="wide subtle">* 为审查必填项。可先保存不完整的方案，稍后补齐。</div>
    ${Object.entries(state.fields).map(([field,label])=>{
      const initial=plan?.content[field] ?? (field==="question"?state.project.objective:"");
      return `<label ${["question","hypothesis","dataset","comparison"].includes(field)?'class="wide"':""}>${esc(label)} ${state.config.required.includes(field)?"*":""}
        <textarea name="${field}" maxlength="${field==="task_type"?120:field==="comparison"?3000:2000}">${esc(state.planDraft?.[field]??initial)}</textarea></label>`;
    }).join("")}
    <div class="wide buttons"><button type="submit" class="btn primary">保存为方案版本</button>
      ${plan?btn("stage","进入预检","",idAttr("preflight")):""}</div>
  </form>
  <section class="plan-sources"><h2>实验资料</h2>
    <form id="plan-upload" class="drop-area">
      <label for="plan-file">添加数据集或实验文档</label>
      <label class="file-choose"><span>选择文件</span><input id="plan-file" name="file" type="file" accept="${fileTypes}" required></label>
      <p class="subtle">PDF、DOCX、TXT、Markdown、CSV、TSV。单份最多 8 MiB。</p>
      <button type="submit" class="btn primary">导入并解析</button>
    </form>
    ${documents.length?`<label class="source-picker">项目中已解析的资料<select id="plan-document">${options([["","选择资料"],...documents.map(doc=>[doc.id,doc.name])],imported?.id)}</select></label>`:""}
    ${imported?`<div class="parsed-document">
      <h3>${esc(imported.name)}</h3>
      <p class="subtle">${imported.chunks.length} 个片段 · ${esc(imported.chunks[0].locator)}</p>
      <blockquote>${esc(imported.chunks[0].text)}</blockquote>
      ${btn("use-document","将文件名与摘录填入数据来源","mini")}
    </div>`:""}
  </section></div>`;
}
function preflightView(plan) {
  if (!plan) return empty("先保存方案，再检查必填信息。");
  const check=state.check;
  if (!check) return empty("正在检查方案字段…");
  const labels = key => key.map(f=>state.fields[f]).join("、");
  const body=`<div class="card-body"><h3>${check.ready?"可以发起审查":"请先补齐必填字段"}</h3>
    ${check.blocked.length?`<p><strong>待补字段</strong>　${esc(labels(check.blocked))}</p>`:""}
    ${check.warnings.length?`<p><strong>建议补充</strong>　${esc(labels(check.warnings))}</p>`:""}
    <p class="subtle">${activeModel()?.name==="规则预审"?"规则预审会检查字段缺失和部分明确的设计风险。未命中仍需人工复核。":`审查模型 ${esc(activeModel()?.name)}。启动后将检查当前方案及相关资料。`}</p>
    ${!activeModel()?.ready?"<p>启动前请下载审查模型。</p>":""}
    ${!hosted && state.project.documents.length && !state.config.local_models.embedding.ready?"<p>项目已导入资料，请下载 BGE-M3 以检索资料证据。</p>":""}
    <div class="buttons">${(!activeModel()?.ready || (!hosted && !state.config.local_models.embedding.ready))?btn("model-toggle","设置本地模型"):""} ${btn("run","启动四视角审查","primary",check.ready && activeModel()?.ready && (hosted || !state.project.documents.length || state.config.local_models.embedding.ready)?"":"disabled")}
    ${btn("stage","返回方案","",idAttr("plan"))}</div></div>`;
  return body;
}
function issueTable(rows) {
  return table(["风险","等级","判断类型","人工状态"],rows.map(r=>[
    `<button class="risk-name" type="button" data-action="issue" ${idAttr(r.id)} aria-expanded="${state.page==="audit" && state.iid===r.id}">${esc(r.title)}</button>`,
    tag(levels[r.severity],levelClass[r.severity]),esc(judgments[r.judgment]),`<span class="status-text">${esc(decisions[issueStatus(r)])}</span>`
  ]),"risk-table");
}
function reviewView(toolbar) {
  const run=state.run;
  if (!run) return panel("",toolbar+empty("请先通过信息预检，再启动审查。"));
  const rows=run.issues.filter(r=>(state.filter==="all"||r.severity===state.filter)&&
    (state.decisionFilter==="all"||issueStatus(r)===state.decisionFilter));
  const steps=panel("",toolbar+`<div class="summary-strip">${run.steps.map(step=>`<div class="summary-cell" data-status="${step.status}"><div>${esc(state.config.dimensions[step.dimension])}</div>
    <small>${statuses[step.status]}${step.attempts>1?`（第 ${step.attempts} 次）`:""}</small>
    ${step.status==="failed"?`<p class="paper-evidence">${esc(step.error)}</p>${btn("retry","重试","mini",idAttr(step.dimension))}`:""}</div>`).join("")}</div>`);
  if (state.preview) return `<div class="section-body">${panel("修订预览",state.previewBody)}</div>`;
  const filters=`<div class="control picker"><label for="severity-filter">风险等级<select id="severity-filter">${options([["all","全部等级"],...Object.entries(levels)],state.filter)}</select></label>
    <label for="decision-filter">人工状态<select id="decision-filter">${options([["all","全部状态"],...Object.entries(decisions)],state.decisionFilter)}</select></label></div>`;
  const selected=issue();
  return `<div class="section-body">${steps}<div class="risk-layout ${selected?"":"without-detail"}">
    ${panel("风险清单",filters+(rows.length?issueTable(rows):empty(["queued","running"].includes(run.status)?"审查进行中，已有结果会陆续显示。":"当前筛选条件下没有风险。")),`<span class="subtle">${rows.length} 项</span>`)}
    ${selected?issueDetail(selected):""}</div></div>`;
}
function evidence(ref) {
  return `<div class="evidence"><small>${esc(ref.name)}${ref.locator?`（${esc(ref.locator)}）`:""}</small><q>${esc(ref.quote)}</q>
    ${ref.url?` <a class="inline-action" href="${esc(ref.url)}" target="_blank" rel="noopener noreferrer">查看来源</a>`:""}</div>`;
}
function issueDetail(row) {
  const picked=row.proposals.find(p=>p.id===(state.proposal??row.decision?.proposal_id))??row.proposals[0];
  const saved=row.decision;
  const choices=options(row.proposals.map(p=>[p.id,`${state.config.dimensions[p.dimension]}（${judgments[p.judgment]}）`]),picked.id);
  const details=`<div class="detail risk-detail-text">
    <div class="risk-meta">${tag(levels[row.severity],levelClass[row.severity])}<span>${esc(state.fields[row.field])} · ${esc(decisions[issueStatus(row)])}</span></div>
    ${row.conflict?`<p>${tag("视角存在分歧","high")} 可切换查看各自依据。</p>`:""}
    <form id="decision-form" class="decision-form"><label for="proposal-picker">审查意见<select id="proposal-picker" name="proposal_id">${choices}</select></label>
      <div class="proposal"><p>${esc(picked.rationale)}</p>
        ${picked.evidence.length?picked.evidence.map(evidence).join(""):'<p class="subtle">缺少可核对的引文，请补充依据。</p>'}
        <p><strong>建议修改</strong>　${esc(picked.recommendation)}</p><p><strong>如何验证</strong>　${esc(picked.verification)}</p></div>
      <label>人工决定<select name="action">${options(Object.entries(decisions).filter(([id])=>id!=="accept" || picked.replacement),state.editDecision?.action??saved?.action??"reset")}</select></label>
      <label class="decision-replacement" ${(state.editDecision?.action??saved?.action)==="edit"?"":"hidden"}>修改后的字段内容<textarea name="replacement" placeholder="选择修改后采纳时填写">${esc(state.editDecision?.replacement??saved?.replacement??picked.replacement)}</textarea></label>
      <label>处理说明<textarea name="note" placeholder="驳回、补证、暂缓或确认已处理时必填">${esc(state.editDecision?.note??saved?.note)}</textarea></label>
      <div class="buttons"><button type="submit" class="btn primary">保存决定</button>${go("graph","查看证据")}</div>
    </form></div>`;
  return panel(esc(row.title),details,btn("close-issue","关闭","mini"));
}

function library() {
  const found=state.search?.results ?? [];
  const ready=state.config.local_models.embedding.ready;
  $("actions").innerHTML=btn("add-knowledge","加入内置科研资料");
  const search=`<form id="search-form" class="search-bar">
    <input name="q" aria-label="查找相关证据" value="${esc(state.searchQuery ?? "")}" required minlength="2" maxlength="1500"
      placeholder="输入研究问题，检索资料证据">
    <button type="submit" class="btn primary" ${hosted||ready?"":"disabled"}>${ready?"语义检索":"关键词检索"}</button>
  </form>
  ${!ready?`<div class="control"><span class="subtle">${hosted?"准备 BGE-M3 后可使用语义检索。":"检索资料需要 BGE-M3。"}</span>${btn("model-toggle","设置本地模型","mini")}</div>`:""}
  ${state.search?(found.length?`<div class="search-results">${found.map(hit=>`<div class="evidence">
    <small>${esc(hit.name)}（${esc(hit.locator)}）</small><p>${esc(hit.text)}</p><div class="buttons">
    ${hit.url?`<a class="inline-action" href="${esc(hit.url)}" target="_blank" rel="noopener noreferrer">查看来源</a>`:""}
    ${btn("document","查看文档片段","mini",idAttr(hit.document_id))}</div>
  </div>`).join("")}</div>`:empty("没有找到相关片段，请调整关键词或导入更多资料。")):""}`;
  const documents=state.project.documents.length?table(["资料","格式","片段"],state.project.documents.map(doc=>[
    `<button type="button" class="inline-action" data-action="document" ${idAttr(doc.id)} aria-expanded="${state.document?.id===doc.id}">${esc(doc.name)}</button>`,
    esc(doc.kind.toUpperCase()),doc.chunks
  ]),"lib-table"):empty("尚未导入资料。");
  const imports=`<details class="doc-import"><summary>导入本地文档</summary>
    <form id="upload-form" class="control upload"><label for="library-file">本地文档</label>
      <label class="file-choose"><span>选择文件</span><input id="library-file" type="file" name="file" accept=".pdf,.docx,.txt,.md,.csv,.tsv" required></label>
      <button type="submit" class="btn primary">导入文档</button><span class="subtle">单个文件最多 8 MiB</span>
    </form></details>
    <details class="doc-import"><summary>手动添加摘录</summary>
      <form id="document-form" class="form">
        <label>名称<input name="name" required maxlength="160"></label>
        <label>来源链接<input name="url" type="url" placeholder="https://…" maxlength="1000"></label>
        <label class="wide">资料正文或摘录<textarea name="content" required maxlength="180000"></textarea></label>
        <div class="wide"><button type="submit" class="btn primary">保存摘录</button></div>
      </form></details>`;
  const list=panel("已导入资料",`<div class="imports">${imports}</div>`+documents,`<span class="subtle">${state.project.documents.length} 份</span>`);
  const doc=state.document;
  const searchArea=`<div class="library-search">${search}</div>`;
  if (!doc) return searchArea+list;
  const detail=panel(esc(doc.name),`<div class="card-body">
    ${doc.chunks.map(item=>`<details class="details-panel"><summary>${esc(item.locator)}</summary><p class="evidence">${esc(item.text)}</p></details>`).join("")}
    <div class="buttons">${btn("delete-document","移出资料库","mini",idAttr(doc.id))}</div>
  </div>`,btn("close-document","关闭","mini"));
  return searchArea+`<div class="app-layout">${list}${detail}</div>`;
}

function graph() {
  const run=state.run;
  if (!run?.issues.length && version()?.source_run && !run) return panel("风险与证据关系",empty("当前修订版尚未重新审查，可回查生成该版本的审查记录。"),btn("source-run","查看来源审查","mini",idAttr(version().source_run)));
  if (!run?.issues.length) return panel("风险与证据关系",empty("开展方案审查后，可在这里查看风险对应的字段和引文。"),go("audit","查看审查"));
  const focus=issue()??run.issues[0];
  const rows=run.issues.map(row=>{
    const refs=row.proposals.flatMap(p=>p.evidence);
    const kinds=[...new Set(refs.map(ref=>ref.kind==="plan"?"方案原文":"研究资料"))];
    return [
      `<button type="button" class="inline-action" data-action="graph-focus" ${idAttr(row.id)} aria-pressed="${focus.id===row.id}">${esc(row.title)}</button>`,
      esc(state.fields[row.field]),
      kinds.join("、") || "待补依据"
    ];
  });
  const refs=focus.proposals.flatMap(x=>x.evidence);
  const detail=`<div class="card-body"><h3>${esc(focus.title)}</h3>
    <ol class="trace" aria-label="证据关联路径"><li>方案 v${run.version.number} · ${esc(state.fields[focus.field])}</li><li>${esc(focus.title)}</li><li>${refs.length?refs.length+" 条可核对引文":"待补依据"} · ${esc(decisions[issueStatus(focus)])}</li></ol>
    ${refs.length?`<div class="evidence-sources">${refs.map(evidence).join("")}</div>`:"<p>当前条目缺少可核实的证据。</p>"}
    <div class="buttons">${btn("issue","返回风险","mini",idAttr(focus.id))}</div></div>`;
  return `<div class="app-layout">${panel("风险与证据关系",table(["风险","方案字段","证据来源"],rows,"graph-table"),`<span class="subtle">方案 v${run.version.number}</span>`)}
    ${panel("证据详情",detail)}</div>`;
}
function changesTable(changes, withTitle=false) {
  return changes.length?table(["字段","修改前","修改后"],changes.map(c=>[
    esc(state.fields[c.field])+(withTitle&&c.title?`<p class="paper-evidence">${esc(c.title)}</p>`:""),esc(c.before),esc(c.after),
  ]),"diff-table"):empty("两个版本的内容一致。");
}
function experiments() {
  if (!version()) return panel("方案版本",empty("请先录入方案。"),go("audit","录入方案"));
  const compare=`<form class="control picker" id="compare-form">
    <label>版本 A<select name="before">${versionOptions(state.before)}</select></label>
    <label>版本 B<select name="after">${versionOptions(state.after)}</select></label>
    <button class="btn" type="submit">比较版本</button></form>`;
  const runLink=`<p class="panel-note">当前查看 v${version().number}${version().source_run?"，由审查决定生成。":"。"}${version().source_run?btn("source-run","查看来源审查","mini",idAttr(version().source_run)):""}</p>`;
  const recorded=state.feedback.length?`<div class="card-body feedback-list">${state.feedback.map(({data})=>`<article>
    <strong>${esc(data.metric)}</strong> · ${esc(data.observed)} · ${tag(outcomes[data.outcome])}
    <p>${esc(data.note)}</p><p class="subtle">${data.expected?"预期 "+esc(data.expected):""} ${data.issue_id?"· 关联风险已记录":""}</p></article>`).join("")}</div>`:empty("此版本暂无实验反馈。");
  const issueOptions=[["","可选关联"] ,...state.feedbackIssues.map(row=>[row.id,row.title])];
  const feedback=`<form id="feedback-form" class="form"><label>指标<input name="metric" required maxlength="100"></label>
    <label>实测值<input name="observed" required maxlength="250"></label><label>预期值<input name="expected" maxlength="250"></label>
    <label>判断<select name="outcome">${options(Object.entries(outcomes),"inconclusive")}</select></label>
    <label>关联风险<select name="issue_id">${options(issueOptions,"")}</select></label>
    <label class="wide">验证记录<textarea name="note" required maxlength="2000"></textarea></label>
    <div class="wide"><button class="btn primary" type="submit">保存结果反馈</button></div></form>`;
  return `<div class="section-body">
    ${panel("实验结果反馈",versionBar()+runLink+recorded+feedback,`<span class="record-id">v${version().number}</span>`)}
    ${panel("方案版本对照",compare+(state.compare?changesTable(state.compare.changes):empty("请选择两个版本。")))}
  </div>`;
}
function report() {
  const toolbar=versionBar(state.runs.length>1?`<label>审查记录<select id="run-picker">${options(state.runs.map((r,i)=>[r.id,`审查 ${state.runs.length-i} · ${r.model}`]),state.run?.id)}</select></label>`:"");
  if (!state.reportId) return panel("",toolbar+`<div class="card-body"><p>当前版本还没有审查记录。可切换版本，或先审查这份方案。</p>${go("audit","打开审查")}</div>`);
  $("actions").innerHTML=`${btn("download-report","导出 Markdown","primary")}${btn("print","打印 / 保存 PDF")}`;
  return `<div class="report-print"><div class="report-controls">${toolbar}</div>${!state.run?`<p class="screen-status">v${version().number} 由下方审查修订生成。报告包含来源方案和修订后的实测反馈。</p>`:""}${panel("报告内容",state.report===undefined?empty("正在生成报告…"):`<div class="card-body"><pre>${esc(state.report)}</pre></div>`)}</div>`;
}

async function loadProject(id) {
  state.project=await request("/projects/"+id);
  try {localStorage.setItem("hl-last-project",id);} catch {}
  state.stage="plan";
  state.document=null;
  state.search=null;
  state.searchQuery="";
  await loadVersion(state.project.versions[0]?.id);
}
async function loadVersion(id) {
  state.vid=id;
  state.planDraft=null;
  state.filter=state.decisionFilter="all";
  const key="hl-draft:"+state.project.id+":"+(id??"new");
  state.draftKey=key;
  try { state.planDraft=JSON.parse(sessionStorage.getItem(key)); } catch {}
  state.planDocument=null;
  Object.assign(state,{run:null,runs:[],iid:null,proposal:null,editDecision:null,check:null,preview:null,compare:null,report:undefined,feedback:[],feedbackIssues:[]});
  if (!id) return;
  const [runs,check,feedback] = await Promise.all([request(`/versions/${id}/runs`),request(`/versions/${id}/preflight`),request(`/versions/${id}/feedback`)]);
  Object.assign(state,{runs,check,feedback});
  if (runs.length) await loadRun(runs[0].id);
  const source=version().source_run;
  if (source) {
    state.feedbackIssues=[...state.feedbackIssues,...(await request("/runs/"+source)).issues];
  }
  state.before=version().parent_id??state.project.versions.at(-1).id;
  state.after=id;
  await compareVersions(state.before,state.after);
}
async function loadRun(id) {
  state.run=id?await request("/runs/"+id):null;
  state.feedbackIssues=state.run?.issues ?? [];
  state.iid=null;
  state.preview=null;
}
async function loadReport() {
  state.report=undefined;
  state.reportId=state.run?.id??version()?.source_run;
  if (!state.reportId) return;
  const response=await localFetch("/runs/"+state.reportId+"/report");
  if (!response.ok) throw new Error("报告暂时无法读取");
  state.report=await response.text();
}
async function compareVersions(before,after) {
  state.before=before;
  state.after=after;
  state.compare=await request(`/projects/${state.project.id}/compare?before=${encodeURIComponent(before)}&after=${encodeURIComponent(after)}`);
}
async function navigate(page) {
  if (!pages[page] || (!state.project && page!=="dashboard")) return;
  state.page=page;
  state.preview=null;
  window.scrollTo(0,0);
  if (page==="report") await loadReport();
}
async function createProject(form) {
  const created=hosted?await request("/projects",{method:"POST",body:form}):
    await json("/projects","POST",Object.fromEntries(form));
  state.projects=[...state.projects,created];
  if ($("project-dialog").open) $("project-dialog").close();
  await loadProject(created.id);
  const [first]=state.project.documents;
  if (first) state.planDocument=await request(`/projects/${created.id}/documents/${first.id}`);
  state.stage="plan";
  await navigate("audit");
  return first?`已创建项目并导入 ${state.project.documents.length} 份实验文档。`:"已创建项目。";
}
async function showPreview(selected) {
  if (!selected.length) throw new Error("请至少选择一条建议");
  const preview=await json("/runs/"+state.run.id+"/preview","POST",selected);
  state.preview={...preview,selected};
  state.previewBody=changesTable(preview.changes,true)+`<div class="control">${btn("confirm-revision","确认生成新版本","primary")}${btn("cancel-preview","返回风险清单")}</div>`;
}
function chooseRevision() {
  state.preview={};
  state.previewBody=`<form class="form" id="revision-form">
    <div class="wide"><p>同一字段有多项修改时，选定一条作为最终内容。</p></div>
    ${accepted().map(row=>`<label class="wide"><span><input type="checkbox" name="selected" value="${row.id}" checked>
    ${esc(state.fields[row.field])} · ${esc(row.title)}</span><small>${esc(row.decision.replacement)}</small></label>`).join("")}
    <div class="wide buttons"><button class="btn primary" type="submit">生成差异预览</button>${btn("cancel-preview","取消")}</div></form>`;
}
async function busy(fn) {
  if (state.busy) return;
  state.busy=true;
  notice("");
  $("workspace").setAttribute("aria-busy","true");
  try {
    const message=await fn();
    if (message===false) return;
    render();
    if (message) notice(message);
    if (matchMedia("(max-width:1060px)").matches && state.scrollTarget)
      document.querySelector(state.scrollTarget)?.scrollIntoView({block:"start"});
    state.scrollTarget=null;
    if (message && !$("notice").hidden) $("notice").scrollIntoView({block:"nearest"});
  } catch (error) {
    notice(error.message,true);
    if (!$("project-dialog").open) $("notice").scrollIntoView({block:"nearest"});
  } finally {
    state.busy=false;
    $("workspace").removeAttribute("aria-busy");
  }
}

document.addEventListener("click",event=>{
  const element=event.target.closest("[data-action]");
  if (!element || element.disabled) return;
  const {action,id}=element.dataset;
  if (action==="close-dialog") { element.closest("dialog")?.close(); return; }
  if (action==="remove-project-file") {
    const input=$("project-files");
    setProjectFiles(input,Array.from(input.files).filter((_,index)=>index!==Number(id)));
    input.focus();
    return;
  }
  if (action==="refresh-model") {
    request("/config").then(config=>{
      state.config=config;
      refreshControls();
      fillModelDialog();
      if (!state.downloading) pullStatus("已刷新模型状态。");
    }).catch(error=>pullStatus(error.message));
    return;
  }
  if (action==="model-toggle") {
    openModelDialog();
    return;
  }
  if (action==="fallback") {
    $("review-model").value="规则预审";
    $("review-model").dispatchEvent(new Event("change",{bubbles:true}));
    return;
  }
  if (action==="model-download") {
    if (state.downloading) return;
    state.downloading=true;
    element.disabled=true;
    downloadLocalModel(id,element.dataset.model).catch(async error=>{
      state.config=await request("/config");
      refreshControls();
      if ($("model-dialog").open) fillModelDialog();
      pullStatus(error.message);
      if (!$("model-dialog").open) notice(error.message,true);
    }).finally(()=>{
      state.downloading=false;
      element.disabled=false;
    });
    return;
  }
  const handlers={
    page:()=>navigate(id),
    "edit-plan":()=>{state.stage="plan";return navigate("audit");},
    "open-audit":()=>{
      state.stage=state.run?"review":version()?"preflight":"plan";
      return navigate("audit");
    },
    "new-project":()=>{
      const dialog=$("project-dialog");
      dialog.innerHTML=`<header class="dialog-head"><h2 id="project-dialog-title">新建科研项目</h2></header>${projectForm(true)}`;
      dialog.showModal();
      return false;
    },
    stage:()=>{state.stage=id;state.preview=null;window.scrollTo(0,0);},
    "open-version":async()=>{
      await loadVersion(id);
      state.stage="plan";
      await navigate("audit");
    },
    connect:async()=>{
      try { return await connect(); }
      catch (error) {
        throw new Error(error.name==="TypeError" || error.name==="TimeoutError"
          ?hosted?"无法加载工作台，请检查网络和浏览器存储权限，再刷新页面。":"未连接本机运行器。请启动新版运行器，允许浏览器访问此设备上的应用，再重试。":error.message);
      }
    },
    "use-document":()=>{
      const doc=state.planDocument;
      const current=$("plan-form").elements.dataset.value.trim();
      const reference=`资料：${doc.name}（${doc.chunks[0].locator}）\n${doc.chunks[0].text}`;
      const addition=current?`\n\n${reference}`:reference;
      if (current.includes(reference)) return "此摘录已在数据来源中。";
      if (current.length+addition.length>2000) throw new Error("数据来源最多 2000 字，请先缩短现有内容。");
      state.planDraft={...state.planDraft,dataset:current+addition};
      rememberDraft();
      return "已填入数据来源。核对后保存方案。";
    },

    run:async()=>{
      notice(hosted?"正在提交审查…":"正在检索方案证据，未索引的资料会先生成向量。");
      const run=await json(`/versions/${state.vid}/runs`,"POST",{request_id:crypto.randomUUID(),model:activeModel().name});
      state.runs=await request(`/versions/${state.vid}/runs`);
      await loadRun(run.id);
      state.stage="review";
      return "审查任务已提交。";
    },
    retry:async()=>{
      await request(`/runs/${state.run.id}/retry/${id}`,{method:"POST"});
      state.run=await request("/runs/"+state.run.id);
      return "已将失败视角加入队列。";
    },
    issue:()=>{
      state.scrollTarget=".risk-detail-text";
      state.iid=id;state.editDecision=null;state.proposal=null;state.stage="review";
      return navigate("audit");
    },
    "close-issue":()=>{state.iid=null;state.editDecision=null;},
    "graph-focus":()=>{state.iid=id;state.scrollTarget=".app-layout>.panel:last-child";},
    revision:chooseRevision,
    "cancel-preview":()=>{state.preview=null;},
    "confirm-revision":async()=>{
      const {token,selected}=state.preview;
      const saved=await json("/runs/"+state.run.id+"/revisions","POST",{token,selected});
      state.project=await request("/projects/"+state.project.id);
      await loadVersion(saved.id);
      await navigate("experiments");
      return `已生成 v${saved.number}。`;
    },
    "source-run":async()=>{
      state.vid=(await request("/runs/"+id)).version_id;
      await loadVersion(state.vid);
      await loadRun(id);
      state.stage="review";
      await navigate("audit");
    },
    "add-knowledge":async()=>{
      const pid=state.project.id;
      const {added}=await request(`/projects/${pid}/knowledge`,{method:"POST"});
      state.project=await request("/projects/"+pid);
      state.search=null;
      return added?`已加入 ${added} 份科研资料。`:"内置科研资料已经加入。";
    },
    "close-document":()=>{state.document=null;},
    document:async()=>{state.scrollTarget=".app-layout>.panel:last-child";state.document=await request(`/projects/${state.project.id}/documents/${id}`);},
    "delete-document":async()=>{
      if (!window.confirm("从资料库移除此文档？已保存的审查证据仍可回查。")) return;
      await request(`/projects/${state.project.id}/documents/${id}`,{method:"DELETE"});
      state.project=await request("/projects/"+state.project.id);
      if (state.planDocument?.id===id) state.planDocument=null;
      state.document=null;
      state.search=null;
      return "已移出资料库。";
    },
    "download-report":async()=>{
      const result=await localFetch(`/runs/${state.reportId}/report`);
      if (!result.ok) throw new Error("报告下载失败，请重试。");
      const url=URL.createObjectURL(await result.blob());
      const link=document.createElement("a");
      link.href=url;
      link.download=`hypothesislab-${state.reportId}.md`;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    },
    print:()=>window.print(),
  };
  if (handlers[action]) busy(handlers[action]);
});
document.addEventListener("change",event=>{
  const {id,value}=event.target;
  if (id==="project-files") showProjectFiles(event.target);
  else if(id==="plan-file"||id==="library-file") event.target.previousElementSibling.textContent=event.target.files[0]?.name||"选择文件";
  if (id==="review-model") {
    state.reviewModel=value;
    try {localStorage.setItem("hypothesislab-review-model",value);} catch {}
    refreshControls();
    fillModelDialog();
    return;
  }
  if (event.target.form?.id==="decision-form" && event.target.name==="action") {
    event.target.form.querySelector(".decision-replacement").hidden=value!=="edit";
  }
  const handlers={
    "mobile-nav":()=>navigate(value),
    "project-picker":async()=>{await loadProject(value);await navigate("dashboard");},
    "version-picker":async()=>{await loadVersion(value);if(state.page==="report")await loadReport();},
    "run-picker":async()=>{await loadRun(value);if(state.page==="report")await loadReport();},
    "severity-filter":()=>{state.filter=value;},
    "decision-filter":()=>{state.decisionFilter=value;},
    "plan-document":async()=>{
      state.planDocument=value?await request(`/projects/${state.project.id}/documents/${value}`):null;
    },
    "proposal-picker":()=>{
      state.proposal=value;state.editDecision={...state.editDecision,
        replacement:issue().proposals.find(proposal=>proposal.id===value)?.replacement??""};
    },
  };
  if (handlers[id]) busy(handlers[id]);
});
function updateCount() {
  if (!$("filled")) return;
  const form=$("plan-form");
  const missing=state.config.required.filter(key=>!form.elements[key].value.trim());
  $("filled").textContent=`必填项 ${state.config.required.length-missing.length} / ${state.config.required.length}`;
}
function rememberDraft() {
  updateCount();
  try {sessionStorage.setItem(state.draftKey,JSON.stringify(state.planDraft));} catch {}
}
document.addEventListener("input",event=>{
  if (event.target.form?.id==="plan-form" && event.target.name) {
    state.planDraft={...state.planDraft,[event.target.name]:event.target.value};
    rememberDraft();
  }
  if (event.target.form?.id==="decision-form" && event.target.name && event.target.id!=="proposal-picker") {
    state.editDecision={...state.editDecision,[event.target.name]:event.target.value};
  }
});
async function importDocument(file,fromPlan) {
  if (!file?.size) throw new Error("请选择非空文件");
  if (file.size>state.config.upload_limit) throw new Error("文件不能超过 8 MiB");
  const projectId=state.project.id;
  notice(`正在解析 ${file.name}…`);
  const {id}=await request(`/projects/${projectId}/upload?name=${encodeURIComponent(file.name)}`,{
    method:"PUT",headers:{"Content-Type":"application/octet-stream"},body:file
  });
  const doc=await request(`/projects/${projectId}/documents/${id}`);
  state.project=await request("/projects/"+projectId);
  if (fromPlan) state.planDocument=doc;
  else state.document=doc;
  state.search=null;
  return fromPlan?`已解析 ${doc.name}，可预览并填入数据来源。`:"资料已解析。";
}
document.addEventListener("submit",event=>{
  const {id}=event.target;
  const form=new FormData(event.target);
  const data=Object.fromEntries(form);
  const pid=state.project?.id;
  const handlers={
    "project-form":async()=>{
      const projectForm=event.target;
      const error=projectForm.querySelector(".form-error");
      const progress=projectForm.querySelector(".project-progress");
      const controls=Array.from(projectForm.elements).filter(control=>!control.disabled);
      error.hidden=true;
      if (progress) {
        const count=form.getAll("attachments").filter(file=>file.name).length;
        progress.textContent=count?`正在解析 ${count} 份文档…`:"正在创建项目…";
        progress.hidden=false;
      }
      controls.forEach(control=>{control.disabled=true;});
      try { return await createProject(form); }
      catch (problem) {
        error.textContent=problem.message;
        error.hidden=false;
        error.focus();
        throw problem;
      } finally {
        controls.forEach(control=>{control.disabled=false;});
        if (progress) progress.hidden=true;
      }
    },
    "plan-form":async()=>{
      const saved=await json(`/projects/${pid}/versions`,"POST",{content:data,parent_id:state.vid??null});
      state.project=await request("/projects/"+pid);
      try {sessionStorage.removeItem(state.draftKey);} catch {}
      await loadVersion(saved.id);
      state.stage="preflight";
      return `已保存方案 v${saved.number}。`;
    },
    "search-form":async()=>{
      const query=data.q.trim();
      notice("正在检索资料…");
      state.search=await json(`/projects/${pid}/search`,"POST",{q:query});
      state.searchQuery=query;
      return `找到 ${state.search.results.length} 个候选片段。`;
    },
    "plan-upload":()=>importDocument(data.file,true),
    "upload-form":()=>importDocument(data.file,false),
    "document-form":async()=>{
      const created=await json(`/projects/${pid}/documents`,"POST",data);
      state.project=await request("/projects/"+pid);
      state.document=await request(`/projects/${pid}/documents/${created.id}`);
      state.search=null;
      return "资料摘录已保存。";
    },
    "decision-form":async()=>{
      const saved=await json(`/runs/${state.run.id}/issues/${state.iid}/decision`,"PUT",data);
      state.run.issues=state.run.issues.map(item=>item.id===saved.id?saved:item);
      state.editDecision=null;
      return "已保存人工决定。";
    },
    "revision-form":()=>showPreview(form.getAll("selected")),
    "compare-form":()=>compareVersions(data.before,data.after),
    "feedback-form":async()=>{
      await json(`/versions/${state.vid}/feedback`,"POST",{...data,issue_id:data.issue_id||null});
      state.feedback=await request(`/versions/${state.vid}/feedback`);
      return "实验结果已保存到当前版本。";
    },
  };
  if (handlers[id]) {event.preventDefault();busy(handlers[id]);}
});

setInterval(async()=>{
  if (state.busy || !["queued","running"].includes(state.run?.status)) return;
  const rid=state.run.id;
  try {
    const refreshed=await request("/runs/"+rid);
    if (state.busy || state.run?.id!==rid) return;
    const changed=JSON.stringify(state.run.steps)!==JSON.stringify(refreshed.steps) || state.run.issues.length!==refreshed.issues.length;
    state.run=refreshed;
    if (!changed || state.preview || (state.page==="audit" && state.stage==="plan")) return;
    if (state.page==="report") await loadReport();
    if (["dashboard","audit","report","graph"].includes(state.page)) render();
  } catch {
    // Keep the last visible report during a transient connection error.
  }
},1000);

function showProjectFiles(input) {
  const list=$("project-file-list");
  list.innerHTML=Array.from(input.files,(file,index)=>`<li><span>${esc(file.name)}</span>
    ${btn("remove-project-file","移除","mini",`${idAttr(index)} aria-label="移除 ${esc(file.name)}"`)}</li>`).join("");
  list.hidden=input.files.length===0;
}
function setProjectFiles(input,files) {
  const transfer=new DataTransfer();
  files.forEach(file=>transfer.items.add(file));
  input.files=transfer.files;
  showProjectFiles(input);
}
$("project-dialog").addEventListener("cancel",event=>{
  if (state.busy) event.preventDefault();
});
document.addEventListener("dragover",event=>{
  const area=event.target.closest("#plan-upload,#project-attachments");
  if (!area || !event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  area.classList.add("dragging");
});
document.addEventListener("dragleave",event=>{
  const area=event.target.closest("#plan-upload,#project-attachments");
  if (area && !area.contains(event.relatedTarget)) area.classList.remove("dragging");
});
document.addEventListener("drop",event=>{
  const area=event.target.closest("#plan-upload,#project-attachments");
  if (!area) return;
  event.preventDefault();
  area.classList.remove("dragging");
  if (area.id==="project-attachments") {
    const input=$("project-files");
    if (!input.disabled) setProjectFiles(input,[...input.files,...event.dataTransfer.files]);
    return;
  }
  if (event.dataTransfer.files.length!==1) {
    notice("请一次拖入一个文件。",true);
    return;
  }
  area.elements.file.files=event.dataTransfer.files;
  area.requestSubmit();
});
if (matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)").matches) {
  $("model-status").addEventListener("pointermove",event=>{
    const button=event.target.closest(".model-button");
    if (!button) return;
    const rect=button.getBoundingClientRect();
    button.style.setProperty("--light-x",`${event.clientX-rect.left}px`);
    button.style.setProperty("--light-y",`${event.clientY-rect.top}px`);
  });
}
render();
await busy(connect);
