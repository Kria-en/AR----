// 全国高校名录抓取：用高德 POI 搜索按「省 → 市」批量拉取高等院校，落地为离线 JSON。
// 用法：
//   node scripts/fetchUniversities.js                        # 抓全国
//   node scripts/fetchUniversities.js --provinces=浙江省,江西省
//   node scripts/fetchUniversities.js --dry-run              # 只统计不写文件
//   node scripts/fetchUniversities.js --refresh              # 忽略市级缓存重新抓
// Key 来源：环境变量 AMAP_WEB_SERVICE_KEY → 数据库 SystemConfig.webServiceKey
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { PROVINCES } = require('../src/utils/province');
const {
  shouldKeepUniversityName,
  normalizeUniversityName,
  baseUniversityName,
  inferLevel,
  buildUniversityPoiId
} = require('../src/services/university');

const AMAP_HOST = 'https://restapi.amap.com';
// 高德 POI 分类码 141201 = 高等院校
const UNIVERSITY_TYPE = '141201';
const PAGE_SIZE = 25;
const MAX_PAGES = 20;
// 请求间隔：避开 Web 服务 QPS 限制
const INTERVAL_MS = 350;
const RETRY = 3;
const OUT_FILE = path.join(__dirname, '..', 'src', 'data', 'universities.json');
const CACHE_DIR = path.join(__dirname, '..', '.cache', 'amap-poi');

function parseArgs(argv) {
  const args = {
    provinces: [],
    dryRun: false,
    refresh: false,
    merge: false,
    out: OUT_FILE,
    maxPages: MAX_PAGES,
    key: ''
  };
  argv.slice(2).forEach((item) => {
    if (item === '--dry-run') args.dryRun = true;
    else if (item === '--refresh') args.refresh = true;
    else if (item === '--merge') args.merge = true;
    else if (item.startsWith('--key=')) args.key = item.slice('--key='.length).trim();
    else if (item.startsWith('--provinces=')) {
      args.provinces = item
        .slice('--provinces='.length)
        .split(',')
        .map((text) => text.trim())
        .filter(Boolean);
    } else if (item.startsWith('--out=')) args.out = item.slice('--out='.length);
    else if (item.startsWith('--max-pages=')) {
      const parsed = Number(item.slice('--max-pages='.length));
      if (Number.isFinite(parsed) && parsed > 0) args.maxPages = Math.min(parsed, MAX_PAGES);
    }
  });
  return args;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// 合并模式读取已有文件：文件缺失或损坏时按空数组处理
function safeReadJson(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(raw) ? raw : [];
  } catch (error) {
    return [];
  }
}

async function resolveKey() {
  const envKey = String(process.env.AMAP_WEB_SERVICE_KEY || '').trim();
  if (envKey) return envKey;

  const mongoose = require('mongoose');
  const uri = String(process.env.MONGODB_URI || '').trim();
  if (!uri) return '';
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000, family: 4 });
    const SystemConfig = require('../src/models/SystemConfig');
    const config = await SystemConfig.findOne({ key: 'default' }).lean();
    const key = String((config && config.webServiceKey) || '').trim();
    await mongoose.disconnect();
    return key;
  } catch (error) {
    console.warn('读取数据库中的高德 Key 失败：', error.message);
    try {
      await mongoose.disconnect();
    } catch (e) {
      // ignore
    }
    return '';
  }
}

async function requestJson(pathname, params) {
  const url = new URL(pathname, AMAP_HOST);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, String(value)));
  let lastError = null;
  for (let attempt = 1; attempt <= RETRY; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (String(data.status) !== '1') throw new Error(data.info || '高德接口返回失败');
      return data;
    } catch (error) {
      lastError = error;
      await sleep(800 * attempt);
    }
  }
  throw lastError;
}

