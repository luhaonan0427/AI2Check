import {z} from 'zod';
import {AppError, campusDatabase, cookie, currentUser, digest, json, newSession, one, passwordHash, passwordMatches, rate, token} from './campus';

// The verifier and device digest live in the existing private password column.
// Ordinary password changes and account recovery replace both together.
export const loginName = z.string().trim().toLowerCase().regex(/^[a-z0-9_.-]{3,40}$/, '账号需为 3–40 位字母、数字或 ._-');
const prefix = 'paired:';
const deviceProof = (code:string) => digest('teacher-device:' + code);
export function loginVerifier(stored: string) {
  return stored.startsWith(prefix) ? stored.slice(prefix.length + 65) : stored;
}

export async function pairTeacherLogin(db: D1Database, req: Request, body: unknown) {
  const teacher = await currentUser(db, req);
  if (teacher?.role !== 'teacher' || teacher.must_change_password) throw new AppError('仅已审核教师可设置设备验证', 403);
  await rate(db, 'password:' + teacher.id, 5, 60000);
  const input = z.object({
    username: loginName.refine(name => /[a-z]/.test(name), '教师账号需要包含字母'),
    currentPassword: z.string().min(6).max(128),
    password: z.string().min(6).max(128),
  }).parse(body);
  // Only an administrator-provisioned account that has never received a
  // recovery code can complete this setup. Self-registered teachers cannot.
  const old = await one<{password:string}>(db, "SELECT password FROM accounts WHERE id=? AND role='teacher' AND recovery='!'", teacher.id);
  if (!old) throw new AppError('该账号无需初始设置', 403);
  if (!await passwordMatches(input.currentPassword, loginVerifier(old.password))) {
    throw new AppError('当前密码不正确', 401);
  }
  if (await one(db, 'SELECT id FROM accounts WHERE username=? AND id<>?', input.username, teacher.id)) {
    throw new AppError('该账号不可用，请换一个', 409);
  }
  const deviceCode = token().slice(0, 24);
  const recovery = token();
  const stored = prefix + await digest(await deviceProof(deviceCode)) + ':' + await passwordHash(input.password);
  const ns = campusDatabase(db);
  const [change] = await ns.batch([
    ns.prepare("UPDATE accounts SET username=?,password=?,recovery=? WHERE id=? AND password=? AND role='teacher' AND recovery='!'")
      .bind(input.username, stored, await digest(recovery), teacher.id, old.password),
    ns.prepare('DELETE FROM sessions WHERE user_id=? AND changes()>0').bind(teacher.id),
  ]);
  if (!change.meta.changes) throw new AppError('账号已更新，请重新登录', 409);
  return json({ok:true, deviceCode, recovery}, 200, {'Set-Cookie':cookie(req, '', 0)});
}

export async function finishLogin(db: D1Database, req: Request, account: {id:string;password:string;role:string}, body: {deviceCode?:unknown; rememberDevice?:unknown}) {
  let trustedCookie: string | undefined;
  if (account.password.startsWith(prefix)) {
    const expected = account.password.slice(prefix.length, prefix.length + 64);
    const name = 'mf_device_' + (await digest(account.id)).slice(0, 16);
    const saved = req.headers.get('cookie')?.split(';').map(c=>c.trim()).find(c=>c.startsWith(name + '='))?.slice(name.length + 1);
    const code = typeof body.deviceCode === 'string' ? body.deviceCode.trim().toLowerCase() : '';
    if (!saved || await digest(saved) !== expected) {
      const proof = await deviceProof(code);
      if (!/^[a-f0-9]{24}$/.test(code) || await digest(proof) !== expected) {
        return json({requiresDevice:true, error:code ? '设备验证码不正确' : '请验证这台设备'}, 403);
      }
      if (body.rememberDevice === true) {
        const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
        trustedCookie = name + '=' + proof + '; HttpOnly; SameSite=Strict; Path=/api/account; Max-Age=7776000' + secure;
      }
    }
  }
  const response = json({ok:true}, 200, {'Set-Cookie':await newSession(db, account.id, req)});
  if (trustedCookie) response.headers.append('Set-Cookie', trustedCookie);
  return response;
}
