/**
 * Redact personal identifiable information (PII) from medical report text
 * before sending content to external LLM providers.
 */
export function redactPiiText(rawText = ''): string {
  let text = String(rawText || '');
  text = text.replace(
    /\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g,
    '[身份证号已脱敏]',
  );
  text = text.replace(/\b[1-9]\d{14}\b/g, '[身份证号已脱敏]');
  text = text.replace(/(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)/g, '[手机号已脱敏]');
  text = text.replace(/(?<!\d)0\d{2,3}[- ]?\d{7,8}(?!\d)/g, '[电话已脱敏]');
  text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[邮箱已脱敏]');
  text = text.replace(
    /((?:姓\s*名|受检者|体\s*检\s*人|患\s*者|联系人)\s*[：:]\s*)([^\s，,;；\r\n]{1,12})/g,
    '$1[姓名已脱敏]',
  );
  text = text.replace(
    /((?:家庭住址|联系地址|通信地址|住\s*址|地\s*址)\s*[：:]\s*)([^\r\n]{4,60})/g,
    '$1[地址已脱敏]',
  );
  text = text.replace(
    /((?:体检编号|体检号|档案号|住院号|门诊号|卡\s*号|医保号|条码号|登记号)\s*[：:]\s*)([A-Za-z0-9-]{4,30})/g,
    '$1[编号已脱敏]',
  );
  return text;
}
