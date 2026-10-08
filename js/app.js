/* Mapa de Rede Rodobras — lógica da interface */
const CATS = {
  rack:{nome:"Rack",cod:"RK"}, switch:{nome:"Switch",cod:"SW"}, concentrador:{nome:"Concentrador",cod:"CB"},
  ap:{nome:"Access Point",cod:"AP"}, ponto:{nome:"Ponto de rede",cod:"PT"}
};
const FOTO_TIPOS=["Geral","Frente","Traseira","Etiquetas","Patch panel","Cabeamento","Placa / nº de série"];
/* campos extras: [chave, rótulo, tipo de exibição] */
const EXTRAS=[["serie","Nº de série"],["patrimonio","Patrimônio"],["mac","MAC","mono"],["vlan","VLAN","mono"],["instalacao","Instalação","date"],["garantia","Garantia até","date"]];
const EXTRAS_RACK=EXTRAS.filter(x=>["patrimonio","instalacao"].includes(x[0]));
const SEM_IP=["Rack","Patch panel","Nobreak","Ponto de rede","Outro"];
const precisaIP=t=>!SEM_IP.includes(t||"");
const fmtData=d=>{if(!d)return"";const [y,m,dd]=String(d).split("-");return dd?`${dd}/${m}/${y}`:d};
function diasAte(d){if(!d)return null;const t=new Date(d+"T00:00:00");if(isNaN(t))return null;const h=new Date();h.setHours(0,0,0,0);return Math.round((t-h)/864e5)}
function garantiaHtml(d){const n=diasAte(d);if(n===null)return esc(fmtData(d));
  const tag=n<0?`<span class="gar gar-venc">vencida</span>`:n<=60?`<span class="gar gar-prox">vence em ${n} ${n===1?"dia":"dias"}</span>`:"";
  return `<span class="mono">${esc(fmtData(d))}</span> ${tag}`}
function linhasExtras(e,lista){return lista.map(([k,l,t])=>[l,e[k],t==="date"?(k==="garantia"?"garantia":"data"):t||""])}
const pathStr=a=>a.join("."), pathArr=s=>s===""||s==null?[]:String(s).split(".").map(Number);
function alvoDe(p,path){if(!path.length)return p;const e=p.equipamentos?.[path[0]];return path.length===1?e:e?.itens?.[path[1]]}
function todasFotos(p){return [...(p.fotos||[]),...allEq(p).flatMap(e=>e.fotos||[])]}
function thumbs(fotos,path,{rotulo="+ Foto"}={}){
  fotos=fotos||[]; const pode=S.assets&&S.canWrite;
  if(!fotos.length&&!pode) return "";
  const ps=pathStr(path);
  return `<div class="thumbs">${fotos.map((f,i)=>`<button type="button" class="th" data-fp="${ps}|${i}" aria-label="Abrir foto: ${esc(f.legenda||"")}"><img loading="lazy" src="${blob(f.id)}" alt=""><span>${esc(f.legenda||"")}</span></button>`).join("")}${pode?`<button type="button" class="th add" data-addfoto="${ps}">${fotos.length?rotulo:rotulo.replace("<br>"," ")}</button>`:""}</div>`;
}
const EQ_TIPOS = ["Rack","Switch","Switch PoE","Access Point","Concentrador","Servidor","Storage","NVR/DVR","Patch panel","Nobreak","Ponto de rede","Computador","Impressora","Outro"];
const catColor = c => `var(--c-${CATS[c]?c:"ponto"})`;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const blob = id => Store.url(id);

const S = { f:{cats:new Set(),pend:""}, unidades:[], unidadeId:null, plantas:[], pontos:[], plantaId:null, selId:null, editing:false, draft:null,
  canWrite:false, assets:null, db:null, addMode:false, moveMode:false, q:"", collapsed:new Set() };

/* ---------- Mapa ---------- */
const map = L.map("map",{crs:L.CRS.Simple,minZoom:-3,maxZoom:3,zoomSnap:.25,attributionControl:false,zoomControl:true});
map.zoomControl.setPosition("bottomright");
map.setView([0,0],0);
let overlay=null, markers={};

function planta(id){return S.plantas.find(p=>p.id===id)}
function unidade(id){return S.unidades.find(u=>u.id===id)}
function plantasU(uid=S.unidadeId){return S.plantas.filter(p=>(p.unidadeId||"")===(uid||""))}
function pontosU(uid=S.unidadeId){const ids=new Set(plantasU(uid).map(p=>p.id));return S.pontos.filter(p=>ids.has(p.plantaId))}
function store(k,v){try{localStorage.setItem(k,v)}catch(e){}}
function load(k){try{return localStorage.getItem(k)}catch(e){return null}}
function slug(t){return (t||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,40)||"unidade"}
/* garante unidade e planta válidas; devolve true se a planta mudou */
function ensureSel(){
  if(!unidade(S.unidadeId)){
    const h=decodeURIComponent(location.hash.slice(1)), sv=load("unidade");
    S.unidadeId=unidade(h)?h:unidade(sv)?sv:S.unidades[0]?.id||null;
  }
  const pl=planta(S.plantaId);
  if(pl&&pl.unidadeId===S.unidadeId) return false;
  const lista=plantasU(), sv=load("planta:"+S.unidadeId);
  S.plantaId=lista.find(p=>p.id===sv)?.id||lista[0]?.id||null;
  return true;
}
function renderUnit(){
  const u=unidade(S.unidadeId);
  $("#unitName").textContent=u?u.nome:(S.loaded?"Sem unidades":"Carregando…");
  const m=$("#unitMenu"); if(m.hidden) return;
  const w=!!S.canWrite||S.canWrite===null;
  m.innerHTML=`<div class="um-h">Unidades</div>`+S.unidades.map(x=>{const np=plantasU(x.id).length,nt=pontosU(x.id).length;
    return `<button class="um-i${x.id===S.unidadeId?" on":""}" data-u="${esc(x.id)}" role="menuitem"><b>${esc(x.nome)}</b><span>${np} ${np===1?"planta":"plantas"} · ${nt} ${nt===1?"ponto":"pontos"}</span>${x.id===S.unidadeId?"<i>✓</i>":""}</button>`}).join("")
    +(w?`<div class="um-sep"></div><button class="um-a" id="umNew">+ Nova unidade</button>${u?`<button class="um-a" id="umRen">Renomear ${esc(u.nome)}</button>`:""}`:"");
  m.querySelectorAll("[data-u]").forEach(b=>b.onclick=()=>{toggleUnitMenu(false);goUnidade(b.dataset.u)});
  $("#umNew")&&($("#umNew").onclick=()=>{toggleUnitMenu(false);formBox("Nova unidade","Nome da unidade (ex.: Sinop).","",async nome=>{
    if(!nome) return; let id=slug(nome),n=2; while(unidade(id)) id=slug(nome)+"-"+n++;
    if(await write(()=>S.db.doc("unidades/"+id).set({nome,ordem:S.unidades.length+1}),"Unidade criada")) goUnidade(id);
  })});
  $("#umRen")&&($("#umRen").onclick=()=>{toggleUnitMenu(false);formBox("Renomear unidade","Novo nome da unidade.",u.nome,async nome=>{
    if(nome) await write(()=>S.db.doc("unidades/"+u.id).update({nome}),"Unidade renomeada");
  })});
}
function toggleUnitMenu(on){const m=$("#unitMenu");m.hidden=!on;$("#unitBtn").setAttribute("aria-expanded",on);if(on){renderUnit();m.querySelector(".um-i.on,.um-i")?.focus()}}
$("#unitBtn").onclick=e=>{e.stopPropagation();toggleUnitMenu($("#unitMenu").hidden)};
document.addEventListener("click",e=>{if(!$("#unitMenu").hidden&&!e.target.closest(".unit"))toggleUnitMenu(false)});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("#unitMenu").hidden){toggleUnitMenu(false);$("#unitBtn").focus()}});
function goUnidade(id){
  if(!unidade(id)) return;
  setAddMode(false);setMoveMode(false);
  S.unidadeId=id; store("unidade",id); S.selId=null;S.editing=false;S.draft=null;S.plantaId=null;
  ensureSel(); renderUnit(); renderTabs(); drawPlanta(true); renderList(); renderDrawer(); applyPerms();
  if(window.innerWidth<=900) $("#side").classList.remove("collapsed");
}
function toLL(p,pl){return [pl.h - p.y, p.x]}
function fromLL(ll,pl){return {x:Math.round(Math.max(0,Math.min(pl.w,ll.lng))), y:Math.round(Math.max(0,Math.min(pl.h,pl.h-ll.lat)))}}

