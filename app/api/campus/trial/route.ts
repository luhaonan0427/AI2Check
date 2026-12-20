import {env} from 'cloudflare:workers';
import {z} from 'zod';
import {ApiError} from '@/app/api/shared';
import {gradeSubmission, type GradeInput} from '@/app/grader';
import {AppError, failure, json, mustUser, rate, sameOrigin} from '@/lib/campus';
import {boundedBytes, maxPhotoBytes, photoType} from '@/lib/campus-photo';

// Use the live grader without publishing anything or storing the sample in D1/R2.
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    if (!env.DB) throw new AppError('数据库未配置', 503);
    const user = await mustUser(env.DB, req);
    if (!['teacher', 'admin'].includes(user.role)) throw new AppError('仅教师可以试批改', 403);
    await rate(env.DB, 'trial:' + user.id, 6, 60000);
    const type = req.headers.get('content-type') || '';
    if (!type.startsWith('multipart/form-data')) throw new AppError('请使用试批改表单');
    const bytes = await boundedBytes(req, maxPhotoBytes + 192 * 1024);
    const form = await new Response(bytes, {headers: {'content-type': type}}).formData()
      .catch(() => { throw new AppError('暂时无法读取表单，请重新选择照片'); });
    const questions = z.string().trim().min(1, '请填写题目').max(20000).parse(form.get('body'));
    const answer = z.string().trim().max(20000).parse(form.get('answer') ?? '');
    const photos = form.getAll('photo');
    if (photos.length > 1) throw new AppError('试批改一次限一张照片');
    const photo = photos[0];
    const files: GradeInput['files'] = [];
    if (photo && typeof photo !== 'string' && photo.size) {
      const image = await photo.arrayBuffer();
      files.push({id: 'sample', bytes: image, contentType: photoType(new Uint8Array(image))});
    }
    if (!answer && !files.length) throw new AppError('请填写作答或选择一张照片');
    const grade = await gradeSubmission({
      assignment: {id: 'trial', title: '试批改', maxScore: 10, questions, rubric: ''},
      studentId: 'sample', answer, files
    });
    return json({grade});
  } catch (error) {
    if (error instanceof ApiError) return json({error: error.message}, error.status);
    return failure(error);
  }
}
