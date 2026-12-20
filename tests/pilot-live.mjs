// Run from the repository root with the local server running: node tests/pilot-live.mjs
// Uses the server's real DeepSeek connection for one solution and one photo grade.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash, randomBytes, randomInt} from 'node:crypto';
import {readdirSync, readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';

const base = 'http://localhost:5173';
const account = '/api/account', campus = '/api/campus';
const image = readFileSync(new URL('./fixtures/deepseek-synthetic-answer.png', import.meta.url));
const number = '99' + Date.now() + String(randomInt(1_000_000)).padStart(6, '0');
const teacherName = 'pilot_' + number, studentName = '模拟学生' + number;
const className = '试点检查' + number;
const initialPassword = number.slice(-6), newPassword = randomBytes(20).toString('hex');
const directory = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject';
const files = readdirSync(directory).filter(f => f.endsWith('.sqlite') && !f.startsWith('metadata'));
assert.equal(files.length, 1, 'Expected one local D1 database');
const db = new DatabaseSync(directory + '/' + files[0]);
db.exec('PRAGMA busy_timeout=5000');

function client() {
  let cookie = '';
  return async (path, body, expected = 200) => {
    const headers = {Origin: base, Cookie: cookie};
    if (body) headers['Content-Type'] = Buffer.isBuffer(body) ? 'image/png' : 'application/json';
    const response = await fetch(base + path, {
      headers, redirect: 'error',
      ...(body ? {method: 'POST', body: Buffer.isBuffer(body) ? body : JSON.stringify(body)} : {}),
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const action = body?.action || path;
    assert.equal(response.status, expected, action + ' returned HTTP ' + response.status);
    if (response.headers.get('content-type') === 'image/png') {
      return Buffer.from(await response.arrayBuffer());
    }
    const data = await response.json();
    assert(!data.warning, action + ' returned a warning: ' + data.warning);
    return data;
  };
}

// The test owns only the two previously unused random usernames and the course
// created for its temporary teacher. Leave shared IP counters and other users alone.
function cleanup() {
  const uploads = [];
  db.exec('BEGIN IMMEDIATE');
  try {
    const teacher = db.prepare('SELECT id FROM campus_accounts WHERE username=? AND number=?').get(teacherName, 'T' + number);
    const student = db.prepare('SELECT id FROM campus_accounts WHERE username=? AND name=?').get(number, studentName);
    if (teacher) {
      const courses = db.prepare('SELECT id FROM campus_courses WHERE owner=? AND title=?').all(teacher.id, className);
      for (const course of courses) {
        const classes = db.prepare('SELECT id FROM campus_classes WHERE course_id=? AND name=?').all(course.id, className);
        for (const c of classes) {
          const assignments = 'SELECT id FROM campus_assignments WHERE class_id=?';
          const submissions = 'SELECT id FROM campus_submissions WHERE assignment_id IN (' + assignments + ')';
          // If a second user somehow joined this class, leave their records intact.
          for (const [table, column, scope] of [
            ['campus_roster', 'student_id', 'class_id=?'],
            ['campus_enrollments', 'user_id', 'class_id=?'],
            ['campus_uploads', 'owner', 'assignment_id IN (' + assignments + ')'],
            ['campus_submissions', 'student_id', 'assignment_id IN (' + assignments + ')'],
          ]) {
            const foreign = db.prepare('SELECT 1 FROM ' + table + ' WHERE ' + scope + ' AND ' + column + ' IS NOT ?').get(c.id, student?.id ?? null);
            assert(!foreign, 'Unexpected participant in the test class. Cleanup cancelled.');
          }
          if (student) uploads.push(...db.prepare('SELECT id FROM campus_uploads WHERE owner=? AND assignment_id IN (' + assignments + ')').all(student.id, c.id));
          for (const table of ['campus_tutor_messages', 'campus_submission_history'])
            db.prepare('DELETE FROM ' + table + ' WHERE submission_id IN (' + submissions + ')').run(c.id);
          for (const table of ['campus_uploads', 'campus_submissions'])
            db.prepare('DELETE FROM ' + table + ' WHERE assignment_id IN (' + assignments + ')').run(c.id);
          for (const table of ['campus_assignments', 'campus_enrollments', 'campus_roster'])
            db.prepare('DELETE FROM ' + table + ' WHERE class_id=?').run(c.id);
          db.prepare('DELETE FROM campus_classes WHERE id=?').run(c.id);
        }
        db.prepare('DELETE FROM campus_courses WHERE id=?').run(course.id);
      }
    }
    for (const user of [teacher, student].filter(Boolean)) {
      const keys = ['actions:', 'upload:', 'password:', 'ai:', 'solution:'].map(prefix => prefix + user.id);
      db.prepare('DELETE FROM campus_rate_limits WHERE key IN (?,?,?,?,?)').run(...keys);
      db.prepare('DELETE FROM campus_sessions WHERE user_id=?').run(user.id);
      db.prepare('DELETE FROM campus_accounts WHERE id=?').run(user.id);
    }
    db.prepare('DELETE FROM campus_rate_limits WHERE key=?').run('login:' + createHash('sha256').update(number).digest('hex'));
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  for (const file of uploads) {
    assert.match(file.id, /^[a-f0-9-]{36}$/i);
    execFileSync(process.execPath, [
      './node_modules/wrangler/bin/wrangler.js', 'r2', 'object', 'delete',
      'site-creator-r2/campus/' + file.id, '--local', '--persist-to', '.wrangler/state',
    ], {
      stdio: 'pipe', timeout: 30000,
      env: {...process.env, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_CF_FETCH_ENABLED: 'false'},
    });
  }
}

async function run() {
  const teacher = client(), student = client();
  await teacher(account, {
    action: 'register', portal: 'teacher', username: teacherName, name: '模拟教师',
    number: 'T' + number, password: randomBytes(20).toString('hex'),
  });
  const t = (await teacher(account)).user;
  // Simulate administrator approval only for this newly registered local account.
  const approved = db.prepare("UPDATE campus_accounts SET role='teacher',teacher_request='approved' WHERE id=? AND username=? AND number=? AND teacher_request='pending'").run(t.id, teacherName, 'T' + number);
  assert.equal(approved.changes, 1, 'Server is not using the expected local D1 database');
  await teacher(campus, {action: 'createClass', name: className});
  const state = await teacher(campus);
  assert.equal(state.aiProvider, 'deepseek');
  assert(state.aiConfigured && state.aiImages, 'DeepSeek photo grading is not configured');
  const c = state.classes.find(item => item.name === className);
  assert(c?.code);
  const roster = {action: 'importRoster', classId: c.id, text: number + ',' + studentName};
  await teacher(campus, roster);
  const login = (password, status) => student(account, {action: 'login', portal: 'student', username: number, password}, status);
  await login('wrong-password', 401);
  await client()(account, {action: 'login', portal: 'teacher', username: number, password: initialPassword}, 403);
  await login(initialPassword);
  const s = (await student(account)).user;
  assert.equal(s.name, studentName);
  assert.equal(s.must_change_password, 1);
  await student(campus, undefined, 403);
  await student(account, {action: 'changePassword', currentPassword: initialPassword, password: newPassword});
  await student(account, {action: 'logout'});
  // A repeated import must preserve the student's new password and identity.
  await teacher(campus, roster);
  const rosterPath = campus + '?roster=' + encodeURIComponent(c.id);
  const members = (await teacher(rosterPath)).roster;
  assert.equal(members.length, 1);
  assert.equal(members[0].id, s.id);
  await login(initialPassword, 401);
  await login(newPassword);
  assert.equal((await student(account)).user.must_change_password, 0);
  await student(campus, {action: 'join', code: c.code});
  await student(rosterPath, undefined, 403);
  const pending = (await teacher(campus)).members.find(m => m.user_id === s.id && m.class_id === c.id);
  assert.equal(pending?.status, 'pending');
  await teacher(campus, {action: 'enrollment', enrollmentId: pending.id, approve: true});
  console.log('PASS | Wrong password rejected, initial password changed, student admitted');

  const {assignmentId} = await teacher(campus, {
    action: 'createAssignment', classId: c.id, title: '基础算术检查', body: 'Compute 2 + 2.',
    rubric: '仅按最终答案评分。答案正确得 10 分，错误得 0 分。请标注首次算错的页码和行号。',
    maxScore: 10, weight: 1, allowLate: false,
  });
  const assignment = async who => (await who(campus)).assignments.find(a => a.id === assignmentId);
  const a = await assignment(teacher);
  assert.equal(a.deadline - a.created, 7 * 86400000);
  assert.equal(a.solution_status, 'ready');
  assert.match(a.ai_solution, /4|四/);
  const visible = await assignment(student);
  assert.equal(visible.ai_solution, undefined);
  assert.equal(visible.rubric, undefined);
  console.log('PASS | Seven-day assignment with a private AI solution');

  const {id} = await student(campus + '/files?assignment=' + encodeURIComponent(assignmentId), image);
  assert(id);
  const photoPath = campus + '/files?id=' + encodeURIComponent(id);
  await teacher(photoPath, undefined, 403);
  await student(campus, {action: 'submit', assignmentId, files: [id], answer: '', version: 0});
  assert(image.equals(await teacher(photoPath)), 'Teacher cannot read the submitted image');
  const submission = async who => (await who(campus)).submissions.find(item => item.assignment_id === assignmentId && item.student_id === s.id);
  const sub = await submission(teacher);
  assert.equal(sub.status, 'graded');
  assert.equal(sub.score, null);
  assert.equal(sub.ai_score, 0);
  const grade = JSON.parse(sub.ai_payload);
  assert.match(grade.source, /^deepseek:/);
  assert.equal(grade.placeholder, false);
  assert.equal(grade.category, '全错');
  const error = grade.questions.flatMap(q => q.lines).find(line => line.isFirstError);
  assert(error?.page === 1 && error.line >= 1 && error.issue, 'Missing first-error location or feedback');
  assert.equal((await submission(student)).ai_score, 0);
  console.log('PASS |', grade.source, 'photo graded 0/10, first error on page 1, line', error.line);

  const feedback = '已核查，请重新计算。';
  await teacher(campus, {
    action: 'grade', submissionId: sub.id, version: sub.version, reviewed: sub.reviewed,
    score: sub.ai_score, feedback, returned: false,
  });
  const final = await submission(student);
  assert.equal(final.status, 'approved');
  assert.equal(final.score, 0);
  assert.equal(final.feedback, feedback);
  const {history} = await student(campus + '?history=' + encodeURIComponent(sub.id));
  assert.deepEqual(history.map(item => item.event), ['grade', 'ai', 'submit']);
  console.log('PASS | Teacher confirmation, student score, feedback and history');
}

try {
  assert(!db.prepare('SELECT 1 FROM campus_accounts WHERE username IN (?,?) OR number IN (?,?)').get(teacherName, number, 'T' + number, number));
  try { await run(); } finally { cleanup(); }
  console.log('PASS | Temporary local accounts, class, assignment and photo cleaned up');
} finally {
  db.close();
}