function drawPlanta(fit){
  const pl = planta(S.plantaId);
  if(overlay){map.removeLayer(overlay);overlay=null}
  $("#mapEmpty").hidden = !!pl || !S.loaded;
  $("#mapEmptyT").textContent = S.unidadeId ? `Nenhuma planta em ${unidade(S.unidadeId)?.nome||"esta unidade"}` : "Nenhuma unidade cadastrada";
  if(!pl) {drawPins();return}
  const b=[[0,0],[pl.h,pl.w]];
  overlay=L.imageOverlay(blob(pl.assetId),b).addTo(map);
  map.setMaxBounds(L.latLngBounds(b).pad(.6));
  if(fit) map.fitBounds(b,{padding:[70,30]});
  drawPins();
}
/* Ícones dos pinos pequenos (AP e ponto de rede) */
const ICO={
  ap:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M4.5 11.5a10.5 10.5 0 0 1 15 0"/><path d="M8.2 15.2a5.3 5.3 0 0 1 7.6 0"/><circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none"/></svg>`,
  ponto:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11h-4v3H8v-3H4z"/><path d="M9 8.5v2.5M12 8.5v2.5M15 8.5v2.5"/></svg>`
};
const PEQ={ap:{tam:24,forma:"pin-ap"},ponto:{tam:20,forma:"pin-pt"}};
/* conteúdo do selo/pino: ícone para AP e ponto, sigla para os demais */
const marca=c=>ICO[c]||esc((CATS[c]||CATS.ponto).cod);
function pinIcon(p){
  const sel=p.id===S.selId, cor=catColor(p.categoria), peq=PEQ[p.categoria];
  if(peq) return L.divIcon({className:"pin-wrap pin-peq",iconSize:[peq.tam,peq.tam],iconAnchor:[peq.tam/2,peq.tam/2],
    html:`<div class="${peq.forma}${sel?" sel":""}" style="--cor:${cor}">${ICO[p.categoria]}</div><div class="pin-label">${esc(p.titulo)}</div>`});
  return L.divIcon({className:"pin-wrap",iconSize:[30,30],iconAnchor:[4,30],
    html:`<div class="pin${sel?" sel":""}" style="background:${cor}"><b>${marca(p.categoria)}</b></div><div class="pin-label">${esc(p.titulo)}</div>`});
}
function drawPins(){
  Object.values(markers).forEach(m=>map.removeLayer(m)); markers={};
  const pl=planta(S.plantaId); if(!pl) return;
  S.pontos.filter(p=>p.plantaId===pl.id).forEach(p=>{
    const ok=passaFiltro(p)||p.id===S.selId;
    const m=L.marker(toLL(p,pl),{icon:pinIcon(p),draggable:S.moveMode&&S.canWrite,keyboard:true,title:p.titulo,opacity:ok?1:.22,zIndexOffset:p.id===S.selId?1000:ok?0:-500}).addTo(map);
    m.on("click",()=>select(p.id,false));
    m.on("dragend",async e=>{
      const xy=fromLL(e.target.getLatLng(),pl);
      await write(()=>S.db.doc("pontos/"+p.id).update({...xy,atualizadoEm:new Date().toISOString()}),"Posição salva");
    });
    markers[p.id]=m;
  });
}
map.on("click",async e=>{
  if(!S.addMode) return;
  const pl=planta(S.plantaId); if(!pl) return;
  setAddMode(false);
  const xy=fromLL(e.latlng,pl);
  const ref=S.db.collection("pontos").doc();
  const doc={plantaId:pl.id,titulo:"Novo ponto",categoria:"rack",local:"",descricao:"",...xy,equipamentos:[],fotos:[],atualizadoEm:new Date().toISOString()};
  const ok=await write(()=>ref.set(doc));
  if(ok){S.selId=ref.id;S.editing=true;S.draft=structuredClone({id:ref.id,...doc});renderDrawer();renderList();}
});

/* ---------- Filtros ---------- */
const PEND={
  semfoto:{nome:"Sem foto",teste:p=>!todasFotos(p).length,motivo:()=>"Nenhuma foto cadastrada"},
  semip:{nome:"Equipamento sem IP",teste:p=>allEq(p).some(e=>precisaIP(e.tipo)&&!String(e.ip||"").trim()),
    motivo:p=>"Sem IP: "+allEq(p).filter(e=>precisaIP(e.tipo)&&!String(e.ip||"").trim()).map(e=>e.nome||e.tipo).join(", ")},
  semequip:{nome:"Sem equipamentos",teste:p=>!(p.equipamentos||[]).length,motivo:()=>"Nenhum equipamento cadastrado"},
  garantia:{nome:"Garantia vencida ou a vencer",teste:p=>allEq(p).some(e=>{const n=diasAte(e.garantia);return n!==null&&n<=60}),
    motivo:p=>allEq(p).filter(e=>{const n=diasAte(e.garantia);return n!==null&&n<=60}).map(e=>{const n=diasAte(e.garantia);return `${e.nome||e.tipo}: ${n<0?"vencida":"vence em "+n+"d"}`}).join(", ")}
};
try{const sv=JSON.parse(localStorage.getItem("filtros")||"null");if(sv){S.f.cats=new Set(sv.cats||[]);S.f.pend=PEND[sv.pend]?sv.pend:""}}catch(e){}
const filtroAtivo=()=>S.f.cats.size>0||!!S.f.pend;
const passaCat=p=>!S.f.cats.size||S.f.cats.has(p.categoria);
const passaFiltro=p=>passaCat(p)&&(!S.f.pend||PEND[S.f.pend].teste(p));
function salvarFiltros(){try{localStorage.setItem("filtros",JSON.stringify({cats:[...S.f.cats],pend:S.f.pend}))}catch(e){}}
function renderFiltros(){
  const el=$("#filtros"); if(!el) return;
  const base=pontosU().filter(passaCat);
  el.innerHTML=`<div class="fchips">${Object.entries(CATS).map(([k,c])=>`<button type="button" class="fchip${S.f.cats.has(k)?" on":""}" data-cat="${k}" aria-pressed="${S.f.cats.has(k)}"><i class="lg-${k}" style="--cor:${catColor(k)}"></i>${k==="ponto"?"Pontos":k==="ap"?"APs":c.nome}</button>`).join("")}</div>
    <div class="frow"><select class="inp" id="fPend" aria-label="Pendências"><option value="">Todos os pontos</option>${Object.entries(PEND).map(([k,v])=>`<option value="${k}"${S.f.pend===k?" selected":""}>${v.nome} (${base.filter(v.teste).length})</option>`).join("")}</select>
    ${filtroAtivo()?`<button type="button" class="btn sm ghost" id="fLimpar">Limpar</button>`:""}</div>`;
  el.querySelectorAll("[data-cat]").forEach(b=>b.onclick=()=>{const k=b.dataset.cat;S.f.cats.has(k)?S.f.cats.delete(k):S.f.cats.add(k);aplicarFiltros()});
  $("#fPend").onchange=e=>{S.f.pend=e.target.value;aplicarFiltros()};
  $("#fLimpar")&&($("#fLimpar").onclick=()=>{S.f.cats.clear();S.f.pend="";aplicarFiltros()});
}
function aplicarFiltros(){salvarFiltros();renderFiltros();renderList();drawPins()}

