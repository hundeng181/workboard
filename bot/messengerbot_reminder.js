/**
 * [워크보드] 안드로이드 와이파이 공기계 카카오톡 알림봇 스크립트 (메신저봇R 전용)
 */
var CONFIG = {
  API_BASE_URL: "https://YOUR_PROJECT_ID.supabase.co/rest/v1",
  BOT_API_KEY: "YOUR_SUPABASE_KEY_OR_BOT_TOKEN",
  TARGET_ROOM: "팀 공지방",
  BOARD_WEB_URL: "https://workboard.example.app",
  POLL_INTERVAL_MS: 180 * 1000,
  DEVICE_NAME: "알림봇-디바이스-01"
};

var pollTimer = null;

function requestJson(method, url, bodyObj) {
  var conn = org.jsoup.Jsoup.connect(url)
    .ignoreContentType(true)
    .ignoreHttpErrors(true)
    .timeout(10000)
    .header("apikey", CONFIG.BOT_API_KEY)
    .header("Authorization", "Bearer " + CONFIG.BOT_API_KEY)
    .header("Content-Type", "application/json")
    .header("Prefer", "return=representation");

  if (method === "GET") {
    conn.method(org.jsoup.Connection.Method.GET);
  } else if (method === "POST") {
    conn.method(org.jsoup.Connection.Method.POST).requestBody(JSON.stringify(bodyObj || {}));
  } else if (method === "PATCH") {
    conn.method(org.jsoup.Connection.Method.PATCH).requestBody(JSON.stringify(bodyObj || {}));
  }

  var res = conn.execute();
  var status = res.statusCode();
  var text = res.body();

  if (status < 200 || status >= 300) {
    throw new Error("HTTP " + status + ": " + text);
  }
  return text ? JSON.parse(text) : null;
}

function pollAndSendReminders() {
  try {
    requestJson("PATCH", CONFIG.API_BASE_URL + "/bot_status?id=eq.main", {
      last_ping: new Date().toISOString(),
      device_name: CONFIG.DEVICE_NAME,
      target_room: CONFIG.TARGET_ROOM
    });

    var queueUrl =
      CONFIG.API_BASE_URL +
      "/reminder_queue?status=eq.pending&order=created_at.asc&limit=5";
    var pendingList = requestJson("GET", queueUrl) || [];

    for (var i = 0; i < pendingList.length; i++) {
      var item = pendingList[i];
      var roomName = item.target_room || CONFIG.TARGET_ROOM;
      if (Api.replyRoom(roomName, item.message)) {
        requestJson("PATCH", CONFIG.API_BASE_URL + "/reminder_queue?id=eq." + item.id, {
          status: "sent",
          sent_at: new Date().toISOString()
        });
      }
    }
  } catch (err) {
    Log.e("[WorkboardBot] " + err);
  }
}

function startPolling() {
  if (pollTimer !== null) clearInterval(pollTimer);
  pollTimer = setInterval(pollAndSendReminders, CONFIG.POLL_INTERVAL_MS);
}

function onStartCompile() {
  if (pollTimer !== null) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

startPolling();
