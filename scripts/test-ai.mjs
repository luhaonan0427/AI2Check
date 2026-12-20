// Synthetic model responses: no network or billable API calls.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const dir = path.resolve('.sites-runtime/checks');
await mkdir(dir, { recursive: true });
const outfile = path.join(dir, 'grader.mjs');
await build({ stdin: { resolveDir: process.cwd(), contents: `
  export { gradeSubmission } from './app/grader';
  export { GET as campusGet, POST as campusPost } from './app/api/campus/route';
  export { POST as retrySolution } from './app/api/campus/solution/route';
  export { POST as retryGrade } from './app/api/campus/ai/route';
  export { POST as trialGrade } from './app/api/campus/trial/route';
  export { newSession } from './lib/campus';
` }, outfile, bundle: true, platform: 'node', format: 'esm',
  plugins: [{ name: 'test-boundaries', setup(b) {
    b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: 'env', namespace: 'test' }));
    b.onResolve({ filter: /^@\/app\/api\/shared$/ }, () => ({ path: 'errors', namespace: 'test' }));
    b.onLoad({ filter: /^env$/, namespace: 'test' }, () => ({ contents: 'export const env = globalThis.testEnv;' }));
    b.onLoad({ filter: /^errors$/, namespace: 'test' }, () => ({ contents: 'export class ApiError extends Error { constructor(m,s){super(m);this.status=s;} }' }));
  } }],
});
globalThis.testEnv = { OPENAI_API_KEY: 'synthetic-test-key', OPENAI_MODEL: 'synthetic-vision-model' };
const { gradeSubmission, campusGet, campusPost, retrySolution, retryGrade, trialGrade, newSession } = await import(pathToFileURL(outfile));
const sourceFetch = globalThis.fetch;
let calls = 0, lastRequest;
const line = { page: 1, line: 3, box: [.1,.2,.5,.04], text: 'x-1=0', isFirstError: true, issue: '除以x遗漏零解', deduction: 20 };
const question = { number: 1, score: 80, maxScore: 100, verdict: 'partial', summary: '遗漏零解。', lines: [line] };
const grade = { score: 80, maxScore: 100, confidence: .85, needsReview: false, summary: '遗漏零解。', questions: [question],
  practice: { prompt: '讨论x=0', hints: ['使用乘积为零'], expected: ['x=0或1'], explain: '两个因式分别为零' },
  extensions: [{ prompt: '求 x²=ax 的所有解，并讨论 a=0。', level: '提高', goal: '参数讨论' }],
};
const input = { assignment: { id: 'a', title: '方程', maxScore: 100, questions: '1. x²=x', rubric: '本题100分' }, studentId: 's', files: [{ id: 'image1', bytes: new Uint8Array([1,2,3]).buffer, contentType: 'image/png' }] };
let output = grade;
globalThis.fetch = async (_url, options) => { calls++; lastRequest = JSON.parse(options.body); return Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(output) }] }] }); };
try {
  const result = await gradeSubmission(input);
  assert.equal(result.score, 80); assert.equal(result.placeholder, false); assert.equal(result.category, '部分正确');
  assert.equal(lastRequest.store, false); assert.equal(lastRequest.text.format.strict, true);
  assert.equal(lastRequest.input[0].content[1].image_url, 'data:image/png;base64,AQID');
  assert.equal(result.questions[0].lines[0].page, 1);
  console.log('✓ image input, strict output, page/line/box, scoring and practice');
  const invalid = [
    { ...grade, score: 101 }, { ...grade, score: 79 }, { ...grade, maxScore: 99 }, { ...grade, confidence: 2 },
    { ...grade, score: 80.005 }, { ...grade, summary: '  ' },
    { ...grade, questions: [{ ...question, summary: '' }] },
    { ...grade, questions: [{ ...question, lines: [{ ...line, issue: null }] }] },
    { ...grade, questions: [{ ...question, lines: [line,{ ...line, line: 4, deduction: 0 }] }] },
    { ...grade, questions: [{ ...question, lines: [{ ...line, page: 2 }] }] },
    { ...grade, questions: [{ ...question, lines: [{ ...line, deduction: 10 }] }] },
    { ...grade, questions: [{ ...question, lines: [{ ...line, box: [.9,.2,.5,.04] }] }] },
  ];
  for (const item of invalid) { output = item; await assert.rejects(() => gradeSubmission(input), (e) => e.status === 503); }
  console.log('✓ invalid totals, confidence, missing explanations, duplicate first errors, page numbers, deductions and boxes rejected');
  output = { ...grade, score: 0, questions: [{ ...question, score: 0, verdict: 'wrong', lines: [{ ...line, deduction: 100 }] }] };
  assert.equal((await gradeSubmission(input)).category, '全错');
  output = { ...grade, score: 100, questions: [{ ...question, score: 100, verdict: 'correct', lines: [] }] };
  assert.equal((await gradeSubmission(input)).category, '全对');
  globalThis.fetch = async () => new Response('', { status: 429 });
  await assert.rejects(() => gradeSubmission(input), (e) => e.status === 503);
  globalThis.fetch = async () => Response.json({ status: 'incomplete', output: [] });
  await assert.rejects(() => gradeSubmission(input), (e) => e.status === 503);
  globalThis.fetch = async () => Response.json({ status: 'completed', output: [{ content: [{ type: 'refusal' }] }] });
  await assert.rejects(() => gradeSubmission(input), (e) => e.status === 503);
  globalThis.testEnv.OPENAI_API_KEY = '';
  const before = calls;
  await assert.rejects(() => gradeSubmission(input), (e) => e.status === 503);
  assert.equal(calls, before);
  console.log('✓ categories, rate limits, incomplete/refused output and missing configuration');
  globalThis.testEnv.OPENAI_API_KEY='synthetic-openai-key';
  globalThis.testEnv.DEEPSEEK_API_KEY=' synthetic-deepseek-key ';
  globalThis.testEnv.AI_PROVIDER=' deepseek ';
  globalThis.testEnv.DEEPSEEK_MODEL=' deepseek-flash ';
  let lastURL,authorization;
  globalThis.fetch=async(url,options)=>{calls++;lastURL=url;authorization=options.headers.Authorization;lastRequest=JSON.parse(options.body);return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(output)}]}]})};
  const ds=await gradeSubmission(input);
  assert.equal(lastURL,'https://api.deepseek.com/responses');
  assert.equal(authorization,'Bearer synthetic-deepseek-key');
  assert.equal(ds.source,'deepseek:deepseek-flash');
  assert.equal(lastRequest.input[0].content[1].image_url, 'data:image/png;base64,AQID');
  assert.equal(JSON.parse(lastRequest.input[0].content[0].text).studentId, undefined);
  assert.equal(lastRequest.store,undefined);assert.equal(lastRequest.reasoning.effort,'high');assert.equal(lastRequest.text.format.strict,true);
  globalThis.testEnv.DEEPSEEK_MODEL='deepseek-v4-pro';
  const imageCalls=calls;
  await assert.rejects(()=>gradeSubmission(input),/不支持作业照片/);assert.equal(calls,imageCalls);
  await gradeSubmission({...input,files:[],answer:'x=1'});
  globalThis.testEnv.DEEPSEEK_API_KEY='';
  const missingCalls=calls;await assert.rejects(()=>gradeSubmission({...input,files:[],answer:'x=1'}),/尚未配置/);assert.equal(calls,missingCalls);
  globalThis.testEnv.AI_PROVIDER='invalid';
  await assert.rejects(()=>gradeSubmission(input),/配置无效/);assert.equal(calls,missingCalls);
  globalThis.testEnv.AI_PROVIDER='deepseek';globalThis.testEnv.DEEPSEEK_API_KEY='synthetic-deepseek-key';globalThis.testEnv.DEEPSEEK_MODEL='deepseek-flash';
  for (const [status,message] of [[401,/密钥/],[402,/余额不足/],[413,/过大/],[422,/格式/],[429,/繁忙/],[503,/暂时不可用/]]) {
    globalThis.fetch=async()=>new Response('private-error-body',{status});
    await assert.rejects(()=>gradeSubmission(input), e=>e.status===503 && message.test(e.message) && !e.message.includes('private-error-body'));
  }
  globalThis.fetch=async()=>new Response('invalid json');
  await assert.rejects(()=>gradeSubmission(input),/格式异常/);
  globalThis.fetch=async()=>Response.json({status:'completed',output:'invalid'});
  await assert.rejects(()=>gradeSubmission(input),/格式异常/);
  globalThis.fetch=async()=>{throw Error('private-network-error')};
  await assert.rejects(()=>gradeSubmission(input),/连接失败或超时/);
  console.log('✓ DeepSeek endpoint/key isolation, image and text-only models, safe provider diagnostics and no silent fallback');
  await testRetries();
  console.log('PASS: AI contract (synthetic responses; live vision accuracy not evaluated)');
} finally { globalThis.fetch = sourceFetch; delete globalThis.testEnv; }