/* ---------- Lista ---------- */
function matches(p){
  if(!S.q) return true;
  const hay=[p.titulo,p.local,p.descricao,...allEq(p).flatMap(e=>[e.nome,e.tipo,e.modelo,e.ip,e.obs,e.u,e.serie,e.patrimonio,e.mac,e.vlan])].join(" ").toLowerCase();
  return S.q.split(/\s+/).every(t=>hay.includes(t));
}
function renderTabs(){
  $("#tabs").innerHTML = plantasU().map(p=>`<button class="tab${p.id===S.plantaId?" on":""}" data-id="${esc(p.id)}">${esc(p.nome)}</button>`).join("")
    || `<span class="tab">Sem plantas</span>`;
  $("#tabs").querySelectorAll("button[data-id]").forEach(b=>b.onclick=()=>goPlanta(b.dataset.id,true));
}
function renderList(){
  const el=$("#list");
  if(!S.loaded){return}
  if(!S.unidades.length){el.innerHTML=`<div class="empty">Nenhuma unidade cadastrada. Use o menu acima para criar a primeira.</div>`;return}
  if(!plantasU().length){el.innerHTML=`<div class="empty">${esc(unidade(S.unidadeId)?.nome||"Esta unidade")} ainda não tem plantas. Envie uma em “Nova planta” e depois marque os racks, switches e pontos sobre ela.</div>`;return}
  let html="", total=0;
  plantasU().forEach(pl=>{
    const items=S.pontos.filter(p=>p.plantaId===pl.id&&matches(p)&&passaFiltro(p)).sort((a,b)=>a.titulo.localeCompare(b.titulo,"pt-BR"));
    total+=items.length;
    const busca=S.q||filtroAtivo();
    if(busca&&!items.length) return;
    const open=!S.collapsed.has(pl.id)||busca;
    html+=`<button class="group-h${pl.id===S.plantaId?" on":""}" data-g="${esc(pl.id)}" aria-expanded="${!!open}"><span>${esc(pl.nome)}</span><em>${items.length} ${items.length===1?"ponto":"pontos"}</em></button>`;
    if(open) html+=items.map(p=>`<button class="item${p.id===S.selId?" sel":""}" data-id="${esc(p.id)}">
      <span class="badge" style="background:${catColor(p.categoria)}">${marca(p.categoria)}</span>
      <div><div class="t">${esc(p.titulo)}</div><div class="d${S.f.pend?" pend":""}">${esc(S.f.pend?PEND[S.f.pend].motivo(p):resumo(p))}</div></div></button>`).join("")
      || (open?`<div class="empty" style="padding:4px 16px 8px">Nenhum ponto nesta planta.</div>`:"");
  });
  if((S.q||filtroAtivo())&&!total) html=`<div class="empty">${S.q?`Nada encontrado para “${esc(S.q)}”`:"Nenhum ponto com esses filtros"}${filtroAtivo()?` <button type="button" class="btn sm" id="fLimpar2">Limpar filtros</button>`:""}</div>`;
  el.innerHTML=html;
  $("#fLimpar2")&&($("#fLimpar2").onclick=()=>{S.f.cats.clear();S.f.pend="";aplicarFiltros()});
  renderFiltros();
  el.querySelectorAll(".item").forEach(b=>b.onclick=()=>select(b.dataset.id,true));
  el.querySelectorAll(".group-h").forEach(b=>b.onclick=()=>{
    const id=b.dataset.g; if(id!==S.plantaId){goPlanta(id,true);S.collapsed.delete(id)} else {S.collapsed.has(id)?S.collapsed.delete(id):S.collapsed.add(id)}
    renderList();
  });
}
function allEq(p){return (p.equipamentos||[]).flatMap(e=>[e,...(e.itens||[])])}
function resumo(p){
  const eq=(p.equipamentos||[]).map(e=>(e.nome||e.tipo)+(e.itens?.length?` (${e.itens.length} itens)`:"")).filter(Boolean);
  return [p.local,eq.length?eq.join(", "):""].filter(Boolean).join(" — ") || p.descricao || "Sem equipamentos cadastrados";
}
$("#legend").innerHTML=Object.entries(CATS).map(([k,c])=>`<span><i class="lg-${k}" style="--cor:${catColor(k)}"></i>${c.nome}</span>`).join("");
$("#q").addEventListener("input",e=>{S.q=e.target.value.trim().toLowerCase();renderList()});
$("#sideToggle").onclick=()=>{const s=$("#side");s.classList.toggle("collapsed");$("#sideToggle").setAttribute("aria-expanded",!s.classList.contains("collapsed"))};

function goPlanta(id,fit){
  if(S.plantaId===id&&!fit) return;
  S.plantaId=id; store("planta:"+S.unidadeId,id);
  renderTabs(); drawPlanta(true); renderList();
}
function select(id,fly){
  const p=S.pontos.find(x=>x.id===id); if(!p) return;
  if(S.editing&&S.selId!==id){S.editing=false;S.draft=null}
  S.selId=id;
  if(p.plantaId!==S.plantaId){S.plantaId=p.plantaId;renderTabs();drawPlanta(false)} else drawPins();
  const pl=planta(p.plantaId);
  if(fly&&pl) map.flyTo(toLL(p,pl),Math.max(map.getZoom(),.5),{duration:.8});
  renderList(); renderDrawer();
  if(window.innerWidth<=900){$("#side").classList.add("collapsed")}
}
function closeDrawer(){S.selId=null;S.editing=false;S.draft=null;renderDrawer();renderList();drawPins()}

