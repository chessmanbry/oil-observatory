'use strict';
// The same matcher runs on Pages and in the local site. Raw queries stay in the browser.
function matcher(data) {
  const {words = {}, fillers = []} = data.meta.language || {};
  const substitutions = Object.entries(words).flatMap(([word, forms]) => forms.map(f => [f,word]))
    .sort((a,b)=>b[0].length-a[0].length);
  const dict = new Map(substitutions);
  const pattern = list => new RegExp(list.map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|') || '(?!)','gu');
  const replacements = pattern([...dict.keys()]);
  const ignore = pattern([...fillers].sort((a,b)=>b.length-a.length));
  const clean = s => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
  const normalize = s => clean(s).replace(replacements, m=>dict.get(m)).replace(ignore,'');
  const index = data.topics.map(topic => {
    const forms = [topic.question,...(topic.qa_aliases || [])];
    return {topic, literal:forms.map(clean), forms:forms.map(normalize),
      keys: topic.search_terms.map(normalize).filter(k=>k.length>=2)};
  });
  function search(query) {
    const q = normalize(query);
    if (!q) return [];
    return index.map(({topic,literal,forms,keys})=>{
      const exact = literal.includes(clean(query));
      const equivalent = (q.length >= 3 || ['ge','ω3'].includes(q)) && forms.includes(q);
      const overlap = [...new Set(keys.filter(k=>q.includes(k)))].reduce((n,k)=>n+k.length,0);
      const partial = forms.some(f=>f.includes(q)) || keys.some(f=>f.includes(q));
      const weight = exact ? 1000 : equivalent ? 900 : Math.min(100,overlap)+(partial ? 2 : 0);
      return {topic,weight,exact,equivalent};
    }).filter(x=>x.weight).sort((a,b)=>b.weight-a.weight || b.topic.feedback-a.topic.feedback);
  }
  function answer(query) {
    const hits = search(query);
    const first = hits[0];
    if (first && first.weight>=900 && first.weight!==hits[1]?.weight && first.topic.answer) {
      return {status:'answered',topic:first.topic,exact:first.exact};
    }
    return {status:'suggest',related:hits.slice(0,5).map(h=>h.topic)};
  }
  return {search,answer,normalize};
}
if (typeof module !== 'undefined') module.exports = matcher;
