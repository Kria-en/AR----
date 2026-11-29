// 实时竞赛：按队伍聚合活动时间窗内的解锁事件，以完成用时排名。
const EventLog = require('../models/EventLog');
const Team = require('../models/Team');

// 纯函数：把解锁事件映射到队伍，计算完赛用时并排序
// - 先按「是否完赛」分组，完赛队伍用时短者在前
// - 未完赛队伍按已打卡点位数、积分依次排序
function aggregateRaceTeams(teams, events, options = {}) {
  const startAt = options.startAt ? new Date(options.startAt).getTime() : 0;
  const checkpointIds = (options.checkpointIds || []).map(String);
  const required = new Set(checkpointIds);

  const byUser = new Map();
  (events || []).forEach((event) => {
    const userId = String(event.userId || event._id || '');
    if (!userId) return;
    if (!byUser.has(userId)) byUser.set(userId, []);
    byUser.get(userId).push(event);
  });

  const list = (teams || []).map((team) => {
    const members = team.members || [];
    const teamEvents = [];
    members.forEach((member) => {
      const id = String(member && member._id ? member._id : member);
      (byUser.get(id) || []).forEach((event) => teamEvents.push(event));
    });
    teamEvents.sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );

    const seen = new Set();
    let finishAt = null;
    let points = 0;
    let unlocks = 0;
    teamEvents.forEach((event) => {
      points += Number(event.points) || 0;
      unlocks += event.unlocks !== undefined ? Number(event.unlocks) || 0 : 1;
      const treasureId = String(event.treasureId || '');
      const eventTime = event.createdAt ? new Date(event.createdAt).getTime() : NaN;
      if (!Number.isFinite(eventTime)) return;
      if (treasureId && (!required.size || required.has(treasureId))) {
        seen.add(treasureId);
        if (!finishAt && required.size > 0 && seen.size >= required.size) {
          finishAt = eventTime;
        }
      }
    });

    const finished = Boolean(finishAt);
    return {
      teamId: String(team._id || ''),
      name: team.name || '未命名队伍',
      code: team.code || '',
      memberCount: members.length,
      members: members.map((member) => ({
        _id: String(member && member._id ? member._id : member),
        nickname: (member && member.nickname) || '队友'
      })),
      unlocks: unlocks,
      covered: seen.size,
      checkpointCount: required.size,
      points,
      finished,
      finishAt: finishAt ? new Date(finishAt).toISOString() : null,
      elapsedMs: finished ? Math.max(0, finishAt - startAt) : null
    };
  });

  list.sort((a, b) => {
    if (a.finished && b.finished) return a.elapsedMs - b.elapsedMs;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return (
      b.covered - a.covered ||
      b.points - a.points ||
      a.name.localeCompare(b.name, 'zh-Hans-CN')
    );
  });
  return list.map((team, index) => ({ ...team, rank: index + 1 }));
}

// 生成竞赛快照：各队完赛用时、打卡进度与剩余时间
async function buildRaceSnapshot(activity, now = new Date()) {
  const teams = await Team.find({ activityId: activity._id })
    .select('name code members')
    .populate('members', 'nickname')
    .lean();

  const memberIds = [];
  teams.forEach((team) =>
    (team.members || []).forEach((member) =>
      memberIds.push(member && member._id ? member._id : member)
    )
  );

  const events =
    memberIds.length > 0
      ? await EventLog.find({
          type: 'unlock',
          userId: { $in: memberIds },
          createdAt: { $gte: activity.startAt, $lte: activity.endAt },
          // 只统计该竞赛专属打卡点，避免常规宝藏计入排名
          ...(Array.isArray(activity.treasureIds) && activity.treasureIds.length
            ? { treasureId: { $in: activity.treasureIds } }
            : {})
        })
          .select('userId treasureId points createdAt')
          .sort({ createdAt: 1 })
          .lean()
      : [];

  const remainingMs = Math.max(0, new Date(activity.endAt).getTime() - now.getTime());
  return {
    activityId: String(activity._id),
    name: activity.name,
    startAt: activity.startAt,
    endAt: activity.endAt,
    remainingMs,
    finished: remainingMs <= 0,
    checkpointCount: (activity.treasureIds || []).length,
    teams: aggregateRaceTeams(teams, events, {
      startAt: activity.startAt,
      checkpointIds: activity.treasureIds
    }),
    updatedAt: now.toISOString()
  };
}

module.exports = { aggregateRaceTeams, buildRaceSnapshot };
