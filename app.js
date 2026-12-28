'use strict';

const element = id => document.getElementById(id);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));

let catalogue;
let selectedCategory = '全部';


function statusTag(topic) {
  const style = topic.status === '已審閱' ? 'approved' : 'pending';
  return `<span class="status-tag ${style}">${escapeHTML(topic.status)}</span>`;
}

function sourceList(sources) {
  if (!sources.length) return '<p class="secondary-note">正式出處將隨已審閱答案列出。</p>';
  return `<ol class="source-list">${sources.map(source => {
    const url = /^https:\/\//.test(source.url) ? source.url : '#';
    return `<li><a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(source.title)}</a><small>${escapeHTML(source.doi || source.organization || '')}</small></li>`;
  }).join('')}</ol>`;
}

let engine;
const esc = escapeHTML;
const detailLink = t => '#topic/' + encodeURIComponent(t.id);
const format = n => n.toLocaleString('zh-TW');
const download = window.oilCloud
  ? '<a class="plain-link" href="#topics" data-export>下載問答與出處 CSV ↓</a>'
  : '<a class="plain-link" href="./questions.csv" download>下載問答與出處 CSV ↓</a>';

function topicCard(t) {
  return `<article class="topic-card">
    <div class="topic-card-top"><span class="category-label">${esc(t.category)}</span>${statusTag(t)}</div>
    <h3>${esc(t.question)}</h3>
    <p>${t.feedback} 筆模擬回饋 · ${t.sources.length} 份出處</p>
    <a href="${detailLink(t)}">查看說法與證據 →</a></article>`;
}

function populateHome() {
  const {meta,topics} = catalogue;
  const stats = [[meta.reference_count,'題附來源解答'],[meta.categories.length,'個議題分類'],
    [new Set(topics.flatMap(t=>t.sources.map(s=>s.url))).size,'份參考資料'],[format(meta.simulation_total),'筆模擬回饋']];
  element('home-stats').innerHTML = stats.map(([n,label])=>
    `<div class="overview-stat"><strong>${n}</strong><span>${label}</span></div>`).join('');
  const top = topics.filter(t=>t.feedback>0).slice(0,4);
  element('hot').innerHTML = `<div class="section-heading"><h2>熱門疑問</h2><span>模擬回饋量</span></div>
    ${top.map((t,i)=>`<a class="hot-row" href="${detailLink(t)}"><span>0${i+1}</span><strong>${esc(t.question)}</strong>
      <b>${t.feedback} 筆</b><i style="width:${100*t.feedback/top[0].feedback}%"></i></a>`).join('')}
    <div class="note-foot"><small>模擬資料，僅供測試排序</small><a href="#methods">如何計算？</a></div>`;
  element('category-grid').innerHTML = meta.categories.map((category,i)=>
    `<button class="category-tile" data-category="${esc(category)}"><span class="category-mark">0${i+1}</span>
    <span><strong>${esc(category)}</strong><small>${topics.filter(t=>t.category===category).length} 個議題</small></span></button>`).join('');
  element('category-filters').innerHTML = ['全部',...meta.categories].map(c=>
    `<button data-filter-category="${esc(c)}" aria-pressed="${selectedCategory===c}">${esc(c)}</button>`).join('');
  element('featured-topics').innerHTML = topics.slice(0,3).map(topicCard).join('');
  element('question-suggestions').innerHTML = topics.slice(0,4).map(t=>
    `<button data-question="${esc(t.question)}">${esc(t.question)}</button>`).join('');
  element('reviewed-summary').textContent = `共 ${meta.reference_count} 題附出處，其中 ${meta.reviewed_count} 題經公司審閱。「參考解答」為公開資料整理，尚未經公司審閱。`;
}

