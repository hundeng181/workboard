import React, { useState } from 'react';
import { Activity, CheckCircle2, Copy, Play, Radio, Trash2, WifiOff, X } from 'lucide-react';
import type { BotHeartbeat, ReminderQueueItem } from '../../types/board';
import { evaluateBotHeartbeat } from '../../services/botService';

interface BotStatusModalProps {
  botHeartbeat: BotHeartbeat;
  reminderQueue: ReminderQueueItem[];
  targetRoom: string;
  boardWebUrl: string;
  onSimulateBotPoll: () => void;
  onSimulateBotOffline: () => void;
  onClearSentQueue: () => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const BotStatusModal: React.FC<BotStatusModalProps> = ({
  botHeartbeat,
  reminderQueue,
  targetRoom,
  boardWebUrl,
  onSimulateBotPoll,
  onSimulateBotOffline,
  onClearSentQueue,
  onClose,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<'queue' | 'script'>('queue');
  const health = evaluateBotHeartbeat(botHeartbeat);
  const pendingItems = reminderQueue.filter((q) => q.status === 'pending');

  const botSampleScript = `// [워크보드] 안드로이드 와이파이 공기계 '메신저봇R' 알림봇 스크립트
var CONFIG = {
  API_BASE_URL: "https://YOUR_PROJECT_ID.supabase.co/rest/v1",
  BOT_API_KEY: "YOUR_SUPABASE_KEY",
  TARGET_ROOM: "${targetRoom}",
  BOARD_WEB_URL: "${boardWebUrl}",
  POLL_INTERVAL_MS: ${botHeartbeat.pollIntervalSec * 1000},
  DEVICE_NAME: "${botHeartbeat.deviceName}"
};

function requestJson(method, url, bodyObj) {
  var conn = org.jsoup.Jsoup.connect(url)
    .ignoreContentType(true).ignoreHttpErrors(true).timeout(10000)
    .header("apikey", CONFIG.BOT_API_KEY)
    .header("Authorization", "Bearer " + CONFIG.BOT_API_KEY)
    .header("Content-Type", "application/json");
  if (method === "GET") conn.method(org.jsoup.Connection.Method.GET);
  else conn.method(org.jsoup.Connection.Method.PATCH).requestBody(JSON.stringify(bodyObj || {}));
  var res = conn.execute();
  return res.body() ? JSON.parse(res.body()) : null;
}

function pollAndSendReminders() {
  try {
    requestJson("PATCH", CONFIG.API_BASE_URL + "/bot_status?id=eq.main", {
      last_ping: new Date().toISOString(),
      device_name: CONFIG.DEVICE_NAME
    });
    var list = requestJson("GET", CONFIG.API_BASE_URL + "/reminder_queue?status=eq.pending&order=created_at.asc&limit=5") || [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (Api.replyRoom(item.target_room || CONFIG.TARGET_ROOM, item.message)) {
        requestJson("PATCH", CONFIG.API_BASE_URL + "/reminder_queue?id=eq." + item.id, {
          status: "sent", sent_at: new Date().toISOString()
        });
      }
    }
  } catch (e) { Log.e("[WorkboardBot] " + e); }
}

var timer = setInterval(pollAndSendReminders, CONFIG.POLL_INTERVAL_MS);`;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bot-modal-title"
      >
        <div className="modal-header">
          <h2 id="bot-modal-title" className="modal-title">
            <Radio size={15} style={{ color: 'var(--primary)' }} />
            <span>카톡 알림봇 상태 · 발송 큐</span>
          </h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 'var(--radius-sm)',
              border: `1px solid ${
                health.isOnline ? 'var(--success-border)' : 'var(--danger-border)'
              }`,
              background: health.isOnline ? 'var(--success-soft)' : 'var(--danger-soft)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div
              style={{
                fontWeight: 700,
                fontSize: 12.5,
                color: health.isOnline ? 'var(--success)' : 'var(--danger)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Activity size={14} />
              <span>{health.shortLabel}</span>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary btn-xs"
                onClick={onSimulateBotPoll}
              >
                <Play size={11} />
                <span>폴링 테스트 ({pendingItems.length}건 발송)</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={onSimulateBotOffline}
              >
                <WifiOff size={11} />
                <span>지연 테스트</span>
              </button>
            </div>
          </div>

          <div className="segmented-bar">
            <button
              type="button"
              className={`segmented-btn ${activeTab === 'queue' ? 'segmented-btn--active' : ''}`}
              onClick={() => setActiveTab('queue')}
            >
              발송 큐 ({reminderQueue.length})
            </button>
            <button
              type="button"
              className={`segmented-btn ${activeTab === 'script' ? 'segmented-btn--active' : ''}`}
              onClick={() => setActiveTab('script')}
            >
              봇 스크립트
            </button>
          </div>

          {activeTab === 'queue' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {reminderQueue.some((q) => q.status === 'sent') && (
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    onClick={onClearSentQueue}
                  >
                    <Trash2 size={11} />
                    <span>완료 이력 지우기</span>
                  </button>
                </div>
              )}

              {reminderQueue.length === 0 ? (
                <div
                  style={{
                    padding: 20,
                    textAlign: 'center',
                    fontSize: 12,
                    color: 'var(--text-muted)',
                  }}
                >
                  대기 중인 알림 메시지가 없습니다.
                </div>
              ) : (
                reminderQueue
                  .slice()
                  .reverse()
                  .map((item) => (
                    <div
                      key={item.id}
                      style={{
                        border: '1px solid var(--border-default)',
                        borderRadius: 'var(--radius-sm)',
                        padding: '8px 10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 5,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <strong style={{ fontSize: 12 }}>
                          {item.status === 'pending' ? '⏳ 대기' : '✅ 완료'} · {item.pollTitle}
                        </strong>
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={async () => {
                            await navigator.clipboard.writeText(item.message);
                            onNotify('메시지가 복사되었습니다.');
                          }}
                        >
                          <Copy size={11} />
                        </button>
                      </div>
                      <pre
                        style={{
                          margin: 0,
                          fontSize: 11.5,
                          fontFamily: 'var(--font-sans)',
                          whiteSpace: 'pre-wrap',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {item.message}
                      </pre>
                    </div>
                  ))
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <pre className="report-preview-pre" style={{ maxHeight: 220, overflowY: 'auto' }}>
                {botSampleScript}
              </pre>
              <button
                type="button"
                className="btn btn-primary btn-xs"
                onClick={async () => {
                  await navigator.clipboard.writeText(botSampleScript);
                  onNotify('메신저봇R 스크립트가 복사되었습니다.');
                }}
              >
                <CheckCircle2 size={12} />
                <span>스크립트 복사</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
