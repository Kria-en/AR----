const test = require('node:test');
const assert = require('node:assert/strict');
const {
  escapeRegex,
  normalizeUniversityName,
  baseUniversityName,
  inferLevel,
  shouldKeepUniversityName,
  buildUniversityPoiId,
  buildSchoolCode,
  pickNearest,
  toPublicUniversity
} = require('../src/services/university');

test('搜索关键词转义正则元字符', () => {
  assert.equal(escapeRegex('浙江(大学)'), '浙江\\(大学\\)');
  assert.equal(escapeRegex('a.b*c'), 'a\\.b\\*c');
  assert.equal(escapeRegex(null), '');
});

test('校名规范化：全角括号、多余空白与长度截断', () => {
  assert.equal(normalizeUniversityName('  浙江大学（紫金港校区） '), '浙江大学(紫金港校区)');
  assert.equal(normalizeUniversityName('江西   农业大学'), '江西 农业大学');
  assert.equal(normalizeUniversityName('').length, 0);
  assert.equal(normalizeUniversityName('大'.repeat(60)).length, 40);
});

test('校名去重基准：同一学校的多个校区合并为主体校名', () => {
  assert.equal(baseUniversityName('浙江大学(紫金港校区)'), '浙江大学');
  assert.equal(baseUniversityName('浙江大学（华家池校区）'), '浙江大学');
  assert.equal(baseUniversityName('杭州师范大学仓前校区'), '杭州师范大学');
  assert.equal(baseUniversityName('浙江大学东校区'), '浙江大学');
  assert.equal(baseUniversityName('某某职业技术学院(滨海校区西区)'), '某某职业技术学院');
  // 不含校区后缀的校名保持原样
  assert.equal(baseUniversityName('北京大学'), '北京大学');
  assert.equal(baseUniversityName('中国科学技术大学'), '中国科学技术大学');
});

test('层次推断：本科 / 专科 / 未知', () => {
  assert.equal(inferLevel('浙江大学'), '本科');
  assert.equal(inferLevel('江西农业大学'), '本科');
  assert.equal(inferLevel('浙江金融职业学院'), '专科');
  assert.equal(inferLevel('某某高等专科学校'), '专科');
  assert.equal(inferLevel('某某技师学院'), '专科');
  assert.equal(inferLevel('某某中心'), '未知');
});

test('POI 名称过滤：保留高校，剔除附属单位与校内设施', () => {
  assert.equal(shouldKeepUniversityName('浙江大学'), true);
  assert.equal(shouldKeepUniversityName('浙江金融职业学院'), true);
  assert.equal(shouldKeepUniversityName('中国美术学院'), true);
  assert.equal(shouldKeepUniversityName('浙江大学附属中学'), false);
  assert.equal(shouldKeepUniversityName('某某考研培训学院'), false);
  assert.equal(shouldKeepUniversityName('某某大学科技园'), false);
  assert.equal(shouldKeepUniversityName('某某大学分校'), false);
  // 校内院系、训练中心、楼宇一律剔除
  assert.equal(shouldKeepUniversityName('浙江大学计算机学院'), false);
  assert.equal(shouldKeepUniversityName('中国计量大学工程训练中心'), false);
  assert.equal(shouldKeepUniversityName('杭州师范大学-仁园'), false);
  // 名称过短或不含高校后缀的直接丢弃
  assert.equal(shouldKeepUniversityName('食堂'), false);
  assert.equal(shouldKeepUniversityName('蓝翔技校'), false);
});

test('名录幂等键：高德 POI 优先，其次 adcode，最后按省份兜底', () => {
  assert.equal(buildUniversityPoiId({ poiId: 'B001', name: '浙江大学' }), 'amap:B001');
  assert.equal(
    buildUniversityPoiId({ name: '浙江大学', adcode: '330106' }),
    'gen:330106:浙江大学'
  );
  assert.equal(
    buildUniversityPoiId({ name: '浙江大学', province: '浙江省' }),
    'gen:user:浙江省:浙江大学'
  );
  // 同一学校重复计算结果一致，保证导入幂等
  assert.equal(
    buildUniversityPoiId({ name: '浙江大学（紫金港）', province: '浙江省' }),
    buildUniversityPoiId({ name: '浙江大学(紫金港)', province: '浙江省' })
  );
});

test('校区编码：稳定、合法且不同学校不冲突', () => {
  const code = buildSchoolCode({ adcode: '330106', name: '浙江大学' });
  assert.match(code, /^[a-z0-9_-]{2,32}$/);
  assert.ok(code.length <= 32);
  assert.equal(code, buildSchoolCode({ adcode: '330106', name: '浙江大学' }));
  assert.equal(code, buildSchoolCode({ adcode: '330106', name: ' 浙江大学 ' }));
  assert.notEqual(code, buildSchoolCode({ adcode: '330106', name: '浙江工业大学' }));
  // 缺 adcode 时用 gen 占位，仍需满足后端编码规则
  assert.match(buildSchoolCode({ name: '某某学院' }), /^[a-z0-9_-]{2,32}$/);
});

test('最近学校匹配：按 8 公里半径过滤并按距离排序', () => {
  const list = [
    { _id: 'a', name: '近的大学', center: { lat: 30.2, lng: 120.2 }, level: '本科' },
    { _id: 'b', name: '很远的大学', center: { lat: 31.2, lng: 121.2 }, level: '本科' },
    { _id: 'c', name: '稍远的大学', center: { lat: 30.22, lng: 120.22 }, level: '本科' }
  ];
  const result = pickNearest(list, { lat: 30.19, lng: 120.19 }, 8, 5);
  assert.equal(result.length, 2);
  assert.equal(result[0]._id, 'a');
  assert.equal(result[1]._id, 'c');
  assert.ok(result[0].distance < result[1].distance);
  // 非法坐标返回空结果，不抛错
  assert.deepEqual(pickNearest(list, { lat: NaN, lng: 1 }, 8, 5), []);
  assert.deepEqual(pickNearest(null, { lat: 30, lng: 120 }, 8, 5), []);
});

test('公开字段白名单：不泄露 poiId / adcode / source', () => {
  const payload = toPublicUniversity({
    _id: 'u1',
    name: '浙江大学',
    province: '浙江省',
    city: '杭州市',
    level: '本科',
    schoolId: null,
    poiId: 'amap:B001',
    adcode: '330106',
    source: 'amap',
    center: { lat: 30.2, lng: 120.2 }
  });
  assert.deepEqual(Object.keys(payload).sort(), [
    '_id',
    'city',
    'hasSchool',
    'level',
    'name',
    'province',
    'schoolId'
  ]);
  assert.equal(payload.hasSchool, false);
  assert.equal(toPublicUniversity(null), null);
});