/* ---------- Ficha do ponto ---------- */
function renderDrawer(){
  const d=$("#drawer"); const p=S.pontos.find(x=>x.id===S.selId);
  if(!p){d.hidden=true;setTimeout(()=>map.invalidateSize(),0);return}
  const wasHidden=d.hidden; d.hidden=false; if(wasHidden) setTimeout(()=>map.invalidateSize(),0);
  const pl=planta(p.plantaId);
  if(S.editing&&S.draft) return renderEdit(d,pl);
  const cat=CATS[p.categoria]||CATS.ponto;
  const fotos=p.fotos||[];
  d.innerHTML=`
    <div class="dh"><span class="badge" style="background:${catColor(p.categoria)}">${marca(p.categoria)}</span>
      <div><h2>${esc(p.titulo)}</h2><div class="sub">${esc(cat.nome)}${p.local?" · "+esc(p.local):""}${pl?" · "+esc(pl.nome):""}</div></div>
      <button class="btn ghost sm" id="dClose" aria-label="Fechar">✕</button></div>
    <div class="db">
      <div class="sec"><div class="sec-h"><h3>Fotos · ${fotos.length}</h3></div>
        ${fotos.length||S.assets?`<div class="photos">${fotos.map((f,i)=>`<button class="photo" data-i="${i}" aria-label="Abrir foto ${i+1}"><img loading="lazy" src="${blob(f.id)}" alt="${esc(f.legenda||p.titulo)}">${f.legenda?`<span class="cap-th">${esc(f.legenda)}</span>`:""}</button>`).join("")}
          ${S.assets&&S.canWrite?`<button class="photo add" id="addPhoto">+ Adicionar<br>foto</button>`:""}</div>`
          :`<div class="nophoto">Nenhuma foto deste ponto.</div>`}
      </div>
      ${p.descricao?`<div class="sec"><div class="sec-h"><h3>Observações</h3></div><div class="desc">${esc(p.descricao)}</div></div>`:""}
      <div class="sec"><div class="sec-h"><h3>Equipamentos · ${(p.equipamentos||[]).length}</h3></div>
        ${(p.equipamentos||[]).map(eqCard).join("")||`<div class="nophoto">Nenhum equipamento cadastrado.</div>`}
      </div>
      ${p.atualizadoEm?`<div class="meta">Atualizado em ${new Date(p.atualizadoEm).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}</div>`:""}
    </div>
    ${S.canWrite?`<div class="df"><button class="btn primary" id="dEdit">Editar ponto</button><button class="btn" id="dFocus">Centralizar no mapa</button></div>`
      :`<div class="ro">Somente leitura. Peça acesso de edição ao dono para alterar.</div>`}`;
  $("#dClose").onclick=closeDrawer;
  d.querySelectorAll(".photo[data-i]").forEach(b=>b.onclick=()=>abrirFoto(p.id,[],+b.dataset.i));
  $("#addPhoto")&&($("#addPhoto").onclick=()=>fotoModal(p.id,[]));
  d.querySelectorAll("[data-fp]").forEach(b=>b.onclick=e=>{e.preventDefault();const [ps,i]=b.dataset.fp.split("|");abrirFoto(p.id,pathArr(ps),+i)});
  d.querySelectorAll("[data-addfoto]").forEach(b=>b.onclick=e=>{e.preventDefault();fotoModal(p.id,pathArr(b.dataset.addfoto))});
  $("#dEdit")&&($("#dEdit").onclick=()=>{S.editing=true;S.draft=structuredClone(p);renderDrawer()});
  if(S.canWrite){
    const rks=[...d.querySelectorAll(".rk[data-r]")];
    rks.forEach(el=>sortable(el,{group:"rack-"+p.id,draggable:".ru",onEnd:async ev=>{
      if(ev.from===ev.to&&ev.oldIndex===ev.newIndex) return;
      const equip=reordenarRacks(structuredClone(p.equipamentos),rks,"r");
      await write(()=>S.db.doc("pontos/"+p.id).update({equipamentos:equip,atualizadoEm:new Date().toISOString()}),"Ordem do rack salva");
      renderDrawer();
    }}));
  }
  $("#dFocus")&&($("#dFocus").onclick=()=>pl&&map.flyTo(toLL(p,pl),1,{duration:.6}));
}
const CAM=`<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`;
const GRIP=`<svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor"><circle cx="2.5" cy="2.5" r="1.4"/><circle cx="7.5" cy="2.5" r="1.4"/><circle cx="2.5" cy="7" r="1.4"/><circle cx="7.5" cy="7" r="1.4"/><circle cx="2.5" cy="11.5" r="1.4"/><circle cx="7.5" cy="11.5" r="1.4"/></svg>`;
/* Reordena itens de rack a partir da ordem no DOM (data-key="rack:item").
   Se a ordem mudar e todos os itens do rack tiverem U numérico, redistribui as posições U de cima para baixo. */
