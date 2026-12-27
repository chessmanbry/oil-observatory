'use strict';
// Publishable credentials only. Staff privileges are resolved server-side using auth.uid().
window.oilCloud = (() => {
  const cfg=window.oilConfig;
  const options = {persistSession:false,detectSessionInUrl:false,autoRefreshToken:false};
  const guest=supabase.createClient(cfg.url,cfg.key,{auth:{...options,storageKey:'oil-public'}});
  const staff=supabase.createClient(cfg.url,cfg.key,{auth:{...options,storageKey:'oil-staff',autoRefreshToken:true}});
  const emailFor = name => 'oil-'+name+'-'+cfg.url.split('.')[0].slice(8)+'@example.com';
  async function rpc(client,fn,params) {
    const {data,error}=await client.rpc(fn,params);
    if (error) {
      if (error.code==='42501' || error.code==='PGRST301' || error.code==='PGRST303') {
        throw Object.assign(new Error('無操作權限或登入已過期，請重新登入。'),{expired:true});
      }
      throw new Error(error.code==='P0001'?error.message:'雲端連線失敗，請稍後再試。');
    }
    return data;
  }
  async function review(action,fields) {
    if (action==='login') {
      const name=fields.name.trim().toLowerCase();
      if (!['admin','company'].includes(name)) throw new Error('帳號或密碼不正確。');
      const {error}=await staff.auth.signInWithPassword({email:emailFor(name),password:fields.password});
      if(error) throw new Error(error.status===429?'嘗試次數過多，請稍後再試。':'登入失敗，請確認帳號、密碼及網路連線。');
      return {};
    }
    if(action==='logout'){
      const {error}=await staff.auth.signOut({scope:'local'});
      if(error) throw new Error('連線失敗。請關閉分頁結束本機登入狀態。');
      return {};
    }
    if(action==='password'){
      if(fields.password.trim().length<12 || new TextEncoder().encode(fields.password).length>72) throw new Error('新密碼至少需 12 字，最多 72 位元組。');
      const {data:{session}}=await staff.auth.getSession();
      if(!session || emailFor(fields.name)!==session.user.email) throw new Error('只能變更自己的密碼。');
      const valid=await staff.auth.signInWithPassword({email:session.user.email,password:fields.current});
      if(valid.error) throw new Error('請確認目前密碼。');
      const {error}=await staff.auth.updateUser({password:fields.password,current_password:fields.current});
      if(error) throw new Error('無法更新密碼，請確認密碼強度與目前密碼。');
      await staff.auth.signOut();
      return {role:null};
    }
    if(['status','room','inbox'].includes(action)){
      if(action==='status' && !(await staff.auth.getSession()).data.session)return {role:null};
      return rpc(staff,'oil_room',{request:action});
    }
    return rpc(staff,'oil_decide',{command:action,payload:fields});
  }
  async function load(base){
    const topics=await rpc(guest,'oil_public',{});
    if(!Array.isArray(topics))throw new Error('題庫載入失敗');
    const meta={...base.meta,topic_count:topics.length,reference_count:topics.filter(t=>t.answer).length,
      reviewed_count:topics.filter(t=>t.status==='已審閱').length,
      simulation_total:topics.reduce((n,t)=>n+t.feedback,0)};
    return {topics,meta};
  }
  function csv(topics){
    function cell(v){
      const s=String(v??'');
      return '"'+(/^[\s]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
    }
    const rows=[['題號','分類','問題','常見說法（待查證）','解答','適用條件與差異','出處','狀態','模擬回饋合計','模擬 Cofacts','模擬 YouTube']];
    for(const t of topics)rows.push([t.id,t.category,t.question,t.common_claim,t.answer,t.gap,
      t.sources.map(s=>[s.organization,s.title,s.url].join(' ')).join('\n'),t.status,t.feedback,...t.simulation.map(c=>c.total)]);
    return '\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n');
  }
  document.addEventListener('click',async event=>{
    const link=event.target.closest('a[href="./questions.csv"],a[data-export]');
    if(!link)return;
    event.preventDefault();
    try{
      const a=document.createElement('a');
      const latest=await rpc(guest,'oil_public',{});
      a.href=URL.createObjectURL(new Blob([csv(latest)],{type:'text/csv;charset=UTF-8'}));
      a.download='油品風向標-公開題庫.csv';
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    }catch{alert('無法取得最新題庫，請稍後再試。');}
  });
  return {review,load,feedback:message=>rpc(guest,'oil_feedback',{message})};
})();