function filterTopics() {
  const query = element('topic-query').value.trim();
  const status = element('topic-status').value;
  const normal = engine.normalize(query);
  const topics = catalogue.topics.filter(t=>
    (selectedCategory==='全部' || t.category===selectedCategory) &&
    (status!=='reviewed' || t.status==='已審閱') && (status!=='ranked' || t.rank!==null) &&
    (!query || [t.question,t.category,t.common_claim,...t.search_terms,...(t.qa_aliases||[])].some(term=>
      term.toLowerCase().includes(query.toLowerCase()) || (normal && engine.normalize(term).includes(normal)))));
  if (status==='ranked') topics.sort((a,b)=>a.rank-b.rank);
  element('topic-result-count').textContent = `找到 ${topics.length} 個議題 · ${status==='ranked'?'依已覆核散播筆數排序':'依模擬回饋筆數由多到少排列'}`;
  const hint = status==='ranked' ? '尚無符合條件的正式排名，須有已覆核真實樣本與公司審閱。' :
    status==='reviewed' ? '目前範圍內尚無公司審閱的答案。' : '換個關鍵詞，或清除篩選再試一次。';
  element('topic-results').innerHTML = topics.length ? topics.map(topicCard).join('') :
    `<div class="empty-state"><h2>沒有符合的議題</h2><p>${hint}</p></div>`;
  document.querySelectorAll('[data-filter-category]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filterCategory===selectedCategory)));
}

function populateMethods() {
  const m = catalogue.meta;
  const local = catalogue.feedback_enabled === true;
  const cloud = window.oilCloud;
  element('method-content').innerHTML = `
    <section class="method-card flow"><h2>從網路說法到解答</h2>
      <ol><li><strong>收集問題</strong>用關鍵字找出轉傳訊息和影片留言，按日期篩選、去重並歸類。</li>
      <li><strong>搜尋證據</strong>系統用議題關鍵詞查 Europe PMC。文獻先進待查核清單，搜尋命中不代表支持主張。</li>
      <li><strong>比對適用條件</strong>編輯核對原文、官方指引和不同研究的溫度、油種及時間，保留不同說法。</li>
      <li><strong>決定是否採用</strong>編輯可修改、退回或撤下內容。公司核准後才標示已審閱，內容變更會使審閱失效。</li></ol>
      <p>目前有 ${m.reference_count} 題附來源解答，${m.reviewed_count} 題經公司審閱。參考解答為公開資料整理，未經公司審閱。</p>${download}</section>
    <div class="method-grid">
      <section class="method-card"><h2>影片與留言如何選取</h2>
        <p>${esc(m.date_from)} 至 ${esc(m.date_to)}，以繁體中文為主。依下列關鍵詞各查詢最多 50 支觀看數較高的影片，合併去重，人工排除離題、廣告與品牌官方頻道，再依觀看數取前 ${m.youtube_target} 支。</p>
        <details open><summary>查看搜尋關鍵詞</summary><p>${esc(Object.values(m.keywords).flat().join('、'))}</p></details>
        <p>前 100 支是選樣目標。目前尚未完成影片篩選，實際清單留在研究附件，公開頁僅列彙整結果。排序受查詢時間、關鍵字與可取得的留言限制。</p>
      </section>
      <section class="method-card"><h2>LINE 訊息如何判讀</h2>
        <p>從 Cofacts 真的假的的公開資料找出被回報的訊息。有人回報代表有查證需求，不能直接認定為錯誤。</p>
        <h3>轉傳案例 · 摘要改寫</h3>
        <blockquote class="common-claim">有人說冷壓橄欖油只能涼拌，另一則說法則主張加熱也可以。該看哪個條件？</blockquote>
        <p>這則案例用來說明分類，不計入期間統計。<a class="plain-link" href="https://cofacts.tw/article/xc7jox7syi6w" target="_blank" rel="noopener noreferrer">查看 Cofacts 原訊息</a> · <a class="plain-link" href="#topic/olive-heat">對照烹調條件</a></p>
        <small>案例改寫自 Cofacts 訊息回報機器人與查證協作社群，依 <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> 分享。<a href="https://line.me/ti/p/@cofacts">補充資訊</a></small>
      </section>
    </div>
    <section class="method-card"><h2>討論多，代表說法可信嗎？</h2>
      <p>討論量只表示樣本中出現的次數。本版用 ${format(m.simulation_total)} 筆模擬回饋練習排序，合計兩個渠道的散播、疑問和澄清，同分依題號排列。渠道占比以該題在該渠道的筆數計算。</p>
      <p>已覆核真實樣本 ${m.sample_count} 筆，正式排名 ${m.ranked_count} 題。正式 Top 20 僅比較已審閱迷思的散播筆數，同渠道、同紀錄、同議題只計一次。兩個平台的使用者與收錄機制不同，無法代表整體民意。</p>
      <p>問答會比對簡稱、油種和料理方式。若只輸入油名或有多個可能答案，會先列出相關問題。</p>
    </section>
    <form id="feedback" class="method-card"><h2><label for="feedback-note">匿名使用回饋</label></h2>
      <p>哪些問題不好找？哪裡可以更清楚？請勿填寫姓名、電話、帳號或其他個人資料。</p>
      <textarea id="feedback-note" maxlength="500" required placeholder="例如，希望可以直接依料理方式篩選。"></textarea>
      <p>${cloud?'無須登入。回饋表只儲存意見和收件時間，僅管理員可查看。請不要在內容中留下個資。':local?'只將意見文字保存於本機資料庫。':'下載的文字檔只包含你填寫的意見。網站不會上傳，請自行交給研究團隊。'}</p>
      <button class="button primary" type="submit">${local||cloud?'送出匿名回饋':'下載匿名回饋檔'}</button>
      <span id="feedback-status" role="status"></span>
    </form>`;
  element('feedback').onsubmit = async e=>{
    e.preventDefault();
    const feedback = element('feedback-note').value.trim();
    const status = element('feedback-status');
    if (!feedback || /@|https?:\/\/|(?:[0-9][ .-]?){8}/i.test(feedback)) {
      status.textContent = '請填寫意見並移除聯絡資料或網址。'; return;
    }
    const button = e.target.querySelector('button');
    button.disabled = true;
    try {
      if (cloud) {
        if(await cloud.feedback(feedback)!==true) throw Error();
        element('feedback-note').value='';
        status.textContent='已送出，謝謝你的建議。';
      } else if (local) {
        const response = await fetch('./api/feedback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({feedback})});
        if (!response.ok || !(await response.json()).saved) throw Error();
        element('feedback-note').value='';
        status.textContent='已在本機收件，謝謝你的建議。';
      } else {
        const a=document.createElement('a');
        a.download='匿名回饋.txt';
        a.href=URL.createObjectURL(new Blob([feedback],{type:'text/plain;charset=utf-8'}));
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),10000);
        status.textContent='已建立回饋檔，尚未送出。';
      }
    } catch { status.textContent='未能收件，請稍後再試。'; }
    finally { button.disabled=false; }
  };
}

