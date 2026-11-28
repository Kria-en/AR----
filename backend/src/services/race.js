// 实时竞赛：按队伍聚合活动时间窗内的解锁事件，不依赖 EventLog 结构变更。
const EventLog = require('../models/EventLog');
const Team = require('../models/Team');

// 纯函数：把事件统计映射到队伍成员并排序
function aggregateRaceTeams(teams, rows) {
  const stats = new Map();
  (rows || []).forEach((row) => {
    stats.set(String(row._id), {
      unlocks: Number(row.unlocks) || 0,
      points: Number(row.points) || 0
    });
  });

  const list = (teams || []).map((team) => {
    const members = team.members || [];
    let unlocks = 0;
    let points = 0;
    members.forEach((member) => {
      const id = String(member && member._id ? member._id : member);
      const stat = stats.get(id);
      if (stat) {
        unlocks += stat.unlocks;
        points += stat.points;
      }
    });
    return {
      teamId: String(team._id || ''),
      name: team.name || '未命名队伍',
      code: team.code || '',
      memberCount: members.length,
      unlocks,
      points
    };
  });

  list.sort(
    (a, b) =>
      b.unlocks - a.unlocks ||
      b.points - a.points ||
      a.name.localeCompare(b.name, 'zh-Hans-CN')
  );
  return list.map((team, index) => ({ ...team, rank: index + 1 }));
}

// 生成竞赛快照：各队解锁数、积分、剩余时间
async function buildRaceSnapshot(activity, now = new Date()) {
  const teams = await Team.find({ activityId: activity._id })
    .select('name code members')
    .lean();

  const memberIds = [];
  teams.forEach((team) => (team.members || []).forEach((id) => memberIds.push(id)));

  const rows =
    memberIds.length > 0
      ? await EventLog.aggregate([
          {
            $match: {
              type: 'unlock',
              userId: { $in: memberIds },
              createdAt: { $gte: activity.startAt, $lte: activity.endAt }
            }
          },
          {
            $group: {
              _id: '$userId',
              unlocks: { $sum: 1 },
              points: { $sum: '$points' }
            }
          }
        ])
      : [];

  const remainingMs = Math.max(0, new Date(activity.endAt).getTime() - now.getTime());
  return {
    activityId: String(activity._id),
    name: activity.name,
    startAt: activity.startAt,
    endAt: activity.endAt,
    remainingMs,
    finished: remainingMs <= 0,
    teams: aggregateRaceTeams(teams, rows),
    updatedAt: now.toISOString()
  };
}

module.exports = { aggregateRaceTeams, buildRaceSnapshot };
