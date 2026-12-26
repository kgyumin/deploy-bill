const OPS_KEY = 'deploy-bill:ops:v1';

interface Item {
  id: number;
  weight: number;
  risk: string;
  title: string;
}

function loadChecked(): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(OPS_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((v) => typeof v === 'number') : [];
  } catch {
    return [];
  }
}

function saveChecked(ids: number[]): void {
  try {
    localStorage.setItem(OPS_KEY, JSON.stringify(Array.from(new Set(ids)).sort((a, b) => a - b)));
  } catch {
    /* 저장 실패 무시 */
  }
}

export function initOps(): void {
  const root = document.querySelector<HTMLElement>('[data-ops-root]');
  if (!root) return;

  const boxes = Array.from(root.querySelectorAll<HTMLInputElement>('input[data-ops-item]'));
  const items: Item[] = boxes.map((b) => ({
    id: Number(b.dataset.opsItem),
    weight: Number(b.dataset.opsWeight || 0),
    risk: b.dataset.opsRisk || '',
    title: b.dataset.opsTitle || '',
  }));

  let checked = loadChecked();

  function render(): void {
    for (const box of boxes) {
      const id = Number(box.dataset.opsItem);
      const on = checked.includes(id);
      box.checked = on;
      box.closest('li')?.classList.toggle('checked', on);
    }
    const total = items.length;
    const remaining = items.filter((it) => !checked.includes(it.id));
    const high = remaining.filter((it) => it.risk === '높음');
    const mid = remaining.filter((it) => it.risk === '중간');
    const weight = remaining.reduce((sum, it) => sum + it.weight, 0);
    const totalWeight = items.reduce((sum, it) => sum + it.weight, 0);

    const set = (sel: string, text: string) => {
      const el = root.querySelector<HTMLElement>(sel);
      if (el) el.textContent = text;
    };
    set('#ops-checked', `${checked.filter((id) => items.some((it) => it.id === id)).length}/${total}`);
    set('#ops-remaining', String(remaining.length));
    set('#ops-high', String(high.length));
    set('#ops-mid', String(mid.length));
    set('#ops-weight', `${weight}/${totalWeight}`);
    set(
      '#ops-verdict',
      remaining.length === 0
        ? '12항목 모두 확인했습니다. 배포해도 됩니다.'
        : high.length > 0
          ? `높음 리스크 ${high.length}개가 남아 있습니다. 가장 먼저: ${high[0].title}`
          : `높음 리스크는 없습니다. 남은 항목 ${remaining.length}개(중간 ${mid.length})를 배포 후라도 확인하세요.`,
    );

    const list = root.querySelector<HTMLElement>('#ops-remaining-list');
    if (list) {
      list.innerHTML = remaining
        .slice()
        .sort((a, b) => b.weight - a.weight || a.id - b.id)
        .map((it) => `<li><a href="#ops-${it.id}">${String(it.id).padStart(2, '0')} ${it.title}</a> <span class="risk-chip risk-${it.risk}">${it.risk}</span></li>`)
        .join('');
    }
  }

  for (const box of boxes) {
    box.addEventListener('change', () => {
      const id = Number(box.dataset.opsItem);
      if (box.checked) checked.push(id);
      else checked = checked.filter((x) => x !== id);
      checked = Array.from(new Set(checked));
      saveChecked(checked);
      render();
    });
  }

  root.querySelector<HTMLButtonElement>('#ops-reset')?.addEventListener('click', () => {
    checked = [];
    saveChecked([]);
    render();
  });

  render();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initOps);
  else initOps();
}