function channelTable(topic) {
  return `<div class="table-scroll"><table><thead><tr><th>渠道</th><th>樣本數</th><th>散播主張</th><th>提出疑問</th><th>反駁或澄清</th></tr></thead><tbody>${topic.channels.map(channel =>
    `<tr><td>${escapeHTML(channel.name)}</td><td class="numeric">${channel.total}</td>${channel.roles.map(role =>
      `<td class="numeric">${role.count} 筆${role.percent === null ? ' · 尚無比例' : ` · ${role.percent}%`}</td>`
    ).join('')}</tr>`
  ).join('')}</tbody></table></div>`;
}

function populateDetail(id) {
  const topic = catalogue.topics.find(item => item.id === id);
  if (!topic) {
    element('topic-detail').innerHTML = '<div class="empty-state"><h1>找不到這個議題</h1><p>議題可能尚未收錄或已暫時撤回。</p></div>';
    return;
  }
  const ready = !!topic.answer;
  element('topic-detail').innerHTML = `
    <div class="detail-heading"><span class="category-label">${escapeHTML(topic.category)}</span> ${statusTag(topic)}
      <h1>${escapeHTML(topic.question)}</h1>
      <p>${topic.feedback} 筆模擬回饋 · ${topic.sample_count} 筆已覆核真實樣本${topic.reviewed_at ? ' · 審閱日期 '+esc(topic.reviewed_at) : ' · 未經公司審閱'}</p>
    </div>
    <section class="detail-section"><h2>常見說法</h2><blockquote class="common-claim">「${esc(topic.common_claim)}」</blockquote></section>
    ${ready ? `<section class="detail-section"><h2>怎麼看這個問題</h2><p>${esc(topic.answer)}</p>
      <div class="pending-copy"><p>${esc(topic.gap)}</p></div></section>
      <section class="detail-section"><h2>查閱出處</h2>${sourceList(topic.sources)}</section>` : '<p>尚無審閱答案。</p>'}
    <section class="detail-section"><h2>模擬回饋分布</h2>${channelTable({channels:topic.simulation})}
      <p class="secondary-note">比例以該渠道回饋數為分母。這些筆數用於試算排名，無法推論實際輿情。</p></section>
    ${topic.sample_count ? `<section class="detail-section"><h2>已覆核真實樣本</h2>${channelTable(topic)}
      <p>${esc(topic.representative_summary)}</p></section>` : ''}
    <div class="detail-actions"><button class="button primary" data-question="${escapeHTML(topic.question)}">用問答查詢這一題</button><a class="button subtle" href="#methods">了解研究方法</a></div>`;
}

