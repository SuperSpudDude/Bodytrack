(function(){
  "use strict";

  const STORAGE_KEY = "contour.entries.v1";
  const UNIT_KEY = "contour.unit.v1";
  const METRICS = [
    {key:"neck", label:"Neck"},
    {key:"midsection", label:"Mid-section"},
    {key:"waist", label:"Waist"}
  ];

  let unit = localStorage.getItem(UNIT_KEY) || "cm";
  let entries = loadEntries();
  let activeMetricFilter = "waist";
  let pendingKey = null;

  // ---------- storage ----------
  function loadEntries(){
    try{
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    }catch(e){ return []; }
  }
  function persist(){
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  }
  function todayStr(){
    return new Date().toISOString().slice(0,10);
  }
  function todaysEntry(){
    const t = todayStr();
    return entries.find(e => e.date === t);
  }
  function upsertToday(key, valueCm){
    const t = todayStr();
    let e = entries.find(x => x.date === t);
    if(!e){ e = {date:t}; entries.push(e); }
    e[key] = valueCm;
    entries.sort((a,b)=> a.date.localeCompare(b.date));
    persist();
  }

  // ---------- unit conversion ----------
  function toDisplay(valueCm){
    if(valueCm == null) return null;
    return unit === "in" ? valueCm / 2.54 : valueCm;
  }
  function toCm(valueDisplay){
    return unit === "in" ? valueDisplay * 2.54 : valueDisplay;
  }
  function fmt(valueCm){
    if(valueCm == null) return "—";
    const v = toDisplay(valueCm);
    return v.toFixed(1) + " " + unit;
  }

  // ---------- tabs ----------
  const tabs = document.querySelectorAll(".tab");
  const views = {
    measure: document.getElementById("view-measure"),
    trends: document.getElementById("view-trends"),
    log: document.getElementById("view-log")
  };
  tabs.forEach(btn=>{
    btn.addEventListener("click", ()=>{
      tabs.forEach(b=>{b.classList.remove("active"); b.setAttribute("aria-selected","false");});
      btn.classList.add("active"); btn.setAttribute("aria-selected","true");
      Object.values(views).forEach(v=>v.classList.remove("active"));
      views[btn.dataset.view].classList.add("active");
      if(btn.dataset.view === "trends") renderChart();
      if(btn.dataset.view === "log") renderLog();
    });
  });

  // ---------- unit toggle ----------
  document.querySelectorAll(".unit-btn").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      document.querySelectorAll(".unit-btn").forEach(b=>b.classList.remove("active"));
      btn.classList.add("active");
      unit = btn.dataset.unit;
      localStorage.setItem(UNIT_KEY, unit);
      refreshChips();
      renderChart();
      renderLog();
    });
  });

  // ---------- chips / markers / modal ----------
  function refreshChips(){
    const t = todaysEntry() || {};
    METRICS.forEach(m=>{
      const el = document.getElementById("val-" + m.key);
      el.textContent = fmt(t[m.key]);
      const marker = document.querySelector('.marker[data-key="'+m.key+'"]');
      if(marker) marker.classList.toggle("has-value", t[m.key] != null);
    });
  }

  const modalBackdrop = document.getElementById("modalBackdrop");
  const modalTitle = document.getElementById("modalTitle");
  const modalSub = document.getElementById("modalSub");
  const modalInput = document.getElementById("modalInput");
  const modalUnit = document.getElementById("modalUnit");

  function openModal(key){
    pendingKey = key;
    const m = METRICS.find(x=>x.key===key);
    modalTitle.textContent = m.label;
    modalSub.textContent = "Enter today's measurement";
    modalUnit.textContent = unit;
    const t = todaysEntry() || {};
    modalInput.value = t[key] != null ? toDisplay(t[key]).toFixed(1) : "";
    modalBackdrop.classList.add("show");
    setTimeout(()=>modalInput.focus(), 50);
  }
  function closeModal(){
    modalBackdrop.classList.remove("show");
    pendingKey = null;
  }
  document.getElementById("modalCancel").addEventListener("click", closeModal);
  modalBackdrop.addEventListener("click", e=>{ if(e.target === modalBackdrop) closeModal(); });
  document.getElementById("modalSave").addEventListener("click", ()=>{
    const v = parseFloat(modalInput.value);
    if(isNaN(v) || v <= 0){ showToast("Enter a valid number"); return; }
    upsertToday(pendingKey, toCm(v));
    refreshChips();
    closeModal();
    showToast("Saved");
  });

  document.querySelectorAll(".marker, .chip").forEach(el=>{
    el.addEventListener("click", ()=> openModal(el.dataset.key));
  });

  document.getElementById("saveAllBtn").addEventListener("click", ()=>{
    showToast("Tap any marker to log a measurement");
  });

  // ---------- toast ----------
  let toastTimer;
  function showToast(msg){
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(()=>t.classList.remove("show"), 1800);
  }

  // ---------- metric filter (trends) ----------
  document.querySelectorAll(".metric-btn").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      document.querySelectorAll(".metric-btn").forEach(b=>b.classList.remove("active"));
      btn.classList.add("active");
      activeMetricFilter = btn.dataset.key;
      renderChart();
    });
  });

  const COLORS = {neck:"#E8B84B", midsection:"#7FD79B", waist:"#FF6B4A"};

  function renderChart(){
    const canvas = document.getElementById("trendChart");
    const ctx = canvas.getContext("2d");
    const empty = document.getElementById("chartEmpty");
    const dpr = window.devicePixelRatio || 1;
    const cssW = canvas.parentElement.clientWidth - 28;
    const cssH = 280;
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,cssW,cssH);

    const keys = activeMetricFilter === "all" ? ["neck","midsection","waist"] : [activeMetricFilter];
    const points = entries.filter(e => keys.some(k => e[k] != null));

    if(points.length === 0){
      empty.style.display = "block";
      renderStats();
      return;
    }
    empty.style.display = "none";

    const pad = {l:42, r:10, t:16, b:26};
    const w = cssW - pad.l - pad.r;
    const h = cssH - pad.t - pad.b;

    let allVals = [];
    keys.forEach(k => points.forEach(p => { if(p[k]!=null) allVals.push(toDisplay(p[k])); }));
    let min = Math.min(...allVals), max = Math.max(...allVals);
    if(min === max){ min -= 2; max += 2; }
    const range = max - min;
    min -= range*0.1; max += range*0.1;

    function x(i){ return pad.l + (points.length===1 ? w/2 : (i/(points.length-1))*w); }
    function y(v){ return pad.t + h - ((v-min)/(max-min))*h; }

    // grid
    ctx.strokeStyle = "rgba(159,196,194,0.15)";
    ctx.lineWidth = 1;
    ctx.fillStyle = "#9FC4C2";
    ctx.font = "11px sans-serif";
    for(let g=0; g<=4; g++){
      const gy = pad.t + (h/4)*g;
      ctx.beginPath(); ctx.moveTo(pad.l, gy); ctx.lineTo(cssW-pad.r, gy); ctx.stroke();
      const val = max - (range*1.2)*(g/4);
      ctx.fillText(val.toFixed(0), 4, gy+4);
    }

    keys.forEach(k=>{
      const pts = points.map((p,i)=> p[k]!=null ? {i, v:toDisplay(p[k])} : null).filter(Boolean);
      if(pts.length===0) return;
      ctx.strokeStyle = COLORS[k];
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      pts.forEach((pt, idx)=>{
        const px = x(pt.i), py = y(pt.v);
        if(idx===0) ctx.moveTo(px,py); else ctx.lineTo(px,py);
      });
      ctx.stroke();
      ctx.fillStyle = COLORS[k];
      pts.forEach(pt=>{
        ctx.beginPath();
        ctx.arc(x(pt.i), y(pt.v), 3.5, 0, Math.PI*2);
        ctx.fill();
      });
    });

    // x-axis labels (first/last)
    ctx.fillStyle = "#9FC4C2";
    ctx.font = "10px sans-serif";
    ctx.fillText(shortDate(points[0].date), pad.l, cssH-6);
    if(points.length>1){
      const lastLabel = shortDate(points[points.length-1].date);
      ctx.fillText(lastLabel, cssW-pad.r-ctx.measureText(lastLabel).width, cssH-6);
    }

    renderStats();
  }

  function shortDate(d){
    const dt = new Date(d+"T00:00:00");
    return dt.toLocaleDateString(undefined,{month:"short", day:"numeric"});
  }

  function renderStats(){
    const row = document.getElementById("statsRow");
    row.innerHTML = "";
    const keys = activeMetricFilter === "all" ? ["neck","midsection","waist"] : [activeMetricFilter];
    keys.forEach(k=>{
      const vals = entries.filter(e=>e[k]!=null);
      const label = METRICS.find(m=>m.key===k).label;
      const card = document.createElement("div");
      card.className = "stat-card";
      if(vals.length===0){
        card.innerHTML = `<div class="s-label">${label}</div><div class="s-value">—</div>`;
        row.appendChild(card);
        return;
      }
      const latest = vals[vals.length-1][k];
      const first = vals[0][k];
      const delta = latest - first;
      const dCls = Math.abs(delta) < 0.05 ? "flat" : (delta < 0 ? "down" : "up");
      const sign = delta > 0 ? "+" : "";
      card.innerHTML = `
        <div class="s-label">${label}</div>
        <div class="s-value">${fmt(latest)}</div>
        <div class="s-delta ${dCls}">${sign}${toDisplay(delta).toFixed(1)} ${unit} overall</div>
      `;
      row.appendChild(card);
    });
  }

  // ---------- log ----------
  function renderLog(){
    const list = document.getElementById("logList");
    const empty = document.getElementById("logEmpty");
    list.innerHTML = "";
    if(entries.length===0){ empty.style.display="block"; return; }
    empty.style.display = "none";
    [...entries].reverse().forEach(e=>{
      const row = document.createElement("div");
      row.className = "log-entry";
      const dt = new Date(e.date+"T00:00:00");
      const dateLabel = dt.toLocaleDateString(undefined,{weekday:"short", month:"short", day:"numeric"});
      const valuesHtml = METRICS.map(m=>{
        if(e[m.key]==null) return "";
        return `<div class="log-val"><div class="lv-label">${m.label}</div><div class="lv-num">${fmt(e[m.key])}</div></div>`;
      }).join("");
      row.innerHTML = `
        <div>
          <div class="log-date">${dateLabel}</div>
        </div>
        <div class="log-values">${valuesHtml}</div>
        <button class="log-del" aria-label="Delete entry">✕</button>
      `;
      row.querySelector(".log-del").addEventListener("click", ()=>{
        entries = entries.filter(x=>x.date!==e.date);
        persist();
        renderLog();
        refreshChips();
      });
      list.appendChild(row);
    });
  }

  window.addEventListener("resize", ()=>{
    if(views.trends.classList.contains("active")) renderChart();
  });

  // ---------- init ----------
  document.querySelectorAll('.unit-btn[data-unit="'+unit+'"]').forEach(b=>{
    document.querySelectorAll(".unit-btn").forEach(x=>x.classList.remove("active"));
    b.classList.add("active");
  });
  refreshChips();

  // ---------- service worker ----------
  if("serviceWorker" in navigator){
    window.addEventListener("load", ()=>{
      navigator.serviceWorker.register("sw.js").catch(()=>{});
    });
  }
})();
