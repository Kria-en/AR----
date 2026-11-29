// 好友关系：申请、通过、拒绝与解除；好友关系双向写入 User.friends。
const FriendRequest = require('../models/FriendRequest');
const User = require('../models/User');

function isFriend(user, otherId) {
  return (user.friends || []).some((id) => String(id) === String(otherId));
}

async function areFriends(aId, bId) {
  if (!aId || !bId) return false;
  const user = await User.findById(aId).select('friends').lean();
  return Boolean(user && (user.friends || []).some((id) => String(id) === String(bId)));
}

// 发送申请：若对方已向我申请则直接互相成为好友
async function sendRequest({ schoolId, fromUser, toId }) {
  if (String(fromUser._id) === String(toId)) return { status: 'self' };

  const target = await User.findOne({ _id: toId, schoolId }).select('_id nickname');
  if (!target) return { status: 'notfound' };
  if (isFriend(fromUser, toId)) return { status: 'friends', target };

  const reverse = await FriendRequest.findOne({
    schoolId,
    fromId: toId,
    toId: fromUser._id,
    status: 'pending'
  });
  if (reverse) {
    const accepted = await acceptRequest({ request: reverse, userId: fromUser._id });
    return { status: accepted ? 'accepted' : 'pending', target };
  }

  const existing = await FriendRequest.findOne({
    schoolId,
    fromId: fromUser._id,
    toId,
    status: 'pending'
  });
  if (existing) return { status: 'pending', target };

  await FriendRequest.findOneAndUpdate(
    { schoolId, fromId: fromUser._id, toId },
    { $set: { status: 'pending', createdAt: new Date(), handledAt: null } },
    { upsert: true }
  );
  return { status: 'requested', target };
}

async function acceptRequest({ request, userId }) {
  if (String(request.toId) !== String(userId)) return false;
  const updated = await FriendRequest.findOneAndUpdate(
    { _id: request._id, status: 'pending' },
    { $set: { status: 'accepted', handledAt: new Date() } },
    { new: true }
  );
  if (!updated) return false;

  await Promise.all([
    User.updateOne({ _id: updated.fromId }, { $addToSet: { friends: updated.toId } }),
    User.updateOne({ _id: updated.toId }, { $addToSet: { friends: updated.fromId } })
  ]);
  return true;
}

async function rejectRequest({ request, userId }) {
  if (String(request.toId) !== String(userId)) return false;
  const updated = await FriendRequest.findOneAndUpdate(
    { _id: request._id, status: 'pending' },
    { $set: { status: 'rejected', handledAt: new Date() } },
    { new: true }
  );
  return Boolean(updated);
}

async function removeFriend({ userId, friendId }) {
  await Promise.all([
    User.updateOne({ _id: userId }, { $pull: { friends: friendId } }),
    User.updateOne({ _id: friendId }, { $pull: { friends: userId } })
  ]);
}

module.exports = {
  isFriend,
  areFriends,
  sendRequest,
  acceptRequest,
  rejectRequest,
  removeFriend
};
