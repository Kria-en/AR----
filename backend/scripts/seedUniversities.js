// 全国高校名录导入：把离线抓取结果写入 University 集合，并关联已存在的正式校区。
// 用法：
//   node scripts/seedUniversities.js                 # 导入 src/data/universities.json
//   node scripts/seedUniversities.js --dry-run       # 只统计不写库
//   node scripts/seedUniversities.js --file=path.json
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const University = require('../src/models/University');
const School = require('../src/models/School');
const { normalizeUniversityName, baseUniversityName, inferLevel, buildUniversityPoiId } = require('../src/services/university');

const DEFAULT_FILE = path.join(__dirname, '..', 'src', 'data', 'universities.json');
const BATCH_SIZE = 500;

function parseArgs(argv) {
  const args = { dryRun: false, file: DEFAULT_FILE };
  argv.slice(2).forEach((item) => {
    if (item === '--dry-run') args.dryRun = true;
    else if (item.startsWith('--file=')) args.file = item.slice('--file='.length);
  });
  return args;
}

function readRows(file) {
  if (!fs.existsSync(file)) {
    throw new Error(`名录文件不存在：${file}，请先执行 npm run fetch:universities`);
  }
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(raw)) throw new Error('名录文件格式不正确，应为数组');
  return raw;
}

// 只保留结构完整的行，避免脏数据写入数据库
function normalizeRow(row) {
  if (!row) return null;
  const name = normalizeUniversityName(row.name);
  const lat = Number(row.center && row.center.lat);
  const lng = Number(row.center && row.center.lng);
  if (!name || name.length < 4) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

  const adcode = String(row.adcode || '').trim().slice(0, 12);
  const poiId = buildUniversityPoiId({ poiId: row.poiId, name, adcode, province: row.province });
  // 多校区点位：定位匹配时用来找最近的那一个校区
  const campuses = (Array.isArray(row.campuses) ? row.campuses : [])
    .map((campus) => ({
      name: String((campus && campus.name) || '').slice(0, 60),
      center: { lat: Number(campus && campus.center && campus.center.lat), lng: Number(campus && campus.center && campus.center.lng) }
    }))
    .filter((campus) => Number.isFinite(campus.center.lat) && Number.isFinite(campus.center.lng))
    .slice(0, 20);
  return {
    name,
    province: String(row.province || '').trim().slice(0, 20),
    city: String(row.city || '').trim().slice(0, 20),
    district: String(row.district || '').trim().slice(0, 20),
    adcode,
    center: { lat, lng },
    campuses,
    level: ['本科', '专科', '未知'].includes(row.level) ? row.level : inferLevel(name),
    poiId,
    source: row.source === 'user' || row.source === 'manual' ? row.source : 'amap',
    isActive: true
  };
}

async function importRows(rows) {
  let created = 0;
  let updated = 0;

  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const chunk = rows.slice(start, start + BATCH_SIZE);
    const operations = chunk.map((row) => ({
      updateOne: {
        filter: { poiId: row.poiId },
        update: { $set: row, $setOnInsert: { createdAt: new Date() } },
        upsert: true
      }
    }));
    const result = await University.bulkWrite(operations, { ordered: false });
    created += result.upsertedCount || 0;
    updated += result.modifiedCount || 0;
  }

  return { created, updated };
}

// 已有正式校区（含江西 8 所与用户自建）直接回填关联，名录里立即显示「已开通」
// 校区名常带「(前湖校区)」这类后缀，因此先按原名精确匹配，再按主体校名匹配，且省份需一致
async function linkExistingSchools() {
  const schools = await School.find({}).select('_id name province').lean();
  if (schools.length === 0) return 0;

  const exact = new Map();
  const base = new Map();
  schools.forEach((item) => {
    const name = normalizeUniversityName(item.name);
    const entry = { id: item._id, province: item.province || '' };
    if (name && !exact.has(name)) exact.set(name, entry);
    const baseName = baseUniversityName(name);
    if (baseName && !base.has(baseName)) base.set(baseName, entry);
  });

  const targets = await University.find({ schoolId: null }).select('_id name province').lean();
  const operations = [];
  targets.forEach((item) => {
    const name = normalizeUniversityName(item.name);
    const hit = exact.get(name) || base.get(baseUniversityName(name));
    if (!hit) return;
    const province = String(item.province || '').trim();
    if (province && hit.province && province !== hit.province) return;
    operations.push({ updateOne: { filter: { _id: item._id }, update: { $set: { schoolId: hit.id } } } });
  });
  if (operations.length === 0) return 0;
  await University.bulkWrite(operations, { ordered: false });
  return operations.length;
}

// 清理存量重复：同一校名同省只保留一条，优先保留已关联校区的记录
async function cleanupDuplicates() {
  const groups = await University.aggregate([
    {
      $group: {
        _id: { name: '$name', province: '$province' },
        items: { $push: { id: '$_id', schoolId: '$schoolId' } },
        count: { $sum: 1 }
      }
    },
    { $match: { count: { $gt: 1 } } }
  ]);

  const removals = [];
  groups.forEach((group) => {
    const list = group.items.slice();
    const keep = list.find((item) => item.schoolId) || list[0];
    list.forEach((item) => {
      if (String(item.id) !== String(keep.id)) removals.push(item.id);
    });
  });
  if (removals.length === 0) return 0;
  await University.deleteMany({ _id: { $in: removals } });
  return removals.length;
}

async function main() {
  const args = parseArgs(process.argv);
  const raw = readRows(args.file);
  const rows = [];
  const seen = new Map();
  let invalid = 0;
  raw.forEach((item) => {
    const normalized = normalizeRow(item);
    if (!normalized) {
      invalid += 1;
      return;
    }
    // 同一学校同省只保留一条，避免不同城区的同名 POI 重复入库
    const key = `${normalized.name}|${normalized.province}`;
    if (seen.has(key)) return;
    seen.set(key, true);
    rows.push(normalized);
  });

  console.log(`读取 ${raw.length} 行，可用 ${rows.length} 行，跳过 ${invalid} 行`);

  const byProvince = new Map();
  rows.forEach((row) => {
    const key = row.province || '未识别省份';
    byProvince.set(key, (byProvince.get(key) || 0) + 1);
  });
  console.log('省份分布：');
  [...byProvince.entries()]
    .sort((a, b) => b[1] - a[1])
    .forEach(([province, count]) => console.log(`  ${province}\t${count}`));

  if (args.dryRun) {
    console.log('--dry-run：未写入数据库');
    return;
  }

  const uri = String(process.env.MONGODB_URI || '').trim();
  if (!uri) throw new Error('MONGODB_URI 未配置');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 30000 });

  const result = await importRows(rows);
  const linked = await linkExistingSchools();
  const removed = await cleanupDuplicates();
  const total = await University.countDocuments({ isActive: true });
  const linkedTotal = await University.countDocuments({ isActive: true, schoolId: { $ne: null } });

  console.log('\n========== 导入完成 ==========');
  console.log(`新增 ${result.created} 条，更新 ${result.updated} 条`);
  console.log(`本次关联存量校区 ${linked} 条，清理重复 ${removed} 条`);
  console.log(`名录总数 ${total} 条，其中已建校 ${linkedTotal} 条`);

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('导入失败：', error.message || error);
  try {
    await mongoose.disconnect();
  } catch (e) {
    // ignore
  }
  process.exit(1);
});
