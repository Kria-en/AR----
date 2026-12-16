// 密码计算排队闸门：bcryptjs 是纯 JS 计算，并发过高会占满单核 CPU，
// 连带把同进程内的解锁、列表等接口一起拖慢。这里限制同时进行的哈希/校验数量，
// 超出的请求在队列中等待，队列满或等待过久则快速失败，让前端给出「人多请稍候」提示。
const DEFAULT_CONCURRENCY = 2;
const MAX_QUEUE = 300;
const WAIT_TIMEOUT = 15000;

const configured = Number(process.env.BCRYPT_CONCURRENCY);
const CONCURRENCY = Number.isFinite(configured) && configured > 0 ? Math.floor(configured) : DEFAULT_CONCURRENCY;

let running = 0;
const queue = [];

function busyError() {
  const error = new Error('当前体验人数较多，请稍候重试');
  error.code = 'BUSY_RETRY_LATER';
  error.status = 503;
  return error;
}

function dequeue(entry) {
  const index = queue.indexOf(entry);
  if (index >= 0) queue.splice(index, 1);
  if (entry.timer) clearTimeout(entry.timer);
}

function pump() {
  while (running < CONCURRENCY && queue.length > 0) {
    const entry = queue.shift();
    if (entry.timer) clearTimeout(entry.timer);
    running += 1;
    Promise.resolve()
      .then(entry.task)
      .then(entry.resolve, entry.reject)
      .finally(() => {
        running -= 1;
        pump();
      });
  }
}

// 把一次密码计算排进队列，返回计算结果
function schedulePasswordTask(task) {
  return new Promise((resolve, reject) => {
    if (typeof task !== 'function') {
      reject(new TypeError('task 必须是函数'));
      return;
    }
    if (queue.length >= MAX_QUEUE) {
      reject(busyError());
      return;
    }
    const entry = { task, resolve, reject, timer: null };
    entry.timer = setTimeout(() => {
      dequeue(entry);
      reject(busyError());
    }, WAIT_TIMEOUT);
    queue.push(entry);
    pump();
  });
}

function stats() {
  return { running, queued: queue.length, concurrency: CONCURRENCY };
}

module.exports = { schedulePasswordTask, stats, busyError, MAX_QUEUE, WAIT_TIMEOUT };
