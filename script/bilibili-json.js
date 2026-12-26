// bilibili-json.js
const url = $request.url;
const body = JSON.parse($response.body);
const data = body.data;

function filterList(key, keep, reindex = false) {
  if (!Array.isArray(data?.[key])) return;
  data[key] = data[key].filter(keep);
  if (reindex) data[key].forEach((item, index) => (item.pos = index + 1));
}

function keepFeedItem({
  card_type: cardType,
  card_goto: cardGoto,
  banner_item: bannerItem,
}) {
  if (!cardType || !cardGoto) return true;

  if (cardType === "banner_v8" && cardGoto === "banner") {
    return !(bannerItem || []).some(v => v.type === "ad");
  }

  return !(cardGoto.includes("ad") || cardGoto.includes("game"));
}

// 我的页分组标题在不同版本里可能是字符串或 { text }
function mineSectionTitle(section) {
  const text = value =>
    typeof value === "string"
      ? value.trim()
      : typeof value?.text === "string"
        ? value.text.trim()
        : "";

  for (const key of ["title", "up_title", "module_title", "section_title", "name"]) {
    const title = text(section?.[key]);
    if (title) return title;
  }
  return "";
}

function isRemovedMineSection(section) {
  const title = mineSectionTitle(section);
  if (title) return ["创作中心", "我的服务", "推荐服务"].includes(title);

  // 部分版本“创作中心”分组没有标题，用入口 URI 兜底
  return (
    Array.isArray(section?.items) &&
    section.items.some(item =>
      /bilibili:\/\/uper\/homevc|\/uper\/user_center\/archive_|member\.bilibili\.com\/york\/data-center/.test(
        String(item?.uri ?? ""),
      ),
    )
  );
}

if (url.includes("/x/v2/feed/index?")) {
  filterList("items", keepFeedItem);
} else if (url.includes("x/v2/splash")) {
  // 只删展示项，保留 list 预下载缓存；清空 list 会让客户端认为“无更新”而继续播放本地缓存的旧开屏
  if (data?.show) delete data.show;
} else if (url.includes("resource/show/tab/v2")) {
  filterList("top", item => item.name !== "游戏中心", true);
  filterList(
    "bottom",
    item =>
      item.name !== "发布" &&
      item.name !== "会员购" &&
      item.tab_id !== "会员购Bottom",
    true,
  );
} else if (url.includes("/x/v2/account/mine")) {
  // 删除整个“创作中心”“我的服务”分组；旧版“推荐服务”是同一组
  for (const key of ["sections_v2", "sections"]) {
    if (!Array.isArray(data?.[key])) continue;
    data[key] = data[key].filter(section => !isRemovedMineSection(section));
  }
}

$done({ body: JSON.stringify(body) });
