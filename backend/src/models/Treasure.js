const mongoose = require('mongoose');

const treasureSchema = new mongoose.Schema({
  // 所属校区：多校区逻辑隔离
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  // 活动专属宝藏点：绑定活动后，解锁/答题产出该活动的限时积分，活动结束即失效
  activityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Activity', default: null, index: true },
  name: { type: String, required: true },
  description: { type: String },
  markerId: { type: String, required: true },
  markerImage: { type: String },
  image: { type: String },
  // 地标识别参考图：base64 DataURL 或同源路径（如 /landmarks/xx.jpg）
  landmarkImage: { type: String, default: '' },
  // 多角度参考图（最多 3 张），识别时取最高分；为空时回退 landmarkImage
  landmarkImages: [{ type: String }],
  // AR 3D 模型地址（GLB/GLTF），默认使用项目内置宝箱，加载失败时回退程序化水晶
  modelUrl: { type: String, default: '/models/treasure-chest.glb' },
  // 余弦相似度阈值，命中该值以上视为识别成功
  recognitionThreshold: { type: Number, default: 0.72 },
  // 地理围栏：仅在该半径内的地标参与识别（与解锁用的 radius 区分）
  recognitionRadius: { type: Number, default: 150 },
  // 地理位置与定位校验
  location: {
    lat: { type: Number },
    lng: { type: Number }
  },
  radius: { type: Number, default: 80 },
  requireLocation: { type: Boolean, default: false },
  rewardPoints: { type: Number, default: 10 },
  // 解锁刷新周期（天）：到期后宝藏重新锁定，可再次识别解锁并获得积分；0 表示永不刷新
  refreshDays: { type: Number, default: 30, min: 0, max: 365 },
  difficulty: { type: Number, default: 1 },
  storyFragment: { type: String },
  // AI 角色人格：由管理员在「AI 工坊」生成并采纳后写入
  aiPersona: {
    name: { type: String, default: '' },
    title: { type: String, default: '' },
    tone: { type: String, default: '' },
    greeting: { type: String, default: '' },
    knowledge: [{ type: String }]
  },
  isActive: { type: Boolean, default: true },
  // 竞赛专属宝藏点：不出现在常规地图与常规 AR 识别中
  isCompetition: { type: Boolean, default: false },
  // 赞助商户：开箱奖励弹窗展示「本点位由 XX 赞助」
  sponsorMerchantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Merchant', default: null },
  createdAt: { type: Date, default: Date.now }
});

// markerId 仅在同一校区内唯一
treasureSchema.index({ schoolId: 1, markerId: 1 }, { unique: true });

module.exports = mongoose.model('Treasure', treasureSchema);
