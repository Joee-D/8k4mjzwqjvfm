// weibo.js
const url = $request.url;
const obj = JSON.parse($response.body);

if (url.includes("container_timeline")) {
  if (Array.isArray(obj.items)) {
    // mblogtype 为 1 的内容是信息流广告
    obj.items = obj.items.filter(item => !(item.data?.mblogtype == 1));
  }
} else if (url.includes("container_detail_comment")) {
  if (Array.isArray(obj.items)) {
    obj.items = obj.items.filter(item => !item.commentAdType);
  }
} else if (url.includes("container_detail")) {
  const headerItems = obj.pageHeader?.data?.items;
  if (Array.isArray(headerItems)) {
    // 详情页头部隐藏运营卡片
    obj.pageHeader.data.items = headerItems.filter(
      item => item.category !== "wboxcard",
    );
  }
}

$done({ body: JSON.stringify(obj) });
