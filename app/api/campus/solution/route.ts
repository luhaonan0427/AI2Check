import {env} from 'cloudflare:workers';
import {ApiError} from '@/app/api/shared';
import {AppError,failure,json,mustUser,rate,readJSON,sameOrigin} from '@/lib/campus';
import {generateSolution} from '@/lib/campus-solution';
import {ZodError} from 'zod';

export async function POST(req:Request) {
 try {
  sameOrigin(req);
  if(!env.DB)throw new AppError('数据库未配置',503);
  const u=await mustUser(env.DB,req);
  await rate(env.DB,'solution:'+u.id,10,60000);
  const b=await readJSON(req);
  if(typeof b.assignmentId!=='string')throw new AppError('请选择作业');
  await generateSolution(env.DB,u,b.assignmentId);
  return json({ok:true});
 } catch(e) {
  if(e instanceof ApiError)return json({error:e.message},e.status);
  if(e instanceof ZodError)return json({error:'AI 参考解答格式异常，请稍后重试。'},503);
  return failure(e);
 }
}
