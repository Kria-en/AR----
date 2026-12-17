// 高校名录服务：纯函数负责命名/编码/过滤，DB 函数负责检索与「按需建校」。
const crypto = require('crypto');
const University = require('../models/University');
const School = require('../models/School');
const { generateInviteCode } = require('./invite');
const { cached, invalidate } = require('./responseCache');

const SEARCH_TTL = 60 * 1000;
const LIGHT_TTL = 5 * 60 * 1000;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
// 注册页与校区定位于同一半径内自动匹配，避免跨城市误绑
const NEAREST_RADIUS_KM = 8;

// 名称里出现这些词的多为培训机构、附属单位或校区内部楼宇，不属于独立高校
const EXCLUDE_WORDS = [
  '培训',
  '驾校',
  '附属',
  '科技园',
  '研究院',
  '研究所',
  '中学',
  '小学',
  '幼儿园',
  '分校',
  '函授',
  '招生',
  '自考',
  '继续教育',
  // 非普通高校：党校、科研院所、宗教院校、专修/业余学校与校外培训机构
  '科学院',
  '少年',
  '专修',
  '业余',
  '干部',
  '党校',
  '佛学院',
  '神学院',
  '社会主义学院',
  '研修'
];

function escapeRegex(text) {
  return String(text === undefined || text === null ? '' : text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 全角括号统一为半角并压缩空白，便于同名判断与去重
function normalizeUniversityName(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

// 校名去重基准：同一所学校的不同校区（括号或尾缀）合并成一条
function baseUniversityName(value) {
  const name = normalizeUniversityName(value)
    .replace(/[（(][^）)]*[）)]/g, (match) => (/校区|分校|院区/.test(match) ? '' : match))
    .trim();

  for (const suffix of ['校区', '院区', '分校']) {
    if (!name.endsWith(suffix)) continue;
    for (let cut = 1; cut <= 5; cut += 1) {
      const base = name.slice(0, name.length - suffix.length - cut).trim();
      if (base.length >= 4 && /(大学|学院|学校)$/.test(base)) return base;
    }
  }

  // 「XX学院南区」这类方位尾缀也要去掉
  if (/(大学|学院|学校)[东西南北中]区$/.test(name)) {
    return name.replace(/[东西南北中]区$/, '').trim();
  }
  return name;
}

function inferLevel(name) {
  const text = String(name || '');
  if (/职业|专科|高等专科|技师|高职/.test(text)) return '专科';
  if (/大学|学院/.test(text)) return '本科';
  return '未知';
}

// 高德 POI 是否可以作为高校保留
function shouldKeepUniversityName(name) {
  const text = normalizeUniversityName(name);
  if (text.length < 4) return false;
  // 必须是完整的校名结尾，排除「XX中心」「XX楼」等校内设施
  if (!/(大学|学院|学校)$/.test(text)) return false;
  // 校内院系与独立学院区分为难，出现两个校名主体的（如「某大学某学院」）一律剔除
  const bodyCount = (text.match(/大学|学院|学校/g) || []).length;
  if (bodyCount > 1) return false;
  if (/楼|馆|苑|园|中心|办公室|实验室|基地|公寓|食堂|广场|系$|所$/.test(text)) return false;
  return !EXCLUDE_WORDS.some((word) => text.includes(word));
}

function buildUniversityPoiId({ poiId, name, adcode, province }) {
  const normalized = normalizeUniversityName(name);
  if (poiId) return `amap:${String(poiId).trim()}`.slice(0, 80);
  if (adcode) return `gen:${String(adcode).trim()}:${normalized}`.slice(0, 80);
  return `gen:user:${String(province || '').trim()}:${normalized}`.slice(0, 80);
}

// 校区编码对同一所学校稳定：并发注册或重跑不会建出两个校区
function buildSchoolCode({ adcode, name }) {
  const hash = crypto.createHash('sha1').update(normalizeUniversityName(name)).digest('hex').slice(0, 6);
  const area = String(adcode || 'gen').replace(/[^0-9a-z]/gi, '').toLowerCase().slice(0, 8) || 'gen';
  return `cn-${area}-${hash}`.slice(0, 32);
}

function toRad(value) {
  return (value * Math.PI) / 180;
}

function distanceKm(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

function pickNearest(list, point, maxKm = NEAREST_RADIUS_KM, limit = 5) {
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return [];
  const rows = [];
  (Array.isArray(list) ? list : []).forEach((item) => {
    if (!item) return;
    // 多校区学校取最近的校区点位，避免用户在校门口匹配不到本校
    const points = [];
    if (item.center && Number.isFinite(item.center.lat) && Number.isFinite(item.center.lng)) {
      points.push(item.center);
    }
    (Array.isArray(item.campuses) ? item.campuses : []).forEach((campus) => {
      const center = campus && campus.center;
      if (center && Number.isFinite(center.lat) && Number.isFinite(center.lng)) points.push(center);
    });
    if (points.length === 0) return;

    let meters = Infinity;
    points.forEach((center) => {
      const distance = distanceKm(point, center) * 1000;
      if (distance < meters) meters = distance;
    });
    if (meters > maxKm * 1000) return;
    rows.push({ item, meters });
  });
  return rows
    .sort((a, b) => a.meters - b.meters)
    .slice(0, limit)
    .map((row) => ({ ...toPublicUniversity(row.item), distance: Math.round(row.meters) }));
}

// 对外只暴露展示所需字段，不泄露 poiId / adcode / source
function toPublicUniversity(doc) {
  if (!doc) return null;
  const schoolId = doc.schoolId ? String(doc.schoolId) : '';
  return {
    _id: doc._id,
    name: doc.name || '',
    province: doc.province || '',
    city: doc.city || '',
    level: doc.level || '未知',
    schoolId: schoolId || null,
    hasSchool: Boolean(schoolId)
  };
}

function clampLimit(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_LIMIT;
  return Math.min(Math.floor(parsed), MAX_LIMIT);
}

function invalidateUniversityCache() {
  invalidate('universities:');
}

async function searchUniversities({ q = '', province = '', level = '', limit = DEFAULT_LIMIT, offset = 0 } = {}) {
  const keyword = String(q || '').trim().slice(0, 40);
  const provinceText = String(province || '').trim().slice(0, 20);
  const levelText = String(level || '').trim();
  const size = clampLimit(limit);
  const skip = Math.max(0, Math.floor(Number(offset) || 0));
  const key = `universities:search:${keyword}|${provinceText}|${levelText}|${size}|${skip}`;

  return cached(key, SEARCH_TTL, async () => {
    const filter = { isActive: true };
    if (provinceText) filter.province = provinceText;
    if (['本科', '专科', '未知'].includes(levelText)) filter.level = levelText;
    if (keyword) filter.name = new RegExp(escapeRegex(keyword), 'i');

    const [rows, total] = await Promise.all([
      University.find(filter)
        .sort({ name: 1 })
        .skip(skip)
        .limit(size)
        .select('name province city level schoolId')
        .lean(),
      University.countDocuments(filter)
    ]);

    return { total, items: rows.map(toPublicUniversity) };
  });
}

async function loadLightList() {
  return cached('universities:light', LIGHT_TTL, () =>
    University.find({ isActive: true })
      .select('name province city level schoolId center campuses')
      .lean()
  );
}

async function nearestUniversities({ lat, lng, maxKm = NEAREST_RADIUS_KM, limit = 5 } = {}) {
  const point = { lat: Number(lat), lng: Number(lng) };
  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) {
    const error = new Error('定位坐标不合法');
    error.code = 'INVALID_COORDINATE';
    throw error;
  }
  const radius = Number.isFinite(Number(maxKm)) && Number(maxKm) > 0 ? Number(maxKm) : NEAREST_RADIUS_KM;
  const list = await loadLightList();
  return pickNearest(list, point, radius, Math.max(1, Math.min(Number(limit) || 5, 10)));
}

async function universityStats() {
  return cached('universities:stats', SEARCH_TTL, async () => {
    const [total, rows] = await Promise.all([
      University.countDocuments({ isActive: true }),
      University.aggregate([
        { $match: { isActive: true } },
        {
          $group: {
            _id: '$province',
            total: { $sum: 1 },
            linked: {
              $sum: { $cond: [{ $ifNull: ['$schoolId', false] }, 1, 0] }
            }
          }
        },
        { $sort: { total: -1 } }
      ])
    ]);
    const byProvince = rows.map((row) => ({
      province: row._id || '',
      total: row.total,
      linked: row.linked
    }));
    const linked = byProvince.reduce((sum, row) => sum + row.linked, 0);
    return { total, linked, byProvince };
  });
}

// 邀请码冲突时留空（schema sparse 允许），不阻塞建校
async function uniqueInviteCode() {
  for (let i = 0; i < 5; i += 1) {
    const code = generateInviteCode();
    if (!(await School.exists({ inviteCode: code }))) return code;
  }
  return '';
}

async function findLinkedSchool(university) {
  if (!university || !university.schoolId) return null;
  return School.findById(university.schoolId).lean();
}

/**
 * 按名录懒创建正式校区，幂等：
 * - 已关联且校区存在 → 直接复用
 * - 编码已存在（此前建过）→ 回填关联后复用
 * - 并发注册 → 靠 schoolId 的条件写入抢占，输家丢弃自己建的校区
 */
async function ensureSchoolForUniversity(university) {
  if (!university || !university._id) {
    const error = new Error('学校信息缺失');
    error.code = 'INVALID_UNIVERSITY';
    throw error;
  }

  const linked = await findLinkedSchool(university);
  if (linked) return { school: linked, created: false };

  const code = buildSchoolCode({ adcode: university.adcode, name: university.name });
  const existed = await School.findOne({ code }).lean();
  if (existed) {
    await University.updateOne({ _id: university._id, schoolId: null }, { $set: { schoolId: existed._id } });
    invalidateUniversityCache();
    return { school: existed, created: false };
  }

  const name = normalizeUniversityName(university.name);
  const address = `${university.province || ''}${university.city || ''}${name}`.slice(0, 120);

  let school;
  try {
    school = await School.create({
      name,
      code,
      address,
      province: university.province || '',
      center: { lat: university.center.lat, lng: university.center.lng },
      zoom: 16,
      source: 'catalog',
      inviteCode: await uniqueInviteCode()
    });
  } catch (error) {
    if (error && error.code === 11000) {
      const fallback = await School.findOne({ code }).lean();
      if (fallback) {
        await University.updateOne({ _id: university._id, schoolId: null }, { $set: { schoolId: fallback._id } });
        invalidateUniversityCache();
        return { school: fallback, created: false };
      }
    }
    throw error;
  }

  const claimed = await University.findOneAndUpdate(
    { _id: university._id, schoolId: null },
    { $set: { schoolId: school._id } },
    { new: true }
  );

  if (!claimed) {
    // 并发下已被别的请求关联：删掉自己刚建的，改用赢家的校区
    const fresh = await University.findById(university._id).select('schoolId').lean();
    if (fresh && fresh.schoolId && String(fresh.schoolId) !== String(school._id)) {
      const winner = await School.findById(fresh.schoolId).lean();
      if (winner) {
        await School.deleteOne({ _id: school._id }).catch(() => {});
        invalidateUniversityCache();
        return { school: winner, created: false };
      }
    }
    await University.updateOne({ _id: university._id }, { $set: { schoolId: school._id } });
  }

  invalidateUniversityCache();
  return { school, created: true };
}

/**
 * 用户自建校区（库里没有这所学校）时回写名录，方便同校同学之后直接搜到。
 * 只补名录、不新建校区；已有关联时保持原有关联。
 */
async function linkUniversityForUserSchool({ name, center, province = '', city = '', schoolId }) {
  const normalized = normalizeUniversityName(name);
  if (!normalized || !schoolId) return null;
  const poiId = buildUniversityPoiId({ name: normalized, province });

  const existed = await University.findOne({ poiId }).select('_id schoolId').lean();
  if (existed) {
    if (!existed.schoolId) {
      await University.updateOne({ _id: existed._id, schoolId: null }, { $set: { schoolId } });
      invalidateUniversityCache();
    }
    return existed._id;
  }

  try {
    const created = await University.create({
      name: normalized,
      province: String(province || '').slice(0, 20),
      city: String(city || '').slice(0, 20),
      center: { lat: center.lat, lng: center.lng },
      level: inferLevel(normalized),
      poiId,
      source: 'user',
      schoolId
    });
    invalidateUniversityCache();
    return created._id;
  } catch (error) {
    // 并发下同一学校已写入，忽略即可
    if (error && error.code === 11000) return null;
    throw error;
  }
}

module.exports = {
  NEAREST_RADIUS_KM,
  escapeRegex,
  normalizeUniversityName,
  baseUniversityName,
  inferLevel,
  shouldKeepUniversityName,
  buildUniversityPoiId,
  buildSchoolCode,
  pickNearest,
  toPublicUniversity,
  searchUniversities,
  nearestUniversities,
  universityStats,
  ensureSchoolForUniversity,
  linkUniversityForUserSchool,
  invalidateUniversityCache
};
