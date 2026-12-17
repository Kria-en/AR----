// 全国高校名录：只承载学校基础信息与坐标，不承载任何业务数据。
// 用户注册选中名录中的学校时才懒创建正式校区（School），避免上万个空校区与管理员账号。
const mongoose = require('mongoose');

const universitySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 40 },
  province: { type: String, default: '', trim: true, maxlength: 20, index: true },
  city: { type: String, default: '', trim: true, maxlength: 20 },
  district: { type: String, default: '', trim: true, maxlength: 20 },
  // 高德行政区编码，用于生成稳定的校区编码
  adcode: { type: String, default: '', trim: true, maxlength: 12 },
  center: {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true }
  },
  // 同一学校的多个校区点位：用于按定位匹配最近学校时不会漏掉非主校区
  campuses: [
    {
      _id: false,
      name: { type: String, default: '', trim: true, maxlength: 60 },
      center: {
        lat: { type: Number, required: true },
        lng: { type: Number, required: true }
      }
    }
  ],
  level: { type: String, enum: ['本科', '专科', '未知'], default: '未知' },
  // 幂等键：高德 POI id 优先，缺失时用 adcode + 校名生成
  poiId: { type: String, required: true, trim: true, maxlength: 80 },
  source: { type: String, enum: ['amap', 'user', 'manual'], default: 'amap' },
  // 已懒创建（或已存在）的正式校区；为空表示尚未建校
  schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', default: null, index: true },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

// 搜索按校名前缀/模糊命中，省份用于筛选与统计
universitySchema.index({ name: 1 });
universitySchema.index({ province: 1, name: 1 });
universitySchema.index({ poiId: 1 }, { unique: true });

module.exports = mongoose.model('University', universitySchema);
