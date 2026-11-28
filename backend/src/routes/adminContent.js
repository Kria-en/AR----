// 后台内容工具：批量导入（JSON）与跨校区复制。
const express = require('express');
const Treasure = require('../models/Treasure');
const Task = require('../models/Task');
const School = require('../models/School');
const { auth, requireAdmin, requireSuperAdmin } = require('../middleware/auth');
const { requireSchool } = require('../middleware/school');
const { normalizeTreasurePayload } = require('../services/treasurePayload');
const { materializeImages } = require('../services/assetStore');
const router = express.Router();

function sanitizeImages(payload) {
  if (Array.isArray(payload.landmarkImages)) {
    payload.landmarkImages = materializeImages(payload.landmarkImages);
    payload.landmarkImage = payload.landmarkImages[0] || '';
  } else if (payload.landmarkImage) {
    payload.landmarkImage = materializeImages([payload.landmarkImage])[0] || '';
  }
  return payload;
}

function validateTreasure(raw = {}) {
  const errors = [];
  if (!String(raw.name || '').trim()) errors.push({ field: 'name', message: '缺少宝藏名称' });
  if (!String(raw.markerId || '').trim()) errors.push({ field: 'markerId', message: '缺少 MarkerID' });

  const loc = raw.location;
  if (loc && (loc.lat !== undefined || loc.lng !== undefined)) {
    const lat = Number(loc.lat);
    const lng = Number(loc.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      errors.push({ field: 'location.lat', message: '纬度不合法' });
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      errors.push({ field: 'location.lng', message: '经度不合法' });
    }
  }
  return errors;
}

function validateTask(raw = {}) {
  const errors = [];
  if (!raw.treasureMarkerId) errors.push({ field: 'treasureMarkerId', message: '缺少关联 MarkerID' });
  if (!raw.type) errors.push({ field: 'type', message: '缺少任务类型' });
  if (!String(raw.question || '').trim()) errors.push({ field: 'question', message: '缺少题目' });
  if (!String(raw.answer || '').trim()) errors.push({ field: 'answer', message: '缺少正确答案' });
  return errors;
}

// 预览：只校验与清洗，不落库、不写文件
router.post('/import/preview', auth, requireAdmin, async (req, res) => {
  try {
    const treasures = Array.isArray(req.body?.treasures) ? req.body.treasures : [];
    const tasks = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
    const errors = [];
    const cleanTreasures = [];
    const cleanTasks = [];

    treasures.forEach((raw, index) => {
      const itemErrors = validateTreasure(raw);
      if (itemErrors.length > 0) {
        itemErrors.forEach((item) => errors.push({ index, ...item }));
        return;
      }
      try {
        cleanTreasures.push(normalizeTreasurePayload(raw));
      } catch (error) {
        errors.push({ index, field: 'landmarkImages', message: error.message });
      }
    });

    tasks.forEach((raw, index) => {
      const itemErrors = validateTask(raw);
      if (itemErrors.length > 0) {
        itemErrors.forEach((item) => errors.push({ index, ...item }));
        return;
      }
      cleanTasks.push(raw);
    });

    // 校内 MarkerID 重复也视为错误
    const markerIds = cleanTreasures.map((item) => String(item.markerId));
    const duplicated = markerIds.filter((id, i) => markerIds.indexOf(id) !== i);
    Array.from(new Set(duplicated)).forEach((markerId) => {
      errors.push({ index: -1, field: 'markerId', message: `MarkerID 重复：${markerId}` });
    });

    res.json({
      ok: errors.length === 0,
      errors,
      treasures: cleanTreasures,
      tasks: cleanTasks
    });
  } catch (error) {
    res.status(500).json({ error: '预览校验失败' });
  }
});