function reordenarRacks(equip,containers,attr){
  const orig=equip.map(e=>e.itens?[...e.itens]:null);
  containers.forEach(c=>{
    const r=+c.dataset[attr]; if(!isRack(equip[r])) return;
    const novos=[...c.querySelectorAll(":scope>[data-key]")].map(el=>{const [a,b]=el.dataset.key.split(":").map(Number);return orig[a][b]});
    const antes=orig[r]||[];
    const us=antes.map(x=>parseFloat(String(x.u).replace(/^u/i,""))).filter(n=>!isNaN(n));
    if(us.length===antes.length&&novos.length===antes.length&&novos.every(x=>antes.includes(x))){
      us.sort((a,b)=>b-a); novos.forEach((x,k)=>x.u=String(us[k]));
    }
    equip[r]={...equip[r],itens:novos};
  });
  return equip;
}
function sortable(el,opts){ if(!window.Sortable||!el) return null; return Sortable.create(el,{animation:160,handle:".grip",ghostClass:"drag-ghost",chosenClass:"drag-chosen",forceFallback:false,fallbackTolerance:4,...opts}); }
const isRack=e=>(e?.tipo||"")==="Rack";
function kv(rows){rows=rows.filter(r=>r[1]);return rows.length?`<dl class="kv">${rows.map(r=>`<dt>${r[0]}</dt><dd class="${r[2]==="ip"||r[2]==="data"?"mono":r[2]==="garantia"?"":r[2]||""}">${r[2]==="ip"?ipHtml(r[1]):r[2]==="garantia"?garantiaHtml(r[1]):r[2]==="data"?esc(fmtData(r[1])):esc(r[1])}</dd>`).join("")}</dl>`:""}
/* ---------- Acesso rápido ao IP ---------- */
const hostDe=ip=>String(ip||"").trim().replace(/^[a-z]+:\/\//i,"").replace(/\/.*$/,"");
const ipValido=ip=>/^[a-z0-9][a-z0-9.-]*(:\d{1,5})?$/i.test(hostDe(ip));
function ipHtml(ip){
  if(!ip) return "";
  if(!ipValido(ip)) return esc(ip);
  const url=/^[a-z]+:\/\//i.test(ip.trim())?ip.trim():"http://"+hostDe(ip);
  return `<a class="ipl mono" href="${esc(url)}" target="_blank" rel="noopener" data-ip="${esc(ip.trim())}" title="Abrir ${esc(hostDe(ip))}">${esc(ip)}</a>`;
}
const ipPop=document.createElement("div"); ipPop.className="ip-pop"; ipPop.hidden=true; ipPop.setAttribute("role","menu"); document.body.appendChild(ipPop);
let ipT=null, ipAlvo=null;
const semHover=matchMedia("(hover: none)");
function mostrarIp(el){
  clearTimeout(ipT); if(ipAlvo===el&&!ipPop.hidden) return; ipAlvo=el;
  const h=hostDe(el.dataset.ip), base=h.replace(/:\d+$/,"");
  ipPop.innerHTML=`<div class="ip-pop-h mono">${esc(h)}</div>
    <a role="menuitem" href="http://${esc(h)}" target="_blank" rel="noopener">Abrir no navegador <em>http</em></a>
    <a role="menuitem" href="https://${esc(h)}" target="_blank" rel="noopener">Abrir no navegador <em>https</em></a>
    <button type="button" role="menuitem" data-copy="${esc(base)}">Copiar IP</button>`;
  ipPop.querySelector("[data-copy]").onclick=async e=>{
    const v=e.currentTarget.dataset.copy;
    try{await navigator.clipboard.writeText(v);toast("IP copiado: "+v)}catch(_){toast("Não foi possível copiar. Selecione o IP e use Ctrl+C.")}
    esconderIp(true);
  };
  ipPop.hidden=false;
  const r=el.getBoundingClientRect(), w=ipPop.offsetWidth, hh=ipPop.offsetHeight;
  let x=Math.min(Math.max(8,r.left), innerWidth-w-8), y=r.bottom+6;
  if(y+hh>innerHeight-8) y=r.top-hh-6;
  ipPop.style.left=x+"px"; ipPop.style.top=y+"px";
}
function esconderIp(ja){clearTimeout(ipT); const f=()=>{ipPop.hidden=true;ipAlvo=null}; ja?f():ipT=setTimeout(f,220)}
document.addEventListener("mouseover",e=>{const el=e.target.closest?.(".ipl"); if(el&&!semHover.matches) mostrarIp(el); else if(e.target.closest?.(".ip-pop")) clearTimeout(ipT)});
document.addEventListener("mouseout",e=>{if(e.target.closest?.(".ipl,.ip-pop")&&!e.relatedTarget?.closest?.(".ipl,.ip-pop")) esconderIp()});
document.addEventListener("focusin",e=>{const el=e.target.closest?.(".ipl"); if(el) mostrarIp(el); else if(!e.target.closest?.(".ip-pop")) esconderIp(true)});
document.addEventListener("click",e=>{
  const el=e.target.closest?.(".ipl");
  if(el&&semHover.matches&&(ipPop.hidden||ipAlvo!==el)){e.preventDefault();mostrarIp(el);return}
  if(!el&&!e.target.closest?.(".ip-pop")) esconderIp(true);
},true);
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!ipPop.hidden){const a=ipAlvo;esconderIp(true);a?.focus()}});
document.addEventListener("scroll",()=>esconderIp(true),true);
function eqCard(e,r){
  if(isRack(e)){
    const it=e.itens||[]; const drag=!!S.canWrite;
    return `<details class="eq rack" open><summary class="eq-t"><span class="chip" style="background:${eqColor("Rack")}">Rack</span><span class="rn">${esc(e.nome||"Rack")}</span><em>${it.length} ${it.length===1?"item":"itens"}</em></summary>
      ${kv([["Modelo",e.modelo],["Altura",e.altura,"mono"],...linhasExtras(e,EXTRAS_RACK),["Obs.",e.obs]])}
      ${thumbs(e.fotos,[r],{rotulo:"+ Foto do rack"})}
      <div class="rk" data-r="${r}">${it.map((x,j)=>`<details class="ru" data-key="${r}:${j}"><summary>${drag?`<span class="grip" title="Arraste para reordenar" aria-hidden="true">${GRIP}</span>`:""}<span class="u mono">${x.u?esc(/^u/i.test(x.u)?x.u:"U"+x.u):"—"}</span><span class="dot" style="background:${eqColor(x.tipo)}"></span><span class="rn">${esc(x.nome||x.tipo||"Item")}</span>${x.fotos?.length?`<span class="nf" title="${x.fotos.length} foto(s)">${CAM}${x.fotos.length}</span>`:""}<span class="ip">${ipHtml(x.ip)}</span></summary>
        ${kv([["Tipo",x.tipo],["Modelo",x.modelo],["IP",x.ip,"ip"],["Portas",x.portas,"mono"],...linhasExtras(x,EXTRAS),["Obs.",x.obs]])}${thumbs(x.fotos,[r,j])}</details>`).join("")
        ||`<div class="rk-empty">Nenhum item dentro deste rack.${drag?" Arraste um item para cá.":""}</div>`}</div></details>`;
  }
  return `<div class="eq"><div class="eq-t"><span class="chip" style="background:${eqColor(e.tipo)}">${esc(e.tipo||"Item")}</span><span class="rn">${esc(e.nome||"")}</span></div>
    ${kv([["Modelo",e.modelo],["IP",e.ip,"ip"],["Portas",e.portas,"mono"],...linhasExtras(e,EXTRAS),["Obs.",e.obs]])}${thumbs(e.fotos,[r])}</div>`;
}
function eqColor(t){t=(t||"").toLowerCase();
  if(t.includes("rack")||t.includes("servidor")||t.includes("storage")||t.includes("nvr")) return "var(--c-rack)";
  if(t.includes("switch")||t.includes("patch")) return "var(--c-switch)";
  if(t.includes("concentrador")) return "var(--c-concentrador)";
  if(t.includes("access")) return "var(--c-ap)";
  return "var(--c-ponto)";
}
function maisForm(e,lista,pre){
  const cheio=lista.some(([k])=>e[k]);
  return `<details class="mais"${cheio?" open":""}><summary>Mais detalhes <em>${lista.map(x=>x[1].toLowerCase()).join(", ")}</em></summary><div class="mais-g">
    ${lista.map(([k,l,t])=>`<label><span>${l}</span><input class="inp${t==="mono"?" mono":""}" data-k="${k}" id="${pre}${k}" ${t==="date"?'type="date"':""} value="${esc(e[k])}" ${k==="mac"?'placeholder="AA:BB:CC:DD:EE:FF"':""}></label>`).join("")}
  </div></details>`;
}
function eqForm(e,i){
  const opt=v=>EQ_TIPOS.map(t=>`<option${v===t?" selected":""}>${t}</option>`).join("");
  const rack=isRack(e);
  return `<div class="eqf${rack?" israck":""}" data-i="${i}">
    <input class="inp full" data-k="nome" id="eq${i}nome" value="${esc(e.nome)}" placeholder="${rack?"Nome do rack (ex.: Rack CFTV)":"Nome (ex.: Access Point recepção)"}">
    <select class="inp" data-k="tipo" id="eq${i}tipo">${opt(e.tipo)}</select>
    <input class="inp" data-k="modelo" id="eq${i}modelo" value="${esc(e.modelo)}" placeholder="Modelo">
    ${rack?`<input class="inp mono" data-k="altura" id="eq${i}altura" value="${esc(e.altura)}" placeholder="Altura (ex.: 12U)">`
      :`<input class="inp mono" data-k="ip" id="eq${i}ip" value="${esc(e.ip)}" placeholder="IP">`}
    ${rack?"":`<input class="inp mono" data-k="portas" id="eq${i}portas" value="${esc(e.portas)}" placeholder="Portas / VLAN">`}
    <input class="inp full" data-k="obs" id="eq${i}obs" value="${esc(e.obs)}" placeholder="Observação">
    ${maisForm(e,rack?EXTRAS_RACK:EXTRAS,"eq"+i)}
    ${rack?`<div class="full itens"><div class="itens-h">Itens dentro do rack</div>
      <div class="itf-list" data-i="${i}">${(e.itens||[]).map((x,j,arr)=>`<div class="itf" data-j="${j}" data-key="${i}:${j}">
        <div class="itf-bar"><span class="grip" title="Arraste para reordenar ou mover para outro rack">${GRIP}</span><span class="itf-n">Item ${j+1}</span>
          <button type="button" class="btn sm ghost" data-mv="${i}:${j}:-1" ${j===0?"disabled":""} aria-label="Subir item">▲</button><button type="button" class="btn sm ghost" data-mv="${i}:${j}:1" ${j===arr.length-1?"disabled":""} aria-label="Descer item">▼</button></div>
        <input class="inp mono" data-k="u" id="eq${i}it${j}u" value="${esc(x.u)}" placeholder="U" title="Posição no rack (U)">
        <input class="inp" data-k="nome" id="eq${i}it${j}nome" value="${esc(x.nome)}" placeholder="Nome (ex.: Switch Core)">
        <select class="inp" data-k="tipo" id="eq${i}it${j}tipo">${opt(x.tipo)}</select>
        <input class="inp" data-k="modelo" id="eq${i}it${j}modelo" value="${esc(x.modelo)}" placeholder="Modelo">
        <input class="inp mono" data-k="ip" id="eq${i}it${j}ip" value="${esc(x.ip)}" placeholder="IP">
        <input class="inp mono" data-k="portas" id="eq${i}it${j}portas" value="${esc(x.portas)}" placeholder="Portas / VLAN">
        <input class="inp w2" data-k="obs" id="eq${i}it${j}obs" value="${esc(x.obs)}" placeholder="Observação">
        ${maisForm(x,EXTRAS,"eq"+i+"it"+j)}
        <button class="btn sm ghost danger" data-rmitem="${i}:${j}" aria-label="Remover item">Remover</button>
      </div>`).join("")}</div>
      <button class="btn sm" data-additem="${i}">+ Item no rack</button></div>`:""}
    <button class="btn sm ghost danger rm" data-rm="${i}">Remover ${rack?"rack":"equipamento"}</button>
  </div>`;
}
function renderEdit(d,pl){
  const p=S.draft;
  d.innerHTML=`
    <div class="dh"><div><h2>Editar ponto</h2><div class="sub">${pl?esc(pl.nome):""}</div></div></div>
    <div class="db">
      <label class="f"><span>Nome do ponto</span><input class="inp" id="eTitulo" value="${esc(p.titulo)}"></label>
      <label class="f"><span>Categoria do pino</span><select class="inp" id="eCat">${Object.entries(CATS).map(([k,c])=>`<option value="${k}"${p.categoria===k?" selected":""}>${c.nome}</option>`).join("")}</select></label>
      <label class="f"><span>Local / sala</span><input class="inp" id="eLocal" value="${esc(p.local)}" placeholder="Ex.: 46 - CPD"></label>
      <label class="f"><span>Observações</span><textarea class="inp" id="eDesc">${esc(p.descricao)}</textarea></label>
      <div class="sec"><div class="sec-h"><h3>Equipamentos</h3><span style="display:flex;gap:6px"><button class="btn sm" id="eAddRack">+ Rack</button><button class="btn sm" id="eAddEq">+ Equipamento</button></span></div>
        <div id="eqList">${(p.equipamentos||[]).map(eqForm).join("")}</div>
      </div>
      ${(p.fotos||[]).length?`<div class="sec"><div class="sec-h"><h3>Fotos</h3></div><div class="photos">${p.fotos.map((f,i)=>`<div class="photo"><img src="${blob(f.id)}" alt=""><button class="x" data-rmf="${i}" aria-label="Remover foto">✕</button></div>`).join("")}</div></div>`:""}
      <div class="sec"><button class="btn sm danger" id="eDel">Excluir ponto</button></div>
    </div>
    <div class="df"><button class="btn primary" id="eSave">Salvar</button><button class="btn" id="eCancel">Cancelar</button></div>`;
  const sync=()=>{p.titulo=$("#eTitulo").value;p.categoria=$("#eCat").value;p.local=$("#eLocal").value;p.descricao=$("#eDesc").value;
    d.querySelectorAll(".eqf").forEach(r=>{const e=p.equipamentos[+r.dataset.i];r.querySelectorAll("[data-k]").forEach(i=>{if(!i.closest(".itf"))e[i.dataset.k]=i.value});
      r.querySelectorAll(".itf").forEach(q=>{const x=e.itens[+q.dataset.j];q.querySelectorAll("[data-k]").forEach(i=>x[i.dataset.k]=i.value)})})};
  $("#eAddRack").onclick=()=>{sync();p.equipamentos=[...(p.equipamentos||[]),{nome:"",tipo:"Rack",modelo:"",altura:"",obs:"",itens:[]}];renderDrawer()};
  $("#eAddEq").onclick=()=>{sync();p.equipamentos=[...(p.equipamentos||[]),{nome:"",tipo:"Switch",modelo:"",ip:"",portas:"",obs:""}];renderDrawer()};
  d.querySelectorAll("[data-rm]").forEach(b=>b.onclick=()=>{sync();p.equipamentos.splice(+b.dataset.rm,1);renderDrawer()});
  d.querySelectorAll("[data-additem]").forEach(b=>b.onclick=()=>{sync();const e=p.equipamentos[+b.dataset.additem];e.itens=[...(e.itens||[]),{nome:"",tipo:"Switch",u:"",modelo:"",ip:"",portas:"",obs:""}];renderDrawer();
    setTimeout(()=>{const r=d.querySelector(`.eqf[data-i="${b.dataset.additem}"] .itf:last-of-type input`);r&&(r.focus(),r.scrollIntoView({block:"center"}))},0)});
  d.querySelectorAll("[data-mv]").forEach(b=>b.onclick=()=>{sync();const [i,j,dir]=b.dataset.mv.split(":").map(Number);const it=p.equipamentos[i].itens;const k=j+dir;
    if(k<0||k>=it.length) return; const lists=[...d.querySelectorAll(".itf-list")]; const row=lists.find(l=>+l.dataset.i===i).children;
    dir<0?row[k].before(row[j]):row[k].after(row[j]); p.equipamentos=reordenarRacks(p.equipamentos,lists,"i"); renderDrawer();
    setTimeout(()=>d.querySelector(`[data-mv="${i}:${k}:${dir}"]`)?.focus(),0)});
  { const lists=[...d.querySelectorAll(".itf-list")];
    lists.forEach(el=>sortable(el,{group:"rackedit",draggable:".itf",onStart:()=>sync(),onEnd:ev=>{
      if(ev.from===ev.to&&ev.oldIndex===ev.newIndex) return;
      p.equipamentos=reordenarRacks(p.equipamentos,lists,"i"); renderDrawer();
    }})); }
  d.querySelectorAll("[data-rmitem]").forEach(b=>b.onclick=()=>{sync();const [i,j]=b.dataset.rmitem.split(":").map(Number);p.equipamentos[i].itens.splice(j,1);renderDrawer()});
  d.querySelectorAll(".eqf>select[data-k=tipo]").forEach(s=>s.onchange=()=>{sync();const e=p.equipamentos[+s.closest(".eqf").dataset.i];if(isRack(e)&&!e.itens)e.itens=[];renderDrawer()});
  d.querySelectorAll("[data-rmf]").forEach(b=>b.onclick=()=>{sync();p._rmFotos=[...(p._rmFotos||[]),p.fotos[+b.dataset.rmf].id];p.fotos.splice(+b.dataset.rmf,1);renderDrawer()});
  $("#eCancel").onclick=()=>{S.editing=false;S.draft=null;renderDrawer()};
  $("#eDel").onclick=()=>confirmBox("Excluir este ponto?",`“${p.titulo}” e todas as fotos dele (inclusive dos racks e equipamentos) serão removidos para todos.`,"Excluir",async()=>{
    const orig=S.pontos.find(x=>x.id===p.id);
    if(await write(()=>S.db.doc("pontos/"+p.id).delete(),"Ponto excluído")){
      for(const f of orig?todasFotos(orig):[]) try{await S.assets?.delete(f.id)}catch(e){}
      closeDrawer();
    }});
  $("#eSave").onclick=async()=>{
    sync();
    const {id,_rmFotos,...body}=p; body.titulo=body.titulo.trim()||"Sem nome"; body.atualizadoEm=new Date().toISOString();
    const orig=S.pontos.find(x=>x.id===id); const ficam=new Set(todasFotos(body).map(f=>f.id));
    const sairam=(orig?todasFotos(orig):[]).map(f=>f.id).filter(x=>!ficam.has(x));
    if(await write(()=>S.db.doc("pontos/"+id).set(body),"Ponto salvo")){
      for(const f of sairam) try{await S.assets?.delete(f)}catch(e){}
      S.editing=false;S.draft=null;renderDrawer();
    }
  };
}

