// 商城参数校验与兑换前置判断，纯函数便于单测。
const crypto = require('crypto');
const mongoose = require('mongoose');

const MAX_NAME = 60;
const MAX_DESCRIPTION = 200;
const MAX_TERMS = 200;
const CATEGORIES = ['merch', 'coupon', 'food', 'service', 'virtual'];
// Crockford Base32：去掉易混淆的 I/L/O/U
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 8;

// 生成 8 位一次性兑换码
function generateRedemptionCode() {
  const bytes = crypto.randomBytes(CODE_LENGTH);
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

// 展示格式：ABCD1234 -> ABCD-1234
function formatRedemptionCode(code) {
  const value = String(code || '').toUpperCase();
  if (value.length !== CODE_LENGTH) return value;
  return `${value.slice(0, 4)}-${value.slice(4)}`;
}

// 容忍用户输入带空格/连字符/大小写
function normalizeRedemptionCode(input) {
  return String(input || '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .slice(0, CODE_LENGTH);
}

function isCodeExpired(redemption, now = new Date()) {
  if (!redemption || !redemption.expiresAt) return false;
  return new Date(redemption.expiresAt).getTime() < new Date(now).getTime();
}

function normalizeShopItem(body = {}) {
  const name = String(body.name || '').trim().slice(0, MAX_NAME);
  if (!name) return { ok: false, code: 'INVALID_NAME', message: '请填写商品名称' };

  const cost = Number(body.cost);
  if (!Number.isFinite(cost) || cost < 1 || cost > 100000) {
    return { ok: false, code: 'INVALID_COST', message: '所需积分需在 1-100000 之间' };
  }

  const stock = Number(body.stock);
  if (!Number.isInteger(stock) || stock < 0 || stock > 100000) {
    return { ok: false, code: 'INVALID_STOCK', message: '库存需为 0-100000 的整数' };
  }

  const limitPerUser = Number(body.limitPerUser || 0);
  if (!Number.isInteger(limitPerUser) || limitPerUser < 0 || limitPerUser > 99) {
    return { ok: false, code: 'INVALID_LIMIT', message: '每人限兑需为 0-99 的整数' };
  }

  const sortOrder = Number(body.sortOrder || 0);
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 9999) {
    return { ok: false, code: 'INVALID_SORT', message: '排序需为 0-9999 的整数' };
  }

  const validDays = body.validDays === undefined ? 30 : Number(body.validDays);
  if (!Number.isInteger(validDays) || validDays < 0 || validDays > 365) {
    return { ok: false, code: 'INVALID_VALID_DAYS', message: '有效天数需为 0-365 的整数' };
  }

  const merchantId =
    body.merchantId && mongoose.isValidObjectId(body.merchantId) ? body.merchantId : null;

  return {
    ok: true,
    value: {
      name,
      description: String(body.description || '').slice(0, MAX_DESCRIPTION),
      image: String(body.image || ''),
      cost: Math.round(cost),
      stock,
      limitPerUser,
      category: CATEGORIES.includes(body.category) ? body.category : 'merch',
      featured: Boolean(body.featured),
      sortOrder,
      merchantId,
      validDays,
      terms: String(body.terms || '').slice(0, MAX_TERMS),
      isActive: body.isActive === undefined ? true : Boolean(body.isActive)
    }
  };
}

// 兑换资格：返回 null 表示可兑换，否则返回 { code, message }
function checkRedeemEligibility({ item, points, redeemedCount }) {
  if (!item || item.isActive === false) {
    return { code: 'NOT_FOUND', message: '商品不存在或已下架' };
  }
  if (Number(item.stock) <= 0) {
    return { code: 'OUT_OF_STOCK', message: '商品已售罄' };
  }
  const limit = Number(item.limitPerUser) || 0;
  if (limit > 0 && Number(redeemedCount) >= limit) {
    return { code: 'LIMIT_REACHED', message: '已达到该商品的兑换上限' };
  }
  if (Number(points) < Number(item.cost)) {
    return { code: 'INSUFFICIENT_POINTS', message: '积分不足' };
  }
  return null;
}

module.exports = {
  CATEGORIES,
  normalizeShopItem,
  checkRedeemEligibility,
  generateRedemptionCode,
  formatRedemptionCode,
  normalizeRedemptionCode,
  isCodeExpired
};
