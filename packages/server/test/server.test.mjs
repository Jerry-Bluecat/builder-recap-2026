import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createApi } from '../server.mjs';
import sample from '../../../fixtures/sample-report.json' with { type: 'json' };
import catalog from '../../../data/builder-personas.json' with { type: 'json' };
import schema from '../../../schemas/report-v1.schema.json' with { type: 'json' };

const reports = '/api/reports';
const bearer = token => ({ Authorization: 'Bearer ' + token });

async function start(t, options = {}) {
  const server = createApi({ dbPath: ':memory:', ...options });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const close = async () => {
    if (server.listening) await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  };
  t.after(close);
  async function request(method, route, payload, headers = {}) {
    const res = await fetch(base + route, {
      method, headers: { 'Content-Type': 'application/json', ...headers },
      body: payload === undefined ? undefined : JSON.stringify(payload)
    });
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  }
  return { base, request, close };
}

test('健康检查、完整 24 型人格字典及报告 Schema', async t => {
  const { request } = await start(t);
  for (const [route, expected] of [['/api/health', { ok: true }], ['/api/personas', catalog], ['/api/schema', schema]]) {
    assert.deepEqual(await request('GET', route), { status: 200, body: expected });
  }
  assert.equal(catalog.personas.length, 24);
  assert.equal(catalog.badges.length, 10);
  assert.equal((await request('GET', '/api/missing')).status, 404);
});

