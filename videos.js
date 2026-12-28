'use strict';
window.oilVideos=(()=>{
  const byId=id=>document.getElementById(id);
  const config=window.oilConfig;
  const modal=document.createElement('dialog');
  modal.id='yt-dialog';
  modal.setAttribute('aria-labelledby','yt-heading');
  modal.innerHTML=`
    <header class="yt-head"><div><small>YouTube 影片搜尋</small><h2 id="yt-heading"></h2></div>
      <button type="button" class="button subtle" id="yt-close" aria-label="關閉影片視窗">關閉 ×</button></header>
    <div class="yt-body">
      <div id="yt-policy">
        <p>開啟後，在首頁或用油問答送出問題時，本站會用同一段文字同步搜尋 YouTube，並彈出影片清單。輸入過程不會傳送，請勿填寫個資。</p>
        <h3>影片搜尋隱私說明</h3>
        <p>這項功能使用 YouTube API 服務。查詢經 Supabase 轉交 Google，本站以不可直接閱讀的查詢代碼暫存結果供一小時內重用，並於兩小時內清理。查詢不會寫入題庫、研究紀錄或匿名回饋。</p>
        <p>載入縮圖時瀏覽器會連線到 YouTube。服務商可能處理 IP 位址、連線紀錄與 Cookie。本站不讀取你的 YouTube 帳號，選擇只在這個頁面有效，重整或關閉同步即可停用。</p>
        <p>使用此功能表示你同意本隱私說明及 <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">YouTube 服務條款</a>。另見 <a href="https://policies.google.com/privacy?hl=zh-TW" target="_blank" rel="noopener noreferrer">Google 隱私權政策</a>與<a href="https://security.google.com/settings/security/permissions" target="_blank" rel="noopener noreferrer">帳戶授權設定</a>。疑問請透過本站「研究方法」留言。</p>
        <div class="yt-actions"><button class="button primary" id="yt-yes">同意並開啟同步搜尋</button><button class="button subtle" id="yt-no">只查本站</button></div>
      </div>
      <div id="yt-results" hidden>
        <div class="yt-summary"><span>依 YouTube 相關性排序，影片未經公司審閱。</span>
          <a id="yt-direct" target="_blank" rel="noopener noreferrer">到 YouTube 搜尋 ↗</a></div>
        <div id="yt-grid"></div>
        <div id="yt-status" role="status" aria-live="polite"></div>
        <div class="yt-actions"><button class="button primary" id="yt-more" hidden>載入更多</button>
          <button class="button subtle" id="yt-return">回到本站</button></div>
        <button class="yt-privacy" id="yt-details">隱私說明與同步設定</button>
      </div>
    </div>`;
  document.body.append(modal);
  let enabled=false, pending='', query='', items=[], page=0, more=true, current=0, aborter;
  const controls=[];
  function syncState(on){
    enabled=on;
    for(const box of controls)box.checked=on;
    if(!on){
      aborter?.abort();items=[];query='';current=0;byId('yt-grid').replaceChildren();
      byId('yt-direct').removeAttribute('href');
    }
  }
  function openDialog(){
    if(!modal.open)modal.showModal();
    modal.scrollTop=0;
  }
  function policy(value=''){
    pending=value;
    byId('yt-policy').hidden=false;
    byId('yt-results').hidden=true;
    byId('yt-heading').textContent=value?'同步搜尋「'+value+'」？':'要同步搜尋 YouTube 嗎？';
    byId('yt-yes').textContent=enabled?'保留同步搜尋':value?'同意並搜尋影片':'同意並開啟同步搜尋';
    openDialog();
  }
  for(const [formId,inputId] of [['hero-form','hero-query'],['ask-form','question']]){
    const bar=document.createElement('div');
    bar.className='yt-bar';
    bar.innerHTML='<label><input type="checkbox">同步搜尋 YouTube 影片</label><button type="button" class="yt-privacy">隱私說明</button>';
    byId(formId).after(bar);
    const box=bar.querySelector('input');
    controls.push(box);
    box.checked=false;
    box.onchange=()=>{
      if(!box.checked){syncState(false);return;}
      box.checked=false;policy();
    };
    bar.querySelector('button').onclick=()=>policy();
  }
  function makeSearch(target,input,label){
    const button=document.createElement('button');
    button.type='button';button.className='yt-launch';button.textContent=label;
    button.onclick=()=>{
      const q=byId(input).value.trim();
      if(!q){byId(input).focus();return;}
      enabled?search(q):policy(q);
    };
    target.before(button);return button;
  }
  const reopen=makeSearch(byId('answer-result'),'question','用相同文字搜尋 YouTube 影片');
  reopen.hidden=true;
  const topics=makeSearch(byId('category-filters'),'topic-query','用議題關鍵字搜尋 YouTube 影片');
  topics.hidden=true;
  const topic=byId('topic-query');
  topic.addEventListener('input',()=>topics.hidden=!topic.value.trim());
  topic.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.isComposing&&topic.value.trim()){e.preventDefault();topics.click();}
  });
  byId('clear-filters').addEventListener('click',()=>topics.hidden=true);
  document.addEventListener('click',e=>{if(e.target.closest('[data-category]'))topics.hidden=true;});
  byId('yt-yes').onclick=()=>{
    const q=pending;syncState(true);if(q)search(q);else modal.close();
  };
  byId('yt-no').onclick=()=>{syncState(false);modal.close();};
  byId('yt-details').onclick=()=>policy(query);
  byId('yt-return').onclick=byId('yt-close').onclick=()=>modal.close();
  modal.onclose=()=>{aborter?.abort();pending='';};
  const grid=byId('yt-grid'),status=byId('yt-status'),button=byId('yt-more');
  function decode(text){
    const entity={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'",'&apos;':"'"};
    return text.replace(/&(?:amp|lt|gt|quot|#39|apos);/g,x=>entity[x]);
  }
  function append(v){
    if(!/^[a-zA-Z0-9_-]{11}$/.test(v.id))return;
    const a=document.createElement('a'),img=new Image(),title=document.createElement('strong'),dest=document.createElement('small');
    a.href='https://www.youtube.com/watch?v='+v.id;a.target='_blank';a.rel='noopener noreferrer';
    img.loading='lazy';img.referrerPolicy='no-referrer';img.alt='';
    if(/^https:\/\/i\.ytimg\.com\//.test(v.image))img.src=v.image;
    title.textContent=decode(v.title);dest.textContent='在 YouTube 觀看 ↗';
    a.append(img,title,dest);grid.append(a);
  }
  async function next(){
    button.disabled=true;button.hidden=true;
    const job=new AbortController();aborter?.abort();aborter=job;
    const timer=setTimeout(()=>job.abort(),18000);
    try{
      if(current===items.length&&more){
        status.textContent='正在搜尋 YouTube…';
        const r=await fetch(config.url+'/functions/v1/oil-video-search',{
          method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},
          body:JSON.stringify({q:query,page}),signal:job.signal,credentials:'omit',referrerPolicy:'no-referrer'});
        const data=await r.json();
        if(job!==aborter||!enabled)return;
        if(!r.ok||!Array.isArray(data.items))throw Error(data.error);
        page++;more=data.more;items.push(...data.items);
      }
      const end=Math.min(current+6,items.length);
      while(current<end)append(items[current++]);
      const remaining=current<items.length||more;
      status.textContent=current?'已顯示 '+current+' 支影片'+(remaining?'':'，已到最後一頁'):'沒有找到影片，試試其他關鍵字。';
      button.hidden=!remaining;button.textContent='載入更多';
    }catch(err){
      if(job!==aborter||!enabled)return;
      const messages={busy:'搜尋次數較多，請稍後重試。',pending:'相同搜尋正在處理，請稍後再試。',
        quota:'今日影片搜尋額度已用完，可直接到 YouTube 查看。',expired:'清單已過期，請重新搜尋。',
        query:'請移除電子郵件、網址或長串數字後再查詢。'};
      status.textContent=messages[err.message]||'影片暫時無法載入，仍可到 YouTube 搜尋。';
      button.hidden=['quota','query'].includes(err.message);
      button.textContent=err.message==='expired'?'重新搜尋':'重試';
      if(err.message==='expired')page=0;
    }finally{clearTimeout(timer);if(job===aborter)button.disabled=false;}
  }
  button.onclick=()=>{if(!page&&items.length)search(query);else next();};
  function search(q){
    if(!q||!enabled)return;
    aborter?.abort();query=q;page=0;current=0;items=[];more=true;
    grid.replaceChildren();
    byId('yt-policy').hidden=true;byId('yt-results').hidden=false;
    byId('yt-heading').textContent='「'+q+'」的相關影片';
    byId('yt-direct').href='https://www.youtube.com/results?search_query='+encodeURIComponent(q);
    openDialog();next();
  }
  return {submit(q){reopen.hidden=false;if(enabled)search(q);}};
})();
