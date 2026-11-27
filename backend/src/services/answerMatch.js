// 答案匹配（规则判题）
// 作为 LLM 判题不可用 / 低置信度时的回退，也用于选择题这类无需语义判断的场景。
// 相比早期"任意包含即判对"，这里收紧了三点：
//   1. 先归一化：忽略大小写、空白与常见标点；
//   2. 单字答案不参与包含匹配，避免"是""的"这类答案误判；
//   3. 包含匹配要求长度比 >= 0.5，避免"图书"匹配到"图书馆门口"这类过宽命中。

const PUNCTUATION = /[\s，,。.、;；:：!！?？"'“”‘’()（）[\]【】《》<>~～]/g;

const CN_DIGITS = {
  零: 0,
  一: 1,
  两: 2,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9
};

/**
 * 把常见的中文数字转成阿拉伯数字，覆盖 10 以内、十X、X十、X十Y。
 * 目的是让「三分钟」与「3分钟」、「第七个」与「第7个」等价。
 */
function chineseNumeralsToArabic(text) {
  return String(text).replace(
    /[一二两三四五六七八九]?十[一二三四五六七八九]?|[零一二两三四五六七八九]/g,
    (match) => {
      if (!match.includes('十')) return String(CN_DIGITS[match]);

      const [tens, ones] = match.split('十');
      const tensValue = tens ? CN_DIGITS[tens] : 1;
      const onesValue = ones ? CN_DIGITS[ones] : 0;
      return String(tensValue * 10 + onesValue);
    }
  );
}

function normalizeAnswer(value) {
  return chineseNumeralsToArabic(
    String(value == null ? '' : value)
      .toLowerCase()
      .replace(PUNCTUATION, '')
  );
}

function digitsOf(value) {
  return String(value == null ? '' : value).replace(/[^0-9]/g, '');
}

/**
 * 宽松匹配：用于填空/发现题。
 * 命中任一条即判对：归一化全等、数字等价、长度比达标的包含关系。
 */
function isAnswerCorrect(expected, actual) {
  const a = normalizeAnswer(expected);
  const b = normalizeAnswer(actual);
  if (!a || !b) return false;
  if (a === b) return true;

  const digitsA = digitsOf(a);
  const digitsB = digitsOf(b);
  if (digitsA !== '' && digitsA === digitsB) return true;

  const shorter = a.length <= b.length ? a : b;
  const longer = a.length <= b.length ? b : a;
  if (shorter.length < 2) return false;
  return shorter.length / longer.length >= 0.5 && longer.includes(shorter);
}

/**
 * 严格匹配：用于选择题（前端提交的就是选项原文）。
 */
function isExactAnswer(expected, actual) {
  const a = normalizeAnswer(expected);
  return a !== '' && a === normalizeAnswer(actual);
}

module.exports = { normalizeAnswer, digitsOf, chineseNumeralsToArabic, isAnswerCorrect, isExactAnswer };
