import { ApiError } from '@/app/api/shared';
import { z } from 'zod';
import { aiConfig } from './config';

const envelope = z.object({
  status: z.string(),
  output: z.array(z.object({
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })).nullish(),
  })).optional(),
});

function providerError(status: number) {
  switch (status) {
    case 401:
    case 403: return 'AI 密钥无效或无权调用该模型，请教师检查配置。';
    case 402: return 'AI 账户余额不足，请教师充值后重试。';
    case 413: return 'AI 请求内容过大，请压缩图片或拆分题目后重试。';
    case 429: return 'AI 服务繁忙，请稍后重试。';
    case 400:
    case 404:
    case 422: return 'AI 服务未接受请求，请教师核对模型配置和输入格式。';
    default: return 'AI 服务暂时不可用，请稍后重试。';
  }
}

export async function requestStructured(input: { name: string; schema: object; instructions: string; content: object[] }): Promise<unknown> {
  const config=aiConfig();
  if (!config.configured) throw new ApiError('AI 服务尚未配置，请由教师审核，或配置模型后重试。', 503);
  if(!config.images&&input.content.some(part=>(part as {type?:string}).type==='input_image'))throw new ApiError('当前模型不支持作业照片，请配置 deepseek-flash 或使用支持图片的模型。',503);
  let data: unknown;
  try {
    const response = await fetch(config.endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(90_000),
      body: JSON.stringify({ model: config.model, ...(config.provider==='deepseek'?{reasoning:{effort:'high'}}:{store:false}), max_output_tokens: config.provider==='deepseek'?16000:8000, instructions: input.instructions,
        input: [{ role: 'user', content: input.content }],
        text: { format: { type: 'json_schema', name: input.name, strict: true, schema: input.schema } },
      }),
    });
    if (!response.ok) {
      // Only log fixed metadata. Provider error bodies can include submitted work.
      console.error('AI request failed', config.provider, response.status);
      throw new ApiError(providerError(response.status), 503);
    }
    data = await response.json();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof SyntaxError) throw new ApiError('AI 响应格式异常，请稍后重试。', 503);
    throw new ApiError('AI 服务连接失败或超时，请稍后重试。', 503);
  }
  const parsed = envelope.safeParse(data);
  if (!parsed.success) throw new ApiError('AI 响应格式异常，请稍后重试。', 503);
  if (parsed.data.status !== 'completed') throw new ApiError('AI 未完成处理，请稍后重试或交由教师审核。', 503);
  const parts = (parsed.data.output ?? []).flatMap(item => item.content ?? []);
  if (parts.some(part => part.type === 'refusal')) throw new ApiError('AI 无法处理本次内容，请由教师审核。', 503);
  const text = parts.filter(part => part.type === 'output_text').map(part => part.text ?? '').join('');
  try { return JSON.parse(text); } catch { throw new ApiError('AI 返回格式无效，请重试或交由教师审核。', 503); }
}