/* ---------- Fotos ---------- */
async function shrink(file){
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=URL.createObjectURL(file)});
  const max=2200, k=Math.min(1,max/Math.max(img.width,img.height));
  if(k===1&&file.size<2.5e6) return file;
  const c=document.createElement("canvas");c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);
  c.getContext("2d").drawImage(img,0,0,c.width,c.height);
  return await new Promise(r=>c.toBlob(r,"image/jpeg",.85));
}
/* envio de fotos para o ponto, um rack/equipamento ou um item de rack */
let fotoDestino=null;
function fotoModal(pid,path){
  if(!S.assets) return;
  const p=S.pontos.find(x=>x.id===pid); const alvo=p&&alvoDe(p,path); if(!alvo) return;
  const nome=path.length?(alvo.nome||alvo.tipo||"equipamento"):p.titulo;
  const sug=!path.length?"Geral":isRack(alvo)?"Frente":"Etiquetas";
  const m=document.createElement("div");m.className="modal";
  m.innerHTML=`<form><h3>Adicionar fotos</h3><p>${esc(nome)}</p>
    <label class="f"><span>Tipo da foto</span><select class="inp" id="ftTipo">${FOTO_TIPOS.map(t=>`<option${t===sug?" selected":""}>${t}</option>`).join("")}</select></label>
    <label class="f"><span>Descrição (opcional)</span><input class="inp" id="ftDesc" placeholder="Ex.: portas 1 a 24"></label>
    <div class="row"><button type="button" class="btn" data-c>Cancelar</button><button class="btn primary">Escolher fotos…</button></div></form>`;
  m.firstElementChild.style.cssText="background:var(--panel);border-radius:10px;padding:18px;width:min(380px,100%)";
  m.querySelector("[data-c]").onclick=()=>m.remove();
  m.querySelector("form").onsubmit=e=>{e.preventDefault();
    const t=$("#ftTipo").value, ds=$("#ftDesc").value.trim();
    fotoDestino={pid,path,legenda:ds?`${t} · ${ds}`:t}; m.remove(); $("#filePhoto").click()};
  document.body.appendChild(m); $("#ftTipo").focus();
}
$("#filePhoto").addEventListener("change",async e=>{
  const files=[...e.target.files]; e.target.value=""; const dest=fotoDestino; fotoDestino=null;
  if(!files.length||!dest||!S.assets) return;
  toast(`Enviando ${files.length} foto${files.length>1?"s":""}…`,0);
  const novas=[];
  for(const f of files){
    try{const b=await shrink(f);const r=await S.assets.upload(b,b.type?undefined:{type:"image/jpeg"});novas.push({id:r.id,legenda:dest.legenda})}
    catch(err){toast(assetErr(err));}
  }
  if(!novas.length) return;
  await mudarFotos(dest.pid,dest.path,l=>[...l,...novas],novas.length>1?`${novas.length} fotos adicionadas`:"Foto adicionada");
});
/* altera a lista de fotos de um alvo (ponto, equipamento ou item) e grava */
async function mudarFotos(pid,path,fn,msg){
  const atual=S.pontos.find(x=>x.id===pid); if(!atual) return false;
  const quando=new Date().toISOString();
  if(!path.length) return write(()=>S.db.doc("pontos/"+pid).update({fotos:fn([...(atual.fotos||[])]),atualizadoEm:quando}),msg);
  const equip=structuredClone(atual.equipamentos||[]); const alvo=alvoDe({equipamentos:equip},path); if(!alvo) return false;
  alvo.fotos=fn([...(alvo.fotos||[])]);
  return write(()=>S.db.doc("pontos/"+pid).update({equipamentos:equip,atualizadoEm:quando}),msg);
}
function abrirFoto(pid,path,i){
  const p=S.pontos.find(x=>x.id===pid); const alvo=p&&alvoDe(p,path); const fotos=alvo?.fotos||[];
  const titulo=path.length?(alvo.nome||alvo.tipo||""):p.titulo;
  lightbox(fotos,i,{titulo,onDelete:S.canWrite&&S.assets?async k=>{
    const f=fotos[k]; if(await mudarFotos(pid,path,l=>l.filter(x=>x.id!==f.id),"Foto excluída")){try{await S.assets.delete(f.id)}catch(e){}}
  }:null});
}
function assetErr(e){return ({too_large:"Arquivo grande demais (máx. 20 MB).",unsupported_type:"Formato não suportado. Use JPG, PNG ou WebP.",quota_or_state:"Espaço de armazenamento esgotado.",rate_limited:"Muitos envios seguidos. Aguarde um instante."})[e?.code]||"Não foi possível enviar o arquivo."}
function lightbox(f,i,{titulo="",onDelete=null}={}){
  if(!f.length) return;
  const lb=document.createElement("div"); lb.className="lb"; lb.tabIndex=-1;
  let conf=false;
  const show=()=>{lb.innerHTML=`<div class="lb-bar"><span>${esc(titulo)}</span>${onDelete?`<button class="btn sm danger" data-del>${conf?"Confirmar exclusão":"Excluir foto"}</button>`:""}<button class="btn sm close" aria-label="Fechar">✕ Fechar</button></div>
      <div class="lb-img">${f.length>1?`<button class="lb-nav" data-n="-1" aria-label="Anterior">‹</button>`:""}<img src="${blob(f[i].id)}" alt="">${f.length>1?`<button class="lb-nav" data-n="1" aria-label="Próxima">›</button>`:""}</div>
      <div class="cap">${esc(f[i].legenda||"")} · ${i+1}/${f.length}</div>`;
    lb.querySelector(".close").onclick=()=>lb.remove();
    lb.querySelectorAll("[data-n]").forEach(b=>b.onclick=()=>{i=(i+ +b.dataset.n+f.length)%f.length;conf=false;show()});
    const del=lb.querySelector("[data-del]"); if(del) del.onclick=async()=>{ if(!conf){conf=true;show();return} lb.remove(); await onDelete(i) };
  };
  show(); lb.onclick=e=>{if(e.target===lb)lb.remove()};
  lb.onkeydown=e=>{if(e.key==="Escape")lb.remove();if(e.key==="ArrowRight"){i=(i+1)%f.length;conf=false;show()}if(e.key==="ArrowLeft"){i=(i-1+f.length)%f.length;conf=false;show()}};
  document.body.appendChild(lb); lb.focus();
}

