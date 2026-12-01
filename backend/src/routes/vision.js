// 服务端地标识别接口：供小程序取帧上传，避免在小程序内加载识别模型。
const express = require('express');
const Treasure = require('../models/Treasure');
const { auth } = require('../middleware/auth');
const { requireSchool, schoolScope } = require('../middleware/school');
const { createRateLimiter } = require('../utils/rateLimit');
const recognizer = require('../services/visionRecognizer');

const router = express.Router();

// 小程序按 1~1.5 秒取一帧，限流放宽到每分钟 90 次
const recognizeLimiter = createRateLimiter({
  windowMs: 60000,
  max: 90,
  name: 'vision-recognize'
});
const MAX_IMAGE_LENGTH = 1.5 * 1024 * 1024;
const MAX_CANDIDATES = 50;

router.get('/status', auth, (req, res) => {
  res.json(recognizer.status());
});

// 识别当前帧：candidateIds 由客户端按 GPS 围栏预先过滤，缺省则按当前校区全量识别
router.post('/recognize', auth, requireSchool, async (req, res, next) => {
  try {
    const key = String(req.user._id);
    if (!(await recognizeLimiter(key))) {
      return res.status(429).json({ error: '识别太频繁，请稍后再试', code: 'RATE_LIMITED' });
    }

    const image = req.body && req.body.image;
    if (typeof image !== 'string' || !/^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(image)) {
      return res.status(400).json({ error: '请上传 base64 图片帧', code: 'INVALID_IMAGE' });
    }
    if (image.length > MAX_IMAGE_LENGTH) {
      return res.status(413).json({ error: '图片过大，请降低分辨率后重试', code: 'IMAGE_TOO_LARGE' });
    }

    const ids = Array.isArray(req.body.candidateIds)
      ? req.body.candidateIds
          .map((id) => String(id || '').trim())
          .filter(Boolean)
          .slice(0, MAX_CANDIDATES)
      : [];

    const query = { isActive: true, ...schoolScope(req) };
    // 未指定候选时排除竞赛专属点，与常规地图保持一致
    if (ids.length === 0) query.isCompetition = { $ne: true };
    else query._id = { $in: ids };

    const treasures = await Treasure.find(query)
      .select('name landmarkImage landmarkImages recognitionThreshold')
      .lean();

    if (treasures.length === 0) {
      return res.json({ best: null, top3: [], candidates: 0, reason: 'NO_CANDIDATES' });
    }

    const result = await recognizer.recognize({
      image,
      treasures,
      candidateIds: ids.length > 0 ? ids : null
    });

    res.json({
      best: result.best,
      top3: result.top3,
      candidates: treasures.length,
      costMs: result.costMs
    });
  } catch (err) {
    if (err && /参考图/.test(String(err.message))) {
      return res.status(500).json({ error: err.message, code: 'REFERENCE_IMAGE_ERROR' });
    }
    next(err);
  }
});

module.exports = router;
