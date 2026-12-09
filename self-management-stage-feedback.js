/* TemanTumbuh — feedback Guru BK per tahap Self-Management */
(function(){
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const labels={monitoring:'1. Self-monitoring',goal:'2. Goal setting & self-contract',planning:'3. Self-planning',implementation:'4. Self-control / implementation',evaluation:'5. Self-evaluation'};
 const db=()=>typeof ttSupabase!=='undefined'?ttSupabase:null;
 const profile=()=>typeof ttCurrentProfile!=='undefined'?ttCurrentProfile:null;
 function style(){if($('ttStageFeedbackStyle'))return;const s=document.createElement('style');s.id='ttStageFeedbackStyle';s.textContent='.tt-stage-feedback{border-left:4px solid #8b78bc;background:#f7f4fc;padding:12px;border-radius:9px;margin:12px 0}.tt-stage-feedback form{display:grid;gap:8px;margin-top:10px}.tt-stage-feedback textarea{width:100%;min-height:76px;padding:10px;border:1px solid #d9d0e9;border-radius:9px;font:inherit}.tt-stage-feedback button{border:0;border-radius:9px;padding:10px 13px;background:#725da3;color:#fff;font-weight:700;cursor:pointer}.tt-stage-feedback small{color:#81778f;font-size:11px}.tt-stage-feedback article{padding:9px 0;border-top:1px solid #e8e0f0;white-space:pre-wrap;line-height:1.55;font-size:13px}';document.head.appendChild(s)}
 async function loadStudentFeedback(){
  const p=profile(),client=db();if(!p?.id||!client)return;
  const {data,error}=await client.from('tt_self_management_stage_feedback').select('id,stage_id,feedback,recommended_steps,created_at').eq('student_id',p.id).order('created_at',{ascending:false});
  if(error)return;
  document.querySelectorAll('[data-tt-sm-stage]').forEach(card=>{
   const id=card.dataset.ttSmStage,rows=(data||[]).filter(x=>x.stage_id===id);
   let panel=card.querySelector('.tt-sm-feedback-from-teacher');if(!panel){panel=document.createElement('div');panel.className='tt-stage-feedback tt-sm-feedback-from-teacher';card.appendChild(panel)}
   panel.innerHTML='<b>💬 Masukan Guru BK</b>'+(rows.length?rows.map(r=>'<article>'+esc(r.feedback)+(r.recommended_steps?.length?'<br><b>Saran langkah:</b><br>'+r.recommended_steps.map((x,i)=>(i+1)+'. '+esc(x)).join('<br>'):'')+'<br><small>'+new Date(r.created_at).toLocaleString('id-ID')+'</small></article>').join(''):'<p><small>Belum ada masukan untuk tahap ini.</small></p>');
  });
 }
 function addTeacherView(){
  const root=$('ttTeacher'),nav=root?.querySelector('.tt-sidebar-nav'),main=root?.querySelector('.tt-teacher-main');
  if(!root||!nav||!main||$('ttTeacherStageFeedbackView'))return;
  const btn=document.createElement('button');btn.className='tt-side-link';btn.type='button';btn.innerHTML='<span class="tt-side-icon">💬</span>Feedback Tiap Tahap';
  btn.addEventListener('click',()=>{root.querySelectorAll('.tt-teacher-view').forEach(v=>v.classList.add('tt-hidden'));$('ttTeacherStageFeedbackView').classList.remove('tt-hidden');nav.querySelectorAll('.tt-side-link').forEach(x=>x.classList.remove('active'));btn.classList.add('active');loadTeacherView()});
  nav.appendChild(btn);
  const view=document.createElement('section');view.className='tt-teacher-view tt-hidden';view.id='ttTeacherStageFeedbackView';
  view.innerHTML='<div class="tt-section-heading"><div><h1>Feedback Tiap Tahap</h1><p>Kirim apresiasi, arahan, dan langkah berikutnya pada masing-masing tahap Self-Management siswa.</p></div><button class="tt-contract-secondary" id="ttStageFeedbackRefresh" type="button">↻ Muat ulang</button></div><div id="ttStageFeedbackList" class="tt-contract-wrap">Memuat data...</div>';
  main.appendChild(view);$('ttStageFeedbackRefresh').addEventListener('click',loadTeacherView);
 }
 async function loadTeacherView(){
  const box=$('ttStageFeedbackList'),p=profile(),client=db();if(!box||!p?.id||!client)return;
  box.textContent='Memuat progres siswa...';
  const {data:rows,error}=await client.from('tt_self_management_stage_progress').select('student_id,stage_id,note,is_completed,updated_at').eq('teacher_id',p.id).order('updated_at',{ascending:false});
  if(error){box.textContent='Data belum dapat dimuat: '+error.message;return}
  if(!rows?.length){box.textContent='Belum ada progres tahap dari siswa.';return}
  const ids=[...new Set(rows.map(r=>r.student_id))];
  const [{data:students},{data:feedback}]=await Promise.all([
   client.from('profiles').select('id,full_name').in('id',ids),
   client.from('tt_self_management_stage_feedback').select('*').eq('teacher_id',p.id).order('created_at',{ascending:false})
  ]);
  const names=new Map((students||[]).map(s=>[s.id,s.full_name||'Siswa']));
  box.innerHTML=rows.map(r=>{
   const replies=(feedback||[]).filter(f=>f.student_id===r.student_id&&f.stage_id===r.stage_id);
   return '<article class="tt-contract-card"><h3>'+esc(names.get(r.student_id)||'Siswa')+' — '+esc(labels[r.stage_id]||r.stage_id)+'</h3><span class="tt-contract-status">'+(r.is_completed?'Selesai':'Dalam proses')+'</span><p style="white-space:pre-wrap;margin-top:10px"><b>Catatan siswa:</b><br>'+esc(r.note||'Belum ada catatan.')+'</p>'+(replies.map(f=>'<div class="tt-contract-feedback"><b>Feedback terkirim</b><p>'+esc(f.feedback)+'</p></div>').join(''))+'<form class="tt-stage-feedback tt-stage-feedback-form" data-student="'+esc(r.student_id)+'" data-stage="'+esc(r.stage_id)+'"><b>Kirim feedback tahap ini</b><textarea name="feedback" required maxlength="1800" placeholder="Apresiasi usaha siswa, tanggapi prosesnya, dan berikan arahan yang spesifik..."></textarea><textarea name="steps" placeholder="Saran langkah berikutnya (satu per baris)"></textarea><button type="submit">Kirim feedback kepada siswa</button><small role="status"></small></form></article>';
  }).join('');
  box.querySelectorAll('form').forEach(f=>f.addEventListener('submit',sendFeedback));
 }
 async function sendFeedback(e){
  e.preventDefault();const form=e.currentTarget,msg=form.querySelector('[role=status]'),p=profile(),client=db();
  const feedback=form.elements.feedback.value.trim(),steps=form.elements.steps.value.split(/\n+/).map(x=>x.trim()).filter(Boolean);
  if(!feedback)return;
  const {error}=await client.from('tt_self_management_stage_feedback').insert({student_id:form.dataset.student,teacher_id:p.id,stage_id:form.dataset.stage,feedback,recommended_steps:steps});
  if(error){msg.textContent='Belum terkirim: '+error.message;return}
  msg.textContent='Feedback berhasil dikirim.';form.reset();await loadTeacherView();
 }
 function boot(){style();addTeacherView();loadStudentFeedback()}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
 const obs=new MutationObserver(()=>{addTeacherView();if(document.querySelector('[data-tt-sm-stage]'))loadStudentFeedback()});
 obs.observe(document.body,{childList:true,subtree:true});
 window.ttRefreshStageFeedback=loadStudentFeedback;
})();
