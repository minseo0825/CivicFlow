import { useState } from 'react';
import { apiFetch, describeError } from '../../utils/staffApi';
import { dotDate } from './statsFormat';

const kstTime = (iso) => {
  const d = new Date(new Date(iso).getTime() + 9 * 3600000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
};

// AI 부서 통계 분석: '분석 실행'을 눌렀을 때만 호출하며, 선택 기간의 실제 통계만 근거로 한다
export default function AiAnalysisCard({ range }) {
  const [state, setState] = useState({ status: 'idle', data: null, error: '', analyzed: null });
  const stale = state.analyzed && (state.analyzed.start !== range.start || state.analyzed.end !== range.end);

  const run = async () => {
    setState((s) => ({ ...s, status: 'loading', error: '' }));
    const analyzed = { start: range.start, end: range.end };
    try {
      const res = await apiFetch('/stats/dept/ai-analysis', { method: 'POST', body: JSON.stringify(analyzed) });
      setState({ status: 'done', data: res.data, error: '', analyzed });
    } catch (e) {
      setState((s) => ({ ...s, status: 'error', error: describeError(e) }));
    }
  };

  const { status, data, error } = state;

  return (
    <div className="s-card ds-card ds-ai">
      <div className="ds-card-head">
        <div>
          <div className="ds-card-title">AI 부서 통계 분석</div>
          <div className="ds-card-sub">선택한 조회 기간({dotDate(range.start)} ~ {dotDate(range.end)})의 실제 통계 요약만을 근거로 분석합니다.</div>
        </div>
        <button type="button" className="ds-btn primary" onClick={run} disabled={status === 'loading'}>
          {status === 'loading' ? '분석 중...' : data ? 'AI 분석 다시 실행' : 'AI 분석 실행'}
        </button>
      </div>

      {status === 'idle' && !data && (
        <div className="ds-ai-guide">
          <p>버튼을 누르면 선택한 기간의 통계(접수·처리 추세, 민원 유형, 처리 효율, 담당자별 업무량, 기한 초과 현황)를 AI가 분석해 개선 방향을 제안합니다.</p>
          <p className="small">AI는 제공된 통계 수치만 인용하며, 통계로 확인할 수 없는 원인은 추측하지 않습니다. 담당자 이름은 외부 AI에 전달되지 않습니다.</p>
        </div>
      )}

      {status === 'loading' && (
        <div className="ds-ai-loading" role="status" aria-live="polite">
          <div className="ds-spinner" />
          <div>
            <strong>AI가 선택한 기간의 통계를 분석하고 있습니다</strong>
            <span>보통 10~30초 정도 걸립니다. 잠시만 기다려주세요.</span>
          </div>
          <div className="ds-skeletons">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="ds-skeleton" />)}</div>
        </div>
      )}

      {status === 'error' && (
        <div className="ds-ai-error" role="alert">
          <div>AI 분석에 실패했습니다. {error}</div>
          <button type="button" className="ds-btn" onClick={run}>다시 시도</button>
        </div>
      )}

      {data && status !== 'loading' && (
        <div className="ds-ai-result">
          {stale && <div className="ds-ai-stale">조회 기간이 변경되었습니다. 아래 결과는 {dotDate(state.analyzed.start)} ~ {dotDate(state.analyzed.end)} 기준입니다. 현재 기간으로 다시 분석하려면 &apos;AI 분석 다시 실행&apos;을 눌러주세요.</div>}
          <div className="ds-ai-overview">{data.overview}</div>
          <div className="ds-ai-grid">
            {data.sections.map((s) => (
              <div key={s.key} className="ds-ai-section">
                <div className="ds-ai-section-title">{s.title}</div>
                <ul>{s.findings.map((f, i) => <li key={i}>{f}</li>)}</ul>
              </div>
            ))}
          </div>
          {data.dataLimits.length > 0 && (
            <div className="ds-ai-limits"><strong>분석의 한계</strong><ul>{data.dataLimits.map((l, i) => <li key={i}>{l}</li>)}</ul></div>
          )}
          {data.unverifiedNumbers.length > 0 && (
            <div className="ds-ai-warn">AI 응답에 제공된 통계에 없는 수치({data.unverifiedNumbers.join(', ')})가 포함되어 있을 수 있습니다. 위 통계 화면과 대조해 확인해주세요.</div>
          )}
          <div className="ds-ai-foot">분석 기준 {dotDate(state.analyzed.start)} ~ {dotDate(state.analyzed.end)} · 생성 {kstTime(data.generatedAt)} · 모델 {data.model} · AI 분석은 참고용이며 최종 판단은 담당자가 합니다.</div>
        </div>
      )}
    </div>
  );
}
