import { useInView } from '../lib/hooks';

export const REPO_URL = 'https://github.com/Simonlau4/builder-recap-2026';

export function GitHubIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8a8 8 0 0 0 5.47 7.59c.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.65 7.65 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

export function StarIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 1.15 10.12 5.44l4.74.69-3.43 3.34.81 4.72L8 11.96l-4.24 2.23.81-4.72-3.43-3.34 4.74-.69L8 1.15Z" />
    </svg>
  );
}

export function RepoStarButton({ compact = false }: { compact?: boolean }) {
  return (
    <a
      className={'btn ghost sm repo-pill' + (compact ? ' compact' : '')}
      href={REPO_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="访问 GitHub 原仓库并点一颗 Star"
    >
      <GitHubIcon size={15} />
      <span className="repo-pill-text">GitHub</span>
      <span className="repo-pill-star">
        <StarIcon size={13} />
        <span className="repo-pill-star-label">Star</span>
      </span>
    </a>
  );
}

export function RepoStarCard() {
  const [ref, inV] = useInView<HTMLElement>(0.15);
  return (
    <section className="repo-wrap" ref={ref} data-in={inV || undefined}>
      <div className="repo-card rv">
        <div className="repo-copy">
          <p className="tag">OPEN SOURCE · 开源原仓库</p>
          <h2 className="serif repo-h">
            代码全开源，喜欢的话顺手点颗 <span className="mark">Star</span>
          </h2>
          <p className="repo-desc">
            采集脚本和页面源码全部公开在 GitHub，本地只读运行、零数据上传。如果这份病历单刚好把你逗笑了，欢迎去原仓库点一颗星星，就是对作者最好的鼓励。
          </p>
          <a className="repo-url mono" href={REPO_URL} target="_blank" rel="noopener noreferrer">
            <GitHubIcon size={15} />
            <span>{REPO_URL}</span>
            <span className="repo-arrow" aria-hidden="true">↗</span>
          </a>
        </div>
        <div className="repo-cta">
          <a className="btn lime repo-cta-btn" href={REPO_URL} target="_blank" rel="noopener noreferrer">
            <StarIcon size={16} />
            <span>去 GitHub 点一颗星</span>
          </a>
        </div>
      </div>
    </section>
  );
}

export function RepoFootNote() {
  return (
    <div className="repo-foot">
      <div className="repo-foot-main">
        <span className="repo-foot-label">开源原仓库</span>
        <a className="mono repo-foot-url" href={REPO_URL} target="_blank" rel="noopener noreferrer">
          <GitHubIcon size={14} />
          <span>{REPO_URL}</span>
        </a>
      </div>
      <p className="repo-foot-tip">
        觉得这份病历单有意思的话，欢迎顺手去 GitHub{' '}
        <a className="repo-inline-star" href={REPO_URL} target="_blank" rel="noopener noreferrer">
          <StarIcon size={12} /> 点一颗 Star
        </a>
      </p>
    </div>
  );
}
