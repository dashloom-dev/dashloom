'use client';

import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import { translateDashboard } from './dashboard-translations';

type TextState = { source: string; rendered: string };
const textState = new WeakMap<Text, TextState>();
const attributeState = new WeakMap<object, Map<string, TextState>>();

function translateText(text: Text, locale: string) {
  const chinese = locale === 'zh';
  const parent = text.parentElement;
  if (!parent || parent.closest('script,style,code,pre,textarea')) return;
  const current = text.nodeValue || '';
  const trimmed = current.trim();
  if (!trimmed) return;
  const previous = textState.get(text);
  const source = previous && current === previous.rendered ? previous.source : trimmed;
  const translated = chinese ? translateDashboard(source) : source;
  const rendered = current.replace(trimmed, translated);
  textState.set(text, { source, rendered });
  if (current !== rendered) text.nodeValue = rendered;
}

function translateAttributes(element: Element, locale: string) {
  const chinese = locale === 'zh';
  const states = attributeState.get(element) || new Map<string, TextState>();
  for (const name of ['placeholder', 'title', 'aria-label']) {
    const current = element.getAttribute(name);
    if (!current) continue;
    const previous = states.get(name);
    const source = previous && current === previous.rendered ? previous.source : current;
    const rendered = chinese ? translateDashboard(source) : source;
    states.set(name, { source, rendered });
    if (current !== rendered) element.setAttribute(name, rendered);
  }
  attributeState.set(element, states);
}

function translateSubtree(root: Node, locale: string) {
  if (root.nodeType === Node.TEXT_NODE) {
    translateText(root as Text, locale);
    return;
  }
  if (root instanceof Element) translateAttributes(root, locale);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    translateText(node as Text, locale);
    node = walker.nextNode();
  }
  if (root instanceof Element) {
    for (const element of root.querySelectorAll('[placeholder],[title],[aria-label]'))
      translateAttributes(element, locale);
  }
}

const LocaleContext = createContext<'en' | 'zh'>('en');

export function useDashboardLocale() {
  return useContext(LocaleContext);
}

export function DashboardLanguage({ locale, children }: { locale: 'zh' | 'en'; children: ReactNode }) {
  useLayoutEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
  }, [locale]);

  useLayoutEffect(() => {
    const theme = window.matchMedia('(prefers-color-scheme: light)');
    const sync = () => {
      document.documentElement.dataset.theme = theme.matches ? 'light' : 'dark';
    };
    sync();
    theme.addEventListener('change', sync);
    return () => {
      theme.removeEventListener('change', sync);
      delete document.documentElement.dataset.theme;
    };
  }, []);

  return (
    <LocaleContext.Provider value={locale}>
      <section className="product-content">{children}</section>
    </LocaleContext.Provider>
  );
}

// The layout can hydrate while loading.tsx still separates a streamed page from
// React. Only translate a page from its own commit, never from the layout.
export function DashboardPage({ className, children }: { className: string; children: ReactNode }) {
  const locale = useDashboardLocale();
  const page = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = page.current;
    if (!root || locale !== 'zh') return;
    const translate = (nodes: Node[]) => {
      observer.disconnect();
      for (const node of nodes) translateSubtree(node, locale);
      observer.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['placeholder', 'title', 'aria-label'],
      });
    };
    const observer = new MutationObserver((mutations) => {
      const candidates = new Set<Node>();
      for (const mutation of mutations) {
        if (mutation.type === 'characterData' || mutation.type === 'attributes')
          candidates.add(mutation.target);
        else for (const node of mutation.addedNodes) candidates.add(node);
      }
      const nodes = [...candidates].filter((node) => {
        if (!root.contains(node)) return false;
        let parent = node.parentNode;
        while (parent) {
          if (candidates.has(parent)) return false;
          parent = parent.parentNode;
        }
        return true;
      });
      translate(nodes);
    });
    translate([root]);
    return () => observer.disconnect();
  }, [locale]);

  return (
    <div className={className} ref={page}>
      {children}
    </div>
  );
}
