'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Image from 'next/image';
import { isAxiosError } from 'axios';
import api from '@/utils/axios/axios';
import { policyUrl } from '@/services/appPolicyApi';

type AppCatalogItem = {
  appId: number;
  appName: string;
  description: string;
  iconDataUrl: string | null;
  privacyUrl: string | null;
  termsUrl: string | null;
  storeUrl: string | null;
  androidTestUrl: string | null;
  webTestUrl: string | null;
  displayYn: 'Y' | 'N';
  releaseYn: 'Y' | 'N';
  sortOrder: number;
};

type AppCatalogDraft = Omit<AppCatalogItem, 'appId' | 'sortOrder' | 'storeUrl' | 'privacyUrl' | 'termsUrl' | 'androidTestUrl' | 'webTestUrl'> & {
  appId: number | null;
  sortOrder: string;
  storeUrl: string;
  androidTestUrl: string;
  webTestUrl: string;
  privacyUrl: string;
  termsUrl: string;
};

const MAX_ICON_BYTES = 256 * 1024;
const DEFAULT_DRAFT: AppCatalogDraft = {
  appId: null,
  appName: '',
  description: '',
  iconDataUrl: null,
  privacyUrl: '',
  termsUrl: '',
  storeUrl: '',
  androidTestUrl: '',
  webTestUrl: '',
  displayYn: 'N',
  releaseYn: 'N',
  sortOrder: '0',
};

const toDraft = (item: AppCatalogItem): AppCatalogDraft => ({
  ...item,
  privacyUrl: item.privacyUrl ?? '',
  termsUrl: item.termsUrl ?? '',
  storeUrl: item.storeUrl ?? '',
  androidTestUrl: item.androidTestUrl ?? '',
  webTestUrl: item.webTestUrl ?? '',
  sortOrder: String(item.sortOrder),
});

// SSL 적용 전까지 자사 도메인의 정책 링크에만 HTTP를 허용합니다.
const validLink = (value: string, allowFrontHttp = false): boolean => {
  if (value.length > 1024 || /[\s\\]/.test(value)
    || (!value.startsWith('https://') && !(allowFrontHttp && value.startsWith('http://')))) {
    return false;
  }
  try {
    const url = new URL(value);
    if (!url.hostname || url.username || url.password) return false;
    return url.protocol === 'https:' || (allowFrontHttp && url.protocol === 'http:'
      && url.hostname === 'front.xodud1202.kro.kr' && !url.port);
  } catch {
    return false;
  }
};

// 공개 테스트 링크는 일반 HTTP(S) 주소만 허용하며 로그인 정보가 포함된 URL은 금지합니다.
const validTestLink = (value: string): boolean => {
  if (value.length > 1024 || /[\s\\]/.test(value) || !/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname && !url.username && !url.password &&
      (url.protocol === 'https:' || url.protocol === 'http:'));
  } catch {
    return false;
  }
};

const safePng = (value: string | null): value is string =>
  Boolean(value && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
    && value.length <= Math.ceil(MAX_ICON_BYTES / 3) * 4 + 22);

const sortItems = (items: AppCatalogItem[]): AppCatalogItem[] =>
  [...items].sort((a, b) => a.sortOrder - b.sortOrder || a.appId - b.appId);

// PNG 원본 대신 실제 디코딩된 이미지를 최대 512px로 다시 인코딩해 등록합니다.
async function prepareIcon(file: File): Promise<string> {
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('10MB 이하의 PNG 이미지를 선택해 주세요.');
  }
  const header = new Uint8Array(await file.slice(0, 24).arrayBuffer());
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (header.length !== 24 || !signature.every((byte, index) => header[index] === byte)
    || String.fromCharCode(...header.slice(12, 16)) !== 'IHDR') {
    throw new Error('PNG 이미지 파일만 등록할 수 있습니다.');
  }
  const view = new DataView(header.buffer);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (!width || !height || width > 4096 || height > 4096) {
    throw new Error('가로·세로 4,096px 이하의 PNG 이미지를 선택해 주세요.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    for (const maxSize of [512, 384, 256, 192]) {
      const ratio = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('아이콘을 처리하지 못했습니다.');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/png');
      const encoded = dataUrl.split(',')[1] ?? '';
      const size = Math.floor(encoded.length * 3 / 4) - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0);
      if (safePng(dataUrl) && size <= MAX_ICON_BYTES) return dataUrl;
    }
    throw new Error('아이콘 용량을 줄인 뒤 다시 시도해 주세요.');
  } finally {
    bitmap.close();
  }
}

function getErrorMessage(error: unknown, fallback: string) {
  if (isAxiosError(error) && typeof error.response?.data?.message === 'string') {
    return error.response.data.message;
  }
  return fallback;
}

