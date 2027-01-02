// Reusable accessible tab controller following Modern Web Guidance:
// - Single-row horizontally scrollable tablist on mobile
// - Selection via click or keyboard (ArrowLeft/ArrowRight/Home/End)
// - Keeps aria-selected, roving tabindex, and panel hidden state in sync
// - Scrolls selected tab into view without shifting the outer page

export function initTabs(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-tabs]').forEach((container) => {
    const tablist = container.querySelector<HTMLElement>('[role="tablist"]');
    if (!tablist) return;
    const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    if (tabs.length === 0) return;

    const panelFor = (tab: HTMLButtonElement): HTMLElement | null => {
      const targetId = tab.dataset.tabPanel;
      return targetId ? container.querySelector<HTMLElement>(`#${CSS.escape(targetId)}`) : null;
    };

    const activate = (nextTab: HTMLButtonElement, moveFocus = false) => {
      for (const tab of tabs) {
        const selected = tab === nextTab;
        tab.setAttribute('aria-selected', selected ? 'true' : 'false');
        tab.tabIndex = selected ? 0 : -1;
        const panel = panelFor(tab);
        if (panel) {
          panel.hidden = !selected;
        }
      }
      nextTab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (moveFocus) {
        nextTab.focus();
      }
    };

    for (const tab of tabs) {
      tab.addEventListener('click', () => activate(tab, false));
      tab.addEventListener('keydown', (e) => {
        const idx = tabs.indexOf(tab);
        if (idx < 0) return;
        let nextIdx = -1;
        if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = tabs.length - 1;
        if (nextIdx >= 0) {
          e.preventDefault();
          activate(tabs[nextIdx], true);
        }
      });
    }
    container.dataset.tabsReady = '1';
  });
}

// Progressive light-dismiss fallback for native <dialog closedby="any">
// so tapping the backdrop closes cleanly across Chromium and WebKit.
export function wireDialogLightDismiss(dialog: HTMLDialogElement | null): void {
  if (!dialog) return;
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) {
      dialog.close('backdrop');
    }
  });
}
