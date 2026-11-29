// 聊天服务：会话访问控制、最近会话、历史消息与实时广播共用逻辑。
const mongoose = require('mongoose');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const User = require('../models/User');
const { areFriends } = require('./friends');
const { schoolRoom, userRoom } = require('../utils/realtime');

const GROUP_KEY = 'group:main';
const GROUP_NAME = '校园广场';

function directKey(a, b) {
  return `direct:${[String(a), String(b)].sort().join(':')}`;
}

async function ensureGroup(schoolId, userId) {
  return Conversation.findOneAndUpdate(
    { schoolId, key: GROUP_KEY },
    {
      $setOnInsert: {
        schoolId,
        key: GROUP_KEY,
        type: 'group',
        name: GROUP_NAME,
        participants: [],
        createdBy: userId
      }
    },
    { new: true, upsert: true }
  );
}

async function getOrCreateDirect(schoolId, meId, otherId) {
  const key = directKey(meId, otherId);
  try {
    return await Conversation.findOneAndUpdate(
      { schoolId, key },
      {
        $setOnInsert: {
          schoolId,
          key,
          type: 'direct',
          participants: [meId, otherId],
          createdBy: meId
        }
      },
      { new: true, upsert: true }
    );
  } catch (error) {
    // 并发创建同一会话时唯一索引冲突，直接读取已有会话
    if (error.code === 11000) return Conversation.findOne({ schoolId, key });
    throw error;
  }
}

function canAccess(conversation, userId, schoolId) {
  if (!conversation || !schoolId) return false;
  if (String(conversation.schoolId) !== String(schoolId)) return false;
  // 校区广场对所有同校用户开放；自建群仅成员可见
  if (conversation.type === 'group') {
    if (conversation.key === GROUP_KEY) return true;
    return (conversation.participants || []).some((id) => String(id) === String(userId));
  }
  return (conversation.participants || []).some((id) => String(id) === String(userId));
}

function serializeMessage(message, userId) {
  return {
    _id: message._id,
    conversationId: message.conversationId,
    senderId: message.senderId,
    senderName: message.senderName,
    content: message.content,
    createdAt: message.createdAt,
    mine: String(message.senderId) === String(userId)
  };
}

function serializeConversation(conversation, userId, userMap, unread) {
  let title = conversation.name || GROUP_NAME;
  let avatarText = title.slice(0, 1);
  let memberCount = 0;
  if (conversation.type === 'direct') {
    const otherId = (conversation.participants || []).find(
      (id) => String(id) !== String(userId)
    );
    const other = otherId ? userMap.get(String(otherId)) : null;
    title = other ? other.nickname : '私聊';
    avatarText = title.slice(0, 1);
  } else if (conversation.key !== GROUP_KEY) {
    // 自建群返回成员数，用于聊天页展示
    memberCount = (conversation.participants || []).length;
  }
  return {
    _id: conversation._id,
    type: conversation.type,
    isGroup: conversation.type === 'group',
    title,
    avatarText,
    memberCount,
    lastMessage: conversation.lastMessage || '',
    lastMessageAt: conversation.lastMessageAt || conversation.createdAt,
    unread: unread || 0
  };
}

async function decorate(conversation, userId) {
  const userMap = new Map();
  if (conversation.type === 'direct') {
    const otherId = (conversation.participants || []).find(
      (id) => String(id) !== String(userId)
    );
    if (otherId) {
      const other = await User.findById(otherId).select('nickname').lean();
      if (other) userMap.set(String(other._id), other);
    }
  }
  return serializeConversation(conversation, userId, userMap, 0);
}

