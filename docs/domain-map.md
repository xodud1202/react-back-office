## react-back-office 도메인 구조

### 1) 현재 코드 구조
- `app/`: 라우팅과 페이지 진입점을 관리한다.
- `components/`: 관리자 공통 및 화면 컴포넌트를 관리한다.
- `hooks/`: 화면과 기능에서 재사용하는 훅을 관리한다.
- `services/`: 프론트 API 호출과 화면용 서비스 로직을 관리한다.
- `store/`: 전역 상태를 관리한다.
- `types/`, `utils/`: 타입과 공통 유틸을 관리한다.

### 2) 도메인 책임 기준
- 화면, 서비스, 상태, 타입은 가능한 한 동일 도메인 단위로 묶어서 관리한다.
- 검색 결과 리스트는 `ag-grid` 기준으로 설계한다.
- 백엔드 API 추가나 수정이 필요하면 `spring-back-end`에 반영한다.
- 공통 UI는 먼저 `corona-free`에서 재사용 가능 여부를 확인한다.

### 3) 문서 확장 규칙
- 관리자 메뉴나 업무 도메인이 커지면 본 문서 또는 하위 문서로 도메인별 설명을 추가한다.
- 상세 규칙은 `AGENTS.md`가 아니라 `docs/` 아래에 누적한다.

### 4) 서버 상태 확인
- `GET /healthcheck`는 로그인 없이 HTTP `200`, 평문 본문 `OK`를 반환한다.
- `Cache-Control: no-store`와 동적 라우트를 사용해 요청마다 현재 프론트 서버에서 응답한다.
- `node-batch`의 성공 기준인 HTTP `2xx`와 `body.trim() === "OK"`에 맞춘 응답이다.
- 프론트 서버의 응답 가능 여부만 확인하며, Spring API나 DB의 상태를 조회하지 않는다.

### 앱 정책 문서 관리
- `/admin/app/privacyAndTerms`에서 전체/앱별 문서 조회, 신규 등록, 기존 문서 수정 및 본문 미리보기를 제공한다.
- 앱 ID와 문서 구분(PRIVACY, TERMS)의 조합으로 관리하며, 신규 등록 시 이미 등록된 문서는 기존 문서 수정으로 전환한다.
- 문서 본문은 HTML로 통일하며 일반 게시판과 동일한 LazyQuillEditor 및 공통 도구 모음 설정을 사용한다. 약관의 공개 HTML 허용 목록에 맞게 이미지·색상·정렬을 제외하고 시각 편집과 HTML 소스 편집을 지원하며 저장 후 시각 편집기로 돌아온다. BO 미리보기에는 실행 가능한 요소나 속성을 렌더링하지 않는다.
- `/admin/app/list`의 정책 URL은 선택 입력이며 직접 입력 URL이 우선한다. 자동 주소는 `https://front.xodud1202.kro.kr/privacy/{appId}`, `https://front.xodud1202.kro.kr/terms/{appId}`이다. 실제 공개 문서가 등록되어야 자동 링크로 연결된다.
- 관련 API: `GET /api/admin/app/list`, `GET /api/admin/app/policy/list`, `POST /api/admin/app/policy/save`. 기존 게시판 API는 변경하지 않는다.