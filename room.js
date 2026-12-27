'use strict';
(() => {
  const cloud=window.oilCloud;
  const roles={admin:'管理員',company:'公司審核員'};
  const states={pending:'待審核',returned:'已退回',approved:'待發布',published:'本機已發布',withdrawn:'已撤下'};
  const actions={approve:'核准',return:'退回',submit:'修訂送審',publish:'發布至本機',withdraw:'本機撤下'};
  if(cloud){
    states.published='已公開';
    actions.publish='發布到網站';
    actions.withdraw='從網站撤下';
  }
  const launcher=document.createElement('button');
  launcher.className='button subtle';
  launcher.textContent='團隊登入';
  document.querySelector('nav').append(launcher);
  const dialog=document.createElement('dialog');
  dialog.id='review-room';
  dialog.setAttribute('aria-label','團隊登入與審核');
  document.body.append(dialog);
  let role,items=[],id,filter='',keyword='';
  const $=selector=>dialog.querySelector(selector);
  const message=text=>{ if ($('#notice')) $('#notice').textContent=text; };
  const reset=()=>{
    role=null; items=[]; id=null; filter=''; keyword=''; launcher.textContent='團隊登入';
  };
  async function api(action,fields={}) {
    if(cloud){
      try { return await cloud.review(action,fields); }
      catch(err){if(err.expired){reset();login();}throw err;}
    }
    const res=await fetch('./api/review',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,...fields})});
    const data=await res.json();
    if (!res.ok) {
      if (res.status===401) { reset(); login(); }
      throw new Error(data.error || '操作失敗，請重試');
    }
    return data;
  }
  function frame(title,body) {
    dialog.innerHTML=`<div class="room-head"><h2>${title}</h2>
      ${role?`<span>${roles[role]}</span>${cloud && role==='admin'?'<button id="inbox">匿名回饋</button>':''}<button id="reload">重新整理</button><button id="password">管理密碼</button><button id="logout">登出</button>`:''}
      <button id="close">關閉 ×</button></div>
      <p id="notice" role="status"></p>${body}`;
    $('#close').onclick=()=>dialog.close();
    if (role) {
      $('#logout').onclick=async()=>{
        try { await api('logout'); reset(); login(); message('已登出'); }
        catch(e){message(e.message);}
      };
      $('#password').onclick=password;
      $('#reload').onclick=async()=>{try{await load();}catch(err){message(err.message);}};
      if($('#inbox'))$('#inbox').onclick=async()=>{
        try{
          const result=await api('inbox');
          frame('匿名回饋',`<button id="back" class="button subtle">返回審核清單</button>
            <p>最近收到的 ${result.feedback.length} 則意見，最多顯示 200 則</p>
            ${result.feedback.map(f=>`<article class="inbox-row"><small>${esc(new Date(f.at).toLocaleString('zh-TW'))}</small><p>${esc(f.message)}</p></article>`).join('')||'<p>目前尚無意見。</p>'}`);
          $('#back').onclick=render;
        }catch(err){message(err.message);}
      };
    }
  }
  function login(){
    frame('團隊登入',`<form id="team-login">
      <p>管理員與公司審核員專用。一般查詢無須登入。${cloud?"重新整理網頁或關閉分頁後需重新登入。":""}</p>
      <label>帳號<input name="name" required autocomplete="username"></label>
      <label>密碼<input type="password" name="password" required autocomplete="current-password"></label>
      <button class="button primary">登入</button></form>`);
    $('#team-login').onsubmit=async e=>{
      e.preventDefault();
      try {await api('login',Object.fromEntries(new FormData(e.target))); await load();}
      catch(err){message(err.message);}
    };
  }
  function password(){
    frame('管理密碼',`<form id="password-form">
      <label>要變更的帳號<select name="name">${(cloud?[role]:role==='admin'?['admin','company']:['company']).map(k=>`<option value="${k}">${roles[k]} · ${k}</option>`).join('')}</select></label>
      <label>你自己的目前密碼<input type="password" name="current" autocomplete="current-password" required></label>
      <label>新密碼，至少 12 字<input type="password" name="password" autocomplete="new-password" minlength="12" required></label>
      <label>確認新密碼<input type="password" name="confirm" autocomplete="new-password" required></label>
      <button class="button primary">更新密碼</button><button type="button" class="button subtle" id="back">返回</button></form>`);
    $('#back').onclick=()=>render();
    $('#password-form').onsubmit=async e=>{
      e.preventDefault();
      const {name,password,current,confirm}=Object.fromEntries(new FormData(e.target));
      if (confirm!==password) return message('兩次輸入的新密碼不一致');
      try {
        const result=await api('password',{name,password,current});
        if (!result.role){reset();login();} else render();
        message('已變更，該帳號需重新登入。');
      } catch(err){message(err.message);}
    };
  }
  function sourceFields(s={}) {
    return `<div class="source-edit">
      <input aria-label="機構" placeholder="機構" value="${esc(s.organization)}" required>
      <input aria-label="標題" placeholder="標題" value="${esc(s.title)}" required>
      <select aria-label="來源類別"><option value="official">官方</option><option value="academic" ${s.type==='academic'?'selected':''}>學術</option></select>
      <button type="button" class="remove">移除</button>
      <input aria-label="來源網址" type="url" placeholder="https://" value="${esc(s.url)}" required>
    </div>`;
  }
  function render(){
    frame('審核後台',`<div class="review-layout">
      <aside><label>搜尋題目<input id="find" type="search" value="${esc(keyword)}"></label>
      <select aria-label="審核狀態" id="state"><option value="">全部 · ${items.length}</option>
      ${Object.keys(states).map(k=>`<option value="${k}" ${filter===k?'selected':''}>${states[k]} · ${items.filter(i=>i.state===k).length}</option>`).join('')}</select>
      <div id="queue"></div></aside><article id="revision"></article></div>`);
    $('#find').oninput=e=>{keyword=e.target.value;list();};
    $('#state').onchange=e=>{filter=e.target.value;list();};
    list();
  }
  function list(){
    const shown=items.filter(i=>(!filter || i.state===filter) && i.topic.question.includes(keyword.trim()));
    const item=shown.find(i=>i.topic.id===id)||shown[0];
    id=item?.topic.id;
    $('#queue').innerHTML=shown.map(i=>`<button data-topic="${esc(i.topic.id)}" aria-pressed="${id===i.topic.id}">
        <small>${states[i.state]}</small>${esc(i.topic.question)}</button>`).join('')||'沒有符合的稿件';
    $('#queue').onclick=e=>{
      const btn=e.target.closest('button');
      if (btn){ id=btn.dataset.topic; message(''); list(); }
    };
    if (!item){$('#revision').innerHTML='';return;}
    const {topic:t,state,evidence,history,revision,version}=item;
    const admin=role==='admin';
    const buttons=admin?['submit',...(state==='approved'?['publish']:[]),...(state!=='withdrawn'?['withdraw']:[])]:state==='pending'?['approve','return']:[];
    $('#revision').innerHTML=`
      <span class="status-tag pending">${states[state]}</span> · 第 ${revision+1} 版
      <h3>${esc(t.question)}</h3><p>待查證說法 · ${esc(t.common_claim)}</p>
      <p>其他問法 · ${t.qa_aliases.map(esc).join('、')}</p>
      ${history.length?`<details open><summary>最近操作紀錄</summary>${history.map(h=>`<p>${esc(new Date(h.at).toLocaleString('zh-TW'))} · ${roles[h.actor]} · ${actions[h.action]}　${esc(h.note)}</p>`).join('')}</details>`:''}
      <form id="decide">
        ${admin?`<label>解答<textarea id="draft" maxlength="1500" required>${esc(t.answer)}</textarea></label>
          <label>條件與差異<textarea id="gap" maxlength="1500" required>${esc(t.gap)}</textarea></label>`:
          `<h4>解答</h4><p>${esc(t.answer)}</p><h4>條件與差異</h4><p>${esc(t.gap)}</p>`}
        <h4>採用來源</h4>${sourceList(t.sources)}
        ${admin?`<details><summary>編輯來源</summary><div id="sources">${t.sources.map(sourceFields).join('')}</div><button id="add" type="button">新增來源</button></details>`:''}
        <details><summary>外部搜尋 · Europe PMC 候選文獻（${evidence.length}）</summary>
          <p>系統依議題找到的候選文獻，採用前請核對原文及適用範圍。</p>${evidence.length?sourceList(evidence):'尚無結果'}</details>
        ${buttons.length?`<label>審核或修訂意見<textarea id="note" maxlength="500" placeholder="退回時請說明需要修正的地方"></textarea></label>
        <div class="room-actions">${buttons.map(k=>`<button value="${k}" class="button ${['approve','publish','submit'].includes(k)?'primary':'subtle'}">${actions[k]}</button>`).join('')}</div>`:''}
        <p class="secondary-note">${cloud?'核准後由管理員發布。發布與撤下會更新線上題庫，讀者重新整理後即可看到。':'本機操作不會同步到 GitHub Pages。'}修訂送審後須重新核准，發布前仍顯示原版本。</p>
      </form>`;
    $('#revision').scrollTop=0;
    if(admin){
      $('#add').onclick=()=>$('#sources').insertAdjacentHTML('beforeend',sourceFields());
      $('#sources').onclick=e=>{if(e.target.matches('.remove'))e.target.parentElement.remove();};
    }
    $('#decide').onsubmit=async e=>{
      e.preventDefault();
      const action=e.submitter?.value;
      if(!action)return;
      const payload={id,revision,version,note:$('#note').value};
      if(admin){
        const sources=Array.from(dialog.querySelectorAll('.source-edit'),row=>{
          const [org,title,type,url]=row.querySelectorAll('input,select');
          return {organization:org.value,title:title.value,url:url.value,type:type.value};
        });
        Object.assign(payload,{answer:$('#draft').value,gap:$('#gap').value,sources});
        if(action==='publish' && (payload.answer!==t.answer || payload.gap!==t.gap ||
            sources.length!==t.sources.length || sources.some((s,i)=>Object.keys(s).some(k=>s[k]!==t.sources[i][k])))) return message('修改後必須先修訂送審');
      }
      if(['withdraw','publish','approve'].includes(action) && !window.confirm(`確定要${actions[action]}「${t.question}」嗎？`)) return;
      try {
        e.submitter.disabled=true;
        await api(action,payload);
        await load();
        message('已完成'+actions[action]);
        if(['withdraw','publish'].includes(action)) await init();
      }catch(err){message(err.message);}finally{e.submitter.disabled=false;}
    };
  }
  async function load(){
    const result=await api('room');
    if(!dialog.open)return;
    role=result.role;items=result.items;launcher.textContent='審核後台';render();
  }
  launcher.onclick=async()=>{
    dialog.showModal();
    frame("讀取中…","");
    try{
      const data=await api('status');
      if(data.role)await load();else{reset();login();$('#team-login input').focus();}
    }catch(e){login();message(e.message);}
  };
  dialog.onclose=()=>{dialog.replaceChildren();items=[];};
  api('status').then(data=>{if(data.role){role=data.role;launcher.textContent='審核後台';}}).catch(()=>{});
})();