async function listConversations(schoolId, user) {
  if (!schoolId) return [];
  await ensureGroup(schoolId, user._id);

  const rows = await Conversation.find({
    schoolId,
    // 校区广场对所有同校用户可见；自建群只展示自己参与的
    $or: [{ key: GROUP_KEY }, { participants: user._id }]
  })
    .sort({ lastMessageAt: -1 })
    .limit(50)
    .lean();

  const unreadRows = await Message.aggregate([
    {
      $match: {
        schoolId: new mongoose.Types.ObjectId(schoolId),
        senderId: { $ne: user._id },
        readBy: { $ne: user._id }
      }
    },
    { $group: { _id: '$conversationId', count: { $sum: 1 } } }
  ]);
  const unreadMap = new Map(unreadRows.map((row) => [String(row._id), row.count]));

  const otherIds = [];
  rows.forEach((row) => {
    if (row.type !== 'direct') return;
    (row.participants || []).forEach((id) => {
      if (String(id) !== String(user._id)) otherIds.push(id);
    });
  });
  const users = otherIds.length
    ? await User.find({ _id: { $in: otherIds } }).select('nickname').lean()
    : [];
  const userMap = new Map(users.map((item) => [String(item._id), item]));

  return rows
    .map((row) => serializeConversation(row, user._id, userMap, unreadMap.get(String(row._id)) || 0))
    .sort((a, b) => {
      if (a.isGroup !== b.isGroup) return a.isGroup ? -1 : 1;
      return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
    });
}

async function createGroup(schoolId, creatorId, name, memberIds) {
  const participants = Array.from(
    new Set([String(creatorId), ...(memberIds || []).map(String)])
  );
  return Conversation.create({
    schoolId,
    key: `group:${new mongoose.Types.ObjectId().toString()}`,
    type: 'group',
    name: String(name || '').slice(0, 40),
    participants,
    createdBy: creatorId,
    lastMessage: '',
    lastMessageAt: new Date()
  });
}

async function getAccessibleConversation(conversationId, userId, schoolId) {
  if (!mongoose.isValidObjectId(conversationId)) return null;
  const conversation = await Conversation.findById(conversationId).lean();
  if (!canAccess(conversation, userId, schoolId)) return null;
  return conversation;
}

async function listMessages({ conversation, userId, before, limit }) {
  const query = { conversationId: conversation._id };
  if (before && !Number.isNaN(new Date(before).getTime())) {
    query.createdAt = { $lt: new Date(before) };
  }
  const size = Math.min(50, Math.max(1, Number(limit) || 30));
  const rows = await Message.find(query).sort({ createdAt: -1 }).limit(size).lean();
  return rows.reverse().map((row) => serializeMessage(row, userId));
}

async function markRead(conversationId, userId) {
  await Message.updateMany(
    { conversationId, readBy: { $ne: userId } },
    { $addToSet: { readBy: userId } }
  );
}

async function sendMessage({ conversation, user, content, io }) {
  const text = String(content == null ? '' : content).trim().slice(0, 1000);
  if (!text) {
    const error = new Error('消息不能为空');
    error.code = 'EMPTY_MESSAGE';
    throw error;
  }

  // 私聊必须是好友关系，解除好友后立即无法继续发送
  if (conversation.type === 'direct') {
    const otherId = (conversation.participants || []).find(
      (id) => String(id) !== String(user._id)
    );
    if (!otherId || !(await areFriends(user._id, otherId))) {
      const error = new Error('仅好友之间可以发送私聊');
      error.code = 'NOT_FRIENDS';
      throw error;
    }
  }

  const now = new Date();
  const message = await Message.create({
    conversationId: conversation._id,
    schoolId: conversation.schoolId,
    senderId: user._id,
    senderName: user.nickname,
    content: text,
    readBy: [user._id]
  });

  await Conversation.updateOne(
    { _id: conversation._id },
    { $set: { lastMessage: text.slice(0, 100), lastMessageAt: now } }
  );

  const payload = {
    conversationId: String(conversation._id),
    message: serializeMessage(message, user._id)
  };

  if (io) {
    if (conversation.type === 'direct') {
      (conversation.participants || []).forEach((id) => {
        io.to(userRoom(id)).emit('chat:message', payload);
      });
    } else if (conversation.key === GROUP_KEY) {
      io.to(schoolRoom(conversation.schoolId)).emit('chat:message', payload);
    } else {
      // 自建群只推送给群成员
      (conversation.participants || []).forEach((id) => {
        io.to(userRoom(id)).emit('chat:message', payload);
      });
    }
  }

  return payload;
}

module.exports = {
  GROUP_NAME,
  ensureGroup,
  getOrCreateDirect,
  createGroup,
  canAccess,
  decorate,
  listConversations,
  getAccessibleConversation,
  listMessages,
  markRead,
  sendMessage
};
