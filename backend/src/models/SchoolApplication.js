const mongoose = require('mongoose');

// 学校入驻申请：公开提交，超管审核通过后自动建校区与管理员
const schoolApplicationSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 40 },
  code: { type: String, required: true, trim: true, lowercase: true, maxlength: 32, index: true },
  address: { type: String, default: '', trim: true, maxlength: 120 },
  contactName: { type: String, required: true, trim: true, maxlength: 20 },
  contactPhone: { type: String, required: true, trim: true, maxlength: 20 },
  contactEmail: { type: String, required: true, trim: true, maxlength: 60 },
  expectedUsers: { type: Number, default: 0, min: 0 },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending',
    index: true
  },
  reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewNote: { type: String, default: '', maxlength: 200 },
  reviewedAt: { type: Date },
  createdSchoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School' },
  createdAt: { type: Date, default: Date.now, index: true }
});

schoolApplicationSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('SchoolApplication', schoolApplicationSchema);
