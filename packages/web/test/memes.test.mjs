import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import sample from '../../../fixtures/sample-report.json' with { type: 'json' };

const server = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  logLevel: 'silent',
  server: { middlewareMode: true },
});

test.after(() => server.close());

const { selectMemeAlerts, visibleShownFacts, orderBadgesForDisplay } = await server.ssrLoadModule('/src/lib/memes.ts');
const { SECONDARY_ICONS, secondaryIconSVG } = await server.ssrLoadModule('/src/lib/icons.ts');
const { localPersonaDetail } = await server.ssrLoadModule('/src/lib/data.ts');
const { Persona } = await server.ssrLoadModule('/src/acts/Persona.tsx');

function baseReport() {
  const r = structuredClone(sample);
  r.rate_limit_hits = 0;
  r.flagship_token_share = 0.5;
  r.swear_count = 0;
  r.polite_count = 5;
  r.chat_style = { message_count: 100, avg_chars: 60, median_chars: 50, short_share: 0.2, question_share: 0.1, english_share: 0.1, polite_share: 0.05, sample_sufficient: true };
  r.builder_persona = { ...r.builder_persona, badges: [], axis_scores: { ...r.builder_persona.axis_scores, craft_a: 0.4, craft_f: 0.4, craft_x: 0.2 } };
  delete r.builder_persona.weak_axes;
  delete r.automation;
  delete r.model_insights;
  delete r.vibe_notes;
  return r;
}

test('共享静态 SVG 图标表覆盖全部 9 个名场面图标与 6 个流派图标', () => {
  const expected = [
    'meter', 'daemon', 'copy', 'scalpel', 'crown', 'knock', 'regex', 'shield', 'nerf',
    'auto_foreman', 'gate_warden', 'context_feeder', 'swarm_conductor', 'deep_diver', 'quick_draw',
  ];
  assert.deepEqual(Object.keys(SECONDARY_ICONS), expected);
  for (const id of expected) {
    const svg = secondaryIconSVG(id, '#ff4b2b', 24);
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="24" height="24">'), id);
    assert.ok(svg.includes('#ff4b2b'), id);
    assert.ok(svg.endsWith('</svg>'), id);
  }
});