// Exercise the actual HTTP handlers, without a live server, credentials, or a persistent database.
async function testRetries() {
  const sqlite = new DatabaseSync(':memory:');
  function prepare(sql,args=[]) {
    return {
      bind: (...values)=>prepare(sql,values),
      first: ()=>sqlite.prepare(sql).get(...args)??null,
      all: ()=>({results:sqlite.prepare(sql).all(...args)}),
      run: ()=>({meta:sqlite.prepare(sql).run(...args)}),
    };
  }
  const db = globalThis.testEnv.DB = { prepare, batch(statements) {
    sqlite.exec('BEGIN');
    try {
      const results=statements.map(stmt=>stmt.run());
      sqlite.exec('COMMIT');
      return results;
    } catch (err) { sqlite.exec('ROLLBACK'); throw err; }
  } };
  const origin='https://school.example';
  async function send(handler,cookie,body,status=200) {
    const req = new Request(origin+'/api/campus',{
      method:body?'POST':'GET',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body),
    });
    const res=await handler(req);
    const data=await res.json();
    assert.equal(res.status,status,JSON.stringify(data));
    return data;
  }
  async function login(role) {
    sqlite.prepare('INSERT INTO campus_accounts(id,username,name,number,password,recovery,role,created) VALUES(?,?,?,?,?,?,?,?)')
      .run(role,role,role,role,'!','!',role,Date.now());
    return (await newSession(db,role,new Request(origin))).split(';')[0];
  }
  const success = output=>Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(output)}]}]});
  try {
    for (const file of (await readdir('drizzle')).filter(file=>file.endsWith('.sql')).sort())
      sqlite.exec(await readFile('drizzle/'+file,'utf8'));
    const teacher=await login('teacher'),student=await login('student');
    const trial=(cookie,photo,answer='')=>{
      const body=new FormData();
      body.set('body','求解 x²=x');
      body.set('answer',answer);
      if(photo)body.set('photo',new Blob([photo]),'example.png');
      return trialGrade(new Request(origin+'/api/campus/trial',{method:'POST',headers:{origin,cookie},body}));
    };
    let trials=0;
    globalThis.fetch=async(_url,options)=>{
      trials++;
      lastRequest=JSON.parse(options.body);
      return success({...grade,score:8,maxScore:10,questions:[{...question,score:8,maxScore:10,lines:[{...line,box:null,deduction:2}]}]});
    };
    assert.equal((await trial(student,null,'x=1')).status,403);
    assert.equal((await trial(teacher,null)).status,400);
    assert.equal((await trial(teacher,'fake image')).status,400);
    assert.equal(trials,0);
    assert.equal((await (await trial(teacher,null,'x=1')).json()).grade.score,8);
    assert.equal(lastRequest.input[0].content.length,1);
    const sample=await readFile('tests/fixtures/deepseek-synthetic-answer.png');
    assert.equal((await (await trial(teacher,sample)).json()).grade.score,8);
    assert.match(lastRequest.input[0].content[1].image_url,/^data:image\/png;base64,/);
    for (const table of ['campus_assignments','campus_submissions','campus_uploads']) {
      assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM '+table).get().n,0);
    }
    console.log('✓ teacher trial supports text and image without publishing or persisting samples');
    await send(campusPost,teacher,{action:'createClass',name:'Test'});
    const {id:classId}=(await send(campusGet,teacher)).classes[0];
    sqlite.prepare('INSERT INTO campus_enrollments(id,class_id,user_id,status,created) VALUES(?,?,?,?,?)')
      .run('enrollment',classId,'student','active',Date.now());
    globalThis.fetch=async()=>new Response('private-error-body',{status:402});
    const result=await send(campusPost,teacher,{action:'createAssignment',classId,title:'方程',body:'求解 x²=x',rubric:'',maxScore:100,weight:1,allowLate:false});
    assert.match(result.warning,/余额不足/);
    assert.equal((await send(campusGet,teacher)).assignments[0].solution_status,'failed');
    const { assignmentId }=result;
    assert.match((await send(retrySolution,teacher,{assignmentId},503)).error,/余额不足/);
    await send(retrySolution,student,{assignmentId},403);
    globalThis.fetch=async()=>success({answer:'x=0 或 x=1',notes:''});
    await send(retrySolution,teacher,{assignmentId});
    assert.equal((await send(campusGet,teacher)).assignments[0].solution_status,'ready');
    assert.equal((await send(campusGet,student)).assignments[0].ai_solution,undefined);

    const fileId=crypto.randomUUID();
    sqlite.prepare('INSERT INTO campus_uploads(id,owner,assignment_id,mime,size,created) VALUES(?,?,?,?,?,?)')
      .run(fileId,'student',assignmentId,'image/png',3,Date.now());
    globalThis.testEnv.BUCKET={get:async()=>({size:3,arrayBuffer:async()=>input.files[0].bytes})};
    globalThis.fetch=async()=>new Response('private-error-body',{status:429});
    const submit={action:'submit',assignmentId,answer:'',files:[fileId],version:0};
    const saved=await send(campusPost,student,submit);
    assert.match(saved.warning,/繁忙/);
    const submission=async()=>(await send(campusGet,student)).submissions[0];
    const current=await submission();
    assert.equal(current.status,'pending');
    assert.equal(current.ai_score,null);
    assert.deepEqual(current.files,[fileId]);
    const retry={submissionId:current.id};
    assert.match((await send(retryGrade,student,retry,503)).error,/繁忙/);
    globalThis.fetch=async(_url,options)=>{lastRequest=JSON.parse(options.body);return success(grade)};
    await send(retryGrade,student,retry);
    assert.equal(lastRequest.input[0].content[1].image_url,'data:image/png;base64,AQID');
    const graded=await submission();
    assert.equal(graded.ai_score,80);
    assert.equal(graded.score,null);
    assert.equal(graded.version,1);
    assert.equal(graded.status,'graded');
    await send(campusPost,student,{...submit,version:1});
    assert.equal((await submission()).status,'graded');
    await send(campusPost,teacher,{...retry,action:'grade',version:2,reviewed:null,score:85,feedback:'OK',returned:false});
    await send(retryGrade,student,retry,400);
    assert.equal((await submission()).score,85);
    assert.deepEqual(sqlite.prepare('SELECT event FROM campus_submission_history ORDER BY rowid').all().map(r=>r.event),['submit','ai','submit','ai','grade']);
    console.log('✓ saved publication and submission survive provider errors, retries work, student cannot read solution or overwrite finalized grade');
  } finally { sqlite.close(); }
}
