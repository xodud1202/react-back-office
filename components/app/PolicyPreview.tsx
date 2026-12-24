'use client';

import { createElement, type ReactNode, useMemo } from 'react';

// 미리보기는 HTML을 직접 삽입하지 않습니다. 비활성 template에서 텍스트와
// 허용된 서식 태그만 새 React 요소로 만들고 모든 속성 및 URL을 제외합니다.
const SAFE_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'hr', 'ol', 'ul', 'li',
  'strong', 'b', 'em', 'i', 'u', 's', 'del', 'blockquote', 'pre', 'code',
  'div', 'span', 'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'strike', 'sub', 'sup',
]);
const DROP_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'noscript', 'head']);

/** 미리보기와 같은 허용 목록으로 정제한 입력만 시각 편집기에 전달합니다. */
export function safeHtmlForEditor(html: string) {
  if (typeof document === 'undefined') return '';
  const template = document.createElement('template');
  template.innerHTML = html;
  const clean = document.createElement('template');
  function append(parent: Node, node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      parent.appendChild(document.createTextNode(node.textContent ?? ''));
      return;
    }
    if (!(node instanceof Element)) return;
    const tag = node.tagName.toLowerCase();
    if (DROP_TAGS.has(tag)) return;
    if (SAFE_TAGS.has(tag) || tag === 'a') {
      const element = document.createElement(tag);
      if (tag === 'a') {
        const href = node.getAttribute('href') ?? '';
        if (/^(https?:\/\/|mailto:)/i.test(href) && !/[\u0000-\u001f\u007f]/.test(href)) {
          element.setAttribute('href', href);
        }
      }
      if (tag !== 'br' && tag !== 'hr') Array.from(node.childNodes).forEach(child => append(element, child));
      parent.appendChild(element);
    } else {
      Array.from(node.childNodes).forEach(child => append(parent, child));
    }
  }
  Array.from(template.content.childNodes).forEach(node => append(clean.content, node));
  return clean.innerHTML;
}

function renderNode(node: Node, key: string): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (!(node instanceof Element)) return null;
  const tag = node.tagName.toLowerCase();
  if (DROP_TAGS.has(tag)) return null;
  const children = Array.from(node.childNodes, (child, index) => renderNode(child, key + '.' + index));
  if (tag === 'a') return createElement('span', { key, style: { textDecoration: 'underline' } }, children);
  if (SAFE_TAGS.has(tag)) return createElement(tag, { key }, tag === 'br' || tag === 'hr' ? undefined : children);
  return createElement('span', { key }, children);
}

export default function PolicyPreview({ title, content }: { title: string; content: string }) {
  const preview = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const template = document.createElement('template');
    template.innerHTML = content;
    return Array.from(template.content.childNodes, (node, index) => renderNode(node, String(index)));
  }, [content]);

  return (
    <div className="border rounded p-3 bg-white text-dark" data-testid="policy-preview"
      style={{ minHeight: 160, maxHeight: 540, overflow: 'auto', overflowWrap: 'anywhere' }}>
      <h4 className="mb-3">{title.trim() || '문서 제목'}</h4>
      {!content.trim() ? <p className="text-secondary mb-0">본문을 입력하면 미리보기가 표시됩니다.</p>
        : <div>{preview}</div>}
    </div>
  );
}
