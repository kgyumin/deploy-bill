/** /kit/ — 탭 전환과 스니펫 복사 (순수 프런트) */
function initKit(): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-kit-tab]'));
  const panels = Array.from(document.querySelectorAll<HTMLElement>('[data-kit-panel]'));
  if (!tabs.length) return;

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const slug = tab.dataset.kitTab;
      tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
      panels.forEach((p) => {
        p.hidden = p.dataset.kitPanel !== slug;
      });
    });
  });

  const feedback = document.getElementById('kit-copy-feedback');
  const setFeedback = (msg: string) => {
    if (feedback) feedback.textContent = msg;
  };

  document.querySelectorAll<HTMLButtonElement>('[data-copy-snippet]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const slug = btn.dataset.copySnippet;
      const pre = document.querySelector<HTMLElement>(`[data-snippet="${slug}"]`);
      if (!pre) return;
      const text = pre.textContent || '';
      let ok = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
          ok = true;
        }
      } catch {
        ok = false;
      }
      if (!ok) {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.left = '-9999px';
          document.body.appendChild(ta);
          ta.select();
          ok = document.execCommand('copy');
          ta.remove();
        } catch {
          ok = false;
        }
      }
      const original = btn.textContent;
      btn.textContent = ok ? '복사됨' : '복사가 막혔습니다 — 아래 파일 다운로드 사용';
      setFeedback(ok ? '스니펫을 클립보드에 복사했습니다. 배포 설정 파일에 붙여 넣으세요.' : '브라우저가 클립보드 복사를 막았습니다. 파일로 내려받아 사용하세요.');
      window.setTimeout(() => {
        btn.textContent = original;
      }, 2200);
    });
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initKit);
  else initKit();
}