function route() {
  if (!catalogue) return;
  let hash;
  try { hash = decodeURIComponent(location.hash.slice(1)); } catch { hash = 'home'; }
  const view = hash.startsWith('topic/') ? 'detail' : ['home', 'topics', 'ask', 'methods'].includes(hash) ? hash : 'home';
  document.querySelectorAll('.view').forEach(section => { section.hidden = section.id !== `${view}-view`; });
  document.querySelectorAll('[data-nav]').forEach(link => {
    const active = link.dataset.nav === view || view === 'detail' && link.dataset.nav === 'topics';
    if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  });
  if (view === 'topics') filterTopics();
  if (view === 'detail') populateDetail(hash.slice('topic/'.length));
  window.scrollTo({top: 0, behavior: 'instant'});
}

function submitQuestion(question) {
  if (!engine) { element('load-status').scrollIntoView(); return; }
  if (!question) return;
  element('question').value = question;
  element('char-count').textContent = `${question.length} / 500 字`;
  location.hash = 'ask';
  window.oilVideos?.submit(question);
  const {topic,exact,related} = engine.answer(question);
  const result = element('answer-result');
  result.innerHTML = topic ? `<div class="answer-block">${statusTag(topic)}
    <span class="secondary-note">${exact?'符合題庫問句':'相近問法'} · ${topic.reviewed_at ? '審閱日期 '+esc(topic.reviewed_at) : '未經公司審閱'}</span>
    <h2>${esc(topic.question)}</h2><p>${esc(topic.answer)}</p>
    <p class="pending-copy">${esc(topic.gap)}</p>
    ${sourceList(topic.sources)}<a class="plain-link" href="${detailLink(topic)}">查看完整對照</a></div>` :
    `<div class="answer-block"><h2>${related.length?'你想問的是哪一題？':'目前沒有相符的題目'}</h2>
     ${related.length?`<p>以下是相關問題，請選擇最接近的問法。</p>
        <ul class="related-list">${related.map(t=>`<li><button data-question="${esc(t.question)}">${esc(t.question)}</button></li>`).join('')}</ul>`:
       '<p>試著加上油種和料理方式，例如「芥花油煎蛋」。</p><a class="plain-link" href="#topics">瀏覽全部議題</a>'}</div>`;
  requestAnimationFrame(()=>result.scrollIntoView({block:'nearest'}));
}

async function init() {
  try {
    const response = await fetch('./catalogue.json',{cache:'no-store'});
    if (!response.ok) throw new Error('內容暫時無法讀取，請稍後再試。');
    const base = await response.json();
    catalogue = window.oilCloud ? await window.oilCloud.load(base) : base;
    element('answer-result').replaceChildren();
    engine = matcher(catalogue);
    element('hero-form').querySelector('button').disabled=false;
    populateHome();
    populateMethods();
    element('load-status').hidden = true;
    route();
  } catch (error) {
    element('load-status').hidden=false;
    element('load-status').textContent = '題庫暫時無法讀取，請重新整理頁面。';
    if(!engine) element('hero-form').querySelector('button').disabled=true;
  }
}

element('hero-form').addEventListener('submit', event => {
  event.preventDefault();
  submitQuestion(element('hero-query').value.trim());
});
element('ask-form').addEventListener('submit', event => {
  event.preventDefault();
  submitQuestion(element('question').value.trim());
});
element('question').addEventListener('input', () => {
  element('char-count').textContent = `${element('question').value.length} / 500 字`;
});
element('topic-query').addEventListener('input', filterTopics);
element('topic-status').addEventListener('change', filterTopics);
element('clear-filters').addEventListener('click', () => {
  selectedCategory = '全部';
  element('topic-query').value = '';
  element('topic-status').value = 'all';
  filterTopics();
});
document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.question) submitQuestion(button.dataset.question);
  if (button.dataset.category) {
    selectedCategory = button.dataset.category;
    element('topic-query').value = '';
    element('topic-status').value = 'all';
    location.hash = 'topics';
    filterTopics();
  }
  if (button.dataset.filterCategory) {
    selectedCategory = button.dataset.filterCategory;
    filterTopics();
  }
});
window.addEventListener('hashchange', route);
init();
