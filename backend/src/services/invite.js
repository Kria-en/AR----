// 学校邀请码：生成与规范化（纯函数，便于单测）
const crypto = require('crypto');

// 去掉易混淆字符（0/O、1/I），便于口头传播
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const INVITE_RE = /^[A-Z0-9]{6,8}$/;

function generateInviteCode(length = 8) {
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += ALPHABET[crypto.randomInt(ALPHABET.length)];
  }
  return result;
}

// 用户输入容错：忽略空格与连字符，统一大写
function normalizeInviteCode(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[\s-]/g, '')
    .toUpperCase()
    .slice(0, 8);
}

function isValidInviteCode(value) {
  return INVITE_RE.test(normalizeInviteCode(value));
}

module.exports = { generateInviteCode, normalizeInviteCode, isValidInviteCode, INVITE_RE };
