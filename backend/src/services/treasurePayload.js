// 宝藏写入参数清洗：参考图数量/体积、识别围栏半径。
// 抽成独立服务便于单元测试，路由仅负责持久化。
const mongoose = require('mongoose');

const MAX_REFERENCE_IMAGES = 3;
// base64 字符串约 300KB 图片
const MAX_IMAGE_LENGTH = 400000;

function normalizeTreasurePayload(body) {
  const payload = { ...(body || {}) };

  if (Array.isArray(payload.landmarkImages)) {
    const images = payload.landmarkImages
      .filter((src) => typeof src === 'string' && src)
      .slice(0, MAX_REFERENCE_IMAGES);
    if (images.some((src) => src.length > MAX_IMAGE_LENGTH)) {
      const error = new Error('单张参考图过大，请压缩后重试');
      error.code = 'IMAGE_TOO_LARGE';
      throw error;
    }
    payload.landmarkImages = images;
    // 同步首图到旧字段，兼容旧逻辑
    if (!payload.landmarkImage) payload.landmarkImage = images[0] || '';
  }

  if (payload.recognitionRadius !== undefined) {
    const radius = Number(payload.recognitionRadius);
    payload.recognitionRadius = Number.isFinite(radius)
      ? Math.min(1000, Math.max(20, radius))
      : 150;
  }

  // 刷新周期：0 表示永不刷新，超出范围按边界处理
  if (payload.refreshDays !== undefined) {
    const days = Math.round(Number(payload.refreshDays));
    payload.refreshDays = Number.isFinite(days) ? Math.min(365, Math.max(0, days)) : 0;
  }

  // 赞助商户：只接受合法 ObjectId，其余置空
  if (payload.sponsorMerchantId !== undefined) {
    payload.sponsorMerchantId = mongoose.isValidObjectId(payload.sponsorMerchantId)
      ? payload.sponsorMerchantId
      : null;
  }

  // 活动专属宝藏：绑定活动后产出该活动的限时积分
  if (payload.activityId !== undefined) {
    payload.activityId = mongoose.isValidObjectId(payload.activityId) ? payload.activityId : null;
  }

  return payload;
}

module.exports = { normalizeTreasurePayload, MAX_REFERENCE_IMAGES, MAX_IMAGE_LENGTH };
