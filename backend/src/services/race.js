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
    // 积分按「队伍解锁的宝藏点」去重统计：组队共享解锁时同一宝藏会有多条事件，
    // 队伍总分仍按每个宝藏点只计一次，避免队伍分数随人数翻倍
    const pointsByTreasure = new Map();
    let extraPoints = 0;
    let unlocks = 0;
    teamEvents.forEach((event) => {
      const treasureId = String(event.treasureId || '');
      const eventPoints = Number(event.points) || 0;
      if (treasureId) {
        if (!pointsByTreasure.has(treasureId)) unlocks += 1;
        pointsByTreasure.set(
          treasureId,
          Math.max(pointsByTreasure.get(treasureId) || 0, eventPoints)
        );
      } else {
        extraPoints += eventPoints;
        unlocks += 1;
      }
      if (!treasureId) return;
      const eventTime = event.createdAt ? new Date(event.createdAt).getTime() : NaN;
      if (!Number.isFinite(eventTime)) return;
      if (!required.size || required.has(treasureId)) {
        seen.add(treasureId);
        if (!finishAt && required.size > 0 && seen.size >= required.size) {
          finishAt = eventTime;
        }
      }
    });
    const points =
      extraPoints + [...pointsByTreasure.values()].reduce((sum, value) => sum + value, 0);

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

// 竞赛有效结束时间：配置了「竞赛时长」时以「开始时间 + 时长」为准，且不超过活动结束时间
function effectiveEndAt(activity) {
  const end = new Date(activity.endAt).getTime();
  const minutes = Number(activity.raceDuration) || 0;
  if (!Number.isFinite(end)) return new Date(activity.endAt);
  if (minutes <= 0) return new Date(end);
  const start = new Date(activity.startAt).getTime();
  if (!Number.isFinite(start)) return new Date(end);
  return new Date(Math.min(end, start + minutes * 60 * 1000));
}

// 生成竞赛快照：各队完赛用时、打卡进度与剩余时间
async function buildRaceSnapshot(activity, now = new Date()) {
  const endsAt = effectiveEndAt(activity);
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
          createdAt: { $gte: activity.startAt, $lte: endsAt },
          // 只统计该竞赛专属打卡点，避免常规宝藏计入排名
          ...(Array.isArray(activity.treasureIds) && activity.treasureIds.length
            ? { treasureId: { $in: activity.treasureIds } }
            : {})
        })
          .select('userId treasureId points createdAt')
          .sort({ createdAt: 1 })
          .lean()
      : [];

  const remainingMs = Math.max(0, endsAt.getTime() - now.getTime());
  return {
    activityId: String(activity._id),
    name: activity.name,
    startAt: activity.startAt,
    // endAt 为实际竞赛结束时间：配置了竞赛时长时早于活动结束时间
    endAt: endsAt.toISOString(),
    activityEndAt: new Date(activity.endAt).toISOString(),
    raceDuration: Number(activity.raceDuration) || 0,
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