router.post('/import', auth, requireAdmin, requireSchool, async (req, res) => {
  try {
    const treasures = Array.isArray(req.body?.treasures) ? req.body.treasures : [];
    const tasks = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
    const mode = req.body?.mode === 'create' ? 'create' : 'upsert';
    const schoolId = req.schoolId;

    const result = {
      created: { treasures: 0, tasks: 0 },
      updated: { treasures: 0, tasks: 0 },
      failed: []
    };
    const markerToId = new Map();

    for (let i = 0; i < treasures.length; i += 1) {
      const raw = treasures[i];
      const itemErrors = validateTreasure(raw);
      if (itemErrors.length > 0) {
        result.failed.push({ index: i, type: 'treasure', errors: itemErrors });
        continue;
      }
      try {
        const payload = sanitizeImages(normalizeTreasurePayload(raw));
        delete payload._id;
        payload.schoolId = schoolId;
        const existing = await Treasure.findOne({
          schoolId,
          markerId: payload.markerId
        }).select('_id');
        if (existing && mode === 'create') {
          result.failed.push({
            index: i,
            type: 'treasure',
            errors: [{ field: 'markerId', message: '该校区已存在相同 MarkerID' }]
          });
          markerToId.set(String(payload.markerId), existing._id);
          continue;
        }
        if (existing) {
          await Treasure.updateOne({ _id: existing._id }, { $set: payload });
          result.updated.treasures += 1;
          markerToId.set(String(payload.markerId), existing._id);
        } else {
          const created = await Treasure.create(payload);
          result.created.treasures += 1;
          markerToId.set(String(payload.markerId), created._id);
        }
      } catch (error) {
        result.failed.push({
          index: i,
          type: 'treasure',
          errors: [{ field: 'payload', message: error.message }]
        });
      }
    }

    for (let i = 0; i < tasks.length; i += 1) {
      const raw = tasks[i];
      const itemErrors = validateTask(raw);
      if (itemErrors.length > 0) {
        result.failed.push({ index: i, type: 'task', errors: itemErrors });
        continue;
      }
      try {
        const markerId = String(raw.treasureMarkerId);
        let treasureId = markerToId.get(markerId);
        if (!treasureId) {
          const treasure = await Treasure.findOne({ schoolId, markerId }).select('_id');
          if (!treasure) {
            result.failed.push({
              index: i,
              type: 'task',
              errors: [{ field: 'treasureMarkerId', message: `未找到宝藏：${markerId}` }]
            });
            continue;
          }
          treasureId = treasure._id;
          markerToId.set(markerId, treasureId);
        }

        const payload = {
          treasure: treasureId,
          schoolId,
          type: raw.type,
          question: String(raw.question || ''),
          options: Array.isArray(raw.options) ? raw.options.filter(Boolean) : [],
          answer: String(raw.answer || ''),
          hint: raw.hint || '',
          explanation: raw.explanation || '',
          rewardPoints: Number(raw.rewardPoints) >= 1 ? Number(raw.rewardPoints) : 5,
          difficulty: Number(raw.difficulty) >= 1 ? Number(raw.difficulty) : 1,
          aiGraded: raw.aiGraded === undefined ? true : Boolean(raw.aiGraded),
          isActive: raw.isActive === undefined ? true : Boolean(raw.isActive)
        };

        const existing = await Task.findOne({
          treasure: treasureId,
          schoolId,
          question: payload.question
        }).select('_id');
        if (existing && mode === 'create') {
          result.failed.push({
            index: i,
            type: 'task',
            errors: [{ field: 'question', message: '该宝藏下已存在相同题目' }]
          });
          continue;
        }
        if (existing) {
          await Task.updateOne({ _id: existing._id }, { $set: payload });
          result.updated.tasks += 1;
        } else {
          await Task.create(payload);
          result.created.tasks += 1;
        }
      } catch (error) {
        result.failed.push({
          index: i,
          type: 'task',
          errors: [{ field: 'payload', message: error.message }]
        });
      }
    }

    res.json(result);
  } catch (error) {
    res.status(500).json({ error: '导入失败' });
  }
});

// 生成目标校区内不冲突的 markerId
async function uniqueMarkerId(schoolId, base) {
  let candidate = base;
  let index = 0;
  // 上限保护，避免异常数据导致死循环
  while (index < 50) {
    const exists = await Treasure.exists({ schoolId, markerId: candidate });
    if (!exists) return candidate;
    index += 1;
    candidate = index === 1 ? `${base}-copy` : `${base}-copy${index}`;
  }
  return `${base}-copy-${Date.now()}`;
}

router.post('/schools/:sourceId/copy-content', auth, requireSuperAdmin, async (req, res) => {
  try {
    const { sourceId } = req.params;
    const { targetSchoolId } = req.body || {};
    if (!targetSchoolId) {
      return res.status(400).json({ error: '请选择目标校区', code: 'TARGET_REQUIRED' });
    }
    if (String(sourceId) === String(targetSchoolId)) {
      return res.status(400).json({ error: '源校区与目标校区不能相同', code: 'SAME_SCHOOL' });
    }

    const [source, target] = await Promise.all([
      School.findOne({ _id: sourceId, isActive: true }),
      School.findOne({ _id: targetSchoolId, isActive: true })
    ]);
    if (!source || !target) {
      return res.status(404).json({ error: '源校区或目标校区不存在', code: 'NOT_FOUND' });
    }

    const sourceTreasures = await Treasure.find({ schoolId: source._id });
    const result = {
      treasures: { created: 0, skipped: 0 },
      tasks: { created: 0, skipped: 0 }
    };
    const idMap = new Map();

    for (const item of sourceTreasures) {
      const existing = await Treasure.findOne({
        schoolId: target._id,
        markerId: item.markerId
      }).select('_id');
      if (existing) {
        idMap.set(String(item._id), existing._id);
        result.treasures.skipped += 1;
        continue;
      }

      const markerId = await uniqueMarkerId(target._id, item.markerId);
      const data = item.toObject();
      delete data._id;
      const copy = await Treasure.create({
        ...data,
        schoolId: target._id,
        markerId,
        createdAt: new Date()
      });
      idMap.set(String(item._id), copy._id);
      result.treasures.created += 1;
    }

    const sourceIds = Array.from(idMap.keys());
    const sourceTasks = await Task.find({
      schoolId: source._id,
      treasure: { $in: sourceIds }
    });

    for (const task of sourceTasks) {
      const targetTreasureId = idMap.get(String(task.treasure));
      if (!targetTreasureId) continue;

      const existing = await Task.findOne({
        schoolId: target._id,
        treasure: targetTreasureId,
        question: task.question
      }).select('_id');
      if (existing) {
        result.tasks.skipped += 1;
        continue;
      }

      await Task.create({
        ...(() => {
          const data = task.toObject();
          delete data._id;
          return data;
        })(),
        schoolId: target._id,
        treasure: targetTreasureId,
        createdAt: new Date()
      });
      result.tasks.created += 1;
    }

    res.json({ source: source.name, target: target.name, ...result });
  } catch (error) {
    console.error('[admin] 复制内容失败:', error);
    res.status(500).json({ error: '复制内容失败' });
  }
});

module.exports = router;
