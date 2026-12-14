// 用户自建校区：注册时找不到自己学校，可用当前位置创建一所轻量校区
const crypto = require('crypto');
const School = require('../models/School');
const { guessProvinceFromAddress } = require('../utils/province');

const CODE_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';

function randomSuffix(length = 5) {
  let text = '';
  for (let i = 0; i < length; i += 1) {
    text += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return text;
}

function slugify(name) {
  const ascii = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return ascii.slice(0, 16);
}

async function uniqueCode(name) {
  const base = slugify(name) || 'my-school';
  for (let i = 0; i < 20; i += 1) {
    const code = `u-${base}-${randomSuffix()}`.slice(0, 32);
    if (!(await School.exists({ code }))) return code;
  }
  return `u-${randomSuffix(10)}`;
}

function normalizeCenter(input) {
  const lat = Number(input && input.lat);
  const lng = Number(input && input.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

/**
 * 创建（或复用）用户自建校区。
 * - 同名启用校区已存在时直接复用，避免同一所学校被反复创建
 * - 只写名称、坐标、省份与来源标记，不复制任何内容
 */
async function createUserSchool({ name, lat, lng, address }) {
  const schoolName = String(name || '').trim().slice(0, 40);
  if (schoolName.length < 2) {
    const error = new Error('请填写至少 2 个字的学校名称');
    error.code = 'INVALID_SCHOOL_NAME';
    throw error;
  }
  const center = normalizeCenter({ lat, lng });
  if (!center) {
    const error = new Error('缺少有效的学校位置，请允许定位后重试');
    error.code = 'INVALID_SCHOOL_LOCATION';
    throw error;
  }

  const existed = await School.findOne({
    name: schoolName,
    isActive: true
  });
  if (existed) return { school: existed, created: false };

  const addressText = String(address || '').trim().slice(0, 120);
  const school = await School.create({
    name: schoolName,
    code: await uniqueCode(schoolName),
    address: addressText,
    province: guessProvinceFromAddress(addressText) || guessProvinceFromAddress(schoolName),
    center,
    zoom: 16,
    source: 'user'
  });

  return { school, created: true };
}

module.exports = { createUserSchool };
