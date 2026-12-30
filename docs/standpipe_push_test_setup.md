# 연결송수구 위치확인 웹앱 — 관리자 휴대전화 푸시 알림 테스트 설정

**현재 상태**: GitHub 테스트 화면과 테스트 서비스 워커 배포. Supabase SQL / Edge Function / Webhook 설정은 별도로 수행해야 하며, 이 설정 전에는 실제 신규 신고 자동 푸시가 발송되지 않습니다.

## 적용 범위
- 테스트 사이트: https://7gfs.github.io/7GOK-FIRE/test/
- 정식 사이트: 변경 없음.
- 알림 수신: `app_admins`에 등록된 관리자 계정이 해당 테스트 사이트에서 직접 허용한 기기만.
- 테스트 알림 대상: 기존 오류신고 테이블 `standpipe_issue_reports`의 INSERT 중 **시연용 단지 900001(칠곡소방서), 900002(경북도청)** 신고만 전송.
- 웹 푸시 발송은 브라우저가 닫혀 있어도 가능하지만, 통신 환경·절전·브라우저 알림 차단 등에 따라 지연/미수신 가능.
- 알림 본문에는 **신고자 성명, 연락처, 상세신고 내용이 포함되지 않음**.

## 1. SQL 테이블 생성 (1회)
Supabase Dashboard → SQL Editor → 새 쿼리에서 저장소 파일
`supabase/sql/standpipe_push_subscriptions_test.sql` 전체를 실행.

기존 오류신고 기능/테이블은 수정하지 않음. 관리자만 자신의 기기 구독을 등록/조회/해제하는 RLS 정책 적용.

## 2. 서버 비밀정보 설정 (1회)
Supabase Dashboard → Edge Functions → Secrets (또는 프로젝트 Secrets 메뉴).
사용자에게 별도로 제공된 **비공개 설정정보 파일**에 있는 값을 다음 이름으로 설정:
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `PUSH_WEBHOOK_SECRET`
- `VAPID_SUBJECT` : 반드시 `mailto:본인의_실제_이메일주소` 형식으로 변경

공개 GitHub, 웹페이지 HTML, 채팅 공용방 등에 `VAPID_PRIVATE_KEY`, `PUSH_WEBHOOK_SECRET`을 올리지 말 것.

## 3. 서버 발송 함수 배포 (1회)
Supabase Dashboard → Edge Functions → New Function → 이름 `standpipe-push-test`.
저장소 `supabase/functions/standpipe-push-test/index.ts` 코드로 생성 및 배포.
- 웹훅으로 외부 호출되는 함수이므로 **Verify JWT 해제**.
- 함수 코드가 `x-cg-push-secret` 헤더와 `PUSH_WEBHOOK_SECRET`을 비교해 접근을 제한함.
- `SUPABASE_URL`과 `SUPABASE_SERVICE_ROLE_KEY`는 Supabase Edge Functions 기본 환경변수를 이용함.

대안으로 로컬 Supabase CLI가 설정된 환경에서는
`supabase functions deploy standpipe-push-test --no-verify-jwt` 명령 사용.

## 4. Database Webhook 생성 (1회)
Supabase Dashboard → Database → Webhooks → Create.
- 이름: `standpipe_push_test_on_issue_insert`
- 테이블: `public.standpipe_issue_reports`
- 이벤트: **INSERT 만**
- HTTP: POST → Edge Function `standpipe-push-test`
- 헤더: `x-cg-push-secret` = 비공개 설정정보 파일의 `PUSH_WEBHOOK_SECRET`
- Content-Type: `application/json`

**주의:** 테스트에서 시연용 단지만 발송하는 필터는 Edge Function 코드에 적용되어 있음. 웹훅 자체는 공용 신고 테이블의 INSERT 이벤트를 감지하지만, 일반 단지 신고는 알림을 보내지 않음.

## 5. 휴대전화에서 구독
1. Android Chrome에서 테스트 페이지에 접속: https://7gfs.github.io/7GOK-FIRE/test/
2. **관리자 로그인** 완료 후 관리자 화면의 **오류신고 휴대전화 푸시 알림 · 테스트** 영역 확인.
3. **푸시 알림 켜기** → 사이트 알림 **허용**.
4. '이 휴대전화의 알림 구독이 등록됐습니다' 문구 확인.
5. **휴대전화 표시 시험** 버튼으로 기기 자체 알림 표시 확인. **이 버튼은 서버 발송 검증이 아님.**

## 6. 서버 실제 전송 시험
1. 다른 브라우저/기기에서 **시연용 단지**의 등록된 연결송수구를 선택하여 오류신고 제출.
2. 신고가 실제로 Supabase `standpipe_issue_reports` 테이블에 저장됐는지 확인.
3. Supabase Edge Functions → `standpipe-push-test` → Logs에서 전송 성공/실패 확인.
4. Chrome을 백그라운드에 두거나 닫은 후 휴대전화에 푸시가 도착하는지 확인.
5. 알림을 터치하면 **테스트 웹앱**이 열림. 관리자 로그인 후 '오류 신고 관리'에서 신고 내용 확인.

## 문제 발생 시
- **알림 허용이 안 뜸**: Android 설정 → 앱 → Chrome → 알림 허용 확인, Chrome 사이트 설정에서도 알림 허용.
- **구독 DB 저장 실패**: SQL 미실행, `app_admins` 관리자 등록 누락, 또는 Supabase RLS 확인.
- **기기 표시 시험만 성공하고 실제 신고 알림이 없음**: 웹훅/Edge Function/Secrets 미완료 또는 일반 단지 신고(시연용 대상만 허용).
- **발송 실패 401/403**: JWT 확인 설정 또는 `x-cg-push-secret` 헤더 재검토.
- **기기 변경/Chrome 데이터 초기화**: 해당 기기에서 다시 구독. 불필요한 기존 구독은 404/410 발생 시 발송 함수가 삭제.

## 정식 반영 전 점검
- 시연용 대상 신고 1건 전송 성공, 일반 공동주택 신고에서는 테스트 푸시 없음 확인.
- 관리자 이외 사용자에게 알림 설정 UI가 숨겨져 있고 구독 쓰기가 DB 정책에 의해 거부됨 확인.
- 알림 탭 시 테스트 사이트 이동, 알림 해제 시 구독 삭제 확인.
- 테스트 완료 후 정식 적용 시 별도 정식 경로 서비스 워커와 구독 범위, 발송 필터·정책 검토.
