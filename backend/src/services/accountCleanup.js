// 删除账号时清理与其直接关联的社交/队伍/个人数据，避免留下孤儿记录。
// 兑换记录与审计日志保留，便于运营对账与追溯。
const mongoose = require('mongoose');
const User = require('../models/User');
const FriendRequest = require('../models/FriendRequest');
const Team = require('../models/Team');
const TeamLocation = require('../models/TeamLocation');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Memory = require('../models/Memory');
const Notification = require('../models/Notification');
const EventLog = require('../models/EventLog');

async function deleteUserAccount(userId) {
  const id = new mongoose.Types.ObjectId(userId);

  const directConversations = await Conversation.find({ type: 'direct', participants: id }).select('_id');
  const directIds = directConversations.map((conversation) => conversation._id);
  const ledTeams = await Team.find({ leaderId: id }).select('_id members');

  await Promise.all([
    Message.deleteMany({ conversationId: { $in: directIds } }),
    Conversation.deleteMany({ _id: { $in: directIds } }),
    Conversation.updateMany({ type: 'group', participants: id }, { $pull: { participants: id } }),
    User.updateMany({ friends: id }, { $pull: { friends: id } }),
    FriendRequest.deleteMany({ $or: [{ fromId: id }, { toId: id }] }),
    Memory.deleteMany({ userId: id }),
    Notification.deleteMany({ toId: id }),
    Notification.updateMany({ readBy: id }, { $pull: { readBy: id } }),
    TeamLocation.deleteMany({ userId: id }),
    EventLog.deleteMany({ userId: id }),
    Team.updateMany({ members: id, leaderId: { $ne: id } }, { $pull: { members: id } })
  ]);

  // 解散或移交用户创建的队伍，避免 leaderId 悬空
  for (const team of ledTeams) {
    const remaining = (team.members || []).filter((member) => String(member) !== String(id));
    if (remaining.length > 0) {
      await Team.updateOne(
        { _id: team._id },
        { $set: { leaderId: remaining[0] }, $pull: { members: id } }
      );
    } else {
      await Team.deleteOne({ _id: team._id });
    }
  }

  await User.deleteOne({ _id: id });
}

module.exports = { deleteUserAccount };
