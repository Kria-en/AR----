const test = require('node:test');
const assert = require('node:assert');
const jwt = require('jsonwebtoken');

// 本地从 .env 读取连接串，CI 通过环境变量注入
require('dotenv').config();

// 需要真实 MongoDB；未配置时跳过，保证纯函数测试不受影响
const HAS_DB = Boolean(process.env.MONGODB_URI);

test('接口集成：鉴权、批量导入、地理编码与看板权限', { skip: !HAS_DB && '需要 MONGODB_URI' }, async (t) => {
  const mongoose = require('mongoose');
  const { app } = require('../src/index');
  const User = require('../src/models/User');
  const School = require('../src/models/School');
  const University = require('../src/models/University');
  const SystemConfig = require('../src/models/SystemConfig');
  const AdminAuditLog = require('../src/models/AdminAuditLog');

  await mongoose.connect(process.env.MONGODB_URI);
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;

  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const adminUsername = `it_admin_${suffix}`;
  const userUsername = `it_user_${suffix}`;
  const schoolCode = `it_${suffix}`;
  const duplicateCode = schoolCode;
  // 高校名录：懒创建校区用例的临时数据
  const uniName = `集成测试大学${suffix}`;
  const uniUsernames = [`it_uni_a_${suffix}`, `it_uni_b_${suffix}`];
  let university = null;

  const config = await SystemConfig.findOne({ key: 'default' }).lean();
  const originalWebKey = config ? config.webServiceKey : '';
  await SystemConfig.updateOne(
    { key: 'default' },
    { $set: { webServiceKey: '' } },
    { upsert: true }
  );

  const superAdmin = await User.create({
    username: adminUsername,
    passwordHash: 'integration-secret',
    nickname: '集成超管',
    role: 'superadmin'
  });
  const normalUser = await User.create({
    username: userUsername,
    passwordHash: 'integration-secret',
    nickname: '集成用户',
    role: 'user'
  });

  const sign = (user) =>
    jwt.sign({ userId: user._id, v: Number(user.tokenVersion) || 0 }, process.env.JWT_SECRET, {
      expiresIn: '1h'
    });

  async function api(path, { method = 'GET', token, body } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (err) {
      data = text;
    }
    return { status: res.status, data };
  }

  t.after(async () => {
    try {
      await School.deleteMany({ code: { $regex: `^it_` } });
      await User.deleteMany({ username: { $in: [adminUsername, userUsername] } });
      await AdminAuditLog.deleteMany({ actorName: { $regex: '^it_admin_' } });
      // 名录用例：先删懒创建的校区，再删名录与注册用户
      if (university) {
        const linked = await University.findById(university._id).select('schoolId').lean();
        if (linked && linked.schoolId) await School.deleteOne({ _id: linked.schoolId });
        await University.deleteOne({ _id: university._id });
      }
      await User.deleteMany({ username: { $in: uniUsernames } });
      await SystemConfig.updateOne({ key: 'default' }, { $set: { webServiceKey: originalWebKey } });
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await mongoose.connection.close();
    }
  });

  const superToken = sign(superAdmin);
  const userToken = sign(normalUser);

  // 公开列表接口回归保护：曾因路由缺少 isAdminUser 导入导致 /api/treasures 返回 500
  for (const path of ['/treasures', '/tasks', '/schools']) {
    const res = await api(path);
    assert.equal(res.status, 200, `${path} 应返回 200`);
    assert.ok(Array.isArray(res.data), `${path} 应返回数组`);
  }

  await t.test('未登录访问管理接口返回 401', async () => {
    const res = await api('/admin/stats');
    assert.strictEqual(res.status, 401);
  });

  await t.test('普通用户访问管理接口返回 403', async () => {
    const res = await api('/admin/stats', { token: userToken });
    assert.strictEqual(res.status, 403);
  });

  await t.test('超级管理员可查看全校区看板', async () => {
    const res = await api('/admin/stats?days=7&schoolId=all', { token: superToken });
    assert.strictEqual(res.status, 200);
    assert.ok(res.data && res.data.overview);
  });

  await t.test('批量导入按行返回成功与失败', async () => {
    const res = await api('/schools/import', {
      method: 'POST',
      token: superToken,
      body: {
        rows: [
          { line: 2, name: '集成测试校区', code: schoolCode, lat: 28.7, lng: 115.8, zoom: 16 },
          { line: 3, name: '重复编码', code: duplicateCode, lat: 28.7, lng: 115.8 },
          { line: 4, name: '缺坐标', code: `${schoolCode}_n` },
          { line: 5, name: '地址行', code: `${schoolCode}_a`, address: '江西省南昌市红谷滩区' }
        ]
      }
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.created, 1);
    assert.strictEqual(res.data.failed, 3);
    const failed = res.data.results.filter((item) => item.status === 'failed');
    assert.ok(failed.some((item) => item.error.includes('重复')));
    assert.ok(failed.some((item) => item.error.includes('地址或经纬度')));
    assert.ok(failed.some((item) => item.error.includes('Web 服务 Key')));
  });

  await t.test('未配置 Web 服务 Key 时地理编码返回 GEOCODE_NOT_CONFIGURED', async () => {
    const res = await api('/system/geocode', {
      method: 'POST',
      token: superToken,
      body: { address: '江西省南昌市红谷滩区' }
    });
    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.data.code, 'GEOCODE_NOT_CONFIGURED');
  });

  await t.test('高校名录：关键词检索与统计可用', async () => {
    university = await University.create({
      name: uniName,
      province: '浙江省',
      city: '杭州市',
      adcode: '330106',
      center: { lat: 30.2741, lng: 120.1551 },
      level: '本科',
      poiId: `amap:it_${suffix}`
    });

    const res = await api(`/universities?q=${encodeURIComponent(uniName)}`);
    assert.strictEqual(res.status, 200);
    assert.ok(res.data.total >= 1);
    const hit = res.data.items.find((item) => item.name === uniName);
    assert.ok(hit, '应能搜到刚写入的名录学校');
    assert.strictEqual(hit.hasSchool, false);

    const stats = await api('/universities/stats');
    assert.strictEqual(stats.status, 200);
    assert.ok(stats.data.total >= 1);
  });

  await t.test('高校名录：普通用户不能一键建校', async () => {
    const res = await api(`/schools/from-university/${university._id}`, {
      method: 'POST',
      token: userToken
    });
    assert.strictEqual(res.status, 403);
  });

  await t.test('高校名录：按名录注册时懒创建校区，重复注册复用同一校区', async () => {
    const payload = {
      password: 'secret123',
      nickname: '名录用户'
    };
    const first = await api('/auth/register', {
      method: 'POST',
      body: {
        ...payload,
        username: uniUsernames[0],
        email: `${uniUsernames[0]}@example.com`,
        universityId: String(university._id)
      }
    });
    assert.strictEqual(first.status, 200);
    const schoolId = String(first.data.user.schoolId);
    assert.ok(schoolId, '注册后应归属到新建校区');

    const second = await api('/auth/register', {
      method: 'POST',
      body: {
        ...payload,
        username: uniUsernames[1],
        email: `${uniUsernames[1]}@example.com`,
        universityId: String(university._id)
      }
    });
    assert.strictEqual(second.status, 200);
    assert.strictEqual(String(second.data.user.schoolId), schoolId, '同校注册应复用同一校区');

    const school = await School.findById(schoolId).lean();
    assert.ok(school);
    assert.strictEqual(school.province, '浙江省');
    assert.strictEqual(school.source, 'catalog');
    assert.strictEqual(await School.countDocuments({ code: school.code }), 1);
  });

  await t.test('登出后旧 token 立即失效', async () => {
    const before = await api('/users/me', { token: userToken });
    assert.strictEqual(before.status, 200);

    const logout = await api('/auth/logout', { method: 'POST', token: userToken });
    assert.strictEqual(logout.status, 200);

    const after = await api('/users/me', { token: userToken });
    assert.strictEqual(after.status, 401);
  });
});
