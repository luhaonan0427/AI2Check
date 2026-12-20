import {aiConfig} from '@/app/ai/config';
import {ApiError} from '@/app/api/shared';
import {generateSolution} from '@/lib/campus-solution';
import {roster} from '@/lib/roster';
import {env} from 'cloudflare:workers';
import {AppError,failure,json,mustUser,rate,readJSON,sameOrigin} from '@/lib/campus';
import {action,snapshot,submissionHistory} from '@/lib/campus-service';
import {gradeCampusSubmission} from '@/lib/campus-ai';

function aiStatus() {
 try {
  const config=aiConfig();
  return {aiConfigured:config.configured,aiImages:config.images,aiProvider:config.provider};
 } catch (error) {
  // A bad provider setting must not prevent access to saved coursework.
  if (!(error instanceof ApiError)) throw error;
  return {aiConfigured:false,aiImages:false};
 }
}

function aiWarning(error:unknown) {
 if (error instanceof ApiError || error instanceof AppError) return error.message;
 return 'AI 处理暂未完成，请稍后重试或由教师审核。';
}
export async function GET(req:Request){try{
 if(!env.DB)throw new AppError('数据库未配置',503);const u=await mustUser(env.DB,req);const sid=new URL(req.url).searchParams.get('history');
 const classId=new URL(req.url).searchParams.get('roster');if(classId)return json({roster:await roster(env.DB,u,classId)});
 return json(sid?{history:await submissionHistory(env.DB,u,sid)}:{...await snapshot(env.DB,u),...aiStatus(),localMode:env.LOCAL_DEMO==='true'});
}catch(e){return failure(e)}}
export async function POST(req:Request){try{
 sameOrigin(req);if(!env.DB)throw new AppError('数据库未配置',503);const u=await mustUser(env.DB,req);await rate(env.DB,'actions:'+u.id,100,60000);const body=await readJSON(req);const result=await action(env.DB,u,body);
 if(body.action==='createAssignment'&&'assignmentId' in result){
  try {
   if(!aiConfig().configured)return json({...result,warning:'作业已发布。尚未配置 AI，参考解答未生成。'});
   await generateSolution(env.DB,u,String(result.assignmentId));
  } catch (error) {
   return json({...result,warning:'作业已发布，参考解答未生成。'+aiWarning(error)});
  }
 }
 if(body.action==='submit'){
  try {
   if(!aiConfig().configured)return json({...result,warning:'作业已保存。尚未配置 AI，请等待教师审核。'});
   await rate(env.DB,'ai:'+u.id,10,60000);
   await gradeCampusSubmission(env.DB,u,String(body.assignmentId)+':'+u.id,Number(body.version)+1);
  } catch (error) {
   return json({...result,warning:'作业已保存，未生成新的 AI 评分。'+aiWarning(error)});
  }
 }
 return json(result);
}catch(e){return failure(e)}}
