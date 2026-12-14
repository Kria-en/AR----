// 一次性补齐校区省份：按地址本地推断，不调高德、不改坐标
// 用法：node scripts/backfillProvince.js
require('dotenv').config();
const mongoose = require('mongoose');
const School = require('../src/models/School');
const { guessProvinceFromAddress } = require('../src/utils/province');

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  const schools = await School.find({
    $or: [{ province: '' }, { province: null }, { province: { $exists: false } }]
  })
    .select('_id name address')
    .lean();

  let filled = 0;
  const missed = [];
  for (const school of schools) {
    const province = guessProvinceFromAddress(school.address);
    if (!province) {
      missed.push(`${school.name}（${school.address || '无地址'}）`);
      continue;
    }
    await School.updateOne({ _id: school._id }, { $set: { province } });
    filled += 1;
    console.log(`✓ ${school.name} → ${province}`);
  }

  console.log(`\n待补 ${schools.length} 所，成功 ${filled} 所，未识别 ${missed.length} 所`);
  if (missed.length) console.log('未识别：', missed);

  await mongoose.disconnect();
})().catch(async (error) => {
  console.error('补齐失败：', error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