test('名场面表驱动准入：覆盖全部候选、OR 取最强分支且与文案/仪表一致、低样本拦截', () => {
  const cases = [
    ['the_meter', r => { r.rate_limit_hits = 12; }, 'the_meter'],
    ['bg_token_tax:session', r => {
      r.automation = { auto_only_sessions: 70, mixed_sessions: 5, human_only_sessions: 25, threads: 80, messages: 200, tokens: 1e8, session_share: 0.70, token_share: 0.26, night_share: 0.40, night_messages: 30, human_active_days: 10, human_longest_streak_days: 5, clock_flipped: false };
    }, 'bg_token_tax'],
    ['bg_token_tax:night', r => {
      r.automation = { auto_only_sessions: 5, mixed_sessions: 5, human_only_sessions: 90, threads: 10, messages: 50, tokens: 1e6, session_share: 0.05, token_share: 0.02, night_share: 0.65, night_messages: 25, human_active_days: 10, human_longest_streak_days: 5, clock_flipped: true };
    }, 'bg_token_tax'],
    ['dual_review', r => {
      r.model_insights = { stack_pattern: 'dual_review', camps: [
        { camp: 'codex', tokens: 7e8, token_share: 0.70, auto_token_share: 0, sessions: 50, human_messages: 60, top_craft: 'A', swear_count: 0, polite_count: 2 },
        { camp: 'claude', tokens: 2e8, token_share: 0.20, auto_token_share: 0, sessions: 20, human_messages: 30, top_craft: 'A', swear_count: 0, polite_count: 2 },
      ] };
    }, 'human_stackoverflow'],
    ['triad_commander', r => {
      r.model_insights = { stack_pattern: 'triad_commander', camps: [
        { camp: 'codex', tokens: 4e8, token_share: 0.40, auto_token_share: 0, sessions: 30, human_messages: 40, top_craft: 'A', swear_count: 0, polite_count: 1 },
        { camp: 'claude', tokens: 3e8, token_share: 0.30, auto_token_share: 0, sessions: 20, human_messages: 30, top_craft: 'A', swear_count: 0, polite_count: 1 },
        { camp: 'gemini', tokens: 2e8, token_share: 0.20, auto_token_share: 0, sessions: 10, human_messages: 20, top_craft: 'F', swear_count: 0, polite_count: 1 },
      ] };
    }, 'human_stackoverflow'],
    ['value_mixer', r => {
      r.model_insights = { stack_pattern: 'value_mixer', camps: [
        { camp: 'codex', tokens: 6e8, token_share: 0.60, auto_token_share: 0, sessions: 40, human_messages: 50, top_craft: 'A', swear_count: 0, polite_count: 1 },
        { camp: 'deepseek', tokens: 3e8, token_share: 0.30, auto_token_share: 0, sessions: 20, human_messages: 30, top_craft: 'F', swear_count: 0, polite_count: 1 },
      ] };
    }, 'surgeon_rates'],
    ['tech_decision_knock', r => { r.vibe_notes = { ask_back_count: 42 }; }, 'tech_decision_knock'],
    ['opus_rename_var', r => { r.flagship_token_share = 0.90; r.chat_style.median_chars = 24; }, 'opus_rename_var'],
    ['frustration_regex', r => { r.swear_count = 10; }, 'frustration_regex'],
    ['ai_uprising_survivor', r => { r.chat_style.polite_share = 0.20; }, 'ai_uprising_survivor'],
    ['zero_small_talk', r => { r.chat_style.polite_share = 0.005; }, 'zero_small_talk'],
    ['nerf_paranoia', r => { r.builder_persona.axis_scores.craft_x = 0.50; }, 'nerf_paranoia'],
  ];

  for (const [label, mutate, expectedId] of cases) {
    const r = baseReport();
    mutate(r);
    const picked = selectMemeAlerts(r);
    assert.equal(picked.length, 1, label);
    assert.equal(picked[0].id, expectedId, label);
    assert.deepEqual(selectMemeAlerts(r), picked, `${label} deterministic`);
  }

  // OR 分支对齐检查：night_share=0.65 (65/35=1.86) > session_share=0.50 (50/45=1.11) -> 文案与仪表均走凌晨分支
  const rNight = baseReport();
  rNight.automation = { auto_only_sessions: 50, mixed_sessions: 0, human_only_sessions: 50, threads: 50, messages: 100, tokens: 1e6, session_share: 0.50, token_share: 0.02, night_share: 0.65, night_messages: 30, human_active_days: 10, human_longest_streak_days: 5, clock_flipped: true };
  const nightCard = selectMemeAlerts(rNight)[0];
  assert.equal(nightCard.id, 'bg_token_tax');
  assert.ok(nightCard.meter.label.includes('凌晨后台占比'));
  assert.ok(nightCard.posterLine.includes('凌晨活动'));

  // 低样本不触发 vibe_habit 候选
  const rLow = baseReport();
  rLow.chat_style.message_count = 10;
  rLow.chat_style.sample_sufficient = false;
  rLow.flagship_token_share = 0.95;
  rLow.chat_style.median_chars = 15;
  assert.deepEqual(selectMemeAlerts(rLow), []);
});