function AppIcon({ item, size = 44 }: { item: Pick<AppCatalogDraft, 'iconDataUrl' | 'appName'>; size?: number }) {
  return safePng(item.iconDataUrl) ? (
    <Image src={item.iconDataUrl} alt={item.appName + ' 아이콘'} unoptimized width={size} height={size}
      style={{ borderRadius: 9, objectFit: 'contain', background: '#f2f3f5', flexShrink: 0 }} />
  ) : (
    <span className="bg-light text-muted d-inline-flex align-items-center justify-content-center"
      aria-hidden="true" style={{ width: size, height: size, borderRadius: 9, flexShrink: 0 }}>
      <i className="mdi mdi-application" style={{ fontSize: size / 2 }} />
    </span>
  );
}

export default function AppCatalogPage() {
  const [items, setItems] = useState<AppCatalogItem[]>([]);
  const [draft, setDraft] = useState<AppCatalogDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const busy = loading || saving || uploading;

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get<AppCatalogItem[]>('/api/admin/app/list');
      if (!Array.isArray(data)) throw new Error('Invalid list');
      setItems(sortItems(data));
      setLoaded(true);
    } catch (err) {
      setError(getErrorMessage(err, '앱 목록을 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void fetchList(); }, [fetchList]);

  const selected = useMemo(() => draft?.appId == null ? null : items.find(item => item.appId === draft.appId), [draft?.appId, items]);
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(selected ? toDraft(selected) : DEFAULT_DRAFT);

  function changeDraft(value: AppCatalogDraft | null) {
    if (dirty && !window.confirm('저장하지 않은 변경사항이 있습니다. 이동하시겠습니까?')) return;
    setDraft(value);
    setError('');
    setSuccess('');
    if (fileInput.current) fileInput.current.value = '';
  }

  function updateDraft<K extends keyof AppCatalogDraft>(key: K, value: AppCatalogDraft[K]) {
    setDraft(prev => prev ? { ...prev, [key]: value } : null);
    setError('');
    setSuccess('');
  }

  async function selectIcon(file?: File) {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const dataUrl = await prepareIcon(file);
      updateDraft('iconDataUrl', dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : '아이콘을 처리하지 못했습니다.');
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy) return;
    const { appId, appName, description, iconDataUrl, displayYn, releaseYn } = draft;
    const privacyUrl = draft.privacyUrl.trim();
    const termsUrl = draft.termsUrl.trim();
    const storeUrl = draft.storeUrl.trim();
    const androidTestUrl = draft.androidTestUrl.trim();
    const webTestUrl = draft.webTestUrl.trim();
    const sortOrder = Number(draft.sortOrder);
    setError('');
    setSuccess('');
    if (!appName.trim() || appName.trim().length > 100 || description.trim().length > 500) {
      setError('앱 이름(100자 이내)과 소개(500자 이내)를 확인해 주세요.'); return;
    }
    if (!['Y', 'N'].includes(displayYn) || !['Y', 'N'].includes(releaseYn)) {
      setError('노출 여부와 출시 여부를 확인해 주세요.'); return;
    }
    if ([privacyUrl, termsUrl].some(url => url && !validLink(url, true))) {
      setError('정책 링크는 HTTPS 주소 또는 front.xodud1202.kro.kr의 HTTP 주소만 등록할 수 있습니다.'); return;
    }
    if (storeUrl && !validLink(storeUrl)) {
      setError('스토어 링크는 HTTPS 주소만 등록할 수 있습니다.'); return;
    }
    if ([androidTestUrl, webTestUrl].some(url => url && !validTestLink(url))) {
      setError('테스트 주소는 올바른 HTTP 또는 HTTPS 링크만 등록할 수 있습니다.'); return;
    }
    if (!draft.sortOrder.trim() || !Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 999999) {
      setError('정렬 순서는 0~999,999 사이 정수로 입력해 주세요.'); return;
    }
    if (iconDataUrl !== null && !safePng(iconDataUrl)) {
      setError('PNG 아이콘을 다시 선택해 주세요.'); return;
    }

    setSaving(true);
    try {
      const { data } = await api.post<AppCatalogItem>('/api/admin/app/save', {
        appId, appName: appName.trim(), description: description.trim(), iconDataUrl,
        privacyUrl: privacyUrl || null, termsUrl: termsUrl || null, storeUrl: storeUrl || null,
        androidTestUrl: androidTestUrl || null, webTestUrl: webTestUrl || null, displayYn, releaseYn, sortOrder,
      });
      if (!data || typeof data.appId !== 'number') throw new Error('Invalid save response');
      setItems(prev => sortItems([...prev.filter(item => item.appId !== data.appId), data]));
      setDraft(toDraft(data));
      setSuccess('저장되었습니다.');
    } catch (err) {
      setError(getErrorMessage(err, '앱 정보를 저장하지 못했습니다.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="page-header">
        <h3 className="page-title">앱 관리</h3>
        <button type="button" className="btn btn-primary" disabled={busy || !loaded}
          onClick={() => changeDraft({ ...DEFAULT_DRAFT })}>신규 등록</button>
      </div>
      {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}
      {success && <div className="alert alert-success py-2" role="status">{success}</div>}
      <div className="row g-3">
        <div className="col-xl-6">
          <div className="card">
            <div className="card-body">
              <div className="d-flex align-items-center justify-content-between mb-3">
                <h4 className="card-title mb-0">앱 목록 ({items.length})</h4>
                <button type="button" className="btn btn-outline-secondary btn-sm" disabled={busy}
                  onClick={() => void fetchList()}><i className="mdi mdi-refresh" aria-hidden="true" /> 새로고침</button>
              </div>
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead>
                    <tr><th scope="col">앱</th><th scope="col" className="text-center">노출</th><th scope="col" className="text-center">출시</th><th scope="col" className="text-center">테스트</th><th scope="col" className="text-end">순서</th></tr>
                  </thead>
                  <tbody>
                    {loading && items.length === 0 ? (
                      <tr><td colSpan={5} className="text-center text-muted py-4">불러오는 중...</td></tr>
                    ) : items.length === 0 ? (
                      <tr><td colSpan={5} className="text-center text-muted py-4">{loaded ? '등록된 앱이 없습니다.' : '목록을 확인할 수 없습니다.'}</td></tr>
                    ) : items.map(item => (
                      <tr key={item.appId} className={draft?.appId === item.appId ? 'table-active' : ''}>
                        <td>
                          <button type="button" className="btn btn-link p-0 text-start text-decoration-none d-flex align-items-center gap-3"
                            disabled={busy} aria-pressed={draft?.appId === item.appId} onClick={() => changeDraft(toDraft(item))}>
                            <AppIcon item={item} />
                            <strong>{item.appName}</strong>
                          </button>
                        </td>
                        <td className="text-center"><span className={`badge ${item.displayYn === 'Y' ? 'badge-success' : 'badge-secondary'}`}>{item.displayYn === 'Y' ? '공개' : '비공개'}</span></td>
                        <td className="text-center">{item.releaseYn === 'Y' ? '출시' : '미출시'}</td>
                        <td className="text-center">
                          {(item.androidTestUrl || item.webTestUrl) ? <div className="d-flex gap-1 flex-wrap justify-content-center">
                            {item.androidTestUrl && <span className="badge badge-info">Android</span>}
                            {item.webTestUrl && <span className="badge badge-info">웹</span>}
                          </div> : <span className="text-muted">—</span>}
                        </td>
                        <td className="text-end">{item.sortOrder.toLocaleString('ko-KR')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
        <div className="col-xl-6">
          <div className="card">
            <div className="card-body">
              {!draft ? (
                <p className="text-muted text-center my-4">앱을 선택하거나 신규 등록해 주세요.</p>
              ) : (
                <form onSubmit={handleSave}>
                  <h4 className="card-title mb-3">{draft.appId === null ? '신규 앱 등록' : '앱 정보 수정'}</h4>
                  <fieldset disabled={saving || uploading}>
                    <div className="d-flex gap-3 align-items-center mb-3">
                      <AppIcon item={draft} size={80} />
                      <div className="flex-grow-1">
                        <label htmlFor="appIcon" className="form-label mb-1">앱 아이콘 (PNG)</label>
                        <input id="appIcon" ref={fileInput} className="form-control" type="file" accept="image/png,.png"
                          onChange={event => void selectIcon(event.target.files?.[0])} />
                        <div className="d-flex align-items-center justify-content-between mt-1">
                          <small className="text-muted">{uploading ? '이미지 처리 중...' : '최대 512px로 자동 조정'}</small>
                          {draft.iconDataUrl && <button className="btn btn-sm btn-outline-secondary" type="button"
                            onClick={() => updateDraft('iconDataUrl', null)}>제거</button>}
                        </div>
                      </div>
                    </div>
                    <div className="row g-3">
                      <div className="col-12">
                        <label className="form-label" htmlFor="appName">앱 이름 *</label>
                        <input id="appName" className="form-control" value={draft.appName} required maxLength={100}
                          onChange={event => updateDraft('appName', event.target.value)} />
                      </div>
                      <div className="col-12">
                        <label className="form-label" htmlFor="appDescription">소개</label>
                        <textarea id="appDescription" className="form-control" rows={3} maxLength={500} value={draft.description}
                          onChange={event => updateDraft('description', event.target.value)} />
                      </div>
                      <div className="col-12">
                        <label className="form-label" htmlFor="privacyUrl">개인정보처리방침 (선택)</label>
                        <input id="privacyUrl" className="form-control" type="url" maxLength={1024}
                          value={draft.privacyUrl} placeholder="https:// 또는 http://front.xodud1202.kro.kr/…"
                          onChange={event => updateDraft('privacyUrl', event.target.value)} />
                        <small className="text-muted" style={{ overflowWrap: 'anywhere' }}>자동 URL: {draft.appId ? policyUrl(draft.appId, 'PRIVACY') : '등록 후 생성됩니다.'} (직접 입력 시 입력값 우선)</small>
                      </div>
                      <div className="col-12">
                        <label className="form-label" htmlFor="termsUrl">이용약관 (선택)</label>
                        <input id="termsUrl" className="form-control" type="url" maxLength={1024}
                          value={draft.termsUrl} placeholder="https:// 또는 http://front.xodud1202.kro.kr/…"
                          onChange={event => updateDraft('termsUrl', event.target.value)} />
                        <small className="text-muted" style={{ overflowWrap: 'anywhere' }}>자동 URL: {draft.appId ? policyUrl(draft.appId, 'TERMS') : '등록 후 생성됩니다.'} (직접 입력 시 입력값 우선)</small>
                      </div>
                      <div className="col-12">
                        <label className="form-label" htmlFor="storeUrl">스토어 URL</label>
                        <input id="storeUrl" className="form-control" type="url" maxLength={1024} value={draft.storeUrl} placeholder="https://"
                          onChange={event => updateDraft('storeUrl', event.target.value)} />
                      </div>
                      <div className="col-12">
                        <section className="border rounded p-3" aria-labelledby="testLinkHeading">
                          <div className="d-flex flex-wrap gap-2 align-items-center justify-content-between mb-2">
                            <h5 className="mb-0" id="testLinkHeading"><i className="mdi mdi-flask-outline me-1" aria-hidden="true" /> 테스트 링크</h5>
                            <a href="https://front.xodud1202.kro.kr/app/test/list" target="_blank" rel="noopener noreferrer" className="small">테스트 목록 열기 ↗</a>
                          </div>
                          <p className="text-muted small mb-3">노출 여부가 공개인 앱에만 표시됩니다. 미출시 앱도 등록할 수 있습니다. 로그인 정보나 비밀 토큰이 포함된 링크는 입력하지 마세요.</p>
                          <div className="mb-3">
                            <label className="form-label" htmlFor="androidTestUrl"><i className="mdi mdi-android me-1" aria-hidden="true" /> Android 테스트 URL (선택)</label>
                            <input id="androidTestUrl" className="form-control" type="url" maxLength={1024} value={draft.androidTestUrl} placeholder="https://play.google.com/apps/testing/…"
                              onChange={event => updateDraft('androidTestUrl', event.target.value)} />
                            {draft.androidTestUrl.trim() && validTestLink(draft.androidTestUrl.trim()) && <a className="small mt-1 d-inline-block" href={draft.androidTestUrl.trim()} target="_blank" rel="noopener noreferrer">Android 링크 열기 ↗</a>}
                          </div>
                          <div>
                            <label className="form-label" htmlFor="webTestUrl"><i className="mdi mdi-web me-1" aria-hidden="true" /> 웹 테스트 URL (선택)</label>
                            <input id="webTestUrl" className="form-control" type="url" maxLength={1024} value={draft.webTestUrl} placeholder="https://…"
                              onChange={event => updateDraft('webTestUrl', event.target.value)} />
                            {draft.webTestUrl.trim() && validTestLink(draft.webTestUrl.trim()) && <a className="small mt-1 d-inline-block" href={draft.webTestUrl.trim()} target="_blank" rel="noopener noreferrer">웹 링크 열기 ↗</a>}
                          </div>
                        </section>
                      </div>
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="displayYn">노출 여부</label>
                        <select id="displayYn" className="form-select" value={draft.displayYn}
                          onChange={event => updateDraft('displayYn', event.target.value === 'Y' ? 'Y' : 'N')}>
                          <option value="Y">공개</option><option value="N">비공개</option>
                        </select>
                      </div>
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="releaseYn">출시 여부</label>
                        <select id="releaseYn" className="form-select" value={draft.releaseYn}
                          onChange={event => updateDraft('releaseYn', event.target.value === 'Y' ? 'Y' : 'N')}>
                          <option value="Y">출시</option><option value="N">미출시</option>
                        </select>
                      </div>
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="sortOrder">정렬 순서</label>
                        <input id="sortOrder" className="form-control" type="number" min={0} max={999999} step={1} required
                          value={draft.sortOrder} onChange={event => updateDraft('sortOrder', event.target.value)} />
                      </div>
                    </div>
                  </fieldset>
                  <div className="d-flex justify-content-end gap-2 mt-4">
                    <button type="button" className="btn btn-outline-secondary" disabled={busy}
                      onClick={() => changeDraft(null)}>취소</button>
                    <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
                      {saving ? '저장 중...' : '저장'}</button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
