// live.js
const obj = JSON.parse($response.body || "{}") || {};

function playableFlvUrl(url) {
  if (!/^rtmp:\/\/push-lock\.bare\.live\//.test(url)) return "";
  const [path, query] = url
    .replace(/^rtmp:\/\/push-lock\.bare\.live/, "")
    .split("?", 2);
  const flvPath = path.endsWith(".flv") ? path : `${path}.flv`;
  return `https://play.bare.live${flvPath}${query ? `?${query}` : ""}`;
}

const flvUrl = obj.flv_live_url || playableFlvUrl(obj.rtmp_live_url || "");

if (obj.lock_session != null && flvUrl) {
  $notification.post(
    "Bare Live",
    obj.user?.display_name || "Bare Live",
    "点击打开",
    {
      url:
        "SenPlayer://x-callback-url/play?x-success=BareLive://&url=" +
        flvUrl,
      sound: false,
    },
  );
}

$done();
