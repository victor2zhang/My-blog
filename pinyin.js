/**
 * 文字 → 短名（slug）
 *
 * 规则：
 *   中文按拼音拆开，用连字符连接 —— 技术 → ji-shu
 *   英文和数字连在一起 —— AI 工具 → ai-gong-ju
 *   空格、下划线、斜杠当作分隔符，丢掉
 *   转不出拼音的字符直接忽略
 */
const { charToPinyin } = require('./pinyin-data.js');

/**
 * @param {string} text
 * @returns {string}
 */
function toSlug(text) {
    const parts = [];
    let buffer = '';

    for (const ch of String(text || '')) {
        if (/[A-Za-z0-9]/.test(ch)) {
            buffer += ch.toLowerCase();
            continue;
        }

        if (buffer) {
            parts.push(buffer);
            buffer = '';
        }

        if (/[\s\-_/]+/.test(ch)) continue;

        const pinyin = charToPinyin(ch);
        if (pinyin) parts.push(pinyin);
    }

    if (buffer) parts.push(buffer);

    return parts.join('-').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
}

module.exports = { toSlug };
