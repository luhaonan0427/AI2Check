// Temporary deployment-only import. The owner pins the exact pre-validated
// UTF-8 document, including random IDs and salted password hashes, via Sites.
// There is no arbitrary SQL, password reset, login or merge path here.
import {env} from 'cloudflare:workers';
import {digest, json} from '@/lib/campus';
import {z} from 'zod';

const person = z.object({
  id:z.string().uuid(), name:z.string().min(1).max(60),
  password:z.string().regex(/^pbkdf2\$100000\$[a-f0-9]{64}\$[a-f0-9]{64}$/)
});
const manifest = z.object({
  course:z.string().uuid(), section:z.string().uuid(), code:z.string().regex(/^[A-F0-9]{10}$/),
  title:z.string().min(1).max(100), term:z.string().min(1).max(60), name:z.string().min(1).max(80),
  teacher:person.extend({username:z.string().regex(/^[a-z][a-z0-9_]{3,39}$/)}),
  students:z.array(person.extend({number:z.string().regex(/^\d{12}$/)})).min(1).max(200)
});
export async function POST(req:Request) {
  const expected=(env as {CAMPUS_INITIAL_SHA256?:string}).CAMPUS_INITIAL_SHA256;
  const db=env.DB, size=Number(req.headers.get('content-length'));
  if (!expected || !db || !(size>0 && size<=80000)) return json({},404);
  try {
    const document=await req.text();
    if (await digest(document)!==expected) return json({},404);
    const {course,section,code,title,term,name,teacher,students}=manifest.parse(JSON.parse(document));
    const data=JSON.stringify(students), at=Date.now();
    // Strict INSERTs in a single transaction. Any concurrent import, duplicate
    // username, existing class or failed constraint rolls back the whole batch.
    const out=await db.batch([
      db.prepare("INSERT INTO campus_accounts(id,username,name,number,password,recovery,role,teacher_request,created) VALUES(?,?,?,?,?,'!','teacher','approved',?)")
        .bind(teacher.id,teacher.username,teacher.name,teacher.username,teacher.password,at),
      db.prepare("INSERT INTO campus_courses(id,owner,title,term,description,created) VALUES(?,?,?,?,'',?)")
        .bind(course,teacher.id,title,term,at),
      db.prepare('INSERT INTO campus_classes(id,course_id,name,code) VALUES(?,?,?,?)').bind(section,course,name,code),
      db.prepare(`INSERT INTO campus_accounts(id,username,name,number,password,recovery,created,must_change_password)
        SELECT value->>'id',value->>'number',value->>'name',value->>'number',value->>'password','!',?,1 FROM json_each(?)`).bind(at,data),
      db.prepare("INSERT INTO campus_roster(class_id,student_id) SELECT ?,value->>'id' FROM json_each(?)").bind(section,data),
      db.prepare(`INSERT INTO campus_enrollments(id,class_id,user_id,status,created)
        SELECT ?||':'||(value->>'id'),?,value->>'id','active',? FROM json_each(?)`).bind(section,section,at,data)
    ]);
    return json({changes:out.map(item=>item.meta.changes)});
  } catch {return json({error:'initialization failed'},409)}
}
