// 일반 게시판과 약관 관리에서 같은 Quill 도구 모음 순서/설정을 재사용합니다.
export const BOARD_EDITOR_TOOLBAR = [
  [{ header: [1, 2, 3, false] }],
  [{ color: [] }, { background: [] }],
  ['bold', 'italic', 'underline', 'strike'],
  [{ align: [] }],
  [{ list: 'ordered' }, { list: 'bullet' }],
  ['code-block'],
  ['image'],
  ['link'],
  ['clean'],
];

export const BOARD_EDITOR_FORMATS = [
  'header', 'color', 'background', 'bold', 'italic', 'underline', 'strike',
  'align', 'list', 'code-block', 'image', 'link',
];

// 약관은 누구나 열람하는 HTML 문서로 서버가 스타일·이미지 등을 제거합니다.
// 저장되지 않는 서식 버튼 및 이미지 업로드를 노출하지 않습니다.
const policyExcluded = new Set(['color', 'background', 'align', 'image']);
export const POLICY_EDITOR_TOOLBAR = BOARD_EDITOR_TOOLBAR
  .map(group => group.filter(item =>
    !policyExcluded.has(typeof item === 'string' ? item : Object.keys(item)[0])))
  .filter(group => group.length > 0);
export const POLICY_EDITOR_FORMATS = [
  ...BOARD_EDITOR_FORMATS.filter(format => !policyExcluded.has(format)),
  'blockquote',
];