test('覆盖新事实优先 + 隐藏模块不降权 + 同组补位 + 429 唯一候选兜底 + 徽章展示排序', () => {
  const r = baseReport();
  r.rate_limit_hits = 294;
  r.flagship_token_share = 0.96;
  r.chat_style.message_count = 1000;
  r.chat_style.median_chars = 33;
  r.chat_style.polite_share = 0.003;
  r.swear_count = 1;
  r.builder_persona.badges = ['token_burner', 'flagship_loyalist', 'rate_limit_regular', 'iron_streak', 'multi_agent_juggler'];
  r.automation = { auto_only_sessions: 740, mixed_sessions: 10, human_only_sessions: 250, threads: 800, messages: 900, tokens: 1e9, session_share: 0.74, token_share: 0.18, night_share: 0.53, night_messages: 80, human_active_days: 160, human_longest_streak_days: 150, clock_flipped: true };
  r.model_insights = { stack_pattern: 'dual_review', camps: [
    { camp: 'codex', tokens: 72e8, token_share: 0.72, auto_token_share: 0.25, sessions: 700, human_messages: 700, top_craft: 'A', swear_count: 0, polite_count: 2 },
    { camp: 'claude', tokens: 17e8, token_share: 0.17, auto_token_share: 0, sessions: 100, human_messages: 200, top_craft: 'A', swear_count: 0, polite_count: 1 },
  ] };

  // 完整长图（模型分工 + 后台 + 徽章均可见）：避开 429/后台/双巨头复读，优先出新事实卡（含同组补位）
  const fullShown = visibleShownFacts(r, { showCamps: true, showAuto: true, showBadges: true });
  const full2 = selectMemeAlerts(r, { shownFacts: fullShown, maxCount: 2 });
  assert.deepEqual(full2.map(c => c.id), ['zero_small_talk', 'opus_rename_var']);

  // 关闭模型分工与后台模块时，未展示模块不降权 -> 后台吞金兽成为新事实并跨组入选
  const compactShown = visibleShownFacts(r, { showCamps: false, showAuto: false, showBadges: true });
  const compact2 = selectMemeAlerts(r, { shownFacts: compactShown, maxCount: 2 });
  assert.deepEqual(compact2.map(c => c.id), ['zero_small_talk', 'bg_token_tax']);
  assert.equal(selectMemeAlerts(r, { shownFacts: compactShown, maxCount: 1 }).length, 1);

  // 开启 hideAutomation 后，后台吞金兽被排除
  const hiddenAuto = selectMemeAlerts(r, { hideAutomation: true, shownFacts: compactShown, maxCount: 2 });
  assert.ok(!hiddenAuto.some(c => c.id === 'bg_token_tax'));

  // 429 是唯一候选时，即便已有风控徽章仍照常展示
  const sole = baseReport();
  sole.rate_limit_hits = 18;
  sole.builder_persona.badges = ['rate_limit_regular'];
  const solePicked = selectMemeAlerts(sole, { shownFacts: visibleShownFacts(sole, { showBadges: true }) });
  assert.deepEqual(solePicked.map(c => c.id), ['the_meter']);

  // 徽章展示排序只重排展示优先级，保留全量数量
  const ordered = orderBadgesForDisplay([
    { id: 'token_burner', name: 'Token 焚钞机', desc: '', visual_motif: 'burning_gpu' },
    { id: 'rate_limit_regular', name: '风控大师', desc: '', visual_motif: 'throttle_warning' },
    { id: 'iron_streak', name: '百日不断电', desc: '', visual_motif: 'streak_flame' },
    { id: 'la_4am', name: '见过凌晨四点的终端', desc: '', visual_motif: 'moon_terminal' },
  ]);
  assert.deepEqual(ordered.map(b => b.id), ['iron_streak', 'la_4am', 'token_burner', 'rate_limit_regular']);

  // Act 7 常规样本与低样本渲染分支均应用展示排序，且流派卡片带共享 SVG 图标
  for (const low of [false, true]) {
    const rep = baseReport();
    rep.chat_style.message_count = low ? 5 : 100;
    rep.chat_style.sample_sufficient = !low;
    rep.builder_persona.badges = ['token_burner', 'iron_streak'];
    rep.builder_persona.playstyle = 'deep_diver';
    const detail = localPersonaDetail(rep);
    const html = renderToStaticMarkup(React.createElement(Persona, { r: rep, detail }));
    const streakIdx = html.indexOf('百日不断电');
    const burnerIdx = html.indexOf('Token 焚钞机');
    assert.ok(streakIdx > -1 && burnerIdx > -1 && streakIdx < burnerIdx, `low=${low} badge order`);
    if (!low) assert.ok(html.includes('ps-ico-box') && html.includes('深度对话派'));
  }
});
