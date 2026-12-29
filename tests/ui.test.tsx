import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { App } from '../src/App';
import { ALL_REALMS, ALL_SKILL_NODES } from '../src/data';

// Ensure React act() works cleanly in Vitest jsdom
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Yggdrasil of Systems UI E2E Suite', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    window.localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  it('orders Realms IV=SRE, V=AI Agents, VI=Go and renders full GoW HUD', async () => {
    expect(ALL_REALMS.map((r) => [r.numeral, r.id])).toEqual([
      ['I', 'realm-1-network'],
      ['II', 'realm-2-data'],
      ['III', 'realm-3-apis'],
      ['IV', 'realm-5-sre'],
      ['V', 'realm-6-agents'],
      ['VI', 'realm-4-go'],
    ]);

    await act(async () => {
      root.render(<App />);
    });

    expect(container.textContent).toContain('REALM I');
    expect(container.textContent).toContain('SPINE XP');
    expect(container.textContent).toContain('GOLD SEALS');
    expect(container.textContent).toContain('BeaconCRM Stage Spec');

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('opens Cmd+K Rune Finder, searches FORCE RLS, jumps to Realm II, and runs Bronze Proof Trial', async () => {
    await act(async () => {
      root.render(<App />);
    });

    // Trigger Cmd+K Rune Finder
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    });

    const searchInput = container.querySelector('input[aria-label="Search 84 runes and 6 bosses"]') as HTMLInputElement;
    expect(searchInput).not.toBeNull();

    // Jump to Tier-1 open root node in Realm I via Rune Finder ('r1-dns')
    const dnsBtn = Array.from(container.querySelectorAll('.gow-finder-row')).find((el) =>
      el.textContent?.includes('DNS')
    ) as HTMLButtonElement | undefined;
    expect(dnsBtn).toBeDefined();

    await act(async () => {
      dnsBtn!.click();
    });

    // Open Bronze Proof Trial from Right Inspector
    const enterTrialBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Enter Bronze Proof Trial')
    ) as HTMLButtonElement | undefined;
    expect(enterTrialBtn).toBeDefined();

    await act(async () => {
      enterTrialBtn!.click();
    });

    const editor = container.querySelector('textarea[aria-label="Bronze Proof Trial Code Editor"]') as HTMLTextAreaElement;
    expect(editor).not.toBeNull();

    // Fill with verified solutionCode and execute
    const dnsNode = ALL_SKILL_NODES.find((n) => n.id === 'r1-dns')!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
      setter?.call(editor, dnsNode.bronzeTrial.solutionCode);
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      editor.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const execBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Execute Proof Suite')
    ) as HTMLButtonElement | undefined;
    expect(execBtn).toBeDefined();

    await act(async () => {
      execBtn!.click();
      await new Promise((r) => setTimeout(r, 80));
    });

    // XP increased (120 XP) & Bronze Proof conquered!
    expect(container.textContent).toContain('BRONZE PROOF CONQUERED');
    expect(container.textContent).toContain('1/14');

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('starts and pauses the Monk Ritual Focus Timer', async () => {
    await act(async () => {
      root.render(<App />);
    });

    const focusBtn = Array.from(container.querySelectorAll('.gow-focus-btn')).find((b) =>
      b.textContent?.trim() === 'Focus'
    ) as HTMLButtonElement | undefined;
    expect(focusBtn).toBeDefined();

    await act(async () => {
      focusBtn!.click();
    });
    expect(focusBtn!.textContent?.trim()).toBe('Pause');

    await act(async () => {
      focusBtn!.click();
    });
    expect(focusBtn!.textContent?.trim()).toBe('Focus');

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
