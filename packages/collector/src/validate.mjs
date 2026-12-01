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
  return report;
}
