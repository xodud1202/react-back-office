import api from '@/utils/axios/axios';

export type PolicyType = 'PRIVACY' | 'TERMS';

export type PolicyDraft = {
  appId: number | null;
  documentType: PolicyType;
  title: string;
  content: string;
};

export type PolicyDocument = Omit<PolicyDraft, 'appId'> & {
  appId: number;
  appName: string;
  updatedAt?: string | null;
};

export type PolicyApp = { appId: number; appName: string };

export const POLICY_LABEL: Record<PolicyType, string> = {
  PRIVACY: '개인정보처리방침',
  TERMS: '이용약관',
};

export const policyUrl = (appId: number, type: PolicyType) =>
  'https://front.xodud1202.kro.kr/' + (type === 'PRIVACY' ? 'privacy/' : 'terms/') + appId;

export const policyKey = (policy: Pick<PolicyDraft, 'appId' | 'documentType'>) =>
  String(policy.appId) + ':' + policy.documentType;

export async function fetchPolicyApps(signal: AbortSignal): Promise<PolicyApp[]> {
  const { data } = await api.get<PolicyApp[]>('/api/admin/app/list', { signal });
  if (!Array.isArray(data)) throw new Error('Invalid apps response');
  return data.map(({ appId, appName }) => ({ appId, appName }));
}

export async function fetchPolicies(signal: AbortSignal): Promise<PolicyDocument[]> {
  const { data } = await api.get<PolicyDocument[]>('/api/admin/app/policy/list', { signal });
  if (!Array.isArray(data)) throw new Error('Invalid policies response');
  return data;
}

export async function savePolicy(draft: PolicyDraft): Promise<PolicyDocument> {
  const { data } = await api.post<PolicyDocument>('/api/admin/app/policy/save', draft);
  if (!data || typeof data.appId !== 'number' || policyKey(data) !== policyKey(draft)) {
    throw new Error('Invalid save response');
  }
  return data;
}
