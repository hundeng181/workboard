import type {
  BotHeartbeat,
  Member,
  PollItem,
  ReminderQueueItem,
} from '../types/board';

export interface PollCompletionMetrics {
  eligibleMembers: Member[];
  completedMembers: Member[];
  exemptMembers: Member[];
  incompleteMembers: Member[];
  unpaidDoneMembers: Member[];
  doneOrExemptCount: number;
  completionPercent: number;
}

export function evaluatePollCompletion(
  poll: PollItem,
  members: Member[]
): PollCompletionMetrics {
  const activeMembers = members
    .filter((m) => m.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const completedMembers: Member[] = [];
  const exemptMembers: Member[] = [];
  const incompleteMembers: Member[] = [];
  const unpaidDoneMembers: Member[] = [];

  for (const m of activeMembers) {
    const resp = poll.responses[m.id];
    const status = resp?.status ?? 'unchecked';

    if (status === 'exempt') {
      exemptMembers.push(m);
      continue;
    }

    if (poll.format === 'check') {
      if (status === 'done') {
        completedMembers.push(m);
      } else {
        incompleteMembers.push(m);
      }
    } else {
      const hasText = Boolean(resp?.textValue && resp.textValue.trim().length > 0);
      if (status === 'done' && hasText) {
        if (poll.requireSettlement && !resp?.isPaid) {
          unpaidDoneMembers.push(m);
        }
        completedMembers.push(m);
      } else {
        incompleteMembers.push(m);
      }
    }
  }

  const total = activeMembers.length;
  const doneOrExemptCount = completedMembers.length + exemptMembers.length;
  const completionPercent = total === 0 ? 100 : Math.round((doneOrExemptCount / total) * 100);

  return {
    eligibleMembers: activeMembers,
    completedMembers,
    exemptMembers,
    incompleteMembers,
    unpaidDoneMembers,
    doneOrExemptCount,
    completionPercent,
  };
}

export function buildKakaoReminderMessage(params: {
  boardName: string;
  poll: PollItem;
  metrics: PollCompletionMetrics;
  boardWebUrl: string;
}): string {
  const { boardName, poll, metrics, boardWebUrl } = params;
  const deadlineDate = new Date(poll.deadline);
  const hh = String(deadlineDate.getHours()).padStart(2, '0');
  const mm = String(deadlineDate.getMinutes()).padStart(2, '0');
  const month = deadlineDate.getMonth() + 1;
  const day = deadlineDate.getDate();

  const lines: string[] = [
    `📢 [${boardName} 미완료 안내]`,
    `항목: 「${poll.title}」`,
    `마감: ${month}/${day} ${hh}:${mm}`,
  ];

  if (metrics.incompleteMembers.length > 0) {
    const names = metrics.incompleteMembers.map((m) => m.name).join(', ');
    lines.push(`- 미참여(${metrics.incompleteMembers.length}명): ${names}`);
  }

  if (poll.requireSettlement && metrics.unpaidDoneMembers.length > 0) {
    const unpaid = metrics.unpaidDoneMembers.map((m) => m.name).join(', ');
    lines.push(`- 미정산(${metrics.unpaidDoneMembers.length}명): ${unpaid}`);
    if (poll.accountInfo) {
      lines.push(`- 계좌: ${poll.accountInfo}`);
    }
  }

  lines.push(`👉 바로가기: ${boardWebUrl}`);
  return lines.join('\n');
}

export function createReminderQueueEntry(params: {
  boardName: string;
  targetRoom: string;
  boardWebUrl: string;
  poll: PollItem;
  metrics: PollCompletionMetrics;
  triggerType: 'manual' | 'auto_30min';
}): ReminderQueueItem {
  const { boardName, targetRoom, boardWebUrl, poll, metrics, triggerType } = params;
  const targetMembers = [
    ...metrics.incompleteMembers,
    ...metrics.unpaidDoneMembers.filter(
      (u) => !metrics.incompleteMembers.some((inc) => inc.id === u.id)
    ),
  ];

  return {
    id: `rq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    pollId: poll.id,
    pollTitle: poll.title,
    targetRoom,
    incompleteNames: targetMembers.map((m) => m.name),
    message: buildKakaoReminderMessage({ boardName, poll, metrics, boardWebUrl }),
    triggerType,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
}

export interface BotHealthView {
  isOnline: boolean;
  shortLabel: string;
  elapsedText: string;
}

export function evaluateBotHeartbeat(heartbeat: BotHeartbeat): BotHealthView {
  if (!heartbeat.lastPing) {
    return {
      isOnline: false,
      shortLabel: '알림봇 미연결',
      elapsedText: '기록 없음',
    };
  }

  const elapsedSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(heartbeat.lastPing).getTime()) / 1000)
  );
  const thresholdSec = Math.max(360, Math.round(heartbeat.pollIntervalSec * 2.5));
  const isOnline = elapsedSec <= thresholdSec;

  let elapsedText = '방금 전';
  if (elapsedSec >= 60 && elapsedSec < 3600) {
    elapsedText = `${Math.floor(elapsedSec / 60)}분 전`;
  } else if (elapsedSec >= 3600) {
    elapsedText = `${Math.floor(elapsedSec / 3600)}시간 전`;
  }

  return {
    isOnline,
    shortLabel: isOnline
      ? `알림봇 연결됨 (${elapsedText})`
      : `알림봇 응답 지연 (${elapsedText})`,
    elapsedText,
  };
}
