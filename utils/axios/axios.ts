import axios, { AxiosHeaders, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';
import { deleteCookie, getCookie, setCookie } from 'cookies-next';

const EXCLUDE_TOKEN_URLS = [
  '/api/backoffice/login',
  '/api/token/backoffice/access-token',
  '/api/backoffice/logout',
];

// 브라우저에 저장할 accessToken 쿠키 설정
const COOKIE_OPTIONS = {
  path: '/',
  httpOnly: false,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  maxAge: 30 * 60, // 30 minutes
};

// 브라우저에 저장할 사용자 식별 쿠키 설정
const USER_COOKIE_OPTIONS = {
  path: '/',
  httpOnly: false,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  maxAge: 60 * 60 * 24 * 60, // 60 days
};

const api = axios.create({
  baseURL: '/api',
  timeout: 10000,
  withCredentials: true,
});

const refreshClient = axios.create({
  baseURL: '/api',
  withCredentials: true,
});

let cachedAccessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;
let sessionExpiredRedirect = false;

// 화면의 결과 확인창이 세션 만료 안내와 중복되지 않도록 상태를 제공합니다.
export const isSessionExpiredRedirecting = () => sessionExpiredRedirect;

const SESSION_EXPIRED_MESSAGE = '로그인 세션이 만료되었습니다.';

interface AccessTokenResponse {
  accessToken?: string;
  usrNo?: string | number;
}

// 로컬 쿠키에서 accessToken을 꺼내 옵니다.
const getCookieAccessToken = (): string | null => {
  if (typeof window === 'undefined') {
    return null;
  }
  const cookieValue = getCookie('accessToken', { path: '/' });
  return typeof cookieValue === 'string' ? cookieValue : null;
};

// axios 인스턴스가 사용할 accessToken을 갱신하고 쿠키에도 반영합니다.
export const setAccessToken = (token: string | null) => {
  cachedAccessToken = token;
  if (typeof window === 'undefined') {
    return;
  }
  if (token) {
    sessionExpiredRedirect = false;
    setCookie('accessToken', token, COOKIE_OPTIONS);
  } else {
    deleteCookie('accessToken', { path: '/' });
  }
};

// accessToken 재검증 요청에 Authorization 헤더를 구성합니다.
const buildAccessTokenValidationConfig = (accessToken?: string | null): AxiosRequestConfig => {
  if (!accessToken) {
    return {};
  }

  const headers = new AxiosHeaders();
  headers.set('Authorization', `Bearer ${accessToken}`);
  return { headers };
};

// 서버가 확정한 사용자 번호를 브라우저 쿠키와 동기화합니다.
const syncUsrNoCookie = (usrNo?: string | number | null) => {
  if (typeof window === 'undefined') {
    return;
  }

  if (usrNo !== undefined && usrNo !== null && `${usrNo}`.trim() !== '') {
    setCookie('usrNo', `${usrNo}`, USER_COOKIE_OPTIONS);
    return;
  }

  deleteCookie('usrNo', { path: '/' });
};

// 모든 인증 정보를 지우고 쿠키를 제거합니다.
export const clearAuthData = () => {
  setAccessToken(null);
  refreshPromise = null;
  if (typeof window === 'undefined') {
    return;
  }
  deleteCookie('loginId', { path: '/' });
  deleteCookie('userNm', { path: '/' });
  deleteCookie('usrNo', { path: '/' });
  deleteCookie('usrGradeCd', { path: '/' });
};

// 인증 확인 자체가 실패했을 때만 로그인 만료로 처리합니다.
// 요청 여러 개가 동시에 실패해도 현재 화면에서 알림과 이동은 한 번만 수행합니다.
const handleSessionExpired = () => {
  if (sessionExpiredRedirect) return;
  const shouldRedirect = typeof window !== 'undefined' && window.location.pathname !== '/login';
  if (shouldRedirect) sessionExpiredRedirect = true;
  clearAuthData();
  if (shouldRedirect) {
    window.alert(SESSION_EXPIRED_MESSAGE);
    window.location.replace('/login');
  }
};

const isAuthFailure = (status?: number) => status === 401 || status === 403;

// 요청에 Authorization 헤더를 붙이는 헬퍼
const attachAuthHeader = (config: AxiosRequestConfig, token: string) => {
  if (!config.headers) {
    config.headers = new AxiosHeaders();
  }

  if (typeof (config.headers as any).set === 'function') {
    (config.headers as any).set('Authorization', `Bearer ${token}`);
  } else {
    (config.headers as any)['Authorization'] = `Bearer ${token}`;
  }
};

// 현재 accessToken을 검증하고 필요 시 refresh 토큰으로 accessToken을 재발급합니다.
export const refreshAccessToken = async (accessToken?: string | null): Promise<string | null> => {
  if (sessionExpiredRedirect) {
    throw new Error(SESSION_EXPIRED_MESSAGE);
  }
  if (refreshPromise) {
    return refreshPromise;
  }

  const requestAccessToken = accessToken ?? cachedAccessToken ?? getCookieAccessToken();

  refreshPromise = refreshClient
    .get<AccessTokenResponse>(
      '/api/token/backoffice/access-token',
      buildAccessTokenValidationConfig(requestAccessToken),
    )
    .then((response) => {
      const nextToken = response.data?.accessToken;
      if (!nextToken) {
        throw new Error('새로운 Access Token을 받아올 수 없습니다.');
      }
      setAccessToken(nextToken);

      // 서버가 확정한 사용자 번호로 사용자 식별 쿠키를 재동기화합니다.
      syncUsrNoCookie(response.data?.usrNo ?? null);
      return nextToken;
    })
    .catch((error) => {
      // 네트워크/서버 오류는 세션 만료로 오인하지 않습니다.
      if (isAuthFailure(error?.response?.status)) handleSessionExpired();
      throw error;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
};

// 저장된 토큰 없으면 refresh 를 시도해 토큰을 확보합니다.
export const ensureAccessToken = async (): Promise<string | null> => {
  // 메모리 캐시 토큰이 있으면 우선 사용합니다.
  if (cachedAccessToken) {
    return cachedAccessToken;
  }
  // 브라우저 쿠키에 저장된 accessToken이 있으면 우선 사용합니다.
  const storedToken = getCookieAccessToken();
  if (storedToken) {
    cachedAccessToken = storedToken;
    return cachedAccessToken;
  }
  // 재발급 실패 시 보호 API를 인증 없이 보내지 않습니다.
  return refreshAccessToken();
};

api.interceptors.request.use(
  async (config) => {
    const url = config.url || '';
    const isExcluded = EXCLUDE_TOKEN_URLS.some((exclude) => url.startsWith(exclude));
    if (!isExcluded) {
      if (sessionExpiredRedirect) throw new Error(SESSION_EXPIRED_MESSAGE);
      const token = cachedAccessToken ?? (await ensureAccessToken());
      if (sessionExpiredRedirect) throw new Error(SESSION_EXPIRED_MESSAGE);
      if (token) {
        attachAuthHeader(config, token);
      }
    }
    config.withCredentials = true;
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };
    const url = originalRequest?.url || '';
    const isExcluded = EXCLUDE_TOKEN_URLS.some((exclude) => url.startsWith(exclude));
    if (!isExcluded && isAuthFailure(error.response?.status) && originalRequest && !originalRequest._retry && !sessionExpiredRedirect) {
      originalRequest._retry = true;
      // Spring Security는 인증 누락/만료도 403으로 반환할 수 있으므로 서버에 세션을 확인합니다.
      // 유효한 기존 토큰이 그대로 돌아오면 실제 권한 거부로 판단해 원래 오류를 유지합니다.
      const sentAuthorization = AxiosHeaders.from(originalRequest.headers).get('Authorization');
      try {
        const token = await refreshAccessToken();
        if (token && sentAuthorization !== 'Bearer ' + token) {
          attachAuthHeader(originalRequest, token);
          return api(originalRequest);
        }
      } catch (refreshError) {
        // 확인 실패가 인증 오류인 경우 refreshAccessToken에서 알림/이동을 처리합니다.
        // 5xx·네트워크 오류는 현재 화면을 유지합니다.
        return Promise.reject(refreshError);
      }
    }
    return Promise.reject(error);
  }
);

export default api;
