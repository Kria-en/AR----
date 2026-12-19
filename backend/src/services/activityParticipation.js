// 活动参与：解锁活动专属宝藏时自动把用户纳入活动。
// 组队活动与实时竞赛只有队伍维度才统计积分，未组队时自动创建一支以昵称命名的队伍，
// 保证「扫码/识别到活动宝藏点即可计分」，不需要先去活动页手动建队。
const Team = require('../models/Team');

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode(length = 4) {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

async function uniqueTeamCode(activityId) {
  for (let i = 0; i < 8; i += 1) {
    const code = randomCode();
    const exists = await Team.exists({ activityId, code });
    if (!exists) return code;
  }
  return randomCode(6);
}

/**
 * 确保用户已在活动队伍中：已在队伍内直接返回，否则自动建队。
 * 幂等：并发下唯一索引冲突会重试，第二次查询到已有队伍时返回未新建。
 */
async function ensureTeamParticipation({ activity, schoolId, user }) {
  if (!activity || !user) return { joined: false, team: null };
  const existing = await Team.findOne({ activityId: activity._id, members: user._id }).lean();
  if (existing) return { joined: false, team: existing };

  const name = `${String(user.nickname || '我').slice(0, 20)}的队伍`.slice(0, 30);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const team = await Team.create({
        schoolId: schoolId || activity.schoolId || null,
        activityId: activity._id,
        name,
        code: await uniqueTeamCode(activity._id),
        leaderId: user._id,
        members: [user._id]
      });
      return { joined: true, team: team.toObject() };
    } catch (error) {
      if (error && error.code === 11000) {
        const retried = await Team.findOne({ activityId: activity._id, members: user._id }).lean();
        if (retried) return { joined: false, team: retried };
        continue;
      }
      throw error;
    }
  }
  return { joined: false, team: null };
}

module.exports = { uniqueTeamCode, ensureTeamParticipation };
