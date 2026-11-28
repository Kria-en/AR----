// 排行榜实时广播：按校区分房间，避免跨校刷新
function leaderboardRoom(schoolId) {
  return `leaderboard:${schoolId || 'all'}`;
}

function emitLeaderboardUpdate(io, schoolId) {
  if (!io) return;
  if (schoolId) io.to(leaderboardRoom(schoolId)).emit('leaderboard:update');
  else io.emit('leaderboard:update');
}

// 竞赛房间：按活动聚合，客户端加入后接收队伍进度
function activityRoom(activityId) {
  return `activity:${activityId}`;
}

function emitRaceProgress(io, activityId, snapshot) {
  if (!io || !activityId || !snapshot) return;
  const room = activityRoom(activityId);
  // 无人在线时跳过推送
  const size = io.sockets.adapter.rooms.get(room);
  if (!size || size.size === 0) return;
  io.to(room).emit('activity:progress', snapshot);
}

module.exports = { leaderboardRoom, emitLeaderboardUpdate, activityRoom, emitRaceProgress };
