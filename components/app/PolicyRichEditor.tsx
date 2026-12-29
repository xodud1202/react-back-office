'use client';

import { useState } from 'react';
import LazyQuillEditor from '@/components/common/editor/LazyQuillEditor';
import { POLICY_EDITOR_TOOLBAR, POLICY_EDITOR_FORMATS } from '@/components/common/editor/boardEditorOptions';
import { safeHtmlForEditor } from '@/components/app/PolicyPreview';

const MODULES = { toolbar: POLICY_EDITOR_TOOLBAR };

export default function PolicyRichEditor({ content, onChange, readOnly }: {
  content: string;
  onChange: (html: string) => void;
  readOnly: boolean;
}) {
  // 초기 HTML을 입력용으로만 정제합니다. 초기화/렌더링의 API 이벤트는
  // 저장 본문을 바꾸지 않아 제목만 수정할 때 원본 HTML 그대로 유지합니다.
  const [initialValue] = useState(() => safeHtmlForEditor(content));
  return (
    <LazyQuillEditor
      id="policyRichEditor"
      theme="snow"
      className="board-editor"
      defaultValue={initialValue}
      readOnly={readOnly}
      modules={MODULES}
      formats={POLICY_EDITOR_FORMATS}
      placeholder="약관 본문을 입력해 주세요."
      onChange={(_html, _delta, source, editor) => {
        if (source === 'user') onChange(safeHtmlForEditor(editor.getSemanticHTML()));
      }}
    />
  );
}
