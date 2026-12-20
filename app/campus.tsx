'use client';
import {useEffect,useRef,useState,ReactNode} from 'react';
import {BookOpen,Users,ClipboardCheck,ChartNoAxesCombined,Settings,Plus,ArrowRight,Copy,Upload,Download,LogOut,Check,Clock,ShieldCheck,ChevronRight,GraduationCap,RefreshCw,FileText} from 'lucide-react';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {toast} from 'sonner';
import {Toaster} from '@/components/ui/sonner';
import MathContent from '@/app/shared/MathContent';
import CampusGradeDetails from '@/app/shared/CampusGradeDetails';
import TrialGrade from '@/app/shared/TrialGrade';
import {csvCell} from '@/lib/csv';
type Row=Record<string,any>;
type State={user:Row;courses:Row[];classes:Row[];assignments:Row[];submissions:Row[];members:Row[];requests:Row[];aiConfigured?:boolean;aiImages?:boolean;aiProvider?:string;localMode?:boolean};
const date=(v:number)=>new Date(v).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const role=(r:string)=>r==='admin'?'平台管理员':r==='teacher'?'教师':'学生';
const category=(s:Row,max:number)=>{const n=s.status==='approved'?s.score:s.ai_score;return n==null?'尚未分类':n===max?'全对':n===0?'全错':'部分正确'};
const status=(s:string)=>({pending:'待审核',active:'已加入',rejected:'未通过',graded:'AI已批改待审核',returned:'待订正',approved:'已批改'}[s]||s);
const fileURL=(id:string)=>'/api/campus/files?id='+encodeURIComponent(id);
async function api(url:string,body?:unknown){
 const r=await fetch(url,{credentials:'same-origin',cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const data:any=await r.json().catch(()=>null);
 if(!data)throw Error('服务暂时没有响应，请刷新页面确认结果后再试');
 if(!r.ok)throw Object.assign(Error(data.error||'请求失败'),{requiresDevice:data.requiresDevice===true});
 return data
}
function Field({label,children}: {label:string;children:ReactNode}){return <label className="cm-field"><span>{label}</span>{children}</label>}
function Empty({title,body}:{title:string;body:string}){return <div className="cm-empty"><BookOpen size={30}/><h3>{title}</h3><p>{body}</p></div>}
function Button({children,...props}:React.ButtonHTMLAttributes<HTMLButtonElement>){return <button {...props} className={'cm-button '+(props.className||'')}>{children}</button>}
function Tag({value}:{value:string}){return <span className={'cm-tag cm-'+value}>{status(value)}</span>}
function Form({children,onSubmit,busy,label='保存',busyLabel='处理中…'}:{children:ReactNode;onSubmit:(f:FormData)=>Promise<void>;busy:boolean;label?:string;busyLabel?:string}){
 return <form className="cm-form" aria-busy={busy} onSubmit={e=>{e.preventDefault();if(!busy)void onSubmit(new FormData(e.currentTarget))}}>
  {children}
  <Button className="accent" disabled={busy} type="submit"><span role="status">{busy?busyLabel:label}</span></Button>
 </form>
}
function Recovery({code,onClose}:{code:string;onClose:()=>void}){return <div className="cm-recovery"><ShieldCheck size={32}/><h2>保存你的账号恢复码</h2><p>忘记密码时可用它重设密码。恢复码只显示这一次，请保存在你自己的安全位置，不要发给他人。</p><code>{code}</code><Button onClick={()=>{const blob=new Blob([`MathFlow 账号恢复码\n${code}\n请保密保存。使用后需保存新恢复码。`],{type:'text/plain'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='MathFlow-恢复码.txt';a.click();URL.revokeObjectURL(a.href)}}><Download size={16}/>下载恢复码</Button><Button className="accent" onClick={onClose}>我已保存，继续</Button></div>}
export default function Campus({initialView='courses',initialCourseId='',initialPortal='student'}:{initialView?:string;initialCourseId?:string;initialPortal?:string}){
 const [data,setData]=useState<State|null>(null),[loading,setLoading]=useState(true),[fatal,setFatal]=useState(''),[busy,setBusy]=useState(false),[auth,setAuth]=useState('login'),[recovery,setRecovery]=useState('');
 const [portal,setPortal]=useState(initialPortal),[rosterText,setRosterText]=useState(''),[rosterRows,setRosterRows]=useState<Row[]>([]);
 const [gradeFilter,setGradeFilter]=useState('all');
 const [deviceChallenge,setDeviceChallenge]=useState(false);
 useEffect(()=>setDeviceChallenge(false),[portal,auth]);
 const [view,setView]=useState(initialView),[courseId,setCourseId]=useState(initialCourseId),[classId,setClassId]=useState(''),[modal,setModal]=useState(''),[selected,setSelected]=useState<Row|null>(null),[files,setFiles]=useState<string[]>([]),[history,setHistory]=useState<Row[]>([]),[search,setSearch]=useState('');
 const [editing,setEditing]=useState(false),[activity,setActivity]=useState(''),[draftVersion,setDraftVersion]=useState(0);
 const currentAccount=useRef<string | null>(null),requestId=useRef(0),feedbackRef=useRef<HTMLDivElement>(null);
 async function reload(){
  const id=++requestId.current;
  try{
   const a=await api('/api/account');
   if(id!==requestId.current)return;
   if(currentAccount.current && currentAccount.current!==a.user?.id)clearWorkspace();
   currentAccount.current=a.user?.id||null;
   if(a.user?.must_change_password){setData({user:a.user,courses:[],classes:[],assignments:[],submissions:[],members:[],requests:[]});setFatal('');return}
   if(!a.user){setData(null);setFatal('');return}
   const fresh=await api('/api/campus');
   if(id!==requestId.current)return;
   if(fresh.user.id!==currentAccount.current){clearWorkspace();currentAccount.current=fresh.user.id}
   setData(fresh);setFatal('');return fresh
  }catch(e){if(id===requestId.current)setFatal((e as Error).message)}finally{if(id===requestId.current)setLoading(false)}
 }
 useEffect(()=>{void reload()},[]);
 useEffect(()=>{
  if(busy||!data?.user.id)return;
  const timer=setInterval(()=>{if(document.visibilityState==='visible')void reload()},15000);
  return ()=>clearInterval(timer)
 },[busy,data?.user.id]);
 async function work(fn:()=>Promise<void>){if(busy)return;setBusy(true);try{await fn()}catch(e){toast.error((e as Error).message)}finally{setBusy(false)}}
 async function mutate(b:Row,close=true){const result=await api('/api/campus',b);if(result.warning)toast.warning(result.warning);await reload();if(close)setModal('');toast.success('已保存')}
 function clearWorkspace(){
  currentAccount.current=null;setEditing(false);setDraftVersion(0);setActivity('');
  setRecovery('');
  setData(null);setCourseId('');setClassId('');setView(initialView);setAuth('login');setSelected(null);setModal('');
  setHistory([]);setFiles([]);setSearch('');setRosterRows([]);setRosterText('');setGradeFilter('all');setFatal('')
 }
 const logout=()=>work(async()=>{
  await api('/api/account',{action:'logout'});
  requestId.current++;clearWorkspace()
 });
 async function regrade(s:Row){await work(async()=>{
  setActivity('grading');
  try{
   await api('/api/campus/ai',{submissionId:s.id});
   const fresh=await reload();
   const updated=fresh?.submissions.find((item:Row)=>item.id===s.id);
   if(teacher&&updated)setSelected(updated);
   if(!fresh)setModal('');
   toast.success('AI 批改已更新，最终成绩由教师确认')
  }finally{setActivity('')}
 })}
 async function publish(f:FormData){await work(async()=>{
  const target=String(f.get('classId'));
  const result=await api('/api/campus',{action:'createAssignment',...Object.fromEntries(f),maxScore:Number(f.get('maxScore')),weight:Number(f.get('weight')),allowLate:f.get('allowLate')==='on'});
  const fresh=await reload();
  setClassId(target);setCourseId(classes.find(c=>c.id===target)?.course_id||'');setView('assignments');
  const assignment=fresh?.assignments.find((a:Row)=>a.id===result.assignmentId);
  if(assignment)openAssignment(assignment);else setModal('');
  if(result.warning)toast.warning(result.warning);else toast.success('作业已发布，学生可在班级中查看')
 })}
 async function submitAnswer(f:FormData){await work(async()=>{
  if(!selected)return;
  const answer=String(f.get('answer')||'').trim();
  if(!answer&&!files.length)throw Error('请先填写解答或上传作业照片');
  setActivity('submitting');
  try{
   const result=await api('/api/campus',{action:'submit',assignmentId:selected.id,answer,files,version:draftVersion});
   const fresh=await reload();
   const latest=fresh?.submissions.find((s:Row)=>s.assignment_id===selected.id);
   setEditing(false);setHistory([]);
   if(latest)requestAnimationFrame(()=>feedbackRef.current?.scrollIntoView({block:'start'}));
   else setModal('');
   if(result.warning)toast.warning(result.warning);
   else toast.success(latest?.status==='graded'?'已提交，AI 批改建议已生成':'已提交，等待教师审核')
  }finally{setActivity('')}
 })}
 async function showRoster(c:Row){await work(async()=>{const r=await api('/api/campus?roster='+encodeURIComponent(c.id));setRosterRows(r.roster);setRosterText('');setSelected(c);setModal('roster')})}
 const teacher=!!data&&data.user.role!=='student',courses=data?.courses||[],classes=data?.classes||[];
 const scopedClasses=classes.filter(c=>!courseId||c.course_id===courseId),visibleClasses=scopedClasses.filter(c=>!classId||c.id===classId),classIDs=new Set(visibleClasses.map(c=>c.id));
 const assignments=(data?.assignments||[]).filter(a=>classIDs.has(a.class_id)),assignmentIDs=new Set(assignments.map(a=>a.id)),submissions=(data?.submissions||[]).filter(s=>assignmentIDs.has(s.assignment_id));
 const members=(data?.members||[]).filter(m=>classIDs.has(m.class_id)),pending=submissions.filter(s=>['pending','graded'].includes(s.status));
 const courseName=(cid:string)=>courses.find(c=>c.id===cid)?.title||'',className=(cid:string)=>classes.find(c=>c.id===cid)?.name||'';
 const findSubmission=(aid:string)=>data?.submissions.find(s=>s.assignment_id===aid);
 const studentWork=modal==='submit'&&selected?findSubmission(selected.id):undefined;
 const closed=!!selected&&nowLabel(selected.deadline)==='已截止'&&!selected.allow_late&&studentWork?.status!=='returned';
 const openAssignment=(a:Row)=>{setSelected(a);setDraftVersion(0);setFiles([]);setEditing(false);setHistory([]);setModal(teacher?'assignment':'submit')};
 const openReview=(s:Row)=>{setSelected(s);setHistory([]);setModal('grade')};
 const startEditing=(s:Row)=>{setFiles(s.files);setDraftVersion(s.version);setEditing(true);setHistory([])};
 async function uploadPages(assignment:string,chosen:File[]){
  if(files.length+chosen.length>10)throw Error('每份作业最多 10 张照片');
  if(chosen.some(file=>file.size>8*1024*1024))throw Error('每张照片不能超过 8 MB');
  setActivity('uploading');
  try{
   for(const file of chosen){
    const r=await fetch('/api/campus/files?assignment='+assignment,{method:'POST',body:file,headers:{'Content-Type':file.type}});
    const d:any=await r.json().catch(()=>null);
    if(!r.ok||!d?.id)throw Error(d?.error||'照片上传失败，请重试');
    setFiles(old=>[...old,d.id])
   }
  }finally{setActivity('')}
 }
 async function showHistory(sid:string){await work(async()=>{const d=await api('/api/campus?history='+encodeURIComponent(sid));setHistory(d.history.map((h:Row)=>({...h,snapshot:JSON.parse(h.snapshot)})))})}
 function gradeRows():Row[]{const list=teacher?members.filter(m=>m.status==='active'):[{user_id:data?.user.id,name:data?.user.name,number:data?.user.number,class_id:classId}];return list.map(m=>{const tasks=assignments.filter(a=>!m.class_id||a.class_id===m.class_id);const scores=tasks.map(a=>({a,s:submissions.find(s=>s.assignment_id===a.id&&s.student_id===m.user_id)}));const graded=scores.filter(({s})=>s?.status==='approved');const weight=graded.reduce((t,{a})=>t+a.weight,0);return {...m,tasks,scores,graded:graded.length,sum:graded.reduce((total,{s})=>total+Number(s!.score),0),sumMax:graded.reduce((total,{a})=>total+a.max_score,0),average:weight?graded.reduce((t,{a,s})=>t+(s!.score/a.max_score)*100*a.weight,0)/weight:null}})}
 function exportGrades(){const rows=gradeRows();const cell=csvCell;const values=[['班级','学号/工号','姓名','已批改','总作业数','累计总分（SUM）','已批改满分合计','已批改加权分（百分制）',...assignments.map(a=>a.title)],...rows.map(r=>[className(r.class_id),r.number,r.name,r.graded,r.tasks.length,r.sum,r.sumMax,r.average?.toFixed(2)||'',...assignments.map(a=>{const s=r.scores.find((x:Row)=>x.a.id===a.id)?.s;return s?.status==='approved'?`${s.score}/${a.max_score}`:s?status(s.status):'未提交'})])];const blob=new Blob(['\ufeff'+values.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='数研-平时作业成绩.csv';a.click();URL.revokeObjectURL(a.href)}
 const authSubmit=(f:FormData)=>work(async()=>{
  try{
   const r=await api('/api/account',{action:auth,portal,...Object.fromEntries(f),rememberDevice:f.has('rememberDevice')});
   setDeviceChallenge(false);
   if(r.recovery)setRecovery(r.recovery);
   if(auth==='recover')setAuth('login');
   await reload();
  }catch(error){
   if((error as {requiresDevice?:boolean}).requiresDevice){
    setDeviceChallenge(true);
    if(!f.has('deviceCode'))return;
   }
   throw error;
  }
 });
 if(loading)return <div className="campus cm-loading"><span className="cm-mark">∑</span><p>正在打开教学工作台…</p></div>;
 if(recovery)return <div className="campus cm-auth"><Recovery code={recovery} onClose={()=>setRecovery('')}/><Toaster richColors/></div>;
 if(data?.user.must_change_password)return <div className="campus cm-auth cm-first-login"><section className="cm-auth-card">
  <span className="cm-eyebrow">数研 · 首次登录</span><h2>设置你的登录密码</h2>
  <p>{data.user.name}，请再次输入初始密码并设置个人密码。下一步请保存账号恢复码，以便忘记密码时找回账号。</p>
  <Form busy={busy} label="修改密码并获取恢复码" onSubmit={f=>work(async()=>{
   const password=f.get('password');
   if(password!==f.get('confirm'))throw Error('两次输入的新密码不一致，请重新确认');
   const r=await api('/api/account',{action:'changePassword',currentPassword:f.get('currentPassword'),password});
   setRecovery(r.recovery);await reload()
  })}>
   <Field label="初始密码"><input required name="currentPassword" type="password" autoComplete="current-password" minLength={6} maxLength={128}/></Field>
   <Field label="新密码（12–128 位，不能使用学号）"><input required name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password"/></Field>
   <Field label="确认新密码"><input required name="confirm" type="password" minLength={12} maxLength={128} autoComplete="new-password"/></Field>
  </Form>
  <div className="cm-auth-links"><button disabled={busy} onClick={logout}>退出并切换账号</button></div>
 </section><Toaster richColors/></div>;
 if(!data)return <div className="campus cm-auth"><div className="cm-auth-story"><div className="cm-logo"><span className="cm-mark">∑</span>数研 <small>MathFlow</small></div><span className="cm-eyebrow">数学教学 · 共享课堂</span><h1>让每一步思考，<br/>都有回响。</h1><p>从发布作业到提交、订正与反馈，<br/>把教师和学生连接在同一间课堂。</p><div className="cm-path"><span><BookOpen/>课程与班级</span><i/><span><Upload/>拍照提交</span><i/><span><ClipboardCheck/>批改与反馈</span></div><div className="cm-auth-note"><ShieldCheck size={19}/><span>独立账号登录 · 作业按班级管理 · 学生成绩仅本人和任课老师可见</span></div></div>
  <div className="cm-auth-panel"><div className="cm-auth-card">
   <span className="cm-eyebrow">WELCOME TO MATHFLOW</span>
   <div className="cm-portals" role="group" aria-label="登录入口">
    {['student','teacher'].map(key=><Button key={key} disabled={busy} aria-pressed={portal===key} className={portal===key?'accent':''} onClick={()=>{setPortal(key);setAuth('login')}}>{key==='student'?'学生版':'教师版'}</Button>)}
   </div>
   <h2>{auth==='register'?'申请教师账号':auth==='recover'?'找回你的账号':'欢迎回到课堂'}</h2>
   <p>{auth==='register'?'填写教师资料提交注册，管理员核验通过后可管理班级。':auth==='recover'?'使用最近一次保存的恢复码设置新密码。':portal==='student'?'使用学号和密码登录。首次登录请使用老师告知的初始密码。':'使用教师账号登录。申请新账号后需等待管理员审核。'}</p>
   {fatal&&<div role="alert" className="cm-alert">{fatal}</div>}
   <Form key={portal+auth} busy={busy} onSubmit={authSubmit} label={auth==='register'?'创建账号':auth==='recover'?'重设密码':'登录工作台'}>
    <Field label={portal==='student'?'学号':'教师账号'}>
     <input required name="username" autoComplete="username" minLength={portal==='student'?6:auth==='register'?4:3} maxLength={40} inputMode={portal==='student'?'numeric':'text'} autoCapitalize="none" spellCheck={false} onChange={()=>setDeviceChallenge(false)} placeholder={portal==='student'?'请输入完整学号':auth==='register'?'4–40 位，需包含非数字字符':'请输入教师账号'}/>
    </Field>
    {auth==='register'&&<div className="cm-form-row"><Field label="真实姓名"><input required name="name" maxLength={60} autoComplete="name"/></Field><Field label="工号"><input required name="number" maxLength={40}/></Field></div>}
    {auth==='recover'&&<Field label="账号恢复码"><input required name="recovery" minLength={64} maxLength={64} autoComplete="off"/></Field>}
    <Field label={auth==='recover'?'新密码':'密码'}>
     <input required name="password" type="password" minLength={auth==='login'?6:12} maxLength={128} autoComplete={auth==='login'?'current-password':'new-password'} placeholder={auth==='login'?'请输入密码':'至少 12 位'}/>
    </Field>
    {deviceChallenge&&portal==='teacher'&&auth==='login'&&<>
     <Field label="新浏览器验证"><input required autoFocus name="deviceCode" type="password" autoComplete="one-time-code" placeholder="请输入 24 位设备验证码"/></Field>
     <p className="cm-help">请输入设置账号时单独保存的设备验证码。请勿在公用电脑上记住设备。</p>
     <label><input type="checkbox" name="rememberDevice"/> 这是我的私人设备，记住 90 天</label>
    </>}
   </Form>
   <div className="cm-auth-links">
    {portal==='teacher'&&auth==='login'&&<button disabled={busy} onClick={()=>setAuth('register')}>申请教师账号</button>}
    {auth==='login'?<button disabled={busy} onClick={()=>setAuth('recover')}>忘记密码</button>:<button disabled={busy} onClick={()=>setAuth('login')}>返回登录</button>}
   </div>
   {portal==='teacher'&&auth==='login'&&<details className="cm-owner">
    <summary>网站所有者入口</summary>
    <p>网站所有者使用原 ChatGPT 身份启用平台管理员，师生无需使用此入口。</p>
    <a href="/signin-with-chatgpt?return_to=%2Fteacher" target="_top">验证网站所有者身份</a>
    <Button disabled={busy} onClick={()=>work(async()=>{await api('/api/account',{action:'owner'});await reload()})}>已验证，进入管理</Button>
    <Button disabled={busy} onClick={()=>work(async()=>{await api('/api/account',{action:'legacy'});await reload()})}>接续已迁移的原账号与课程</Button>
   </details>}
  </div><small className="cm-auth-footer">数研 MathFlow · 让教学更专注</small></div>
  <Toaster richColors/>
 </div>;
 const joined=members.filter(m=>m.status==='pending');
 const headings:Record<string,string>={courses:'我的课程',classes:teacher?'班级管理':'我的班级',assignments:teacher?'作业管理':'我的作业',review:'批改工作台',grades:'平时成绩',settings:'账号设置',admin:'教师审核'};
 const activeTitle=headings[view];
 const nav=[['courses',BookOpen,'我的课程'],['classes',Users,teacher?'班级管理':'我的班级'],['assignments',FileText,teacher?'作业管理':'我的作业'],...(teacher?[['review',ClipboardCheck,'批改工作台']]:[]),['grades',ChartNoAxesCombined,'平时成绩'],['settings',Settings,'账号设置'],...(data.user.role==='admin'?[['admin',ShieldCheck,'教师审核']]:[])] as const;
 return <div className="campus cm-shell"><aside className="cm-sidebar"><a href="/" className="cm-logo"><span className="cm-mark">∑</span>数研 <small>MathFlow</small></a><div className="cm-space"><GraduationCap size={18}/><span>数学教学工作台</span></div><span className="cm-nav-caption">教学空间</span><nav>{nav.map(([key,Icon,label])=><button key={String(key)} onClick={()=>{setView(String(key));setSearch('')}} className={view===key?'active':''}><Icon size={19}/><span>{String(label)}</span>{key==='classes'&&teacher&&joined.length>0&&<b>{joined.length}</b>}{key==='review'&&pending.length>0&&<b>{pending.length}</b>}{key==='admin'&&data.requests.length>0&&<b>{data.requests.length}</b>}</button>)}</nav><div className="cm-sidebar-note"><span>每一步，都算数。</span><p>提交 → 批改 → 订正<br/>让学习形成完整的反馈循环。</p></div><div className="cm-profile"><span className="cm-avatar">{data.user.name.slice(0,1)}</span><div><strong>{data.user.name}</strong><small>{role(data.user.role)}</small></div><button title="退出账号" aria-label="退出账号" disabled={busy} onClick={logout}><LogOut size={17}/></button></div></aside><div className="cm-main"><header className="cm-topbar"><span>教学空间 <ChevronRight size={14}/> <strong>{activeTitle}</strong></span><div><span className="cm-live"><i/>{data.localMode?'本地同步':'云端同步'}</span><Button className="icon" aria-label="刷新数据" onClick={()=>work(reload)} disabled={busy}><RefreshCw size={17}/></Button></div></header><main className="cm-content"><div className="cm-heading"><div><span className="cm-eyebrow">{teacher?'TEACHING WORKSPACE':'LEARNING WORKSPACE'}</span><h1>{activeTitle}<span> ·</span></h1><p>{view==='courses'?`${data.user.name}，欢迎回来。`:view==='grades'?'仅统计教师已确认的分数。':view==='classes'?(teacher?'核对学生名单、审核入班申请，或直接发布作业。':'已加入的班级可以直接查看作业。其他班级请凭邀请码申请加入。'):''}</p></div>{view==='courses'&&<Button className="accent" onClick={()=>setModal(teacher?'class':'join')}><Plus size={17}/>{teacher?'创建班级':'加入班级'}</Button>}{view==='classes'&&<div className="cm-actions"><Button className={classes.length?'':'accent'} onClick={()=>setModal(teacher?'class':'join')}><Plus size={17}/>{teacher?'新建教学班':'加入班级'}</Button>{teacher&&<TrialGrade/>}{!!classes.length&&<Button className="accent" onClick={()=>teacher?setModal('newAssignment'):setView('assignments')}><FileText size={17}/>{teacher?'发布作业':'我的作业'}</Button>}</div>}{view==='assignments'&&teacher&&<div className="cm-actions"><TrialGrade/><Button className="accent" disabled={!classes.length} onClick={()=>setModal('newAssignment')}><Plus size={17}/>发布作业</Button></div>}{view==='grades'&&<Button onClick={exportGrades}><Download size={17}/>导出成绩</Button>}</div>{teacher&&joined.length>0&&<div className="cm-alert" role="status"><strong>{joined.length} 位学生申请加入班级</strong><Button onClick={()=>setView('classes')}>查看并审核</Button></div>}{fatal&&<div role="alert" className="cm-alert">{fatal} <button onClick={()=>void reload()}>重试</button></div>}
 {['classes','assignments','review','grades'].includes(view)&&<div className="cm-filters"><select aria-label="筛选课程" value={courseId} onChange={e=>{setCourseId(e.target.value);setClassId('')}}><option value="">全部课程</option>{courses.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select><select aria-label="筛选班级" value={classId} onChange={e=>setClassId(e.target.value)}><option value="">全部班级</option>{scopedClasses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><span>{visibleClasses.length} 个班级</span></div>}
 {view==='courses'&&<><div className="cm-stats">{[[courses.length,'我的课程',BookOpen],[classes.length,'教学班级',Users],[data.assignments.length,'发布的作业',FileText],[teacher?data.submissions.filter(s=>['pending','graded'].includes(s.status)).length:data.submissions.filter(s=>s.status==='returned').length,teacher?'待批改提交':'待订正作业',ClipboardCheck]].map(([n,label,Icon]:any)=><div key={label}><span>{label}<Icon size={19}/></span><strong>{n}<small>份 / 个</small></strong><p>{label==='待批改提交'?'等待你的反馈':'真实教学数据，实时同步'}</p></div>)}</div><div className="cm-section-heading"><h2>课程空间 <small>{courses.length}</small></h2><span>从这里进入你的课堂</span></div>{!courses.length?<Empty title={teacher?'创建第一个班级':'还没有加入课程'} body={teacher?'直接创建班级，导入学生名单并分享邀请码。':'向老师索取班级码，申请通过后即可看到课程与作业。'}/>:<div className="cm-course-grid">{courses.map((c,i)=><button className="cm-course-card" key={c.id} onClick={()=>{setCourseId(c.id);setClassId('');setView('assignments')}}><div className={'cm-course-cover tint-'+i%3}><span>{['∫','∑','∞'][i%3]}</span><small>{c.term}</small><BookOpen size={25}/></div><div className="cm-course-info"><h3>{c.title}</h3><p>{c.description||'在这里记录每一次思考与进步。'}</p><footer><span><Users size={14}/>{classes.filter(x=>x.course_id===c.id).length} 个教学班</span><ArrowRight size={17}/></footer></div></button>)}</div>}<div className="cm-callout"><span className="cm-callout-icon"><ClipboardCheck size={23}/></span><div><h3>让反馈落实到每一道题</h3><p>照片提交、逐行AI反馈、订正问答与成绩汇总已连接。AI建议由教师核对定稿；未配置模型时支持人工批改。</p></div></div></>}
 {view==='classes'&&<><div className="cm-class-grid">{visibleClasses.map(c=><section className="cm-card" key={c.id}><div className="cm-card-heading"><span className="cm-tile"><Users size={22}/></span><div><h3>{c.name}</h3><p>{courseName(c.course_id)}</p></div>{!teacher&&<Tag value={c.membership}/>}</div>{teacher&&<><Button onClick={()=>showRoster(c)} disabled={busy}>导入 / 查看学生名单</Button><div className="cm-invite"><span>班级邀请码</span><strong>{c.code}</strong><button aria-label="复制班级码" onClick={()=>work(async()=>{await navigator.clipboard.writeText(c.code);toast.success('班级码已复制')})}><Copy size={17}/></button></div><div className="cm-row"><span>{members.filter(m=>m.class_id===c.id&&m.status==='active').length} 位学生 · {c.open?'开放申请':'已关闭加入'}</span><Button onClick={()=>work(()=>mutate({action:'classSettings',classId:c.id,open:!c.open},false))} disabled={busy}>{c.open?'暂停加入':'开放加入'}</Button></div><button className="cm-link" disabled={busy} onClick={()=>work(()=>mutate({action:'classSettings',classId:c.id,open:!!c.open,rotate:true},false))}>重新生成班级码</button></>}<Button className="wide" onClick={()=>{setClassId(c.id);setCourseId(c.course_id);setView('assignments')}}>查看班级作业<ArrowRight size={16}/></Button></section>)}</div>{!visibleClasses.length&&<Empty title="还没有教学班" body={teacher?'创建班级后，即可邀请学生并为该班发布作业。':'点击“加入班级”，输入老师提供的邀请码。'}/>} {teacher&&<section className="cm-card"><div className="cm-section-heading"><h2>班级成员与加入申请</h2><input aria-label="搜索成员" placeholder="搜索姓名 / 学号" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="cm-table-wrap"><table><thead><tr><th>学生</th><th>学号</th><th>班级</th><th>状态</th><th>操作</th></tr></thead><tbody>{members.filter(m=>(m.name+' '+m.number).includes(search)).map(m=><tr key={m.id}><td>{m.name}</td><td>{m.number}</td><td>{className(m.class_id)}</td><td><Tag value={m.status}/></td><td>{m.status==='pending'?<div className="cm-row"><Button disabled={busy} onClick={()=>work(()=>mutate({action:'enrollment',enrollmentId:m.id,approve:true},false))}>通过</Button><Button disabled={busy} onClick={()=>work(()=>mutate({action:'enrollment',enrollmentId:m.id,approve:false},false))}>拒绝</Button></div>:<Button onClick={()=>{setSelected(m);setModal('studentDetails')}}>查看详情</Button>}</td></tr>)}</tbody></table>{!members.length&&<p className="cm-help">学生申请后会显示在这里，请核对姓名、学号后审核。</p>}</div></section>}</>}
 {view==='assignments'&&<section className="cm-card cm-flush"><div className="cm-section-heading"><h2>全部作业 <small>{assignments.length}</small></h2><span>按发布时间排序</span></div>{assignments.map(a=>{const s=findSubmission(a.id),subs=submissions.filter(s=>s.assignment_id===a.id);return <button className="cm-assignment" key={a.id} onClick={()=>openAssignment(a)}><span className="cm-tile"><FileText size={23}/></span><div><h3>{a.title}</h3><p>{className(a.class_id)}<i>·</i>截止 {date(a.deadline)}<i>·</i>{a.max_score} 分 / 权重 {a.weight}</p><small>{teacher?`${subs.length} 份提交 · ${subs.filter(s=>['pending','graded'].includes(s.status)).length} 份待批改`:s?.status==='approved'?`得分 ${s.score} / ${a.max_score}`:s?`第 ${s.version} 次提交`:'尚未提交'}</small></div><Tag value={teacher?nowLabel(a.deadline):s?.status||nowLabel(a.deadline)}/><ChevronRight size={18}/></button>})}{!assignments.length&&<Empty title="暂无作业" body={teacher?'选择教学班，发布第一份数学作业。':'老师发布作业后，已加入班级的作业会显示在这里。'}/>}</section>}
 {view==='review'&&<section className="cm-card"><div className="cm-section-heading"><h2>学生提交</h2><select aria-label="筛选正确程度" value={gradeFilter} onChange={e=>setGradeFilter(e.target.value)}>{["all","全对","部分正确","全错","尚未分类"].map(v=><option key={v} value={v}>{v==='all'?'全部分类':v}</option>)}</select><span>{pending.length} 份等待批改</span></div><div className="cm-table-wrap"><table><thead><tr><th>学生 / 学号</th><th>作业</th><th>提交时间</th><th>状态</th><th>得分</th><th>操作</th></tr></thead><tbody>{[...submissions].filter(s=>gradeFilter==='all'||category(s,assignments.find(a=>a.id===s.assignment_id)?.max_score||100)===gradeFilter).sort((a,b)=>Number(['pending','graded'].includes(b.status))-Number(['pending','graded'].includes(a.status))).map(s=><tr key={s.id}><td><strong>{s.name}</strong><small>{s.number}</small></td><td>{assignments.find(a=>a.id===s.assignment_id)?.title}</td><td>{date(s.submitted)}<small>第 {s.version} 次提交</small></td><td><Tag value={s.status}/></td><td>{s.status==='approved'?s.score:s.ai_score!=null?'建议 '+s.ai_score:'—'}<small>{category(s,assignments.find(a=>a.id===s.assignment_id)?.max_score||100)}</small></td><td><Button onClick={()=>openReview(s)}>{s.status==='graded'?'审核 AI 建议':s.status==='pending'?'开始批改':'查看 / 调整'}</Button></td></tr>)}</tbody></table></div>{!submissions.length&&<Empty title="等待第一份提交" body="学生上传作业后，照片和解答会出现在这里。"/>}</section>}
 {view==='grades'&&<section className="cm-card"><div className="cm-section-heading"><h2>平时作业成绩册</h2><span>百分制 · 按作业权重计算</span></div><p className="cm-help">加权分 = Σ（得分 ÷ 满分 × 100 × 权重）÷ 已批改作业权重之和。累计总分 SUM = 历次已批改作业得分直接相加。仅统计“已批改”的最终分数；未提交、待批改和待订正不计入分母，因此当前为阶段成绩。</p><div className="cm-table-wrap"><table><thead><tr><th>学生</th><th>班级</th><th>批改进度</th><th>累计总分 SUM</th><th>加权分</th>{assignments.map(a=><th key={a.id}>{a.title}<small>满分 {a.max_score} · 权重 {a.weight}</small></th>)}</tr></thead><tbody>{gradeRows().map((r,i)=><tr key={i}><td><strong>{r.name}</strong><small>{r.number}</small></td><td>{className(r.class_id)||'全部已加入班级'}</td><td>{r.graded} / {r.tasks.length}</td><td><strong className="cm-score">{r.sum}</strong><small>已批改满分合计 {r.sumMax}</small></td><td><strong className="cm-score">{r.average?.toFixed(1)??'—'}</strong></td>{assignments.map(a=>{const entry=r.scores.find((x:Row)=>x.a.id===a.id);return <td key={a.id}>{!entry?'—':entry.s?.status==='approved'?`${entry.s.score} / ${a.max_score}`:entry.s?status(entry.s.status):'未提交'}</td>})}</tr>)}</tbody></table></div></section>}
 {view==='settings'&&<div className="cm-settings"><section className="cm-card"><div className="cm-section-heading"><h2>个人资料</h2><Button disabled={busy} onClick={logout}><LogOut size={16}/>退出账号</Button></div><p className="cm-help">老师会根据姓名与学号核对入班申请。登录账号：{data.user.username}</p><Form busy={busy} onSubmit={f=>work(()=>mutate({action:'profile',...Object.fromEntries(f)},false))}><Field label="姓名"><input name="name" required maxLength={60} readOnly={data.user.role==='student'} defaultValue={data.user.name}/></Field><Field label="学号 / 工号"><input name="number" required maxLength={40} readOnly={data.user.role==='student'} defaultValue={data.user.number}/></Field></Form></section><section className="cm-card"><ShieldCheck className="cm-purple" size={28}/><h2>教学身份</h2><p className="cm-help">当前身份：{role(data.user.role)}。教师身份审核通过后，可以创建课程和班级、发布作业与查看任课班级成绩。</p>{data.user.role==='student'&&<Button className="accent" disabled={busy||data.user.teacher_request==='pending'} onClick={()=>work(()=>mutate({action:'requestTeacher'},false))}>{data.user.teacher_request==='pending'?'教师申请审核中':'申请教师身份'}</Button>}<hr/><h3>修改密码</h3><Form busy={busy} label="更新密码" onSubmit={f=>work(async()=>{const r=await api('/api/account',{action:'changePassword',...Object.fromEntries(f)});setRecovery(r.recovery);await reload()})}><Field label="当前密码"><input required type="password" name="currentPassword" autoComplete="current-password"/></Field><Field label="新密码（至少12位）"><input required type="password" name="password" minLength={12} autoComplete="new-password"/></Field></Form><hr/><h3>AI 批改状态</h3><p className="cm-help">{data.aiConfigured?`${data.aiProvider==='deepseek'?'DeepSeek':'OpenAI'} 已配置，可生成参考解答、批改文字作业及订正问答。${data.aiImages?'支持作业照片，图片批改建议分由教师审核定稿。':'当前模型不支持照片，请更换支持图片的模型。'}`:'尚未配置服务端API密钥或模型。照片正常保存，教师可手动批改；配置后可重新AI批改。'}</p></section></div>}
 {view==='admin'&&<section className="cm-card"><h2>教师身份申请</h2><p className="cm-help">请先线下核实申请人的学院教师身份，再开放课程管理权限。</p>{data.requests.map(r=><div className="cm-request" key={r.id}><div><h3>{r.name}</h3><p>工号 {r.number} · 账号 {r.username}</p></div><Button disabled={busy} onClick={()=>work(()=>mutate({action:'approveTeacher',userId:r.id,approve:true},false))}>通过申请</Button><Button disabled={busy} onClick={()=>work(()=>mutate({action:'approveTeacher',userId:r.id,approve:false},false))}>拒绝</Button></div>)}{!data.requests.length&&<Empty title="没有待审核申请" body="教师注册独立账号并申请后，会出现在这里。"/>}</section>}
 <footer className="cm-footer">数研 MathFlow <span>课程有序 · 反馈有据 · 成长可见</span></footer></main></div>
 <Dialog open={!!modal} onOpenChange={open=>{if(!open&&!busy){setModal('');setHistory([])}}}><DialogContent className={'campus cm-dialog '+(['grade','submit','assignment'].includes(modal)?'cm-dialog-wide':'')}><DialogHeader><DialogTitle>{{course:'创建课程',class:'新建教学班',join:'加入教学班',newAssignment:'发布作业',assignment:'作业详情',submit:'作业与提交',grade:'批改与反馈',roster:'学生名单',studentDetails:'学生历次作业'}[modal]||''}</DialogTitle><DialogDescription>{modal==='join'?'输入老师分享的 10 位班级码，等待老师审核。':['grade','submit','assignment'].includes(modal)?'每次提交与批改均保留记录。':'填写教学信息，保存后将同步到云端。'}</DialogDescription></DialogHeader>
 {modal==='roster'&&selected&&<><h3>{selected.name}</h3><p className="cm-help">每行填写学号和姓名，用逗号分隔。导入只开通新账号，不重置已有密码。未入班的学生需凭邀请码申请，由教师审核。</p><Form busy={busy} label="导入名单并开通账号" onSubmit={()=>work(async()=>{const r=await api('/api/campus',{action:'importRoster',classId:selected.id,text:rosterText});toast.success(`已导入 ${r.imported} 位学生`);const d=await api('/api/campus?roster='+selected.id);setRosterRows(d.roster);setRosterText('')})}><Field label="CSV / 文本文件（UTF-8）"><input type="file" accept=".csv,.txt" onChange={e=>{const f=e.target.files?.[0];if(f){if(f.size>100000){toast.error('文件过大');return}void f.text().then(setRosterText)}}}/></Field><Field label="学生名单"><textarea required rows={7} value={rosterText} onChange={e=>setRosterText(e.target.value)} placeholder={'学号,姓名\n20260001,张三'}/></Field></Form><h3>已登记名单（{rosterRows.length} 人）</h3><div className="cm-table-wrap"><table><thead><tr><th>学号</th><th>姓名</th></tr></thead><tbody>{rosterRows.map(r=><tr key={r.id}><td>{r.number}</td><td>{r.name}</td></tr>)}</tbody></table></div></>}
 {modal==='studentDetails'&&selected&&<><h3>{selected.name} · {selected.number}</h3><p>累计总分 SUM：{data.submissions.filter(s=>s.student_id===selected.user_id&&s.status==='approved').reduce((n,s)=>n+Number(s.score),0)}（当前任课范围）</p><div className="cm-table-wrap"><table><thead><tr><th>作业</th><th>状态</th><th>得分</th><th>详情</th></tr></thead><tbody>{data.assignments.filter(a=>data.members.some(m=>m.user_id===selected.user_id&&m.class_id===a.class_id&&m.status==='active')).map(a=>{const s=data.submissions.find(s=>s.assignment_id===a.id&&s.student_id===selected.user_id);return <tr key={a.id}><td>{a.title}</td><td>{s?status(s.status):'未提交'}</td><td>{s?.status==='approved'?`${s.score} / ${a.max_score}`:'—'}</td><td>{s&&<Button onClick={()=>openReview(s)}>查看批改与历史</Button>}</td></tr>})}</tbody></table></div></>}
 {modal==='course'&&<Form busy={busy} onSubmit={f=>work(()=>mutate({action:'createCourse',...Object.fromEntries(f)}))} label="创建课程"><Field label="课程名称"><input name="title" required maxLength={100} placeholder="例如：高等数学（上）"/></Field><Field label="学期"><input name="term" required maxLength={60} placeholder="例如：2026–2027 秋季学期"/></Field><Field label="课程简介"><textarea name="description" maxLength={2000} rows={3}/></Field></Form>}
 {modal==='class'&&<Form busy={busy} onSubmit={f=>work(()=>mutate({action:'createClass',...Object.fromEntries(f)}))} label="创建教学班"><Field label="班级名称"><input name="name" required maxLength={80} placeholder="例如：数学 2601 班"/></Field></Form>}
 {modal==='join'&&<Form busy={busy} onSubmit={f=>work(()=>mutate({action:'join',...Object.fromEntries(f)}))} label="申请加入"><Field label="班级邀请码"><input name="code" required maxLength={10} minLength={10} placeholder="10 位字母数字班级码" autoComplete="off" className="cm-code-input"/></Field><p className="cm-help">将向老师展示你的姓名、学号和账号。审核通过后，即可查看并提交该班作业。</p></Form>}
 {modal==='newAssignment'&&<Form busy={busy} label="发布给班级" busyLabel={data.aiConfigured?'正在发布并生成参考解答…':'正在发布…'} onSubmit={publish}>
  <Field label="发布到班级">
   <select name="classId" required defaultValue={classId||(scopedClasses.length===1?scopedClasses[0].id:'')}>
    <option value="" disabled>选择教学班</option>{classes.map(c=><option value={c.id} key={c.id}>{courseName(c.course_id)} · {c.name}</option>)}
   </select>
  </Field>
  <Field label="作业标题"><input name="title" required maxLength={150}/></Field>
  <Field label="题目与提交要求（Markdown / LaTeX）"><textarea name="body" required maxLength={20000} rows={5} placeholder="支持 Markdown，以及 $行内公式$、$$独立公式$$ 或 LaTeX 的 \( \) / \[ \]…"/></Field>
  <Field label="参考答案与评分标准（选填，仅教师可见）"><textarea name="rubric" maxLength={10000} rows={3}/></Field>
  <p className="cm-help">发布后 7 天截止。{data.aiConfigured?'系统会自动生成参考解答，仅教师可见。':'AI 暂未配置，仍可发布作业并手动评分。'}</p>
  <div className="cm-form-row"><Field label="满分"><input type="number" name="maxScore" min={1} max={1000} defaultValue={100} required/></Field><Field label="成绩权重"><input type="number" name="weight" min={0.1} step={0.1} max={100} defaultValue={1} required/></Field></div><label className="cm-check"><input type="checkbox" name="allowLate"/>允许截止后补交</label></Form>}
 {['assignment','submit'].includes(modal)&&selected&&<>
  <div className="cm-detail-title"><h2>{selected.title}</h2><p>{className(selected.class_id)} · 截止 {date(selected.deadline)} · 满分 {selected.max_score}</p></div>
  <MathContent>{selected.body}</MathContent>
  {teacher?<>
   {selected.rubric&&<><h3>评分标准</h3><MathContent>{selected.rubric}</MathContent></>}
   <h3>AI 参考解答</h3>
   <p className="cm-help">{selected.solution_status==='ready'?'仅教师可见，请核对解答。':selected.solution_status==='generating'?'正在生成，请稍后查看。':data.aiConfigured?'解答尚未生成，可在下方重试。':'尚未配置 AI。'}</p>
   {selected.ai_solution&&<MathContent>{selected.ai_solution}</MathContent>}
   <div className="cm-actions">
    {data.aiConfigured&&<Button disabled={busy} onClick={()=>work(async()=>{
     await api('/api/campus/solution',{assignmentId:selected.id});
     const d=await reload();
     const fresh=d?.assignments.find((a:Row)=>a.id===selected.id);
     if(fresh)setSelected(fresh);
     toast.success('参考解答已生成，请核查')
    })}>{busy?'生成中…':selected.ai_solution?'重新生成参考解答':'生成参考解答'}</Button>}
    <Button disabled={busy} className="accent" onClick={()=>{setClassId(selected.class_id);setGradeFilter('all');setView('review');setModal('')}}>前往批改工作台</Button>
   </div>
  </>:<>
   {studentWork&&!editing&&<>
    <div className="cm-feedback" ref={feedbackRef}>
     <Tag value={studentWork.status}/>
     {studentWork.status==='approved'&&<strong> 最终成绩 {studentWork.score} / {selected.max_score}</strong>}
     <p>{studentWork.feedback||(studentWork.status==='graded'?'下方可查看 AI 批改建议，教师确认后计入平时成绩。':'已提交，等待教师审核。')}</p>
     <div className="cm-actions">
      {!closed&&<Button disabled={busy} onClick={()=>startEditing(studentWork)}>{studentWork.status==='returned'?'订正作业':'修改提交'}</Button>}
      <Button disabled={busy} onClick={()=>showHistory(studentWork.id)}>查看提交与评分历史</Button>
     </div>
    </div>
    {studentWork.answer&&<details><summary>我的文字解答</summary><div className="cm-prose cm-student-answer">{studentWork.answer}</div></details>}
    <CampusGradeDetails key={studentWork.version} submission={studentWork as any}/>
    {studentWork.status!=='approved'&&data.aiConfigured&&<Button disabled={busy} onClick={()=>regrade(studentWork)}>{activity==='grading'?'AI 正在批改…':studentWork.ai_payload?'重新识别并批改':'重试 AI 批改'}</Button>}
   </>}
   {closed&&<p className="cm-help">本次作业已截止。如需补交，请联系老师。</p>}
   {!closed&&(!studentWork||editing)&&<Form busy={busy} label={studentWork?'重新提交作业':'提交作业'} busyLabel={activity==='uploading'?'正在上传照片…':data.aiConfigured?'正在提交并批改…':'正在提交…'} onSubmit={submitAnswer}>
    {studentWork&&<div className="cm-actions"><Button type="button" disabled={busy} onClick={()=>setEditing(false)}>取消修改</Button><p className="cm-help">重新提交后需再次评分，之前的评分保留在历史中。</p></div>}
    <Field label="文字解答 / 补充说明"><textarea name="answer" maxLength={20000} rows={5} defaultValue={studentWork?.answer||''} placeholder="可以直接输入解答，也可以上传手写作业照片。"/></Field>
    {!!files.length&&<div className="cm-photo-grid">{files.map((fid,i)=><div key={fid}><a href={fileURL(fid)} target="_blank" rel="noreferrer"><img src={fileURL(fid)} alt={'第 '+(i+1)+' 页作业'}/></a><button type="button" disabled={busy} onClick={()=>setFiles(files.filter(x=>x!==fid))}>移除第 {i+1} 页</button></div>)}</div>}
    <label className="cm-upload">
     <Upload size={23}/><strong>{activity==='uploading'?'正在上传…':'上传作业照片'}</strong>
     <span>JPG / PNG / WebP，每张 ≤ 8 MB，最多 10 张</span>
     <input aria-label="上传作业照片" type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{
      const chosen=Array.from(e.currentTarget.files||[]);
      e.currentTarget.value='';
      if(chosen.length)void work(()=>uploadPages(selected.id,chosen))
     }}/>
    </label>
    <p className="cm-help">{data.aiImages?'请按页码顺序上传，AI 批改要求照片合计不超过 16 MB。':data.aiConfigured?'当前模型仅支持文字批改，照片将由老师批改。':'提交后将由老师批改。'}照片里请勿包含姓名和学号。</p>
   </Form>}
  </>}
 </>}
 {modal==='grade'&&selected&&(()=>{const a=data.assignments.find(a=>a.id===selected.assignment_id)!;return <><div className="cm-detail-title"><h2>{selected.name} · {a.title}</h2><p>学号 {selected.number} · 第 {selected.version} 次提交 · {date(selected.submitted)}{selected.submitted>a.deadline?' · 补交':''}</p></div><MathContent>{a.body}</MathContent><details><summary>参考答案与评分标准</summary><MathContent>{a.rubric||'未填写评分标准'}</MathContent>{a.ai_solution&&<><h3>AI 参考解答</h3><MathContent>{a.ai_solution}</MathContent></>}</details>{selected.answer&&<div className="cm-prose cm-student-answer">{selected.answer}</div>}<CampusGradeDetails submission={selected as any} teacher/>{selected.status!=='approved'&&data.aiConfigured&&<Button disabled={busy} onClick={()=>regrade(selected)}>{activity==='grading'?'AI 正在批改…':'AI 批改 / 重新识别'}</Button>}<Form key={selected.id+'-'+selected.version+'-'+selected.ai_score} busy={busy} label="保存批改并反馈学生" onSubmit={f=>work(()=>mutate({action:'grade',submissionId:selected.id,version:selected.version,reviewed:selected.reviewed,score:Number(f.get('score')),feedback:f.get('feedback'),returned:f.get('returned')==='on'}))}><Field label={'分数（满分 '+a.max_score+'）'}><input name="score" type="number" step="any" min={0} max={a.max_score} defaultValue={selected.score??selected.ai_score??''} required/></Field><Field label="批改反馈"><textarea name="feedback" rows={5} required maxLength={10000} defaultValue={selected.feedback||(selected.ai_payload?JSON.parse(selected.ai_payload).summary:'')} placeholder="例如：第 1 页第 3 行约去 x 时漏掉了 x=0 的情况；请补充分类讨论。"/></Field><label className="cm-check"><input name="returned" type="checkbox" defaultChecked={selected.status==='returned'}/>退回订正，等待学生重新提交（本次分数暂不计入总评）</label><p className="cm-help">确认评分后，按得分归为全对（满分）、部分正确（0 分至满分之间）、全错（0 分）。可采用AI建议，核对后发布最终成绩。</p></Form><Button disabled={busy} onClick={()=>showHistory(selected.id)}>查看历史记录</Button></>})()}
 {!!history.length&&<div className="cm-history"><h3>提交与批改历史</h3>{history.map((h,i)=><div key={i}><strong>{h.event==='submit'?'学生提交':h.event==='ai'?'AI批改':h.event==='import'?'合并前记录':'教师批改'} · {date(h.created)}</strong><p>第 {h.snapshot.version} 版 {h.snapshot.score!=null?' · 得分 '+h.snapshot.score:h.snapshot.ai_score!=null?' · AI 建议分 '+h.snapshot.ai_score:''}</p><p>{h.snapshot.feedback||h.snapshot.answer}</p>{h.snapshot.files?.map((fid:string,i:number)=><a key={fid} href={fileURL(fid)} target="_blank" rel="noreferrer">第 {i+1} 页照片 ↗ </a>)}</div>)}</div>}
 </DialogContent></Dialog><Toaster richColors/></div>;
}
function nowLabel(deadline:number){return Date.now()>deadline?'已截止':'进行中'}
