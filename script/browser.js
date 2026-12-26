// browser.js
const obj = JSON.parse($response.body);
const profile = obj.profile;

if (profile) {
  profile.is_premium = true;
  profile.has_active_paid_subscription = true;
  profile.end_of_premium = 3818419199;
  profile._end_of_premium = "2090-12-31 23:59:59";
  if (profile.active_premium_sources) {
    profile.active_premium_sources.purchase = true;
  }
}

$done({ body: JSON.stringify(obj) });
