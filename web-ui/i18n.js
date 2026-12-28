'use strict';
// Catalogs are embedded before this module, so language changes work without network requests.
function createUIStrings(catalogs) {
  const own = (object, key) => object != null && Object.prototype.hasOwnProperty.call(object, key);
  const hasLanguage = lang => own(catalogs, lang);
  const lookup = (lang, key) => {
    for (const code of [lang, 'en', 'ru']) {
      if (!hasLanguage(code)) continue;
      const messages = catalogs[code].messages;
      if (own(messages, key)) return messages[key];
    }
    return key;
  };
  const text = (lang, key, ...values) => lookup(lang, key).replace(/\{([0-9]+)\}/g, (part, index) =>
    Number(index) < values.length ? String(values[Number(index)] ?? '') : part);
  // Transitional support for older workout templates that compose labels before rendering.
  // Fragment keys live in the same per-language catalogs as complete, parameterized messages.
  const fragmentCache = new Map();
  const identity = value => value;
  const fragments = (lang, prefix, sourceLanguage = 'ru') => {
    if (lang === sourceLanguage || !hasLanguage(sourceLanguage)) return identity;
    const cacheKey = JSON.stringify([lang, prefix, sourceLanguage]);
    if (fragmentCache.has(cacheKey)) return fragmentCache.get(cacheKey);
    const table = new Map();
    for (const [key, source] of Object.entries(catalogs[sourceLanguage].messages)) {
      if (key.startsWith(prefix) && source.trim()) table.set(source, lookup(lang, key));
    }
    if (!table.size) return identity;
    const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const labels = [...table.keys()].sort((a, b) => b.length - a.length).map(escape);
    // Safari on iOS 15 does not implement RegExp lookbehind. Preserve the left separator.
    const pattern = new RegExp('(^|[^А-Яа-яЁё])(' + labels.join('|') + ')(?![А-Яа-яЁё])', 'g');
    const memo = new Map();
    const translate = value => {
      if (typeof value !== 'string') return value;
      if (memo.has(value)) return memo.get(value);
      if (memo.size > 4000) memo.clear();
      const result = value.replace(pattern, (_, left, label) => left + table.get(label));
      memo.set(value, result);
      return result;
    };
    fragmentCache.set(cacheKey, translate);
    return translate;
  };
  return Object.freeze({hasLanguage, text, fragments});
}
const UIStrings = typeof LOCALES !== 'undefined' ? createUIStrings(LOCALES) :
  typeof module !== 'undefined' ? createUIStrings({ru: require('./locales/ru.json'), en: require('./locales/en.json')}) : null;
if (typeof module !== 'undefined') module.exports = {createUIStrings, UIStrings};