/* ---------- Plantas ---------- */
$("#btnPlanta").onclick=()=>$("#filePlanta").click();
$("#filePlanta").addEventListener("change",async e=>{
  const f=e.target.files[0]; e.target.value=""; if(!f) return;
  const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=URL.createObjectURL(f)});
  formBox("Nova planta","Dê um nome curto para esta planta (aparece nas abas).",f.name.replace(/\.[^.]+$/,""),async nome=>{
    toast("Enviando planta…",0);
    try{
      const r=await S.assets.upload(f,{pasta:"plantas/"+S.unidadeId});
      const ref=S.db.collection("plantas").doc();
      if(await write(()=>ref.set({nome:nome||"Planta",assetId:r.id,w:img.naturalWidth,h:img.naturalHeight,unidadeId:S.unidadeId,ordem:S.plantas.length+1}),"Planta adicionada")) {S.plantaId=ref.id}
    }catch(err){toast(assetErr(err))}
  });
});

$("#btnPlantaCfg").onclick=()=>{
  const pl=planta(S.plantaId); if(!pl) return;
  const n=S.pontos.filter(p=>p.plantaId===pl.id).length;
  const m=document.createElement("div");m.className="modal";
  m.innerHTML=`<form><h3>Planta</h3>
    <label class="f"><span>Nome da aba</span><input class="inp" id="pcNome" value="${esc(pl.nome)}"></label>
    <label class="f"><span>Unidade</span><select class="inp" id="pcUni">${S.unidades.map(u=>`<option value="${esc(u.id)}"${u.id===pl.unidadeId?" selected":""}>${esc(u.nome)}</option>`).join("")}</select></label>
    <div class="row" style="justify-content:space-between"><button type="button" class="btn danger" data-del>Excluir planta</button><span style="display:flex;gap:8px"><button type="button" class="btn" data-c>Cancelar</button><button class="btn primary">Salvar</button></span></div></form>`;
  m.firstElementChild.style.cssText="background:var(--panel);border-radius:10px;padding:18px;width:min(400px,100%)";
  m.querySelector("[data-c]").onclick=()=>m.remove();
  m.querySelector("form").onsubmit=async e=>{e.preventDefault();const nome=$("#pcNome").value.trim()||pl.nome,uni=$("#pcUni").value;m.remove();
    if(await write(()=>S.db.doc("plantas/"+pl.id).update({nome,unidadeId:uni}),uni!==pl.unidadeId?"Planta movida para "+(unidade(uni)?.nome||""):"Planta salva")&&uni!==pl.unidadeId) goUnidade(uni)};
  m.querySelector("[data-del]").onclick=()=>{m.remove();confirmBox("Excluir esta planta?",n?`“${pl.nome}” e os ${n} pontos marcados nela serão removidos para todos.`:`“${pl.nome}” será removida para todos.`,"Excluir",async()=>{
    for(const p of S.pontos.filter(p=>p.plantaId===pl.id)) await write(()=>S.db.doc("pontos/"+p.id).delete());
    if(await write(()=>S.db.doc("plantas/"+pl.id).delete(),"Planta excluída")){S.plantaId=null;S.selId=null;ensureSel();renderTabs();drawPlanta(true);renderList();renderDrawer();applyPerms()}
  })};
  document.body.appendChild(m);m.querySelector("#pcNome").select();
};
/* ---------- Modos ---------- */
function setAddMode(on){S.addMode=on;$("#btnAdd").classList.toggle("on",on);hint(on?"Clique na planta onde fica o novo ponto · Esc cancela":"");map.getContainer().style.cursor=on?"crosshair":""}
function setMoveMode(on){S.moveMode=on;$("#btnMove").classList.toggle("on",on);hint(on?"Arraste os pinos para a posição correta. A posição é salva ao soltar.":"");drawPins()}
$("#btnAdd").onclick=()=>{setMoveMode(false);setAddMode(!S.addMode)};
$("#btnMove").onclick=()=>{setAddMode(false);setMoveMode(!S.moveMode)};
document.addEventListener("keydown",e=>{if(e.key==="Escape"){if(S.addMode)setAddMode(false);if(S.moveMode)setMoveMode(false)}});
function hint(t){$("#hint").hidden=!t;$("#hint").textContent=t}

