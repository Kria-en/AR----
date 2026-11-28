// 排行榜实时广播：按校区分房间，避免跨校刷新
function leaderboardRoom(schoolId) {
  return `leaderboard:${schoolId || 'all'}`;
}

function emitLeaderboardUpdate(io, schoolId) {
  if (!io) return;
  if (schoolId) io.to(leaderboardRoom(schoolId)).emit('leaderboard:update');
  else io.emit('leaderboard:update');
}

module.exports = { leaderboardRoom, emitLeaderboardUpdate };