test('样例真实入库、SQLite 仅存凭证哈希、重启后原样回读并富化主副人格及徽章', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recap-api-'));
  const dbPath = path.join(dir, 'recap.db');
  try {
    const api = await start(t, { dbPath });
    const posted = await api.request('POST', reports, { report: sample, display_name: '纸飞机' });
    assert.equal(posted.status, 201);
    const { report_id, manage_token, created_at, view_url, deduplicated } = posted.body;
    assert.equal(deduplicated, false);
    assert.equal(view_url, '/r/' + report_id);
    assert.ok(Number.isFinite(Date.parse(created_at)));
    assert.match(manage_token, /^[A-Za-z0-9_-]{43}$/);
    await api.close();

    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const row = db.prepare('SELECT * FROM reports WHERE report_id=?').get(report_id);
      const digest = createHash('sha256').update(manage_token).digest('hex');
      assert.equal(row.manage_token_hash, digest);
      assert.ok(!JSON.stringify(row).includes(manage_token));
      assert.deepEqual(JSON.parse(row.report), sample);
    } finally { db.close(); }

    const restarted = await start(t, { dbPath });
    const read = await restarted.request('GET', reports + '/' + report_id);
    assert.equal(read.status, 200);
    assert.deepEqual(read.body.report, sample);
    assert.equal(read.body.display_name, '纸飞机');
    assert.equal(read.body.visibility, 'unlisted');
    assert.equal(read.body.created_at, created_at);
    assert.equal(read.body.updated_at, created_at);
    const p = sample.builder_persona;
    assert.deepEqual(read.body.persona_detail, {
      primary: catalog.personas.find(item => item.code === p.primary_code),
      secondary: catalog.personas.find(item => item.code === p.secondary_code),
      badges: p.badges.map(id => catalog.badges.find(b => b.id === id))
    });
    const publicJson = JSON.stringify(read.body);
    for (const secret of ['manage_token', manage_token, createHash('sha256').update(manage_token).digest('hex'), 'payload_hash', 'idempotency_key']) {
      assert.ok(!publicJson.includes(secret));
    }
    await restarted.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('POST 严格拒绝未知键、缺少字段、嵌套非法值与两条账面不变量违例', async t => {
  const { request } = await start(t);
  const cases = [
    ['包装层未知键', obj => { obj.manage_token = 'injected'; }],
    ['报告未知键', obj => { obj.report.raw_messages = []; }],
    ['嵌套未知键', obj => { obj.report.chat_style.raw = 'private'; }],
    ['缺必填字段', obj => { delete obj.report.models; }],
    ['字符串冒充整数', obj => { obj.report.year = '2026'; }],
    ['字段超长', obj => { obj.report.top_project_name = '字'.repeat(41); }],
    ['非法枚举', obj => { obj.report.heatmap_stories[0].slot_type = 'other'; }],
    ['槽位键越界', obj => { obj.report.heatmap_cell_intents['7-24'] = 'bug'; }],
    ['月份重复', obj => { obj.report.months[1].month = obj.report.months[0].month; }],
    ['观测与月合计不符', obj => { obj.report.observed_tokens++; obj.report.total_tokens++; }],
    ['总额与实测补差不符', obj => { obj.report.total_tokens++; }],
    ['昵称类型', obj => { obj.display_name = {}; }],
    ['可见性枚举', obj => { obj.visibility = 'invalid'; }]
  ];
  for (const [reason, mutate] of cases) {
    const obj = { report: structuredClone(sample) };
    mutate(obj);
    assert.equal((await request('POST', reports, obj)).status, 400, reason);
  }
  for (const body of [null, [], {}]) assert.equal((await request('POST', reports, body)).status, 400);
});

test('64 KiB 按 UTF-8 字节验收，已知长度与分块发送均拦截，坏 JSON 返回 400', async t => {
  const { base } = await start(t);
  const endpoint = base + reports;
  const json = JSON.stringify({ report: sample });
  const atLimit = json + ' '.repeat(65536 - Buffer.byteLength(json));
  async function post(body, options) {
    const response = await fetch(endpoint, { method: 'POST', body, ...options });
    await response.text();
    return response.status;
  }
  assert.equal(await post(atLimit), 201);
  assert.equal(await post(atLimit + ' '), 413);
  assert.equal(await post('{'), 400);
  async function* chunks() {
    yield Buffer.from(json);
    yield Buffer.from('字'.repeat(22000));
  }
  assert.equal(await post(chunks(), { duplex: 'half' }), 413);
});

test('并发幂等请求只创建一次，键顺序无关，冲突返回 409，重试不重发凭证', async t => {
  const { request } = await start(t);
  const key = { 'Idempotency-Key': 'shared-draft' };
  const obj = { report: sample, display_name: '夜班' };
  const both = await Promise.all([request('POST', reports, obj, key), request('POST', reports, obj, key)]);
  const [retry, first] = both.sort((a, b) => a.status - b.status);
  assert.equal(first.status, 201);
  assert.equal(first.body.deduplicated, false);
  assert.equal(retry.status, 200);
  const { manage_token, ...receipt } = first.body;
  assert.ok(manage_token);
  assert.deepEqual(retry.body, { ...receipt, deduplicated: true });
  const reordered = await request('POST', reports, { display_name: '夜班', report: sample }, key);
  assert.deepEqual(reordered, retry);
  assert.equal((await request('POST', reports, { ...obj, display_name: '另一个名字' }, key)).status, 409);
  const read = await request('GET', reports + '/' + receipt.report_id);
  assert.equal(read.body.display_name, '夜班');
  const independent = await request('POST', reports, obj);
  assert.equal(independent.status, 201);
  assert.notEqual(independent.body.report_id, receipt.report_id);
});

test('PATCH / DELETE 的缺失、错误和跨报告凭证均被拒绝，凭证持有人可编辑、隐藏、删除', async t => {
  const { request } = await start(t);
  const first = (await request('POST', reports, { report: sample })).body;
  const second = (await request('POST', reports, { report: sample })).body;
  const route = reports + '/' + first.report_id;
  const auth = bearer(first.manage_token);
  for (const headers of [{}, { Authorization: 'Basic hello' }, bearer('a'.repeat(43)), bearer(second.manage_token)]) {
    assert.equal((await request('PATCH', route, { display_name: '冒名' }, headers)).status, 403);
    assert.equal((await request('DELETE', route, undefined, headers)).status, 403);
  }
  assert.equal((await request('GET', route)).body.display_name, null);
  const stories = structuredClone(sample.heatmap_stories);
  delete stories[0].quote;
  const edit = { display_name: '匿名搭子', visibility: 'private', top_project_name: null,
    chat_style: { bubbles: ['今天先到这儿'], summary: '你把最后一个按钮调顺，终于肯合上电脑了。' }, heatmap_stories: stories };
  const patched = await request('PATCH', route, edit, auth);
  assert.equal(patched.status, 200);
  assert.equal(patched.body.display_name, edit.display_name);
  assert.equal(patched.body.visibility, 'private');
  assert.ok(!JSON.stringify(patched.body).includes('manage_token'));
  const expected = { ...sample, top_project_name: null, heatmap_stories: stories, chat_style: { ...sample.chat_style, ...edit.chat_style } };
  assert.deepEqual(patched.body.report, expected);
  assert.equal((await request('GET', route)).status, 403);
  assert.equal((await request('GET', route, undefined, bearer(second.manage_token))).status, 403);
  assert.deepEqual((await request('GET', route, undefined, auth)).body, patched.body);
  assert.equal((await request('DELETE', route, undefined, auth)).status, 204);
  for (const method of ['GET', 'PATCH', 'DELETE']) assert.equal((await request(method, route, method === 'PATCH' ? {} : undefined, auth)).status, 404);
  assert.equal((await request('GET', reports + '/' + second.report_id)).status, 200);
});

test('PATCH 只接受脱敏编辑，失败回滚，独立并发编辑均能回读', async t => {
  const { request } = await start(t);
  const created = (await request('POST', reports, { report: sample })).body;
  const route = reports + '/' + created.report_id;
  const headers = bearer(created.manage_token);
  for (const patch of [{ total_tokens: 0 }, { chat_style: { message_count: 0 } }, { chat_style: { bubbles: [] } },
    { display_name: '不应提交', heatmap_stories: [{ day: 99 }] }, { top_project_name: '长'.repeat(41) }, { manage_token_hash: '' }]) {
    assert.equal((await request('PATCH', route, patch, headers)).status, 400);
  }
  const unchanged = (await request('GET', route)).body;
  assert.equal(unchanged.display_name, null);
  assert.deepEqual(unchanged.report, sample);
  const updates = await Promise.all([
    request('PATCH', route, { display_name: '搭子' }, headers),
    request('PATCH', route, { top_project_name: '某个项目', chat_style: { bubbles: null, summary: null } }, headers)
  ]);
  assert.ok(updates.every(r => r.status === 200));
  const read = (await request('GET', route)).body;
  assert.equal(read.display_name, '搭子');
  assert.equal(read.report.top_project_name, '某个项目');
  assert.ok(!('bubbles' in read.report.chat_style));
  assert.ok(!('summary' in read.report.chat_style));
});

test('内存限流按连接地址计数，429 附带 Retry-After', async t => {
  const { base } = await start(t, { rateLimit: 2 });
  for (let i = 0; i < 3; i++) {
    const res = await fetch(base + '/api/health', { headers: { 'X-Forwarded-For': '192.0.2.' + i } });
    assert.equal(res.status, i < 2 ? 200 : 429);
    if (i === 2) assert.ok(Number(res.headers.get('retry-after')) >= 1);
    await res.json();
  }
});

test('top_projects 脱敏覆盖首次 POST、PATCH 联动隐藏/改名、未改动保榜与历史存量 GET 防御', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recap-privacy-'));
  const dbPath = path.join(dir, 'recap.db');
  const topProjects = [
    { name: '纸飞机放映室', sessions: 254, tokens: 36310942, share: 0.689786, days: 180 },
    { name: '秘密副线项目', sessions: 60, tokens: 10000000, share: 0.189966, days: 40 }
  ];
  try {
    const api = await start(t, { dbPath });

    // 1. 首次 POST 已隐藏项目但仍带 top_projects：入库与读取均剥离
    const hiddenDraft = { ...structuredClone(sample), top_project_name: null, top_projects: structuredClone(topProjects) };
    const postedHidden = await api.request('POST', reports, { report: hiddenDraft });
    assert.equal(postedHidden.status, 201);
    const readHidden = await api.request('GET', reports + '/' + postedHidden.body.report_id);
    assert.equal(readHidden.body.report.top_project_name, null);
    assert.ok(!('top_projects' in readHidden.body.report));

    // 2. 首次 POST 已改代号但仍带原 top_projects：只保留改名后的第 1 项
    const aliasedDraft = { ...structuredClone(sample), top_project_name: '某代号项目', top_projects: structuredClone(topProjects) };
    const postedAliased = await api.request('POST', reports, { report: aliasedDraft });
    assert.equal(postedAliased.status, 201);
    const readAliased = await api.request('GET', reports + '/' + postedAliased.body.report_id);
    assert.deepEqual(readAliased.body.report.top_projects, [{ ...topProjects[0], name: '某代号项目' }]);

    // 3. 正常发布后只改昵称或传入未变更项目名：保留完整 top_projects；改代号则脱敏；隐藏则删除
    const fullDraft = { ...structuredClone(sample), top_projects: structuredClone(topProjects) };
    const created = (await api.request('POST', reports, { report: fullDraft })).body;
    const route = reports + '/' + created.report_id;
    const auth = bearer(created.manage_token);

    const renameOnly = await api.request('PATCH', route, { display_name: '只改昵称', top_project_name: fullDraft.top_project_name }, auth);
    assert.equal(renameOnly.status, 200);
    assert.deepEqual(renameOnly.body.report.top_projects, topProjects);

    const aliasPatch = await api.request('PATCH', route, { top_project_name: '脱敏主项目' }, auth);
    assert.equal(aliasPatch.status, 200);
    assert.deepEqual(aliasPatch.body.report.top_projects, [{ ...topProjects[0], name: '脱敏主项目' }]);

    // 非法类型返回 400（不 500）；空/空白字符串归一为 null 并清榜
    assert.equal((await api.request('PATCH', route, { top_project_name: 12 }, auth)).status, 400);
    const blankPatch = await api.request('PATCH', route, { top_project_name: '   ' }, auth);
    assert.equal(blankPatch.status, 200);
    assert.equal(blankPatch.body.report.top_project_name, null);
    assert.ok(!('top_projects' in blankPatch.body.report));

    const hidePatch = await api.request('PATCH', route, { top_project_name: null }, auth);
    assert.equal(hidePatch.status, 200);
    assert.ok(!('top_projects' in hidePatch.body.report));
    await api.close();

    // 4. 历史存量记录（top_project_name 为 null 但库中残留 top_projects）：GET 防御性剥离
    const legacyId = '11111111-1111-4111-8111-111111111111';
    const db = new DatabaseSync(dbPath);
    try {
      db.prepare(`INSERT INTO reports(report_id,report,display_name,visibility,manage_token_hash,idempotency_key,payload_hash,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?)`).run(
        legacyId, JSON.stringify(hiddenDraft), null, 'unlisted', '0'.repeat(64), null, '1'.repeat(64),
        '2026-06-01T00:00:00.000Z', '2026-06-01T00:00:00.000Z'
      );
    } finally { db.close(); }

    const restarted = await start(t, { dbPath });
    const legacyRead = await restarted.request('GET', reports + '/' + legacyId);
    assert.equal(legacyRead.status, 200);
    assert.equal(legacyRead.body.report.top_project_name, null);
    assert.ok(!('top_projects' in legacyRead.body.report));
    assert.ok(!JSON.stringify(legacyRead.body).includes('秘密副线项目'));
    await restarted.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
