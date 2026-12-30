# CCTV 지도와 하단 영상 연동 (2026-12-30)

- 지도 카메라 선택 → 아래 HTML5 video 재생. 공식 ROADPLUS 교통지도는 보존.
- 국가교통정보센터 ITS 별도 서비스 인증이 필요합니다. Worker에 `ITS_OPENAPI_KEY` Secret을 등록하세요. 기존 `EX_API_KEY` 또는 `OPINET_API_KEY`를 대체하지 않습니다.
- `GET /api/cctv/status`는 키 및 기존 Durable Object 바인딩 등록 여부만 확인합니다. 실제 인증 성공 여부는 카메라 조회의 응답으로 검증합니다.
- 공식 영상 URL이 HTTPS MP4이면 인라인 재생, HTTP만 제공하는 경우 브라우저 보안 정책을 존중하고 원본 링크와 기존 ROADPLUS 서비스를 제공. 자동으로 HTTP를 HTTPS로 바꾸거나 임의 영상 URL을 합성하지 않습니다.
- 현재 지도 영역만 조회, 30초 공유 캐시, 별도 일일 20회 예약 게이트, 무한 자동 갱신 없음. 오피넷 수집 예산은 변경하지 않음.
- 키 미등록 상태에서 기존 ROADPLUS 화면 유지. 실제 키로 카메라 목록과 Android 재생을 검증하기 전 운영 배포 금지.
- 단위 테스트: `node tests/its-cctv.test.mjs` (모의 응답; 실제 CCTV 재생 확인과 구분).
