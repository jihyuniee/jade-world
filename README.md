# JADE WORLD · 조별 정원 탐험

제이드가든 교직원 연수용 모바일 웹게임.
- 조당 대표 휴대폰 한 대. 연습/현장 모드, 5레벨, 9개 미션.
- 네컷 사진관: 카메라, 3초 촬영, 사진 선택, 4컷 합성, 프레임 선택, JPG 저장. 예시 사진은 생성 이미지이며 연습 모드에서만 합성에 사용 가능.
- 인터뷰, 랜덤 단체 포즈, 2D 카메라 포획, 메모리, 조 교류 코드와 사진, 퀴즈, 완주 기록.
- 현장 이동 거리 기준은 누적 GPS 추정 거리이며 실제 위치 인증이 아닙니다. 오차 시 현장 사진 대체 인증.
- 사진·인터뷰·진행 기록은 기기 브라우저에 저장. 조별 코드 형식 검증만 수행하며 서버 공유 점수판 없음.
- 안내: [현장 이용 매뉴얼](https://jade-world.vercel.app/guide.html)

## 실행
`python -m http.server 8080 --directory public` 또는 Vercel 정적 프로젝트.
GPS/카메라에는 HTTPS 혹은 localhost가 필요합니다.

## 배포
[JADE WORLD](https://jade-world.vercel.app) · GitHub main으로 커밋하면 Vercel 자동 배포가 시작됩니다.
