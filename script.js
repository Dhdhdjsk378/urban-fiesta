const $ = (id) => document.getElementById(id);
let state = { scan:null, keywords:[], article:null };

document.querySelectorAll(".tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".panel").forEach(p => p.classList.remove("active"));
    btn.classList.add("active");
    $(`panel-${btn.dataset.panel}`).classList.add("active");
  });
});

$("saveBtn").onclick = () => { localStorage.setItem("openranker_real", JSON.stringify(getConfig())); notice("Connections saved.", "ok"); };
$("healthBtn").onclick = testBackend;
$("scanBtn").onclick = runScan;
$("keywordsBtn").onclick = findKeywords;
$("articleBtn").onclick = generateArticle;
$("publishBtn").onclick = publishLive;
$("autopilotBtn").onclick = runAutopilot;

loadConfig();

function getConfig(){
  return {
    apiBase: $("apiBase").value.trim().replace(/\/$/,""),
    apiKey: $("apiKey").value.trim(),
    scanEndpoint: norm($("scanEndpoint").value),
    keywordsEndpoint: norm($("keywordsEndpoint").value),
    articleEndpoint: norm($("articleEndpoint").value),
    publishEndpoint: norm($("publishEndpoint").value),
    autopilotEndpoint: norm($("autopilotEndpoint").value)
  };
}
function norm(v){ v=(v||"").trim(); return v.startsWith("/")?v:"/"+v; }
function loadConfig(){
  const saved = localStorage.getItem("openranker_real");
  if(saved){
    const c = JSON.parse(saved);
    for(const k in c) if($(k)) $(k).value = c[k];
  } else {
    $("apiBase").value = "https://seo-api-platform.tupyup71.workers.dev";
  }
}
async function api(endpoint, method="GET", body){
  const c = getConfig();
  if(!c.apiBase) throw new Error("Missing API base URL.");
  if(!c.apiKey) throw new Error("Missing Bearer token.");
  const res = await fetch(c.apiBase + endpoint, {
    method,
    headers: { "Content-Type":"application/json", "Authorization":"Bearer "+c.apiKey },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data; try { data = text ? JSON.parse(text) : {}; } catch { data = { raw:text }; }
  if(!res.ok) {
    const detailedMessage = [data.error, data.message, data.details]
      .filter(Boolean)
      .join(" — ") || JSON.stringify(data);
    throw new Error(`${res.status} — ${detailedMessage}`);
  }
  return data;
}
function output(data){ $("resultBox").textContent = JSON.stringify(data,null,2); }
function notice(msg,type=""){ $("notice").textContent=msg; $("notice").className="notice "+type; }
async function wrap(fn){
  try { notice("Running real request...","ok"); await fn(); notice("Completed with real backend response.","ok"); }
  catch(e){ notice(e.message,"error"); output({error:e.message}); }
}
async function testBackend(){ await wrap(async()=> output(await fetch(getConfig().apiBase + "/health").then(r=>r.json()))); }
async function runScan(){ await wrap(async()=>{
  const data = await api(getConfig().scanEndpoint,"POST",{ url:$("siteUrl").value.trim(), maxPages:Number($("maxPages").value||5) });
  state.scan = data; renderScan(data); output(data);
});}
async function findKeywords(){ await wrap(async()=>{
  const data = await api(getConfig().keywordsEndpoint,"POST",{ url:$("siteUrl").value.trim(), scan:state.scan });
  state.keywords = data.keywords || []; renderKeywords(state.keywords); output(data);
});}
async function generateArticle(){ await wrap(async()=>{
  const keyword = $("keywordInput").value.trim() || state.keywords[0]?.keyword || "SEO strategy";
  const data = await api(getConfig().articleEndpoint,"POST",{ url:$("siteUrl").value.trim(), keyword, scan:state.scan });

  const article = normalizeArticleResponse(data);

  if (!article.title || !article.content) {
    throw new Error("The article endpoint responded, but it did not return a title/content article object. Check the Result box for the raw response.");
  }

  state.article = article;
  $("articleTitle").value = article.title;
  $("articleHtml").value = article.content;
  output(data);
});}
async function publishLive(){ await wrap(async()=>{
  const data = await api(getConfig().publishEndpoint,"POST",{
    platform:$("platform").value,
    title:$("articleTitle").value,
    content:$("articleHtml").value,
    status:"publish"
  });
  output(data);
});}
async function runAutopilot(){ await wrap(async()=>{
  const data = await api(getConfig().autopilotEndpoint,"POST",{
    url:$("siteUrl").value.trim(),
    maxPages:Number($("maxPages").value||5),
    platform:$("platform").value,
    status:"publish"
  });
  if(data.scan) renderScan(data.scan);
  if(data.keywords) renderKeywords(data.keywords);

  const article = normalizeArticleResponse(data);
  if(article.title || article.content){
    state.article = article;
    $("articleTitle").value = article.title || "";
    $("articleHtml").value = article.content || "";
  }

  output(data);
});}

function normalizeArticleResponse(data){
  if (!data) return {};

  // New backend format:
  // { article: { title: "...", content: "..." } }
  if (data.article && typeof data.article === "object") {
    return {
      title: data.article.title || data.title || "",
      content: data.article.content || data.article.article || data.content || "",
      metaDescription: data.article.metaDescription || data.metaDescription || ""
    };
  }

  // Older backend format:
  // { title: "...", article: "<h1>...</h1>" }
  if (typeof data.article === "string") {
    return {
      title: data.title || "Generated article",
      content: data.article,
      metaDescription: data.metaDescription || ""
    };
  }

  // Alternative response shape:
  // { data: { article: { ... } } }
  if (data.data && data.data.article) {
    return normalizeArticleResponse(data.data);
  }

  // Direct article object:
  // { title: "...", content: "..." }
  if (data.title || data.content) {
    return {
      title: data.title || "Generated article",
      content: data.content || "",
      metaDescription: data.metaDescription || ""
    };
  }

  return {};
}

function renderScan(data){
  $("siteTitle").textContent = data.siteTitle || data.title || "Scanned";
  $("pageCount").textContent = (data.pages||[]).length;
  $("issueCount").textContent = (data.issues||[]).length;
  $("voiceScore").textContent = data.brandVoice ? "learned" : "—";
}
function renderKeywords(keywords){
  $("keywordList").classList.remove("empty");
  $("keywordList").innerHTML = keywords.length ? keywords.map(k => `<div><strong>${esc(k.keyword)}</strong><br><small>${esc(k.intent||"informational")} · source: ${esc(k.source||"crawler")}</small></div>`).join("") : "No keywords returned.";
}
function esc(s){ return String(s).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));}
