import React from 'react';
import { Calculator } from 'lucide-react';

export const CalculatorPlaceholderView: React.FC = () => {
  return (
    <section className="tab-scroll-pane" aria-label="자동계산기 미구현 탭">
      <div className="placeholder-tab-card">
        <div className="placeholder-icon-badge">
          <Calculator size={22} />
        </div>
        <span className="placeholder-status-pill">미구현</span>
        <h2 className="placeholder-title">자동계산기</h2>
        <p className="placeholder-desc">
          이 탭에는 추후 자동계산기 기능이 들어갈 예정입니다.
        </p>
      </div>
    </section>
  );
};
