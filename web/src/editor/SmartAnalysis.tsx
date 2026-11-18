import { useEffect, useRef, useState } from 'react';
import type { AnalysisResponse } from '../../../shared/analysis.ts';
import { api } from '../api.ts';
import { Button, Modal } from '../ui.tsx';
import { AnalysisResults } from './AnalysisResults.tsx';
import { currentPage, useEditor } from './store.ts';
import '../styles/smart-analysis.css';

/** Explicit local-rule suggestion, always queried through the server ACL path. */
export function SmartAnalysis({ beforeAnalyze }: { beforeAnalyze: () => Promise<boolean> }) {
  const reportId = useEditor(s => s.reportId), pageId = useEditor(s => s.pageId);
  const [open, setOpen] = useState(false), [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [response, setResponse] = useState<AnalysisResponse | null>(null);
  const generation = useRef(0);
  const snapshot = useRef<{ model: unknown; doc: unknown } | null>(null);
  useEffect(() => { generation.current++; setResponse(null); setError(''); setBusy(false); }, [reportId, pageId]);
  useEffect(() => () => { generation.current++; }, []);
  const run = async () => {
    if (busy || !prompt.trim()) return;
    const seq = ++generation.current;
    setBusy(true); setError(''); setResponse(null);
    try {
      if (!(await beforeAnalyze())) throw new Error('请先成功保存当前设计，再生成分析。');
      const current = useEditor.getState();
      if (seq !== generation.current || current.reportId !== reportId || current.pageId !== pageId) return;
      snapshot.current = { model: current.model, doc: current.doc };
      const next = await api.analyzeReport(reportId, { prompt, pageId });
      if (seq === generation.current) setResponse(next);
    } catch (e) { if (seq === generation.current) setError(e instanceof Error ? e.message : '分析失败，请重试'); }
    finally { if (seq === generation.current) setBusy(false); }
  };
  const close = () => { generation.current++; setBusy(false); setOpen(false); setResponse(null); };
  const insert = () => {
    const visual = response?.plan.visual;
    const state = useEditor.getState();
    if (!visual || state.reportId !== reportId || state.pageId !== pageId) return;
    if (state.model !== snapshot.current?.model || state.doc !== snapshot.current?.doc) { setError('分析后设计已变化，请重新分析后插入。'); return; }
    const page = currentPage(state);
    if (!page) return;
    const id = crypto.randomUUID();
    state.change(draft => {
      const target = draft.doc.pages.find(p => p.id === pageId)!;
      target.visuals.push({ ...structuredClone(visual), id, w: Math.min(640, target.width), h: Math.min(360, target.height), z: Math.max(0, ...target.visuals.map(v => v.z)) + 1 });
    });
    state.set({ selectedId: id, selectedIds: [id], view: 'report', rightTab: 'build' });
    close();
  };
  return <>
    <Button onClick={() => setOpen(true)}>智能分析</Button>
    {open && <Modal title="智能分析 · 本地分析" onClose={close} width={660} bodyClass="smart-analysis"
      footer={response?.plan.visual && <div className="analysis-actions">
        <span>插入可撤销，不会自动发布。</span>
        <Button onClick={insert}>确认口径并插入图表草稿</Button>
      </div>}>
      <div className="analysis-request">
        <p>按当前账号权限和已保存页面筛选分析。不调用云端 AI。默认使用本地规则；管理员可选启用本机模型，仅接收提问和有权使用的字段名称来理解语句，不接收查询结果。统计仍为规则计算。</p>
        <label htmlFor="analysis-prompt">分析需求</label>
        <textarea id="analysis-prompt" className="input" rows={2} maxLength={500} value={prompt} disabled={busy} onChange={e => { setPrompt(e.target.value); setResponse(null); }} placeholder="例如：按地区统计销售额；按月统计销售额趋势。请使用模型中的实际字段名称。" />
        <Button variant="primary" disabled={!prompt.trim()} aria-disabled={busy || undefined} onClick={() => void run()}>{busy ? '正在分析…' : '生成建议与分析'}</Button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="analysis-plan" role="status">
        {response && <><strong>{response.plan.method === 'local-model-assisted' ? '本机模型辅助理解 · 规则统计' : '本地规则分析'}</strong> {response.plan.message}</>}
      </div>
      {!!response?.plan.assumptions.length && <ul className="analysis-assumptions">{response.plan.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>}
      {response?.report && <AnalysisResults report={response.report} />}
    </Modal>}
  </>;
}
