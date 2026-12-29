'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { isAxiosError } from 'axios';
import type { ColDef, ICellRendererParams } from 'ag-grid-community';
import { AgGridReact } from '@/components/common/agGrid/AgGridReact';
import PolicyPreview from '@/components/app/PolicyPreview';
import PolicyRichEditor from '@/components/app/PolicyRichEditor';
import {
  fetchPolicies, fetchPolicyApps, savePolicy, policyKey, policyUrl, POLICY_LABEL,
  type PolicyApp, type PolicyDocument, type PolicyDraft, type PolicyType,
} from '@/services/appPolicyApi';

const newDraft = (appId: number | null = null): PolicyDraft => ({
  appId, documentType: 'PRIVACY', title: '', content: '',
});
const toDraft = ({ appId, documentType, title, content }: PolicyDocument): PolicyDraft =>
  ({ appId, documentType, title, content });
const errorMessage = (error: unknown, fallback: string) =>
  isAxiosError(error) && typeof error.response?.data?.message === 'string'
    ? error.response.data.message : fallback;

export default function AppPrivacyAndTermsPage() {
  const [apps, setApps] = useState<PolicyApp[]>([]);
  const [documents, setDocuments] = useState<PolicyDocument[]>([]);
  const [appFilter, setAppFilter] = useState('');
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<PolicyDraft | null>(null);
  const [original, setOriginal] = useState<PolicyDraft | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [sourceMode, setSourceMode] = useState(false);
  const [editorRevision, setEditorRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    Promise.all([fetchPolicyApps(controller.signal), fetchPolicies(controller.signal)])
      .then(([appList, policyList]) => {
        if (controller.signal.aborted) return;
        setApps(appList);
        setDocuments(policyList);
        setLoaded(true);
      })
      .catch(error => {
        if (!controller.signal.aborted) setError(errorMessage(error, '앱 및 정책 문서를 불러오지 못했습니다.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reload]);

  const rows = useMemo(() =>
    documents.filter(doc => !appFilter || doc.appId === Number(appFilter)),
  [documents, appFilter]);

  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(original ?? newDraft(draft.appId));
  const duplicate = draft && !original ? documents.find(doc => policyKey(doc) === policyKey(draft)) : undefined;
  const busy = loading || saving;

  const replaceDraft = useCallback((next: PolicyDraft | null, existing = false) => {
    if (dirty && !window.confirm('저장하지 않은 변경사항이 있습니다. 이동하시겠습니까?')) return;
    setDraft(next);
    setOriginal(existing ? next : null);
    setError('');
    setSuccess('');
    setShowPreview(false);
    setSourceMode(false);
    setEditorRevision(value => value + 1);
  }, [dirty]);

  function changeDraft<K extends keyof PolicyDraft>(field: K, value: PolicyDraft[K]) {
    setDraft(prev => prev ? { ...prev, [field]: value } : null);
    setError('');
    setSuccess('');
  }

  const columnDefs = useMemo<ColDef<PolicyDocument>[]>(() => [
    { headerName: '앱', field: 'appName', minWidth: 120, flex: 1 },
    { headerName: '문서 구분', field: 'documentType', width: 155,
      valueFormatter: params => POLICY_LABEL[params.value as PolicyType] || '' },
    { headerName: '제목', field: 'title', minWidth: 180, flex: 2 },
    { headerName: '수정일', field: 'updatedAt', width: 160,
      valueFormatter: params => typeof params.value === 'string'
        ? params.value.replace('T', ' ').slice(0, 16) : '' },
    { headerName: '관리', width: 85, sortable: false,
      cellRenderer: (params: ICellRendererParams<PolicyDocument>) =>
        <button type="button" className="btn btn-sm btn-outline-primary" disabled={busy}
          aria-label={params.data ? params.data.appName + ' ' + POLICY_LABEL[params.data.documentType] + ' 수정' : '수정'}
          onClick={() => params.data && replaceDraft(toDraft(params.data), true)}>수정</button> },
  ], [busy, replaceDraft]);
  const defaultColDef = useMemo<ColDef<PolicyDocument>>(() => ({ resizable: true, sortable: true }), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !draft || duplicate) return;
    setError('');
    setSuccess('');
    if (!draft.appId || !apps.some(app => app.appId === draft.appId) || !draft.title.trim() ||
        draft.title.trim().length > 200 || !draft.content.trim() || draft.content.length > 1000000) {
      setError('앱, 제목(200자 이내), 본문(100만 자 이내)을 입력해 주세요.');
      return;
    }
    setSaving(true);
    try {
      const saved = await savePolicy({ ...draft, title: draft.title.trim() });
      const next = toDraft(saved);
      setDocuments(prev => [...prev.filter(doc => policyKey(doc) !== policyKey(saved)), saved]);
      setDraft(next);
      setOriginal(next);
      setSourceMode(false);
      setEditorRevision(value => value + 1);
      if (appFilter && Number(appFilter) !== saved.appId) setAppFilter(String(saved.appId));
      setSuccess('저장되었습니다. 공개 페이지에 반영됩니다.');
    } catch (error) {
      setError(errorMessage(error, '문서를 저장하지 못했습니다.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="page-header">
        <h3 className="page-title">개인정보처리방침 / 이용약관 관리</h3>
        <button type="button" className="btn btn-primary" disabled={busy || !loaded || apps.length === 0}
          onClick={() => replaceDraft(newDraft(appFilter ? Number(appFilter) : null))}>신규 등록</button>
      </div>
      {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}
      {success && <div className="alert alert-success py-2" role="status">{success}</div>}
      <div className="card mb-3">
        <div className="card-body">
          <div className="d-flex flex-wrap align-items-end justify-content-between gap-2 mb-3">
            <div>
              <label className="form-label" htmlFor="appFilter">앱별 조회</label>
              <select className="form-select" id="appFilter" value={appFilter} disabled={busy}
                onChange={event => setAppFilter(event.target.value)}>
                <option value="">전체</option>
                {apps.map(app => <option key={app.appId} value={app.appId}>{app.appName}</option>)}
              </select>
            </div>
            <button type="button" className="btn btn-outline-secondary btn-sm" disabled={busy}
              onClick={() => setReload(value => value + 1)}>새로고침</button>
          </div>
          <p className="text-muted mb-2">등록된 문서 {rows.length}건 · 앱별로 개인정보처리방침과 이용약관을 각각 관리합니다.</p>
          {loading ? <p className="text-muted" role="status">불러오는 중...</p>
            : <div className="ag-theme-alpine-dark header-center" style={{ width: '100%' }}>
              <AgGridReact<PolicyDocument>
                columnDefs={columnDefs} rowData={rows} getRowId={params => policyKey(params.data)}
                defaultColDef={defaultColDef}
                domLayout="autoHeight" overlayNoRowsTemplate="등록된 문서가 없습니다."
              />
            </div>}
        </div>
      </div>
      <div className="card">
        <div className="card-body">
          {!draft ? <p className="text-muted text-center my-4">문서를 수정하거나 신규 등록해 주세요.</p> : (
            <form onSubmit={submit}>
              <h4 className="card-title mb-3">{original ? '문서 수정' : '신규 문서 등록'}</h4>
              <fieldset disabled={saving}>
                <div className="row g-3">
                  <div className="col-md-6">
                    <label className="form-label" htmlFor="policyAppId">앱 *</label>
                    <select className="form-select" id="policyAppId" required value={draft.appId ?? ''}
                      disabled={original !== null}
                      onChange={event => changeDraft('appId', event.target.value ? Number(event.target.value) : null)}>
                      <option value="">선택</option>
                      {apps.map(app => <option key={app.appId} value={app.appId}>{app.appName}</option>)}
                    </select>
                  </div>
                  <div className="col-md-6">
                    <label className="form-label" htmlFor="policyType">문서 구분 *</label>
                    <select className="form-select" id="policyType" value={draft.documentType}
                      disabled={original !== null}
                      onChange={event => changeDraft('documentType', event.target.value as PolicyType)}>
                      <option value="PRIVACY">개인정보처리방침</option><option value="TERMS">이용약관</option>
                    </select>
                  </div>
                  <div className="col-12">
                    <small className="text-muted" style={{ overflowWrap: 'anywhere' }}>
                      공개 URL: {draft.appId ? policyUrl(draft.appId, draft.documentType) : '앱을 선택해 주세요.'}
                    </small>
                  </div>
                  {duplicate && <div className="col-12">
                    <div className="alert alert-warning mb-0">
                      이미 등록된 문서입니다.
                      <button type="button" className="btn btn-sm btn-outline-warning ms-2"
                        onClick={() => replaceDraft(toDraft(duplicate), true)}>기존 문서 수정</button>
                    </div>
                  </div>}
                  <div className="col-12">
                    <label className="form-label" htmlFor="policyTitle">제목 *</label>
                    <input className="form-control" id="policyTitle" required maxLength={200} value={draft.title}
                      onChange={event => changeDraft('title', event.target.value)} />
                  </div>
                  <div className={showPreview ? 'col-lg-6' : 'col-12'}>
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
                      <label className="form-label mb-0" htmlFor={sourceMode ? 'policyContent' : 'policyRichEditor'}>{sourceMode ? '본문 (HTML) *' : '본문 *'}</label>
                      <button type="button" className="btn btn-sm btn-outline-secondary" disabled={saving}
                        onClick={() => setSourceMode(value => !value)}>{sourceMode ? '시각 편집' : 'HTML 소스'}</button>
                    </div>
                    {sourceMode
                      ? <textarea className="form-control" id="policyContent" rows={14} maxLength={1000000} value={draft.content}
                          style={{ lineHeight: 1.55, fontFamily: 'monospace' }}
                          onChange={event => changeDraft('content', event.target.value)} />
                      : <PolicyRichEditor key={editorRevision} content={draft.content} readOnly={saving}
                          onChange={value => changeDraft('content', value)} />}
                    <small className="text-muted">게시판과 동일한 에디터입니다. 제목, 문단, 목록, 코드 블록, 링크 등을 편집할 수 있습니다. 표 등 복잡한 서식은 HTML 소스에서 편집해 주세요. 공개 약관에 허용되지 않는 이미지, 색상, 정렬 및 실행 가능한 태그·속성은 저장하지 않습니다.</small>
                  </div>
                  {showPreview && <div className="col-lg-6">
                    <label className="form-label">미리보기</label>
                    <PolicyPreview title={draft.title} content={draft.content} />
                    <small className="text-muted">미리보기에서는 링크를 실행하지 않습니다.</small>
                  </div>}
                </div>
              </fieldset>
              <div className="d-flex justify-content-end flex-wrap gap-2 mt-4">
                <button className="btn btn-outline-secondary" type="button" disabled={saving}
                  onClick={() => setShowPreview(value => !value)}>{showPreview ? '미리보기 닫기' : '미리보기'}</button>
                <button className="btn btn-outline-secondary" type="button" disabled={saving}
                  onClick={() => replaceDraft(null)}>취소</button>
                <button className="btn btn-primary" type="submit" disabled={busy || !dirty || Boolean(duplicate)}>
                  {saving ? '저장 중...' : '저장'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
