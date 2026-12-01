// 江西省 8 所高校演示内容种子脚本
// 用法：npm run seed:jiangxi
// 可选用 SEED_CODES=jxust,ecut 只处理指定校区
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const { seedAll } = require('../src/services/seedJiangxi');

const codes = String(process.env.SEED_CODES || '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

seedAll({ codes }).catch(async (error) => {
  console.error('种子失败:', error);
  try {
    await mongoose.disconnect();
  } catch (e) {
    // ignore
  }
  process.exit(1);
});