/* ---------- UI helpers ---------- */
let toastT;
function toast(t,ms=2600){let el=$(".toast");if(!el){el=document.createElement("div");el.className="toast";el.setAttribute("role","status");document.body.appendChild(el)}
  el.textContent=t;clearTimeout(toastT);if(ms)toastT=setTimeout(()=>el.remove(),ms)}
function confirmBox(t,msg,ok,fn){const m=document.createElement("div");m.className="modal";
  m.innerHTML=`<div role="dialog" aria-modal="true"><h3>${esc(t)}</h3><p>${esc(msg)}</p><div class="row"><button class="btn" data-c>Cancelar</button><button class="btn primary" data-o>${esc(ok)}</button></div></div>`;
  m.querySelector("[data-c]").onclick=()=>m.remove();m.querySelector("[data-o]").onclick=()=>{m.remove();fn()};document.body.appendChild(m);m.querySelector("[data-o]").focus()}
function formBox(t,msg,val,fn){const m=document.createElement("div");m.className="modal";
  m.innerHTML=`<form><h3>${esc(t)}</h3><p>${esc(msg)}</p><input class="inp" id="fbIn" value="${esc(val)}"><div class="row"><button type="button" class="btn" data-c>Cancelar</button><button class="btn primary">Salvar</button></div></form>`;
  m.firstElementChild.style.cssText="background:var(--panel);border-radius:10px;padding:18px;width:min(380px,100%)";
  m.querySelector("[data-c]").onclick=()=>m.remove();m.querySelector("form").onsubmit=e=>{e.preventDefault();const v=m.querySelector("input").value.trim();m.remove();fn(v)};
  document.body.appendChild(m);m.querySelector("input").select()}
async function write(fn,okMsg){
  try{await fn();okMsg&&toast(okMsg);return true}
  catch(e){
    if(e?.code==="invalid_argument"&&S.canWrite===null){S.canWrite=false;applyPerms();toast("Você tem acesso só de leitura.");}
    else if(e?.code==="quota_exceeded") toast("Limite de armazenamento atingido.");
    else if(e?.code==="unavailable") toast("Conexão instável. Tente salvar de novo.");
    else toast("Não foi possível salvar.");
    return false;
  }
}
function applyPerms(){
  const w=!!S.canWrite||S.canWrite===null;
  const has=!!plantasU().length; $("#btnAdd").hidden=!w||!has; $("#btnMove").hidden=!w||!has; $("#btnPlantaCfg").hidden=!w||!planta(S.plantaId); $("#btnPlanta").hidden=!(w&&S.assets&&S.unidadeId);
}

/* ---------- Dados e login ---------- */
const subs=[];
async function iniciar(){
  const db=Store.db; S.db=db;
  const papel=await Store.auth.papel();
  S.canWrite = papel==="editor"||papel==="admin";
  S.assets = S.canWrite ? Store.assets : null;
  const {data:u}=await Store.client.auth.getUser();
  $("#userInfo").textContent = (u?.user?.email||"") + (papel?` · ${papel}`:"");
  let gotP=false, gotT=false, gotU=false;
  const ready=()=>{if(!(gotP&&gotT&&gotU))return; const first=!S.loaded; S.loaded=true;
    const changed=ensureSel();
    if(S.selId&&!pontosU().some(p=>p.id===S.selId)){S.selId=null;S.editing=false;S.draft=null}
    if(changed||first) drawPlanta(true); else drawPins();
    applyPerms(); renderUnit(); renderTabs(); renderList(); if(!S.editing) renderDrawer();};
  subs.push(db.collection("unidades").orderBy("ordem").onSnapshot(s=>{
    S.unidades=s.docs.map(d=>({id:d.id,...d.data()})); gotU=true; ready();
  },e=>toast("Falha ao carregar unidades.")));
  subs.push(db.collection("plantas").orderBy("ordem").onSnapshot(s=>{
    const before=S.plantas.map(p=>p.id+p.assetId).join();
    S.plantas=s.docs.map(d=>({id:d.id,...d.data()})); gotT=true;
    if(before!==S.plantas.map(p=>p.id+p.assetId).join()&&S.loaded&&!ensureSel()) drawPlanta(!overlay);
    ready();
  },e=>toast("Falha ao carregar plantas.")));
  subs.push(db.collection("pontos").onSnapshot(s=>{
    S.pontos=s.docs.map(d=>({id:d.id,...d.data()})); gotP=true; ready();
  },e=>toast("Falha ao carregar pontos.")));
}
function mostrarLogin(msg){
  $("#login").hidden=false; $("#loginErr").textContent=msg||""; $("#loginEmail").focus();
}
$("#loginForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const b=$("#loginBtn"); b.disabled=true; $("#loginErr").textContent="";
  try{await Store.auth.entrar($("#loginEmail").value.trim(),$("#loginSenha").value);$("#login").hidden=true;await iniciar();}
  catch(err){$("#loginErr").textContent=/invalid/i.test(err?.message||"")?"E-mail ou senha incorretos.":"Não foi possível entrar. Verifique a conexão.";}
  finally{b.disabled=false}
});
$("#btnSair").onclick=async()=>{await Store.auth.sair();location.reload()};
(async()=>{
  if(!window.MAPA_CONFIG?.supabaseUrl||/SEU-PROJETO/.test(window.MAPA_CONFIG.supabaseUrl)){
    mostrarLogin("Configure o arquivo js/config.js com a URL e a chave do seu projeto Supabase.");$("#loginBtn").disabled=true;return;}
  const s=await Store.auth.sessao();
  if(s){await iniciar()} else mostrarLogin();
})();