// 省级下辖市（直辖市为其下辖区），用于逐市抓取，避免省级分页上限漏采
async function listCities(key, province) {
  const data = await requestJson('/v3/config/district', {
    key,
    keywords: province,
    subdistrict: 1,
    extensions: 'base'
  });
  const root = Array.isArray(data.districts) ? data.districts[0] : null;
  const children = root && Array.isArray(root.districts) ? root.districts : [];
  const rootAdcode = root && root.adcode ? String(root.adcode) : '';
  if (children.length === 0) {
    return { rootAdcode, cities: rootAdcode ? [{ adcode: rootAdcode, name: root.name || province }] : [] };
  }
  // 直辖市下辖的是「区」，直接用省级 adcode 查询才拿得到 POI
  if (children[0] && children[0].level && children[0].level !== 'city') {
    return { rootAdcode, cities: rootAdcode ? [{ adcode: rootAdcode, name: root.name || province }] : [] };
  }
  return {
    rootAdcode,
    cities: children
      .filter((item) => item && item.adcode && String(item.level || 'city') !== 'street')
      .map((item) => ({ adcode: String(item.adcode), name: item.name || '' }))
  };
}

function cachePath(adcode) {
  return path.join(CACHE_DIR, `${adcode}.json`);
}

function readCache(adcode) {
  try {
    const file = cachePath(adcode);
    if (!fs.existsSync(file)) return null;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(raw) ? raw : null;
  } catch (error) {
    return null;
  }
}

function writeCache(adcode, rows) {
  if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(cachePath(adcode), JSON.stringify(rows), 'utf8');
}

// 单市抓取：翻页直到不足一页或无结果
async function fetchCity(key, city, maxPages) {
  const rows = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const data = await requestJson('/v3/place/text', {
      key,
      types: UNIVERSITY_TYPE,
      city: city.adcode,
      citylimit: 'true',
      offset: PAGE_SIZE,
      // 高德 v3 POI 搜索的翻页参数是 page（不是 pageNum）
      page,
      extensions: 'base'
    });
    const pois = Array.isArray(data.pois) ? data.pois : [];
    pois.forEach((poi) => rows.push(poi));
    await sleep(INTERVAL_MS);
    if (pois.length < PAGE_SIZE) break;
  }
  writeCache(city.adcode, rows);
  return rows;
}

