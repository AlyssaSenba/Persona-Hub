import { useMutation, useQuery } from '@tanstack/react-query';
import type { AgentRun, RunStatus } from '@shared/agent';
import { agentRequest } from '../useAgentThread';
import { labels } from './AgentThread';

interface Job {
  id: string;
  text: string;
  dueAt: string;
  status: RunStatus | 'scheduled' | 'expired';
  run: AgentRun | null;
}
const jobLabels = { ...labels, scheduled: '等待到点', expired: '已过期' };

export function AgentJobs() {
  const list = useQuery({
    queryKey: ['agent-jobs'],
    queryFn: () => agentRequest<{ jobs: Job[] }>('/api/agent/jobs'),
    refetchInterval: 3000,
    retry: false,
  });
  const action = useMutation({
    mutationFn: ({ job, resume }: { job: Job; resume: boolean }) =>
      resume && job.run
        ? agentRequest(
            '/api/runs/' + encodeURIComponent(job.run.id) + '/resume',
            job.run.status === 'waiting' ? { approve: true } : {},
          )
        : agentRequest('/api/agent/jobs/cancel', { id: job.id }),
    onSettled: () => list.refetch(),
  });
  const jobs = list.data?.jobs;
  return (
    <section className="form-section">
      <h3>后台委托</h3>
      {list.isPending ? <p className="hint">读取中…</p> : null}
      {list.error ? (
        <p role="alert" className="inline-error">
          无法读取委托，正在重连…
        </p>
      ) : null}
      {action.error ? (
        <p role="alert" className="inline-error">
          {action.error.message}
        </p>
      ) : null}
      {jobs?.length === 0 ? <p className="hint">暂无后台委托</p> : null}
      <div className="agent-jobs">
        {jobs?.map((job) => {
          const status = job.run?.status ?? job.status;
          const active = ['scheduled', 'queued', 'running', 'waiting', 'paused'].includes(status);
          const waiting = status === 'waiting';
          return (
            <article key={job.id}>
              <div className="agent-line">
                <strong>{jobLabels[status]}</strong>
                <span>{new Date(job.dueAt).toLocaleString('zh-CN')}</span>
                {job.run && (waiting || status === 'paused') ? (
                  <button
                    type="button"
                    className="primary small"
                    disabled={action.isPending}
                    onClick={() => action.mutate({ job, resume: true })}
                  >
                    {waiting ? '确认执行' : '继续'}
                  </button>
                ) : null}
                {active ? (
                  <button
                    type="button"
                    className="ghost small danger"
                    disabled={action.isPending}
                    onClick={() => action.mutate({ job, resume: false })}
                  >
                    停止
                  </button>
                ) : null}
              </div>
              <div className="agent-detail">{job.text}</div>
              {job.run?.message ? <div className="agent-detail">{job.run.message}</div> : null}
              {job.run?.text && job.run.text !== job.run.message ? (
                <details>
                  <summary>查看结果</summary>
                  <div className="agent-detail">{job.run.text}</div>
                </details>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
