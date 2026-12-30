# JADE WORLD · 조별 정원 탐험

제이드가든 교직원 연수용 모바일 웹게임. Vercel 정적 프론트엔드와 /api/live Node 함수, PostgreSQL jade_world 전용 데이터베이스를 사용합니다.
- 게임: https://jade-world.vercel.app/
- 참가자 순위 및 공개 갤러리: https://jade-world.vercel.app/live.html
- 관리자: https://jade-world.vercel.app/admin.html
- 매뉴얼: https://jade-world.vercel.app/guide.html

## 운영
행사 코드로 조 등록과 순위 열람, 별도 관리자 비밀번호로 운영 페이지 로그인. 현장/연습 조 분리. 순위는 5초 간격으로 갱신. 서버는 정해진 미션의 XP를 계산해 중복 점수를 방지합니다. GPS 이동은 기기에서 추정하고 사진 인증을 대체로 허용합니다. 팀 인증 토큰은 서버에서 해시로 저장합니다. 인터뷰 답변과 실제 GPS 위치는 서버에 보내지 않습니다.
사진은 운영자에게 저장 동의를 받은 사진만 등록하며, 공개 사진은 별도 전체 공유 동의를 받은 경우에만 참가자 화면에 표시합니다. 예시 사진은 연습 모드에서만 허용합니다. 공개 취소/관리자 숨김/조 보관 기능은 삭제와 다르므로 행사 후 기록의 보존 기간 및 삭제 방침은 별도로 관리하세요.
인터넷 연결이 끊긴 경우 등록된 조의 기록은 기기에서 유지되고 재접속 후 동기화됩니다.

## 배포
GitHub main → Vercel 자동 배포. `db/schema.sql`은 새 전용 DB에만 적용합니다. Vercel production 환경 변수 `JADE_DATABASE_URL` (읽기/쓰기 전용 역할), `JADE_ADMIN_KEY`, `JADE_EVENT_CODE`는 서버 설정이며 Git에 커밋하지 않습니다.
`npm ci`로 서버 의존성을 설치합니다. 정적 UI 미리보기: `python -m http.server 8080 --directory public` (서버 API 제외).

## 연수 행사 모드 (2026-12)
- `/`: 이름 등록 → 자동 조 추첨 → 3개 쉬운 미션 → 사진 공개 → 1인 1표.
- `/mc.html`: MC 진행, 사진 승인 및 OpenAI 편집, 실시간 득표, 시상. `/show.html`: 프로젝터. `/event-guide.html`: 매뉴얼.
- `/explore.html`: 기존 9개 미션 모험 게임. 기존 API, DB 기록은 그대로.
- 전용 스키마 migration `db/event.sql`. 현장/연습 분리.
- OpenAI API 키는 Vercel Production 환경변수 `JADE_IMAGE_API_KEY` (미설정 시 생성 비활성화). 선택 모델 `JADE_IMAGE_MODEL`. 연습 모드 유료 호출 금지.
