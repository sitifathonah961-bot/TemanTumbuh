/* TemanTumbuh — Kontrak Diri & Feedback Guru BK
   Additive module: does not replace existing planner, chat, progress, or evaluation flows. */
(function(){
  const $ = (id)=>document.getElementById(id);
  const esc = (v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dateLabel = (v)=>v ? new Date(v+'T00:00:00').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'}) : 'Belum ditentukan';
  const styles = `
  .tt-contract-wrap{max-width:1050px;margin:0 auto;color:#243b53}
  .tt-contract-card{background:#fff;border:1px solid #dce7f1;border-radius:16px;padding:20px;margin:14px 0;box-shadow:0 5px 18px #193c5c0a}
  .tt-contract-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
  .tt-contract-field{display:grid;gap:6px;margin:10px 0}
  .tt-contract-field label{font-size:13px;font-weight:700;color:#36536f}
  .tt-contract-field input,.tt-contract-field textarea,.tt-contract-field select{width:100%;border:1px solid #cbd9e6;border-radius:9px;padding:11px 12px;font:inherit;color:#243b53;background:#fff}
  .tt-contract-field textarea{min-height:86px;resize:vertical}
  .tt-contract-primary{border:0;border-radius:10px;padding:11px 16px;background:#245f91;color:#fff;font-weight:700;cursor:pointer}
  .tt-contract-secondary{border:1px solid #cbd9e6;border-radius:10px;padding:10px 14px;background:#f5f8fb;color:#315b7d;font-weight:700;cursor:pointer}
  .tt-contract-muted{color:#71859a;font-size:13px;line-height:1.6}
  .tt-contract-status{display:inline-block;border-radius:20px;padding:4px 9px;background:#edf4fa;color:#315f85;font-size:11px;font-weight:700}
  .tt-contract-feedback{border-left:4px solid #3b82b5;background:#f2f7fb;padding:12px 14px;border-radius:8px;margin-top:10px}
  .tt-contract-item h3{font-size:17px;margin:0 0 7px;color:#254f75}
  .tt-contract-actions{white-space:pre-line;line-height:1.65}
  .tt-contract-error{color:#a33;font-size:13px;margin-top:8px}
  @media(max-width:640px){.tt-contract-grid{grid-template-columns:1fr}.tt-contract-card{padding:15px}}
  `;
  function addStyles(){if($('ttContractStyles'))return;const st=document.createElement('style');st.id='ttContractStyles';st.textContent=styles;document.head.appendChild(st);}
  function addStudentUI(){
    const root=$('ttStudentApp'),nav=root?.querySelector('.tt-student-side-nav');
    if(!root||!nav||$('ttStudentContractPage'))return;
    const btn=document.createElement('button');btn.className='tt-student-side-link';btn.type='button';btn.innerHTML='<span class="tt-student-side-icon">✍</span>Kontrak Diri';
    btn.addEventListener('click',()=>{if(typeof showPage==='function')showPage('ttStudentContractPage');nav.querySelectorAll('.tt-student-side-link').forEach(x=>x.classList.remove('active'));btn.classList.add('active');loadStudentContracts();});
    nav.appendChild(btn);
    const page=document.createElement('section');page.className='page';page.id='ttStudentContractPage';
    page.innerHTML=`<div class="page-title"><h2>Kontrak Diri</h2><p>Kenali tujuanmu, pilih langkah kecil, dan tinjau perkembangan bersama Guru BK.</p></div>
      <div class="tt-contract-wrap">
       <div class="tt-contract-card"><h3>Kenapa membuat kontrak diri?</h3><p class="tt-contract-muted">Kontrak diri adalah rencana belajar yang disusun olehmu sendiri. Kontrak ini bukan hukuman atau janji untuk selalu berhasil. Kamu boleh menyesuaikan langkah setelah berdiskusi dan mengevaluasi kemajuan.</p><p class="tt-contract-muted"><b>Landasan teori:</b> Self-Regulated Learning (Zimmerman, 2000) menempatkan penetapan tujuan, pelaksanaan strategi, dan refleksi sebagai siklus. Goal-Setting Theory (Locke & Latham, 2002) menekankan tujuan yang jelas dan feedback.</p></div>
       <form class="tt-contract-card" id="ttStudentContractForm">
        <h3>Buat kontrak diri belajar</h3>
        <div class="tt-contract-field"><label for="ttContractGoal">Tujuan yang ingin dicapai *</label><input id="ttContractGoal" required maxlength="220" placeholder="Contoh: menyelesaikan tugas tepat waktu"></div>
        <div class="tt-contract-field"><label for="ttContractReason">Mengapa tujuan ini penting?</label><textarea id="ttContractReason" maxlength="1200" placeholder="Tuliskan alasanmu..."></textarea></div>
        <div class="tt-contract-grid">
         <div class="tt-contract-field"><label for="ttContractStart">Mulai</label><input id="ttContractStart" type="date"></div>
         <div class="tt-contract-field"><label for="ttContractTarget">Tanggal peninjauan</label><input id="ttContractTarget" type="date"></div>
        </div>
        <div class="tt-contract-field"><label for="ttContractSteps">Langkah konkret (satu langkah per baris) *</label><textarea id="ttContractSteps" required placeholder="Membuat daftar tugas setiap sore&#10;Belajar 20 menit setelah istirahat&#10;Memeriksa kembali tugas sebelum dikumpulkan"></textarea><small class="tt-contract-muted">Gunakan langkah yang realistis dan bisa kamu kendalikan.</small></div>
        <div class="tt-contract-field"><label for="ttContractCommitment">Komitmen dengan kalimatmu sendiri</label><textarea id="ttContractCommitment" maxlength="800" placeholder="Saya akan mencoba..."></textarea></div>
        <button class="tt-contract-primary" type="submit">Kirim kontrak kepada Guru BK</button><p id="ttContractFormMessage" class="tt-contract-error" role="status"></p>
       </form>
       <div class="tt-contract-card"><h3>Kontrak dan masukan Guru BK</h3><div id="ttStudentContractList" class="tt-contract-muted">Memuat kontrak...</div></div>
      </div>`;
    root.appendChild(page);
    page.querySelector('form').addEventListener('submit',submitStudentContract);
  }
  async function submitStudentContract(e){
    e.preventDefault();const msg=$('ttContractFormMessage');msg.textContent='';
    const p=ttCurrentProfile;if(!ttSupabase||!p?.id||!p.teacher_id){msg.textContent='Akun siswa belum terhubung dengan Guru BK. Hubungi Guru BK atau coba muat ulang.';return;}
    const steps=$('ttContractSteps').value.split(/\n+/).map(x=>x.trim()).filter(Boolean);
    if(!steps.length){msg.textContent='Tuliskan minimal satu langkah konkret.';return;}
    const payload={student_id:p.id,teacher_id:p.teacher_id,title:'Kontrak Diri Belajar',goal:$('ttContractGoal').value.trim(),reason:$('ttContractReason').value.trim()||null,start_date:$('ttContractStart').value||null,target_date:$('ttContractTarget').value||null,commitment:$('ttContractCommitment').value.trim()||null,action_steps:steps,status:'submitted'};
    const {error}=await ttSupabase.from('tt_self_contracts').insert(payload);
    if(error){msg.textContent='Kontrak belum tersimpan: '+error.message;return;}
    e.target.reset();msg.className='tt-contract-muted';msg.textContent='Kontrak berhasil dikirim kepada Guru BK.';await loadStudentContracts();
  }
  async function loadStudentContracts(){
    const box=$('ttStudentContractList'),p=ttCurrentProfile;if(!box||!p?.id||!ttSupabase)return;
    box.textContent='Memuat kontrak...';
    const {data:contracts,error}=await ttSupabase.from('tt_self_contracts').select('*').eq('student_id',p.id).order('created_at',{ascending:false});
    if(error){box.textContent='Belum dapat memuat kontrak: '+error.message;return;}
    if(!contracts?.length){box.textContent='Belum ada kontrak diri. Isi formulir di atas untuk memulai.';return;}
    const ids=contracts.map(c=>c.id);
    const {data:feedback,error:feedbackError}=await ttSupabase.from('tt_self_management_feedback').select('*').in('contract_id',ids).order('created_at',{ascending:false});
    box.innerHTML=contracts.map(c=>{
      const replies=(feedback||[]).filter(f=>f.contract_id===c.id);
      return '<article class="tt-contract-card tt-contract-item"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><h3>'+esc(c.goal)+'</h3><span class="tt-contract-status">'+esc(c.status==='submitted'?'Menunggu masukan':c.status==='reviewed'?'Sudah ditinjau':c.status==='completed'?'Selesai':'Draf')+'</span></div><p class="tt-contract-muted">Periode: '+dateLabel(c.start_date)+' – '+dateLabel(c.target_date)+'</p><p><b>Alasan:</b> '+esc(c.reason||'—')+'</p><p><b>Langkah:</b></p><div class="tt-contract-actions">'+(Array.isArray(c.action_steps)?c.action_steps.map((x,i)=>(i+1)+'. '+esc(x)).join('\n'):'—')+'</div><p><b>Komitmen:</b> '+esc(c.commitment||'—')+'</p>'+(replies.map(f=>'<div class="tt-contract-feedback"><b>Masukan Guru BK</b><p>'+esc(f.feedback)+'</p>'+(Array.isArray(f.recommended_steps)&&f.recommended_steps.length?'<p><b>Saran langkah:</b></p><div class="tt-contract-actions">'+f.recommended_steps.map((x,i)=>(i+1)+'. '+esc(x)).join('\n')+'</div>':'')+'<small class="tt-contract-muted">Dikirim '+new Date(f.created_at).toLocaleString('id-ID')+'</small></div>').join('')||'<p class="tt-contract-muted">Belum ada feedback dari Guru BK.</p>')+'</article>';
    }).join('');
    if(feedbackError)box.insertAdjacentHTML('beforeend','<p class="tt-contract-error">Sebagian feedback belum dapat dimuat.</p>');
  }
  function addTeacherUI(){
    const root=$('ttTeacher'),nav=root?.querySelector('.tt-sidebar-nav'),main=root?.querySelector('.tt-teacher-main');
    if(!root||!nav||!main||$('ttTeacherViewContracts'))return;
    const btn=document.createElement('button');btn.className='tt-side-link';btn.type='button';btn.innerHTML='<span class="tt-side-icon">✍</span>Kontrak Diri Siswa';
    btn.addEventListener('click',()=>{root.querySelectorAll('.tt-teacher-view').forEach(v=>v.classList.add('tt-hidden'));$('ttTeacherViewContracts').classList.remove('tt-hidden');nav.querySelectorAll('.tt-side-link').forEach(x=>x.classList.remove('active'));btn.classList.add('active');loadTeacherContracts();});
    nav.appendChild(btn);
    const view=document.createElement('section');view.className='tt-teacher-view tt-hidden';view.id='ttTeacherViewContracts';
    view.innerHTML='<div class="tt-section-heading"><div><h1>Kontrak Diri Siswa</h1><p>Tinjau tujuan dan langkah siswa, lalu berikan feedback yang spesifik dan dapat dilakukan.</p></div><button class="tt-contract-secondary" type="button" id="ttTeacherContractRefresh">↻ Muat ulang</button></div><div id="ttTeacherContractList" class="tt-contract-wrap">Memuat kontrak...</div>';
    main.appendChild(view);$('ttTeacherContractRefresh').addEventListener('click',loadTeacherContracts);
  }
  async function loadTeacherContracts(){
    const box=$('ttTeacherContractList'),p=ttCurrentProfile;if(!box||!p?.id||!ttSupabase)return;
    box.textContent='Memuat kontrak siswa...';
    const {data:contracts,error}=await ttSupabase.from('tt_self_contracts').select('*').eq('teacher_id',p.id).order('created_at',{ascending:false});
    if(error){box.textContent='Belum dapat memuat kontrak: '+error.message;return;}
    if(!contracts?.length){box.textContent='Belum ada kontrak diri yang dikirim siswa.';return;}
    const studentIds=[...new Set(contracts.map(c=>c.student_id))];
    const [{data:students},{data:feedback}]=await Promise.all([
      ttSupabase.from('profiles').select('id,full_name').in('id',studentIds),
      ttSupabase.from('tt_self_management_feedback').select('*').in('contract_id',contracts.map(c=>c.id)).order('created_at',{ascending:false})
    ]);
    const names=new Map((students||[]).map(s=>[s.id,s.full_name]));
    box.innerHTML=contracts.map(c=>{
      const replies=(feedback||[]).filter(f=>f.contract_id===c.id);
      return '<article class="tt-contract-card tt-contract-item"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><h3>'+esc(names.get(c.student_id)||'Siswa')+' — '+esc(c.goal)+'</h3><span class="tt-contract-status">'+esc(c.status==='submitted'?'Menunggu feedback':c.status==='reviewed'?'Sudah ditinjau':c.status==='completed'?'Selesai':'Draf')+'</span></div><p class="tt-contract-muted">Periode: '+dateLabel(c.start_date)+' – '+dateLabel(c.target_date)+'</p><p><b>Alasan siswa:</b> '+esc(c.reason||'—')+'</p><p><b>Langkah yang direncanakan:</b></p><div class="tt-contract-actions">'+(Array.isArray(c.action_steps)?c.action_steps.map((x,i)=>(i+1)+'. '+esc(x)).join('\n'):'—')+'</div><p><b>Komitmen siswa:</b> '+esc(c.commitment||'—')+'</p>'+(replies.map(f=>'<div class="tt-contract-feedback"><b>Feedback sebelumnya</b><p>'+esc(f.feedback)+'</p></div>').join(''))+'<form class="tt-contract-feedback-form" data-contract="'+esc(c.id)+'" data-student="'+esc(c.student_id)+'"><div class="tt-contract-field"><label>Masukan untuk siswa</label><textarea name="feedback" required maxlength="1800" placeholder="Apresiasi spesifik, satu atau dua saran realistis, dan pertanyaan reflektif..."></textarea></div><div class="tt-contract-field"><label>Saran langkah berikutnya (satu per baris)</label><textarea name="steps" placeholder="Contoh: pilih satu tugas prioritas malam ini"></textarea></div><div class="tt-contract-field"><label>Tanggal tinjau berikutnya</label><input type="date" name="review"></div><button class="tt-contract-primary" type="submit">Kirim feedback ke siswa</button><p class="tt-contract-error" role="status"></p></form></article>';
    }).join('');
    box.querySelectorAll('.tt-contract-feedback-form').forEach(form=>form.addEventListener('submit',submitTeacherFeedback));
  }
  async function submitTeacherFeedback(e){
    e.preventDefault();const form=e.currentTarget,msg=form.querySelector('[role="status]'),p=ttCurrentProfile;
    const feedback=form.elements.feedback.value.trim(),steps=form.elements.steps.value.split(/\n+/).map(x=>x.trim()).filter(Boolean),contractId=form.dataset.contract,studentId=form.dataset.student;
    if(!feedback){msg.textContent='Tuliskan feedback terlebih dahulu.';return;}
    const {error}=await ttSupabase.from('tt_self_management_feedback').insert({contract_id:contractId,student_id:studentId,teacher_id:p.id,feedback,recommended_steps:steps,next_review_date:form.elements.review.value||null});
    if(error){msg.textContent='Feedback belum terkirim: '+error.message;return;}
    const {error:updateError}=await ttSupabase.from('tt_self_contracts').update({status:'reviewed'}).eq('id',contractId).eq('teacher_id',p.id);
    if(updateError){msg.textContent='Feedback terkirim, tetapi status tinjauan belum berubah: '+updateError.message;return;}
    await loadTeacherContracts();
  }
  function addTeacherStageProgressUI(){
    const root=$('ttTeacher'),nav=root?.querySelector('.tt-sidebar-nav'),main=root?.querySelector('.tt-teacher-main');
    if(!root||!nav||!main||$('ttTeacherStageProgressView'))return;
    const btn=document.createElement('button');btn.className='tt-side-link';btn.type='button';btn.innerHTML='<span class="tt-side-icon">🌱</span>Progres Self-Management';
    btn.addEventListener('click',()=>{root.querySelectorAll('.tt-teacher-view').forEach(v=>v.classList.add('tt-hidden'));$('ttTeacherStageProgressView').classList.remove('tt-hidden');nav.querySelectorAll('.tt-side-link').forEach(x=>x.classList.remove('active'));btn.classList.add('active');loadTeacherStageProgress();});
    nav.appendChild(btn);
    const view=document.createElement('section');view.className='tt-teacher-view tt-hidden';view.id='ttTeacherStageProgressView';
    view.innerHTML='<div class="tt-section-heading"><div><h1>Progres Self-Management</h1><p>Pantau lembar kerja dan tahap yang ditandai selesai oleh siswa bimbinganmu.</p></div><button class="tt-contract-secondary" type="button" id="ttTeacherStageRefresh">↻ Muat ulang</button></div><div id="ttTeacherStageProgressList" class="tt-contract-wrap">Memuat progres...</div>';
    main.appendChild(view);$('ttTeacherStageRefresh').addEventListener('click',loadTeacherStageProgress);
  }
  async function loadTeacherStageProgress(){
    const box=$('ttTeacherStageProgressList'),p=ttCurrentProfile;if(!box||!p?.id||!ttSupabase)return;
    box.textContent='Memuat progres siswa...';
    const {data:rows,error}=await ttSupabase.from('tt_self_management_stage_progress').select('student_id,stage_id,note,is_completed,updated_at').eq('teacher_id',p.id).order('updated_at',{ascending:false});
    if(error){box.textContent='Progres belum dapat dimuat: '+error.message;return;}
    if(!rows?.length){box.textContent='Belum ada lembar kerja atau progres tahap dari siswa.';return;}
    const ids=[...new Set(rows.map(r=>r.student_id))];
    const {data:students}=await ttSupabase.from('profiles').select('id,full_name').in('id',ids);
    const names=new Map((students||[]).map(s=>[s.id,s.full_name||'Siswa']));
    const labels={monitoring:'1. Self-monitoring',goal:'2. Goal setting & self-contract',planning:'3. Self-planning',implementation:'4. Self-control / implementation',evaluation:'5. Self-evaluation'};
    const grouped=new Map();rows.forEach(r=>{if(!grouped.has(r.student_id))grouped.set(r.student_id,[]);grouped.get(r.student_id).push(r)});
    box.innerHTML=[...grouped.entries()].map(([student,items])=>'<article class="tt-contract-card"><h3>'+esc(names.get(student)||'Siswa')+'</h3>'+items.map(r=>'<div class="tt-contract-feedback"><b>'+esc(labels[r.stage_id]||r.stage_id)+'</b> <span class="tt-contract-status">'+(r.is_completed?'Selesai':'Dalam proses')+'</span><p style="white-space:pre-wrap">'+esc(r.note||'Belum ada catatan.')+'</p><small class="tt-contract-muted">Pembaruan: '+new Date(r.updated_at).toLocaleString('id-ID')+'</small></div>').join('')+'</article>').join('');
  }
  function boot(){addStyles();addStudentUI();addTeacherUI();addTeacherStageProgressUI();}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
  const observer=new MutationObserver(()=>{if(!$('ttStudentContractPage')||!$('ttTeacherViewContracts'))boot();});
  observer.observe(document.body,{childList:true,subtree:true});
  window.ttLoadStudentContracts=loadStudentContracts;window.ttLoadTeacherContracts=loadTeacherContracts;
})();