// POI 坐标是「经度,纬度」字符串，这里统一成 { lat, lng }
function parseLocation(location) {
  const [lngText, latText] = String(location || '').split(',');
  const lng = Number(lngText);
  const lat = Number(latText);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

function normalizePoi(poi, city) {
  if (!poi) return null;
  if (String(poi.typecode || '') !== UNIVERSITY_TYPE) return null;
  const rawName = normalizeUniversityName(poi.name);
  // 先归一到主体校名，再判断是否属于高校，避免「XX大学(东区)」被后缀规则误杀
  const name = baseUniversityName(rawName);
  if (!shouldKeepUniversityName(name)) return null;
  const center = parseLocation(poi.location);
  if (!center) return null;

  const adcode = String(poi.adcode || city.adcode || '').trim();
  return {
    name,
    rawName,
    province: String(poi.pname || '').trim(),
    city: String(poi.cityname || city.name || '').trim(),
    district: String(poi.adname || '').trim(),
    adcode,
    center,
    level: inferLevel(name),
    poiId: buildUniversityPoiId({ poiId: poi.id, name, adcode })
  };
}

async function main() {
  const args = parseArgs(process.argv);
  const key = args.key || (await resolveKey());
  if (!key) {
    console.error(
      '未找到高德 Web 服务 Key：可用 --key=<Key> 直接传入，或设置环境变量 AMAP_WEB_SERVICE_KEY，' +
        '或在「校区管理 → 平台设置」中填写 webServiceKey 后重试。'
    );
    process.exit(1);
  }

  const provinces = args.provinces.length ? args.provinces : PROVINCES;
  const unknown = provinces.filter((item) => !PROVINCES.includes(item));
  if (unknown.length) {
    console.error(`未知省份：${unknown.join(', ')}`);
    process.exit(1);
  }

  console.log(`开始抓取 ${provinces.length} 个省级行政区的高等院校 POI…`);
  const collected = [];
  const perProvince = [];

  for (const province of provinces) {
    let listed = { rootAdcode: '', cities: [] };
    try {
      listed = await listCities(key, province);
    } catch (error) {
      console.warn(`[${province}] 获取下辖市失败：${error.message}`);
      continue;
    }
    const cities = listed.cities;
    await sleep(INTERVAL_MS);

    let provinceCount = 0;
    for (const city of cities) {
      const cached = args.refresh ? null : readCache(city.adcode);
      let pois = cached;
      if (!pois) {
        try {
          pois = await fetchCity(key, city, args.maxPages);
        } catch (error) {
          console.warn(`[${province}/${city.name}] 抓取失败：${error.message}`);
          continue;
        }
      }
      // 直辖市/省直辖等城市节点可能查不到 POI，回退到省级 adcode 再查一次
      if (pois.length === 0 && listed.rootAdcode && listed.rootAdcode !== city.adcode) {
        const fallback = { adcode: listed.rootAdcode, name: province };
        pois = (args.refresh ? null : readCache(fallback.adcode)) || (await fetchCity(key, fallback, args.maxPages));
        pois.forEach((poi) => {
          if (poi && !poi.pname) poi.pname = province;
        });
      }
      pois.forEach((poi) => {
        const normalized = normalizePoi(poi, city);
        if (!normalized) return;
        if (!normalized.province) normalized.province = province;
        collected.push(normalized);
        provinceCount += 1;
      });
    }
    perProvince.push({ province, cities: cities.length, count: provinceCount });
    console.log(`[${province}] ${cities.length} 个市，抓到 ${provinceCount} 条记录`);
  }

  // 去重：同一「主体校名 + 省份」保留一条，其余校区点位收进 campuses 供定位匹配
  const picked = new Map();
  collected.forEach((item) => {
    const key = `${item.name}|${item.province}`;
    const existed = picked.get(key);
    if (!existed) {
      picked.set(key, { ...item, campuses: [] });
      return;
    }
    // 名称更干净的那条作为主记录，被替换下来的也把点位留下
    const cleaner = item.rawName === item.name;
    if (cleaner && existed.rawName !== existed.name) {
      existed.campuses.push({ name: existed.rawName, center: existed.center });
      existed.name = item.name;
      existed.rawName = item.rawName;
      existed.center = item.center;
      existed.poiId = item.poiId;
      existed.adcode = item.adcode;
      existed.district = item.district;
      existed.city = item.city;
      return;
    }
    const samePoint = (existed.campuses || []).some(
      (campus) =>
        Math.abs(campus.center.lat - item.center.lat) < 0.0002 &&
        Math.abs(campus.center.lng - item.center.lng) < 0.0002
    );
    if (!samePoint) existed.campuses.push({ name: item.rawName, center: item.center });
  });

  const rows = [...picked.values()].map(({ rawName, ...rest }) => ({
    ...rest,
    campuses: (rest.campuses || []).slice(0, 20)
  }));

  // --merge：与已有文件合并（按 poiId 与「校名 + 城市」去重），用于分批补抓
  const existing = args.merge && fs.existsSync(args.out) ? safeReadJson(args.out) : [];
  const merged = new Map();
  [...existing, ...rows].forEach((item) => {
    const key = `${item.poiId}|${item.name}|${item.city}`;
    if (!merged.has(key)) merged.set(key, item);
  });
  const output = [...merged.values()];
  output.sort((a, b) => `${a.province}${a.name}`.localeCompare(`${b.province}${b.name}`, 'zh-Hans-CN'));

  console.log('\n========== 汇总 ==========');
  perProvince
    .sort((a, b) => b.count - a.count)
    .forEach((row) => console.log(`${row.province}\t${row.count}`));
  console.log(`原始 ${collected.length} 条，去重后 ${rows.length} 条`);
  if (args.merge) console.log(`合并已有文件后共 ${output.length} 条`);

  if (args.dryRun) {
    console.log('--dry-run：未写入文件');
    return;
  }

  const target = args.out;
  const dir = path.dirname(target);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(output, null, 2)}\n`, 'utf8');
  console.log(`已写入 ${target}`);
}

main().catch((error) => {
  console.error('抓取失败：', error);
  process.exit(1);
});
