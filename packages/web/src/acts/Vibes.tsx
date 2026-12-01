import { useState } from 'react';
import { Act, I } from '../components/Act';
import { int } from '../lib/format';
import { useCount, useInView } from '../lib/hooks';
import { INTENT, INTENT_SAYING, modelDisplayName } from '../lib/labels';
import type { Report } from '../lib/types';

export function Vibes({ r }: { r: Report }) {
  const [ref, run] = useInView<HTMLDivElement>(0.3);
  const ratio = r.user_chars ? r.assistant_chars / r.user_chars : 0;
  const ratioN = useCount(Math.round(ratio), run);
  const maxChars = Math.max(1, r.user_chars, r.assistant_chars);
  const userW = r.user_chars ? Math.min(100, Math.max(0.8, (r.user_chars / maxChars) * 100)) : 0;
  const aiW = r.assistant_chars ? Math.min(100, Math.max(0.8, (r.assistant_chars / maxChars) * 100)) : 0;
  const phrases = r.top_phrases;
  const maxP = Math.max(1, ...phrases.map(p => p.count));

  return (
    <Act n={4} title="嘴硬心软鉴定" kicker="一年的聊天翻到底，看看咱俩到底谁嘴碎、谁先破防。">
      <div className="ratio" ref={ref}>
        <p className="ratio-line serif rv">
          {!r.user_chars
            ? 'AI 写了满屏小作文，你一个字都没打？'
            : ratio < 1
              ? <>你输出比 AI 还猛，它只回了你 <span className="mono big-n">{ratio.toFixed(1)}</span> 倍字数</>
              : ratio < 2
                ? <>你打 <span className="mono">1</span> 个字，AI 回 <span className="mono big-n">{ratio.toFixed(1)}</span> 个</>
                : <>你打 <span className="mono">1</span> 个字，AI 回 <span className="mono big-n">{int(ratioN)}</span> 个</>}
        </p>
        <div className="ratio-bars rv" style={I(1)}>
          <div className="rb you"><span>你</span><b className="mono">{int(r.user_chars)} 字</b><span className="rb-track"><i style={{ width: run ? userW + '%' : 0 }} /></span></div>
          <div className="rb ai"><span>AI</span><b className="mono">{int(r.assistant_chars)} 字</b><span className="rb-track"><i style={{ width: run ? aiW + '%' : 0 }} /></span></div>
        </div>
        {ratio >= 10 && <p className="ratio-foot rv" style={I(2)}>你负责甩需求，它负责写小作文。这波赛博外包，你赚麻了。</p>}
      </div>

      <div className="vibe-cards">
        <Swear r={r} />
        <Merit r={r} />
        <Throttle r={r} />
      </div>

      {phrases.length > 0 && (
        <div className="phrases rv" style={I(2)}>
          <b className="serif phrases-h">你最常给 AI 派的活</b>
          <ol>
            {phrases.map((p, k) => (
              <li key={p.id} style={I(k)}>
                <span className="mono ph-rank">{k + 1}</span>
                <span className="ph-name"><b>{INTENT[p.id]}</b><i>{INTENT_SAYING[p.id]}</i></span>
                <span className="ph-bar"><i style={{ width: run ? (p.count / maxP) * 100 + '%' : 0 }} /></span>
                <span className="mono ph-n">{int(p.count)} 次</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </Act>
  );
}

function Swear({ r }: { r: Report }) {
  const [reveal, setReveal] = useState(false);
  const none = r.swear_count === 0;
  return (
    <div className={'vcard swear rv' + (none ? ' zero' : '')} style={I(1)}>
      <span className="tag">国粹输出</span>
      <b className="mono vnum">{int(r.swear_count)}<small>句</small></b>
      {none ? (
        <p>全年零脏话。素质高得让 AI 都有点不好意思。</p>
      ) : (
        <>
          {r.swear_top_word && (
            <p>出口最多的一句是
              <button className={'blur' + (reveal ? ' on' : '')} onClick={() => setReveal(v => !v)} aria-label={reveal ? '再打上码' : '点击揭晓'}>
                「{r.swear_top_word}」
              </button>
              {!reveal && <span className="mute small">（点一下揭晓）</span>}
            </p>
          )}
          {r.swear_top_model && <p>挨骂最多的是 <b title={r.swear_top_model === '其他模型' ? '暂未纳入价表的自定义或新发布模型' : undefined}>{modelDisplayName(r.swear_top_model)}</b>，它小本本记好了。</p>}
        </>
      )}
    </div>
  );
}

function Merit({ r }: { r: Report }) {
  const [plus, setPlus] = useState<number[]>([]);
  const [extra, setExtra] = useState(0);
  function knock() {
    const id = Date.now() + Math.random();
    setExtra(x => x + 1);
    setPlus(p => [...p.slice(-6), id]);
    setTimeout(() => setPlus(p => p.filter(x => x !== id)), 900);
  }
  return (
    <div className="vcard merit rv" style={I(2)}>
      <span className="tag">赛博功德</span>
      <b className="mono vnum">+{int(r.polite_count + extra)}</b>
      <p>谢谢、辛苦、麻烦了……全年讲了 {int(r.polite_count)} 回。每发 100 句，有 {Math.round(r.chat_style.polite_share * 100)} 句还带着人情味。</p>
      <button className="muyu" onClick={knock} aria-label="敲木鱼，功德加一">
        <svg viewBox="0 0 120 90" aria-hidden>
          <ellipse cx="60" cy="56" rx="50" ry="30" fill="#b5651d" />
          <ellipse cx="60" cy="52" rx="50" ry="30" fill="#e08a3c" />
          <path d="M22 52 Q60 70 98 52" stroke="#7a3b0c" strokeWidth="5" fill="none" strokeLinecap="round" />
          <circle cx="40" cy="40" r="6" fill="#ffd8a8" opacity=".6" />
        </svg>
        <span className="muyu-stick" />
        {plus.map(id => <em key={id} className="merit-plus">功德 +1</em>)}
      </button>
    </div>
  );
}

function Throttle({ r }: { r: Report }) {
  const n = r.rate_limit_hits;
  return (
    <div className={'vcard throttle rv' + (n === null ? ' na' : '')} style={I(3)}>
      <span className="tag">429 限流</span>
      {n === null ? (
        <>
          <b className="mono vnum">—</b>
          <p>所选客户端未记录限流数据，这一项不算数。</p>
        </>
      ) : (
        <>
          <b className="mono vnum">{int(n)}<small>次</small></b>
          <p>{n === 0 ? '额度一次没干爆，情绪稳得可怕。' : n < 10 ? `被平台拉闸 ${n} 次，下次回车敲慢点。` : '把平台风控干到报警，客服见你都想递烟。'}</p>
        </>
      )}
    </div>
  );
}

