const mongoose = require('mongoose');

// 校区活动：时间窗内按倍率/固定加分奖励积分，并支持组队寻宝与签到
const activitySchema = new mongoose.Schema({
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', index: true },
  name: { type: String, required: true, trim: true, maxlength: 60 },
  description: { type: String, default: '' },
  // solo：普通积分活动；team：多人组队寻宝；race：限时实时竞赛
  type: { type: String, enum: ['solo', 'team', 'race'], default: 'solo' },
  // 积分类型：normal 常规积分（计入用户总积分，活动结束不清零）；
  // limited 限时积分（活动内单独记账，活动结束即失效）
  pointMode: { type: String, enum: ['normal', 'limited'], default: 'normal' },
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  rewardMultiplier: { type: Number, default: 1, min: 1, max: 5 },
  // 固定额外加分（在倍率计算后叠加）
  bonusPoints: { type: Number, default: 0, min: 0, max: 200 },
  // 奖励适用范围：all 全部宝藏；treasures 仅指定宝藏
  scope: { type: String, enum: ['all', 'treasures'], default: 'all' },
  treasureIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Treasure' }],
  // 每人活动期间最多获得奖励的次数，0 表示不限
  maxRewardsPerUser: { type: Number, default: 0, min: 0, max: 999 },
  // 参与人群：all 所有人；new 仅新用户（尚未解锁/答题）
  audience: { type: String, enum: ['all', 'new'], default: 'all' },
  bannerText: { type: String, default: '', maxlength: 80 },
  themeColor: { type: String, default: '#f5b544', maxlength: 20 },
  // 活动封面图：同源路径或外链，为空时前端使用默认封面
  coverImage: { type: String, default: '', maxlength: 300 },
  checkinEnabled: { type: Boolean, default: false },
  checkinPoints: { type: Number, default: 0, min: 0, max: 100 },
  // 组队活动人数上限，0 表示不限
  teamSize: { type: Number, default: 0, min: 0, max: 20 },
  // 竞赛时长（分钟），0 表示直接使用活动起止时间
  raceDuration: { type: Number, default: 0, min: 0, max: 180 },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Activity', activitySchema);
