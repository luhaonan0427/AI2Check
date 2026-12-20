'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FlaskConical, Upload } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import type { Grade } from '@/app/domain';
import AnswerPhoto from './AnswerPhoto';

const exampleBody = '求极限 lim (x → 0) (1 − cos x) / x²，写出推导过程。';
const exampleAnswer = [
  '分子和分母都趋于 0，可用洛必达法则。',
  '分子求导得 sin x，分母求导得 x。',
  '所以原极限为 lim (x → 0) sin x / x = 1。'
].join('\n');

function TrialForm() {
  const [body, setBody] = useState(exampleBody);
  const [answer, setAnswer] = useState(exampleAnswer);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [grade, setGrade] = useState<Grade | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const result = useRef<HTMLElement>(null);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!photo) { setPreview(''); return }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  useEffect(() => {
    if (grade) result.current?.focus();
  }, [grade]);

  function resetResult() {
    setGrade(null);
    setError('');
  }

  function selectPhoto(file: File) {
    resetResult();
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size > 8 * 1024 * 1024) {
      setError('请选择一张不超过 8 MB 的 JPG、PNG 或 WebP 照片。');
      return;
    }
    setPhoto(file);
    if (answer.trim() === exampleAnswer) setAnswer('');
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    resetResult();
    if (!body.trim()) return setError('请填写题目。');
    if (!photo && !answer.trim()) return setError('请填写文字作答或选择一张照片。');
    const form = new FormData();
    form.set('body', body.trim());
    form.set('answer', photo && answer.trim() === exampleAnswer ? '' : answer.trim());
    if (photo) form.set('photo', photo, 'sample');
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      const response = await fetch('/api/campus/trial', { method: 'POST', body: form, signal: controller.signal });
      const data = await response.json().catch(() => null) as {grade?: Grade; error?: string} | null;
      if (!response.ok || !data?.grade) throw new Error(data?.error || '未收到批改结果，请稍后重试。');
      setGrade(data.grade);
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : '试批改暂时失败，请重试。');
    } finally {
      pending.current = null;
      setBusy(false);
    }
  }

  return <>
    <form className="cm-form cm-trial-form" onSubmit={submit} aria-busy={busy}>
      <label className="cm-field">
        <span>题目 · 满分 10 分</span>
        <textarea value={body} required maxLength={20000} rows={2} disabled={busy}
          onChange={event => { resetResult(); setBody(event.target.value) }}/>
      </label>
      <label className="cm-field">
        <span>{photo ? '照片补充说明（选填）' : '模拟学生作答'}</span>
        <textarea value={answer} maxLength={20000} rows={photo ? 2 : 4} disabled={busy}
          placeholder={photo ? '可直接批改照片' : '每行写一个推导步骤，也可以上传作业照片'}
          onChange={event => { resetResult(); setAnswer(event.target.value) }}/>
      </label>
      {photo ? <div className="cm-actions">
        <span className="cm-help">已选择 1 张照片</span>
        <button className="cm-link" type="button" disabled={busy} onClick={() => { resetResult(); setPhoto(null) }}>移除照片</button>
      </div> : <label className="cm-upload">
        <Upload size={20}/>
        <strong>选择作答照片</strong>
        <span>限 1 张 JPG、PNG 或 WebP，最多 8 MB。选图后会清除默认示例作答。</span>
        <input aria-label="选择作答照片" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) selectPhoto(file);
          }}/>
      </label>}
      {photo && preview && !grade && <img className="cm-trial-preview" src={preview} alt="试批改照片预览"/>}
      {error && <p className="cm-alert" role="alert">{error}</p>}
      <div className="cm-actions">
        <button className="cm-button accent" type="submit" disabled={busy}>
          <span role="status">{busy ? 'AI 正在批改…' : grade ? '重新试批改' : '开始试批改'}</span>
        </button>
        <button className="cm-button" type="button" disabled={busy} onClick={() => {
          resetResult(); setBody(exampleBody); setAnswer(exampleAnswer); setPhoto(null);
        }}>恢复示例</button>
      </div>
    </form>
    {grade && <section ref={result} tabIndex={-1} className="cm-trial-result" aria-label="试批改结果">
      <div className="cm-feedback">
        <strong>AI 建议分 {grade.score} / {grade.maxScore} · {grade.category}</strong>
        <p>{grade.summary}</p>
        {grade.needsReview && <strong>部分内容需要教师核对。</strong>}
      </div>
      {grade.questions.map(question => <article key={question.number}>
        <h3>第 {question.number} 题 · {question.score} / {question.maxScore} 分</h3>
        <p>{question.summary}</p>
        {question.lines.map((line, index) => <div key={index} className={line.issue || line.isFirstError ? 'cm-trial-issue' : ''}>
          <strong>第 {line.line} 行{line.isFirstError && ' · 首次出错'}{line.deduction > 0 && ' · 扣 ' + line.deduction + ' 分'}</strong>
          <p>{line.text || '本行无法可靠识别'}</p>
          {line.issue && <p>{line.issue}</p>}
        </div>)}
      </article>)}
      {photo && preview && <AnswerPhoto src={preview} alt="试批改作答照片" page={1} grade={grade}/>}
    </section>}
  </>;
}

export default function TrialGrade() {
  return <Dialog>
    <DialogTrigger asChild>
      <button type="button" className="cm-button"><FlaskConical size={17}/>试批改</button>
    </DialogTrigger>
    <DialogContent className="campus cm-dialog cm-trial">
      <DialogHeader>
        <DialogTitle>试批改</DialogTitle>
        <DialogDescription>
          示例作答故意保留了一处求导错误。可直接试批改，也可换成自己的题目和作答。
          内容将交给 AI 批改，不会发给学生，也不计入成绩。请勿包含姓名、学号等个人信息。
        </DialogDescription>
      </DialogHeader>
      <TrialForm/>
    </DialogContent>
  </Dialog>;
}
