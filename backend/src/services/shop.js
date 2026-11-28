// 商城参数校验与兑换前置判断，纯函数便于单测。
const MAX_NAME = 60;
const MAX_DESCRIPTION = 200;

function normalizeShopItem(body = {}) {
  const name = String(body.name || '').trim().slice(0, MAX_NAME);
  if (!name) return { ok: false, code: 'INVALID_NAME', message: '请填写商品名称' };

  const cost = Number(body.cost);
  if (!Number.isFinite(cost) || cost < 1 || cost > 100000) {
    return { ok: false, code: 'INVALID_COST', message: '所需积分需在 1-100000 之间' };
  }

  const stock = Number(body.stock);
  if (!Number.isInteger(stock) || stock < 0 || stock > 100000) {
    return { ok: false, code: 'INVALID_STOCK', message: '库存需为 0-100000 的整数' };
  }

  const limitPerUser = Number(body.limitPerUser || 0);
  if (!Number.isInteger(limitPerUser) || limitPerUser < 0 || limitPerUser > 99) {
    return { ok: false, code: 'INVALID_LIMIT', message: '每人限兑需为 0-99 的整数' };
  }

  return {
    ok: true,
    value: {
      name,
      description: String(body.description || '').slice(0, MAX_DESCRIPTION),
      image: String(body.image || ''),
      cost: Math.round(cost),
      stock,
      limitPerUser,
      isActive: body.isActive === undefined ? true : Boolean(body.isActive)
    }
  };
}

// 兑换资格：返回 null 表示可兑换，否则返回 { code, message }
function checkRedeemEligibility({ item, points, redeemedCount }) {
  if (!item || item.isActive === false) {
    return { code: 'NOT_FOUND', message: '商品不存在或已下架' };
  }
  if (Number(item.stock) <= 0) {
    return { code: 'OUT_OF_STOCK', message: '商品已售罄' };
  }
  const limit = Number(item.limitPerUser) || 0;
  if (limit > 0 && Number(redeemedCount) >= limit) {
    return { code: 'LIMIT_REACHED', message: '已达到该商品的兑换上限' };
  }
  if (Number(points) < Number(item.cost)) {
    return { code: 'INSUFFICIENT_POINTS', message: '积分不足' };
  }
  return null;
}

module.exports = { normalizeShopItem, checkRedeemEligibility };
