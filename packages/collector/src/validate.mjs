import schema from '../../../schemas/report-v1.schema.json' with { type: 'json' };

function dateTime(value) {
  const match = /^(\d{4})-(\d\d)-(\d\d)[tT](\d\d):(\d\d):(\d\d)(?:\.\d+)?(?:[zZ]|[+-](\d\d):(\d\d))$/.exec(value);
  if (!match) return false;
  const [, year, month, day, hour, minute, second, offsetHour = 0, offsetMinute = 0] = match.map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28,31,30,31,30,31,31,30,31,30,31];
  return day >= 1 && day <= days[month - 1] && hour < 24 && minute < 60 && second < 60 &&
    (!match[7] || (offsetHour < 24 && offsetMinute < 60));
}

function check(value, rule, path) {
  const fail = () => { throw new Error('报告字段不合法 ' + path); };
  if (Object.hasOwn(rule, 'const') && value !== rule.const) fail();
  if (rule.enum && !rule.enum.includes(value)) fail();
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const types = [].concat(rule.type ?? []);
  if (types.length && !types.includes(type) && !(types.includes('integer') && Number.isSafeInteger(value))) fail();
  if (type === 'number' && (!Number.isFinite(value) || value < rule.minimum || value > rule.maximum)) fail();
  if (type === 'string') {
    const size = [...value].length;
    if (size < rule.minLength || size > rule.maxLength || (rule.pattern && !new RegExp(rule.pattern, 'u').test(value))) fail();
    if (rule.format === 'date-time' && !dateTime(value)) fail();
  }
  if (type === 'array') {
    if (value.length < rule.minItems || value.length > rule.maxItems) fail();
    value.forEach((item, i) => check(item, rule.items, path + '[' + i + ']'));
  }
  if (type === 'object') {
    if (Object.keys(value).length > rule.maxProperties) fail();
    for (const key of rule.required ?? []) if (!Object.hasOwn(value, key)) throw new Error('报告缺少字段 ' + path + '.' + key);
    for (const [key, item] of Object.entries(value)) {
      if (rule.propertyNames) check(key, rule.propertyNames, path);
      if (Object.hasOwn(rule.properties ?? {}, key)) check(item, rule.properties[key], path + '.' + key);
      else if (rule.additionalProperties === false) fail();
      else if (rule.additionalProperties) check(item, rule.additionalProperties, path + '.' + key);
    }
  }
}

export function validateReport(report) {
  check(report, schema, 'report');
  const sum = report.months.reduce((n, m) => n + m.tokens, 0);
  if (new Set(report.months.map(m => m.month)).size !== 12) throw new Error('月份必须唯一');
  if (report.observed_tokens !== sum || report.total_tokens !== sum + report.recovered_tokens) throw new Error('Token 账面不平');
  if ((report.rate_limit_hits !== null) !== report.coverage.rate_limit_supported) throw new Error('限额观测标记不一致');
  if (report.tool_usage.supported !== report.coverage.tool_usage_supported ||
      report.tool_usage.total_calls !== Object.values(report.tool_usage.buckets).reduce((a,b) => a+b, 0) ||
      (!report.tool_usage.supported && report.tool_usage.total_calls)) throw new Error('工具调用计数不一致');
  if (report.automation) {
    const a = report.automation;
    if (a.tokens > report.observed_tokens) throw new Error('自动化 Token 不能超过实测 Token');
    if (a.human_only_sessions + a.auto_only_sessions + a.mixed_sessions !== report.total_sessions) throw new Error('会话拆分合计与总会话数不符');
    const expSessionShare = report.total_sessions ? +(a.auto_only_sessions / report.total_sessions).toFixed(6) : 0;
    if (Math.abs(a.session_share - expSessionShare) > 1e-6) throw new Error('自动化会话占比不自洽');
    const expTokenShare = report.observed_tokens ? +(a.tokens / report.observed_tokens).toFixed(6) : 0;
    if (Math.abs(a.token_share - expTokenShare) > 1e-6) throw new Error('自动化 Token 占比不自洽');
    if (a.night_messages > a.messages) throw new Error('自动化凌晨消息数不能超过自动化总消息数');
    if (a.night_messages === 0 && a.night_share > 0) throw new Error('零凌晨自动化消息时凌晨占比必须为 0');
    if (a.guard_rules != null && a.guard_rules > a.messages) throw new Error('门禁规则数不能超过自动化总消息数');
    if (a.human_active_days > report.active_days || a.human_longest_streak_days > report.longest_streak_days) throw new Error('真人活跃口径不能超过全盘口径');
  }
  if (report.model_insights) {
    const camps = report.model_insights.camps;
    if (new Set(camps.map(c => c.camp)).size !== camps.length) throw new Error('模型阵营不能重复');
    let campTokens = 0, campMsgs = 0, campSwears = 0, campPolites = 0, minAutoSum = 0;
    for (const c of camps) {
      campTokens += c.tokens; campMsgs += c.human_messages; campSwears += c.swear_count; campPolites += c.polite_count;
      if (c.sessions > report.total_sessions) throw new Error('模型阵营场次不能超过总会话数');
      if (c.polite_count > c.human_messages) throw new Error('模型阵营礼貌消息数不能超过真人消息数');
      const expectedShare = report.observed_tokens ? +(c.tokens / report.observed_tokens).toFixed(6) : 0;
      if (Math.abs(c.token_share - expectedShare) > 1e-6) throw new Error('模型阵营 Token 占比不自洽');
      if (c.tokens === 0 && c.auto_token_share > 0) throw new Error('零 Token 阵营的自动化占比必须为 0');
      if (report.automation && c.tokens > 0 && c.auto_token_share > 0) {
        if (report.automation.tokens === 0) throw new Error('模型阵营自动化 Token 不能超过全局自动化 Token');
        const eps = Math.max(1e-9, c.tokens * 1e-12);
        minAutoSum += Math.max(0, Math.ceil(c.tokens * Math.max(0, c.auto_token_share - 5e-7) - eps));
      }
    }
    if (report.automation && minAutoSum > report.automation.tokens) throw new Error('模型阵营自动化 Token 合计不能超过全局自动化 Token');
    if (campTokens > report.observed_tokens) throw new Error('模型阵营 Token 合计不能超过实测 Token');
    if (campMsgs > report.chat_style.message_count) throw new Error('模型阵营真人消息合计不能超过总真人消息数');
    if (campSwears > report.swear_count || campPolites > report.polite_count) throw new Error('模型阵营词频合计不能超过总计');
  }
  return report;
}
