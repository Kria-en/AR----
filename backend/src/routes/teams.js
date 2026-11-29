const express = require('express');
const mongoose = require('mongoose');
const Team = require('../models/Team');
const TeamLocation = require('../models/TeamLocation');
const Activity = require('../models/Activity');
const { auth } = require('../middleware/auth');
const { requireSchool } = require('../middleware/school');
const router = express.Router();

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomCode(length = 4) {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

async function uniqueCode(activityId) {
  for (let i = 0; i < 8; i += 1) {
    const code = randomCode();
    const exists = await Team.exists({ activityId, code });
    if (!exists) return code;
  }
  return randomCode(6);
}

async function findTeamActivity(activityId, schoolId) {
  if (!mongoose.isValidObjectId(activityId)) return null;
  return Activity.findOne({
    _id: activityId,
    schoolId,
    type: { $in: ['team', 'race'] },
    isActive: true,
    startAt: { $lte: new Date() },
    endAt: { $gte: new Date() }
  }).lean();
}

function serialize(team, maxMembers = 0) {
  return {
    _id: team._id,
    name: team.name,
    code: team.code,
    activityId: team.activityId,
    leaderId: team.leaderId,
    maxMembers,
    members: (team.members || []).map((member) =>
      member && member._id
        ? { id: member._id, nickname: member.nickname }
        : { id: member, nickname: '' }
    )
  };
}

// 当前活动下我所在的队伍
router.get('/current', auth, async (req, res) => {
  try {
    const activity = await findTeamActivity(req.query.activityId, req.schoolId);
    if (!activity) return res.json({ team: null, activity: null });

    const team = await Team.findOne({
      activityId: activity._id,
      members: req.user._id
    }).populate('members', 'nickname');
    res.json({
      team: team ? serialize(team, activity.teamSize) : null,
      activity: {
        _id: activity._id,
        name: activity.name,
        teamSize: activity.teamSize,
        type: activity.type
      }
    });
  } catch (error) {
    res.status(500).json({ error: '获取队伍失败' });
  }
});

// 创建队伍
router.post('/', auth, requireSchool, async (req, res) => {
  try {
    const activity = await findTeamActivity(req.body?.activityId, req.schoolId);
    if (!activity) {
      return res.status(404).json({ error: '组队活动不存在或未开始', code: 'NOT_FOUND' });
    }

    const existing = await Team.findOne({
      activityId: activity._id,
      members: req.user._id
    });
    if (existing) {
      return res.status(400).json({ error: '你已经加入了一个队伍', code: 'ALREADY_IN_TEAM' });
    }

    const name = String(req.body?.name || `${req.user.nickname}的队伍`).trim().slice(0, 30);
    const code = await uniqueCode(activity._id);
    const team = await Team.create({
      schoolId: req.schoolId,
      activityId: activity._id,
      name: name || `${req.user.nickname}的队伍`,
      code,
      leaderId: req.user._id,
      members: [req.user._id]
    });
    await team.populate('members', 'nickname');
    res.json({ team: serialize(team, activity.teamSize) });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: '队伍码冲突，请重试', code: 'CODE_CONFLICT' });
    }
    res.status(500).json({ error: '创建队伍失败' });
  }
});

// 通过队伍码加入
router.post('/join', auth, requireSchool, async (req, res) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ error: '请输入队伍码', code: 'CODE_REQUIRED' });

    const team = await Team.findOne({ code, schoolId: req.schoolId });
    if (!team) return res.status(404).json({ error: '队伍不存在', code: 'NOT_FOUND' });

    const activity = await findTeamActivity(team.activityId, req.schoolId);
    if (!activity) {
      return res.status(404).json({ error: '活动已结束', code: 'ACTIVITY_CLOSED' });
    }

    if (team.members.some((id) => String(id) === String(req.user._id))) {
      await team.populate('members', 'nickname');
      return res.json({ team: serialize(team, activity.teamSize) });
    }

    if (Number(activity.teamSize) > 0 && team.members.length >= activity.teamSize) {
      return res.status(400).json({ error: '队伍人数已满', code: 'TEAM_FULL' });
    }

    const other = await Team.findOne({
      activityId: activity._id,
      members: req.user._id
    });
    if (other) {
      return res.status(400).json({ error: '你已经加入了其他队伍', code: 'ALREADY_IN_TEAM' });
    }

    team.members.push(req.user._id);
    await team.save();
    await team.populate('members', 'nickname');
    res.json({ team: serialize(team, activity.teamSize) });
  } catch (error) {
    res.status(500).json({ error: '加入队伍失败' });
  }
});

// 退出队伍；队长退出时自动移交给下一位成员
router.post('/leave', auth, async (req, res) => {
  try {
    const teamId = req.body?.teamId;
    if (!mongoose.isValidObjectId(teamId)) {
      return res.status(400).json({ error: '队伍参数不合法', code: 'INVALID_TEAM' });
    }
    const team = await Team.findOne({ _id: teamId, members: req.user._id });
    if (!team) return res.status(404).json({ error: '队伍不存在', code: 'NOT_FOUND' });

    team.members = team.members.filter((id) => String(id) !== String(req.user._id));
    if (team.members.length === 0) {
      await Team.deleteOne({ _id: team._id });
      return res.json({ left: true, dissolved: true });
    }
    if (String(team.leaderId) === String(req.user._id)) {
      team.leaderId = team.members[0];
    }
    await team.save();
    res.json({ left: true, dissolved: false, leaderId: team.leaderId });
  } catch (error) {
    res.status(500).json({ error: '退出队伍失败' });
  }
});

// 上报队伍位置：HTTP 轮询兜底，避免多实例部署时 Socket 房间不互通
router.post('/:id/location', auth, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '队伍不存在', code: 'NOT_FOUND' });
    }
    const team = await Team.findOne({
      _id: req.params.id,
      members: req.user._id
    }).select('_id');
    if (!team) return res.status(403).json({ error: '不在该队伍中', code: 'FORBIDDEN' });

    const lat = Number(req.body && req.body.lat);
    const lng = Number(req.body && req.body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ error: '坐标不合法', code: 'INVALID_COORDS' });
    }
    const accuracy = Number(req.body && req.body.accuracy);

    await TeamLocation.findOneAndUpdate(
      { teamId: team._id, userId: req.user._id },
      {
        $set: {
          nickname: req.user.nickname || '',
          lat,
          lng,
          accuracy: Number.isFinite(accuracy) ? accuracy : null,
          updatedAt: new Date()
        }
      },
      { upsert: true, new: true }
    );
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: '位置上报失败' });
  }
});

// 获取队友位置：只返回近 3 分钟内的最新位置
router.get('/:id/locations', auth, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ error: '队伍不存在', code: 'NOT_FOUND' });
    }
    const team = await Team.findOne({
      _id: req.params.id,
      members: req.user._id
    }).select('_id');
    if (!team) return res.status(403).json({ error: '不在该队伍中', code: 'FORBIDDEN' });

    const since = new Date(Date.now() - 3 * 60 * 1000);
    const rows = await TeamLocation.find({
      teamId: team._id,
      updatedAt: { $gte: since }
    })
      .select('userId nickname lat lng accuracy updatedAt')
      .lean();

    res.json(
      rows.map((row) => ({
        userId: String(row.userId),
        nickname: row.nickname || '队友',
        lat: row.lat,
        lng: row.lng,
        accuracy: row.accuracy,
        at: new Date(row.updatedAt).getTime()
      }))
    );
  } catch (error) {
    res.status(500).json({ error: '获取队友位置失败' });
  }
});

module.exports = router;
