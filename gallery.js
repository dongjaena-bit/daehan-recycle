// 기존 사진 관리자와 공개 조회 API를 그대로 사용합니다.
(() => {
  "use strict";
  const ID = /^[A-Za-z0-9_-]{10,200}$/;
  const PAGE_SIZE = 5, MAX_BASE64 = 1024000;
  const $g = id => document.getElementById(id);
  const query = new URLSearchParams(location.search);
  const images = new Map(), pending = new Map(), queue = [];
  let running = 0;

  async function request(action,id) {
    const url = new URL(GOOGLE_SCRIPT_URL);
    url.searchParams.set("action",action);
    if(id)url.searchParams.set("id",id);
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),30000);
    try {
      const res = await fetch(url.href,{cache:"no-store",credentials:"omit",signal:controller.signal});
      if(!res.ok)throw new Error("Gallery request failed");
      const data=await res.json();
      if(!data||data.ok!==true)throw new Error("Gallery unavailable");
      return data;
    }finally{clearTimeout(timer);}
  }
  function pump(){
    while(running<2&&queue.length){
      const job=queue.shift();running++;
      job().finally(()=>{running--;pump();});
    }
  }
  function imageSource(id){
    if(!ID.test(id))return Promise.reject(new Error("Invalid photo ID"));
    if(images.has(id)){
      const src=images.get(id);images.delete(id);images.set(id,src);
      return Promise.resolve(src);
    }
    if(pending.has(id))return pending.get(id);
    const promise=new Promise((resolve,reject)=>{
      queue.push(async()=>{
        try{
          const data=await request("photo",id);
          if(typeof data.base64!=="string"||!data.base64.length||data.base64.length>MAX_BASE64||!/^[A-Za-z0-9+/]+={0,2}$/.test(data.base64))throw new Error("Invalid image");
          const src="data:image/jpeg;base64,"+data.base64;
          images.set(id,src);
          while(images.size>12)images.delete(images.keys().next().value);
          resolve(src);
        }catch(e){reject(e);}
        finally{pending.delete(id);}
      });
    });
    pending.set(id,promise);pump();return promise;
  }
  function displayDate(date,created){
    if(/^\d{4}-\d{2}-\d{2}$/.test(date))return date;
    if(typeof created==="string"){
      const dt=new Date(created);
      if(!Number.isNaN(dt.valueOf()))return new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"}).format(dt)+" 등록";
    }
    return "";
  }
  function clean(photo){
    if(!photo||typeof photo.id!=="string"||!ID.test(photo.id))return null;
    const t=(k,n)=>typeof photo[k]==="string"?photo[k].trim().slice(0,n):"";
    return {id:photo.id,title:t("title",80)||"매입 및 수거 현장",region:t("region",50),date:displayDate(t("date",10),photo.created),note:t("note",300)};
  }
  function meta(p){return [p.date,p.region].filter(Boolean).join(" · ");}
  async function fetchPhotos(){
    const data=await request("gallery");
    if(!Array.isArray(data.photos))throw new Error("Invalid gallery list");
    return data.photos.map(clean).filter(Boolean).slice(0,60);
  }
  const safePage=raw=>/^\d{1,3}$/.test(String(raw||""))?Math.max(1,Math.min(Number(raw),100)):1;

  // 매입사진 목록 페이지
  if($g("livePhotos")){
    const list=$g("livePhotos"),message=$g("galleryMessage"),live=$g("liveGallery");
    const pager=$g("galleryPager"),prev=$g("galleryPrev"),next=$g("galleryNext"),pageLabel=$g("galleryPageLabel"),totalLabel=$g("galleryTotal");
    const state=new WeakMap();let photos=[],page=safePage(query.get("page"));
    async function loadThumb(link){
      const p=state.get(link);
      if(!p||p.started||!link.isConnected)return;
      p.started=true;
      const img=link.querySelector("img"),placeholder=link.querySelector(".board-thumb-status");
      try{
        const src=await imageSource(p.photo.id);
        if(!link.isConnected)return;
        img.onload=()=>{img.hidden=false;placeholder.hidden=true;};
        img.onerror=()=>{images.delete(p.photo.id);placeholder.textContent="사진 보기";};
        img.src=src;
      }catch{placeholder.textContent="사진 보기";}
    }
    const observer="IntersectionObserver" in window?new IntersectionObserver(entries=>{
      entries.forEach(entry=>{if(entry.isIntersecting){observer.unobserve(entry.target);loadThumb(entry.target);}});
    },{rootMargin:"180px 0px"}):null;
    function addRow(p){
      const row=make("li","board-entry"),link=make("a","board-row");
      link.href="photo.html?id="+encodeURIComponent(p.id)+"&page="+page;
      link.setAttribute("aria-label",p.title+" 상세 보기");
      const thumb=make("span","board-thumb"),img=make("img");
      img.alt="";img.decoding="async";img.hidden=true;
      thumb.append(img,make("span","board-thumb-status","사진 보기"));
      const copy=make("span","board-copy");
      copy.append(make("strong","board-title",p.title));
      if(meta(p))copy.append(make("span","board-meta",meta(p)));
      if(p.note)copy.append(make("span","board-summary",p.note));
      const arrow=make("span","board-arrow","›");arrow.setAttribute("aria-hidden","true");
      link.append(thumb,copy,arrow);row.append(link);
      state.set(link,{photo:p,started:false});list.append(row);
      if(observer)observer.observe(link);else loadThumb(link);
    }
    function render(n){
      const pages=Math.max(1,Math.ceil(photos.length/PAGE_SIZE));page=Math.min(pages,Math.max(1,n));
      if(observer)observer.disconnect();list.replaceChildren();
      photos.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE).forEach(addRow);
      totalLabel.textContent="총 "+photos.length+"건";
      pageLabel.textContent=page+" / "+pages;
      prev.disabled=page===1;next.disabled=page===pages;pager.hidden=pages<=1;
      // 목록 페이지 주소를 보존하여 상세 페이지에서 같은 페이지로 돌아갑니다.
      try{const current=new URL(location.href);if(page>1)current.searchParams.set("page",String(page));else current.searchParams.delete("page");history.replaceState(null,"",current.href);}catch{}
    }
    prev.addEventListener("click",()=>render(page-1));next.addEventListener("click",()=>render(page+1));
    fetchPhotos().then(rows=>{
      photos=rows;
      if(!photos.length){message.textContent="아직 등록된 매입 사진이 없습니다.";return;}
      live.hidden=false;message.hidden=true;render(page);
    }).catch(()=>{message.textContent="매입 사진을 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.";});
  }

  // 개별 사진 상세 페이지 — 방문자에게 별도 주소를 제공합니다.
  if($g("recordCard")){
    const id=String(query.get("id")||""),from=safePage(query.get("page"));
    const message=$g("recordMessage"),card=$g("recordCard"),title=$g("recordTitle"),metadata=$g("recordMeta"),note=$g("recordNote");
    const img=$g("recordImage"),status=$g("recordImageStatus"),retry=$g("recordRetry");
    $g("backToGallery").href=from>1?"gallery.html?page="+from:"gallery.html";
    let current=null;
    async function showImage(){
      if(!current)return;
      retry.hidden=true;status.hidden=false;status.textContent="사진을 불러오는 중입니다.";img.hidden=true;
      const failed=()=>{images.delete(current.id);status.hidden=false;status.textContent="사진을 불러오지 못했습니다.";retry.hidden=false;img.hidden=true;};
      try{
        const src=await imageSource(current.id);
        img.alt=current.title;img.onload=()=>{img.hidden=false;status.hidden=true;};img.onerror=failed;img.src=src;
      }catch{failed();}
    }
    retry.addEventListener("click",showImage);
    if(!ID.test(id)){message.textContent="잘못된 매입사진 주소입니다.";return;}
    fetchPhotos().then(rows=>{
      current=rows.find(p=>p.id===id);
      if(!current){message.textContent="삭제되었거나 공개 목록에 없는 매입 사례입니다.";return;}
      title.textContent=current.title;document.title=current.title+" | 대한리사이클";
      metadata.textContent=meta(current);metadata.hidden=!metadata.textContent;
      note.textContent=current.note;note.hidden=!current.note;
      card.hidden=false;message.hidden=true;showImage();
    }).catch(()=>{message.textContent="매입 사례를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.";});
  }
})();
