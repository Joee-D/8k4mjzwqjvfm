// weibo-intl.js
const url = $request.url;
const obj = JSON.parse($response.body);

if (url.includes("a=trends")) {
  if (obj.data?.order) {
    // 趋势页只显示热搜
    obj.data.order = ["search_topic"];
  }
} else if (url.includes("a=get_coopen_ads")) {
  if (obj.data) {
    obj.data.gdt_video_ad_ios = [];
    obj.data.display_ad = 0;
    obj.data.ad_ios_id = null;
    obj.data.app_ad_ios_id = null;
    obj.data.reserve_ad_ios_id = "";
    obj.data.reserve_app_ad_ios_id = "";
    obj.data.pic_ad = [];
  }
} else if (url.includes("build_comments")) {
  if (Array.isArray(obj.datas)) {
    obj.datas = obj.datas.filter(
      item => !item.adType && !item.data?.ad_from_comment,
    );
  }
}
$done({ body: JSON.stringify(obj) });
