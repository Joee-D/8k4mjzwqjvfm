// checkin.js

const PUNCH_TIME_KEY = "punchcard-last-punch";
const LOG_ENABLED = getArgs().log_enabled === "1";

function log(...parts) {
  if (LOG_ENABLED) console.log(...parts);
}

function main() {
  if (typeof $response !== "undefined" && $response) {
    observeResponse();
    return;
  }
  modifyRequest();
}

function modifyRequest() {
  if (!/punchCard/i.test($request.url)) {
    $done({});
    return;
  }

  let payload;
  try {
    payload = JSON.parse($request.body || "{}");
  } catch (error) {
    log(`打卡定位: 请求体解析失败 - ${error.message || error}`);
    $done({});
    return;
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    $done({});
    return;
  }

  const args = getArgs();
  const lonRange = getRange(args.lon_min, args.lon_max);
  const latRange = getRange(args.lat_min, args.lat_max);
  const lon = toNumber(payload.x);
  const lat = toNumber(payload.y);
  const nextLon = randomizeIfNeeded(lon, lonRange);
  const nextLat = randomizeIfNeeded(lat, latRange);

  if (nextLon === null && nextLat === null) {
    log(`打卡定位: 位置已符合范围 (${payload.x}, ${payload.y})`);
    $done({});
    return;
  }

  if (nextLon !== null) payload.x = nextLon;
  if (nextLat !== null) payload.y = nextLat;
  log(`打卡定位: (${lon}, ${lat}) -> (${payload.x}, ${payload.y})`);
  $done({ body: JSON.stringify(payload) });
}

function observeResponse() {
  try {
    const summary = getPunchSummary(JSON.parse($response.body || ""));
    if (summary.success) {
      const time = punchTimeValue(summary.time);
      if (time) $persistentStore.write(time, PUNCH_TIME_KEY);
    }
    log(
      `打卡结果: ${summary.result} 时间: ${summary.time} 地点: ${summary.location}`,
    );
    notifyPunchResult(summary);
  } catch (error) {
    log("打卡结果: 无法解析响应");
  }
  $done({});
}

function getPunchSummary(result) {
  const data = result.data || {};
  return {
    result: String(result.status) === "1" ? "✅ 打卡成功" : "❌ 打卡失败",
    success: String(result.status) === "1",
    time: data.sysDate || "未知",
    location: data.location || "未知",
  };
}

function punchTimeValue(time) {
  const match = String(time || "").match(
    /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2}(?::\d{2})?)/,
  );
  return match ? `${match[1]} ${match[2]}` : null;
}

function notifyPunchResult(summary) {
  $notification.post(
    summary.result,
    `时间：${summary.time}`,
    `地点：${summary.location}`,
  );
}

function getArgs() {
  try {
    return Object.fromEntries(
      $argument
        .split("&")
        .filter(Boolean)
        .map((item) => item.split("="))
        .map(([key, ...rest]) => [key, decodeURIComponent(rest.join("="))]),
    );
  } catch (error) {
    return {};
  }
}

function getRange(min, max) {
  const lo = Number(min);
  const hi = Number(max);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo === 0 || hi === 0) {
    return null;
  }
  return { lo: Math.min(lo, hi), hi: Math.max(lo, hi) };
}

function randomizeIfNeeded(value, range) {
  if (!range) return null;
  if (Number.isFinite(value) && value >= range.lo && value <= range.hi) {
    return null;
  }
  return (Math.random() * (range.hi - range.lo) + range.lo).toFixed(6);
}

function toNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : NaN;
}

main();
