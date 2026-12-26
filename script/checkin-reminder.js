// checkin-reminder.js

const WELINK_URL = "welink://works.huawei.com?uri=ui://welink.attendance/?from=shortcut";
const HOLIDAY_CACHE_KEY = "punch-reminder-holiday-v1";
const PUNCH_TIME_KEY = "punchcard-last-punch";
const PUNCH_WINDOW_MS = 4 * 60 * 60 * 1000;
const HOLIDAY_API = year =>
  `https://raw.githubusercontent.com/NateScarlet/holiday-cn/master/${year}.json`;

(async () => {
  const args = getArgs();
  const log = (...parts) => {
    if (args.log_enabled === "1") console.log(...parts);
  };
  if (args.reminder_enabled === "0") {
    log("打卡提醒: 提醒已关闭，跳过");
    $done();
    return;
  }
  const now = new Date();
  const storedPunchTime = $persistentStore.read(PUNCH_TIME_KEY);
  const punchTime = parsePunchTime(storedPunchTime);

  if (punchTime && now.getTime() - punchTime.getTime() <= PUNCH_WINDOW_MS) {
    log(`打卡提醒: ${storedPunchTime} 已打卡，4 小时内不重复提醒`);
    $done();
    return;
  }

  if (!(await isWorkday(now))) {
    log("打卡提醒: 今天休息，跳过提醒");
    $done();
    return;
  }

  const content = getNotification();
  $notification.post(content.title, content.subtitle, content.message, {
    url: WELINK_URL,
    sound: true,
  });
  log("打卡提醒: 提醒已发送");
  $done();
})();

async function isWorkday(now) {
  const date = formatDate(now);
  const year = Number(date.slice(0, 4));
  const cache = readHolidayCache();

  if (cache && cache.year === year && cache.days) {
    return workdayFromCache(date, cache, now);
  }

  const freshCache = await fetchHolidayCache(year);
  return freshCache
    ? workdayFromCache(date, freshCache, now)
    : !isWeekend(now);
}

function workdayFromCache(date, cache, now) {
  const offDay = cache.days[date];
  if (typeof offDay === "boolean") return !offDay;
  // 每月最后一个周六按上班日提醒，除非当天在节假日数据里标记为休息
  return isLastSaturday(now) || !isWeekend(now);
}

function readHolidayCache() {
  try {
    const cache = JSON.parse($persistentStore.read(HOLIDAY_CACHE_KEY) || "{}");
    return cache.year && cache.days ? cache : null;
  } catch (error) {
    return null;
  }
}

function fetchHolidayCache(year) {
  return new Promise(resolve => {
    let settled = false;
    const timer = setTimeout(() => resolveCache(null), 8000);

    $httpClient.get({ url: HOLIDAY_API(year) }, (error, response, data) => {
      if (settled) return;
      const body = typeof data === "string" ? data : response && response.body;
      const cache = error ? null : parseHolidayCache(year, body);
      resolveCache(cache);
    });

    function resolveCache(cache) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (cache) {
        $persistentStore.write(JSON.stringify(cache), HOLIDAY_CACHE_KEY);
      }
      resolve(cache);
    }
  });
}

function parseHolidayCache(year, body) {
  try {
    const data = JSON.parse(body || "{}");
    if (!Array.isArray(data.days) || !data.days.length) return null;

    const days = {};
    data.days.forEach(item => {
      if (item && item.date) days[item.date] = Boolean(item.isOffDay);
    });
    return { year, updatedAt: Date.now(), days };
  } catch (error) {
    return null;
  }
}

function getNotification() {
  return {
    title: "⏰ 打卡提醒",
    subtitle: "记得打卡",
    message: "点击打开 WeLink 打卡",
  };
}

function parsePunchTime(value) {
  const match = String(value || "").match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?/,
  );
  if (!match) return null;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6] || 0),
  );
  return Number.isFinite(date.getTime()) ? date : null;
}

function formatDate(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function isWeekend(date) {
  const day = date.getDay();
  return day === 0 || day === 6;
}

function isLastSaturday(date) {
  if (date.getDay() !== 6) return false;
  const nextWeek = new Date(date);
  nextWeek.setDate(date.getDate() + 7);
  return nextWeek.getMonth() !== date.getMonth();
}

function getArgs() {
  try {
    return Object.fromEntries(
      $argument
        .split("&")
        .filter(Boolean)
        .map(item => item.split("="))
        .map(([key, ...rest]) => [key, decodeURIComponent(rest.join("="))]),
    );
  } catch (error) {
    return {};
  }
}
